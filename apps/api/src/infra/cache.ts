import type { Redis } from "ioredis";
import type { Prisma, PrismaClient } from "@prisma/client";

export interface CachedEnvelope<T> {
  readonly value: T;
  readonly cachedAt: string;
}

export interface CacheStore {
  get<T>(key: string): Promise<CachedEnvelope<T> | null>;
  set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
  deleteByPrefix(prefix: string): Promise<number>;
  incrementWithTtl(key: string, windowMs: number): Promise<number>;
  ping(): Promise<boolean>;
}

const INCREMENT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
return current
`;

export class RedisCacheStore implements CacheStore {
  constructor(private readonly redis: Redis) {}

  async get<T>(key: string): Promise<CachedEnvelope<T> | null> {
    const raw = await this.redis.get(key);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (
        !parsed ||
        typeof parsed !== "object" ||
        !("value" in parsed) ||
        typeof (parsed as CachedEnvelope<unknown>).cachedAt !== "string"
      ) {
        return null;
      }
      return parsed as CachedEnvelope<T>;
    } catch {
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const envelope: CachedEnvelope<T> = {
      value,
      cachedAt: new Date().toISOString(),
    };
    await this.redis.set(key, JSON.stringify(envelope), "EX", ttlSeconds);
  }

  async delete(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async deleteByPrefix(prefix: string): Promise<number> {
    let cursor = "0";
    let removed = 0;
    const matchPattern = `${prefix}*`;
    do {
      const [nextCursor, keys] = await this.redis.scan(cursor, "MATCH", matchPattern, "COUNT", 100);
      cursor = nextCursor;
      if (keys.length > 0) {
        removed += await this.redis.del(...keys);
      }
    } while (cursor !== "0");
    return removed;
  }

  async incrementWithTtl(key: string, windowMs: number): Promise<number> {
    const result = await this.redis.eval(INCREMENT_LUA, 1, key, String(Math.max(1000, windowMs)));
    return typeof result === "number" ? result : Number(result);
  }

  async ping(): Promise<boolean> {
    try {
      const res = await this.redis.ping();
      return res === "PONG";
    } catch {
      return false;
    }
  }
}

export class InMemoryCacheStore implements CacheStore {
  private readonly store = new Map<
    string,
    { payload: CachedEnvelope<unknown>; expiresAtMs: number }
  >();
  private readonly counters = new Map<string, { count: number; expiresAtMs: number }>();

  constructor(private readonly maxEntries = 2000) {}

  private sweepExpired(now: number): void {
    for (const [k, entry] of this.store) {
      if (now >= entry.expiresAtMs) this.store.delete(k);
    }
    for (const [k, entry] of this.counters) {
      if (now >= entry.expiresAtMs) this.counters.delete(k);
    }
  }

  async get<T>(key: string): Promise<CachedEnvelope<T> | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAtMs) {
      this.store.delete(key);
      return null;
    }
    return entry.payload as CachedEnvelope<T>;
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const now = Date.now();
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      this.sweepExpired(now);
      while (this.store.size >= this.maxEntries) {
        const oldestKey = this.store.keys().next().value;
        if (!oldestKey) break;
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      payload: { value, cachedAt: new Date(now).toISOString() },
      expiresAtMs: now + ttlSeconds * 1000,
    });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
    this.counters.delete(key);
  }

  async deleteByPrefix(prefix: string): Promise<number> {
    let removed = 0;
    for (const k of [...this.store.keys()]) {
      if (k.startsWith(prefix)) {
        this.store.delete(k);
        removed += 1;
      }
    }
    for (const k of [...this.counters.keys()]) {
      if (k.startsWith(prefix)) {
        this.counters.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  async incrementWithTtl(key: string, windowMs: number): Promise<number> {
    const now = Date.now();
    const existing = this.counters.get(key);
    if (!existing || now >= existing.expiresAtMs) {
      if (this.counters.size >= this.maxEntries && !this.counters.has(key)) {
        this.sweepExpired(now);
        // RT-12: evicção limitada também nos counters caso > maxEntries na janela ativa
        while (this.counters.size >= this.maxEntries) {
          const oldestKey = this.counters.keys().next().value;
          if (!oldestKey) break;
          this.counters.delete(oldestKey);
        }
      }
      this.counters.set(key, { count: 1, expiresAtMs: now + windowMs });
      return 1;
    }
    existing.count += 1;
    return existing.count;
  }

  getCounterCountForTest(): number {
    return this.counters.size;
  }

  async ping(): Promise<boolean> {
    return true;
  }
}

export interface SnapshotRecord<T> {
  readonly payload: T;
  readonly fetchedAt: Date;
  readonly expiresAt: Date;
  readonly accountId?: string;
}

export interface SnapshotRepository {
  getProfileSnapshot<T>(psnId: string): Promise<SnapshotRecord<T> | null>;
  saveProfileSnapshot<T>(
    psnId: string,
    accountId: string,
    payload: T,
    staleTtlSeconds: number,
  ): Promise<void>;
  getTitlesSnapshot<T>(
    accountId: string,
    offset: number,
    limit: number,
  ): Promise<SnapshotRecord<T> | null>;
  saveTitlesSnapshot<T>(
    accountId: string,
    offset: number,
    limit: number,
    totalItemCount: number,
    payload: T,
    staleTtlSeconds: number,
  ): Promise<void>;
  getTitleTrophiesSnapshot<T>(
    accountId: string,
    communicationId: string,
    serviceName: string,
    trophyGroupId: string,
    offset: number,
    limit: number,
  ): Promise<SnapshotRecord<T> | null>;
  saveTitleTrophiesSnapshot<T>(
    accountId: string,
    communicationId: string,
    serviceName: string,
    trophyGroupId: string,
    offset: number,
    limit: number,
    payload: T,
    staleTtlSeconds: number,
  ): Promise<void>;
  listTitleTrophiesSnapshots<T>(accountId: string, maxRows?: number): Promise<SnapshotRecord<T>[]>;
  isOptedOut(psnId: string, accountId?: string): Promise<boolean>;
  optOut(
    psnId: string,
    reason?: string,
    knownAccountId?: string,
  ): Promise<{ readonly accountId: string | null }>;
  purgeSnapshotsForPsnId(psnId: string, knownAccountId?: string): Promise<void>;
  deleteExpiredSnapshots(now?: Date): Promise<number>;
  ping(): Promise<boolean>;
}

export class PrismaSnapshotRepository implements SnapshotRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getProfileSnapshot<T>(psnId: string): Promise<SnapshotRecord<T> | null> {
    const row = await this.prisma.profileSnapshot.findUnique({
      where: { psnId: psnId.toLowerCase() },
    });
    if (!row || row.expiresAt.getTime() < Date.now()) return null;
    return {
      payload: row.payload as T,
      fetchedAt: row.fetchedAt,
      expiresAt: row.expiresAt,
      accountId: row.accountId,
    };
  }

  async saveProfileSnapshot<T>(
    psnId: string,
    accountId: string,
    payload: T,
    staleTtlSeconds: number,
  ): Promise<void> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + staleTtlSeconds * 1000);
    const jsonPayload = payload as Prisma.InputJsonValue;
    const normalizedPsnId = psnId.toLowerCase();
    // RT-05: sem constraint @unique em accountId, troca de Online ID não falha com P2002
    await this.prisma.profileSnapshot.upsert({
      where: { psnId: normalizedPsnId },
      update: { accountId, payload: jsonPayload, fetchedAt: now, expiresAt },
      create: {
        psnId: normalizedPsnId,
        accountId,
        payload: jsonPayload,
        fetchedAt: now,
        expiresAt,
      },
    });
  }

  async getTitlesSnapshot<T>(
    accountId: string,
    offset: number,
    limit: number,
  ): Promise<SnapshotRecord<T> | null> {
    const row = await this.prisma.titlesSnapshot.findUnique({
      where: { accountId_offset_limit: { accountId, offset, limit } },
    });
    if (!row || row.expiresAt.getTime() < Date.now()) return null;
    return {
      payload: row.payload as T,
      fetchedAt: row.fetchedAt,
      expiresAt: row.expiresAt,
    };
  }

  async saveTitlesSnapshot<T>(
    accountId: string,
    offset: number,
    limit: number,
    totalItemCount: number,
    payload: T,
    staleTtlSeconds: number,
  ): Promise<void> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + staleTtlSeconds * 1000);
    const jsonPayload = payload as Prisma.InputJsonValue;
    await this.prisma.titlesSnapshot.upsert({
      where: { accountId_offset_limit: { accountId, offset, limit } },
      update: { totalItemCount, payload: jsonPayload, fetchedAt: now, expiresAt },
      create: {
        accountId,
        offset,
        limit,
        totalItemCount,
        payload: jsonPayload,
        fetchedAt: now,
        expiresAt,
      },
    });
  }

  async getTitleTrophiesSnapshot<T>(
    accountId: string,
    communicationId: string,
    serviceName: string,
    trophyGroupId: string,
    offset: number,
    limit: number,
  ): Promise<SnapshotRecord<T> | null> {
    const row = await this.prisma.titleTrophiesSnapshot.findUnique({
      where: {
        accountId_communicationId_serviceName_trophyGroupId_offset_limit: {
          accountId,
          communicationId,
          serviceName,
          trophyGroupId,
          offset,
          limit,
        },
      },
    });
    if (!row || row.expiresAt.getTime() < Date.now()) return null;
    return {
      payload: row.payload as T,
      fetchedAt: row.fetchedAt,
      expiresAt: row.expiresAt,
    };
  }

  async saveTitleTrophiesSnapshot<T>(
    accountId: string,
    communicationId: string,
    serviceName: string,
    trophyGroupId: string,
    offset: number,
    limit: number,
    payload: T,
    staleTtlSeconds: number,
  ): Promise<void> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + staleTtlSeconds * 1000);
    const jsonPayload = payload as Prisma.InputJsonValue;
    await this.prisma.titleTrophiesSnapshot.upsert({
      where: {
        accountId_communicationId_serviceName_trophyGroupId_offset_limit: {
          accountId,
          communicationId,
          serviceName,
          trophyGroupId,
          offset,
          limit,
        },
      },
      update: { payload: jsonPayload, fetchedAt: now, expiresAt },
      create: {
        accountId,
        communicationId,
        serviceName,
        trophyGroupId,
        offset,
        limit,
        payload: jsonPayload,
        fetchedAt: now,
        expiresAt,
      },
    });
  }

  async listTitleTrophiesSnapshots<T>(accountId: string, maxRows = 20): Promise<SnapshotRecord<T>[]> {
    const now = new Date();
    const rows = await this.prisma.titleTrophiesSnapshot.findMany({
      where: { accountId, expiresAt: { gte: now } },
      orderBy: { fetchedAt: "desc" },
      take: maxRows,
    });
    return rows.map((row) => ({
      payload: row.payload as T,
      fetchedAt: row.fetchedAt,
      expiresAt: row.expiresAt,
    }));
  }

  async isOptedOut(psnId: string, accountId?: string): Promise<boolean> {
    const normalized = psnId.toLowerCase();
    const row = await this.prisma.privacyOptOut.findFirst({
      where: accountId ? { OR: [{ psnId: normalized }, { accountId }] } : { psnId: normalized },
      select: { psnId: true },
    });
    return row !== null;
  }

  async optOut(
    psnId: string,
    reason = "user_request",
    knownAccountId?: string,
  ): Promise<{ readonly accountId: string | null }> {
    const normalized = psnId.toLowerCase();
    const existingProfile = await this.prisma.profileSnapshot.findUnique({
      where: { psnId: normalized },
      select: { accountId: true },
    });
    const resolvedAccountId = knownAccountId ?? existingProfile?.accountId ?? null;

    await this.prisma.privacyOptOut.upsert({
      where: { psnId: normalized },
      update: { reason, ...(resolvedAccountId ? { accountId: resolvedAccountId } : {}) },
      create: { psnId: normalized, reason, accountId: resolvedAccountId },
    });
    await this.purgeSnapshotsForPsnId(normalized, resolvedAccountId ?? undefined);
    return { accountId: resolvedAccountId };
  }

  async purgeSnapshotsForPsnId(psnId: string, knownAccountId?: string): Promise<void> {
    const normalized = psnId.toLowerCase();
    const [existingProfile, optOutRecord] = await Promise.all([
      this.prisma.profileSnapshot.findUnique({
        where: { psnId: normalized },
        select: { accountId: true },
      }),
      this.prisma.privacyOptOut.findUnique({
        where: { psnId: normalized },
        select: { accountId: true },
      }),
    ]);

    const accountId = knownAccountId ?? existingProfile?.accountId ?? optOutRecord?.accountId;
    await this.prisma.profileSnapshot.deleteMany({
      where: accountId ? { OR: [{ psnId: normalized }, { accountId }] } : { psnId: normalized },
    });
    if (accountId) {
      await this.prisma.titlesSnapshot.deleteMany({ where: { accountId } });
      await this.prisma.titleTrophiesSnapshot.deleteMany({ where: { accountId } });
    }
  }

  async deleteExpiredSnapshots(now = new Date()): Promise<number> {
    const [profiles, titles, trophies] = await Promise.all([
      this.prisma.profileSnapshot.deleteMany({ where: { expiresAt: { lt: now } } }),
      this.prisma.titlesSnapshot.deleteMany({ where: { expiresAt: { lt: now } } }),
      this.prisma.titleTrophiesSnapshot.deleteMany({ where: { expiresAt: { lt: now } } }),
    ]);

    // RT-05: remove também snapshots órfãos (TitleTrophiesSnapshot / TitlesSnapshot cujo ProfileSnapshot não existe mais)
    const activeProfiles = await this.prisma.profileSnapshot.findMany({
      select: { accountId: true },
    });
    const activeAccountIds = activeProfiles.map((p) => p.accountId);
    const [orphanTitles, orphanTrophies] = await Promise.all([
      this.prisma.titlesSnapshot.deleteMany({
        where: { accountId: { notIn: activeAccountIds } },
      }),
      this.prisma.titleTrophiesSnapshot.deleteMany({
        where: { accountId: { notIn: activeAccountIds } },
      }),
    ]);

    return (
      profiles.count + titles.count + trophies.count + orphanTitles.count + orphanTrophies.count
    );
  }

  async ping(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}

export class InMemorySnapshotRepository implements SnapshotRepository {
  private readonly profiles = new Map<string, SnapshotRecord<unknown>>();
  private readonly titles = new Map<string, SnapshotRecord<unknown>>();
  private readonly trophies = new Map<string, SnapshotRecord<unknown>>();
  private readonly optOuts = new Map<
    string,
    { accountId: string | null; reason: string; requestedAt: Date }
  >();

  constructor(private readonly maxEntries = 2000) {}

  private evictIfNeeded<V>(map: Map<string, SnapshotRecord<V>>): void {
    const now = Date.now();
    if (map.size < this.maxEntries) return;
    for (const [k, rec] of map) {
      if (rec.expiresAt.getTime() < now) map.delete(k);
    }
    while (map.size >= this.maxEntries) {
      const oldestKey = map.keys().next().value;
      if (!oldestKey) break;
      map.delete(oldestKey);
    }
  }

  async getProfileSnapshot<T>(psnId: string): Promise<SnapshotRecord<T> | null> {
    const rec = this.profiles.get(psnId.toLowerCase());
    if (!rec || rec.expiresAt.getTime() < Date.now()) return null;
    return rec as SnapshotRecord<T>;
  }

  async saveProfileSnapshot<T>(
    psnId: string,
    accountId: string,
    payload: T,
    staleTtlSeconds: number,
  ): Promise<void> {
    this.evictIfNeeded(this.profiles);
    const now = new Date();
    this.profiles.set(psnId.toLowerCase(), {
      payload,
      fetchedAt: now,
      expiresAt: new Date(now.getTime() + staleTtlSeconds * 1000),
      accountId,
    });
  }

  async getTitlesSnapshot<T>(
    accountId: string,
    offset: number,
    limit: number,
  ): Promise<SnapshotRecord<T> | null> {
    const rec = this.titles.get(`${accountId}:${offset}:${limit}`);
    if (!rec || rec.expiresAt.getTime() < Date.now()) return null;
    return rec as SnapshotRecord<T>;
  }

  async saveTitlesSnapshot<T>(
    accountId: string,
    offset: number,
    limit: number,
    _totalItemCount: number,
    payload: T,
    staleTtlSeconds: number,
  ): Promise<void> {
    this.evictIfNeeded(this.titles);
    const now = new Date();
    this.titles.set(`${accountId}:${offset}:${limit}`, {
      payload,
      fetchedAt: now,
      expiresAt: new Date(now.getTime() + staleTtlSeconds * 1000),
    });
  }

  async getTitleTrophiesSnapshot<T>(
    accountId: string,
    communicationId: string,
    serviceName: string,
    trophyGroupId: string,
    offset: number,
    limit: number,
  ): Promise<SnapshotRecord<T> | null> {
    const key = `${accountId}:${communicationId}:${serviceName}:${trophyGroupId}:${offset}:${limit}`;
    const rec = this.trophies.get(key);
    if (!rec || rec.expiresAt.getTime() < Date.now()) return null;
    return rec as SnapshotRecord<T>;
  }

  async saveTitleTrophiesSnapshot<T>(
    accountId: string,
    communicationId: string,
    serviceName: string,
    trophyGroupId: string,
    offset: number,
    limit: number,
    payload: T,
    staleTtlSeconds: number,
  ): Promise<void> {
    this.evictIfNeeded(this.trophies);
    const now = new Date();
    const key = `${accountId}:${communicationId}:${serviceName}:${trophyGroupId}:${offset}:${limit}`;
    this.trophies.set(key, {
      payload,
      fetchedAt: now,
      expiresAt: new Date(now.getTime() + staleTtlSeconds * 1000),
    });
  }

  async listTitleTrophiesSnapshots<T>(accountId: string, maxRows = 20): Promise<SnapshotRecord<T>[]> {
    const now = Date.now();
    const prefix = `${accountId}:`;
    const result: SnapshotRecord<T>[] = [];
    for (const [k, rec] of this.trophies.entries()) {
      if (k.startsWith(prefix) && rec.expiresAt.getTime() >= now) {
        result.push(rec as SnapshotRecord<T>);
        if (result.length >= maxRows) break;
      }
    }
    return result;
  }

  async isOptedOut(psnId: string, accountId?: string): Promise<boolean> {
    const normalized = psnId.toLowerCase();
    if (this.optOuts.has(normalized)) return true;
    if (accountId) {
      for (const entry of this.optOuts.values()) {
        if (entry.accountId === accountId) return true;
      }
    }
    return false;
  }

  async optOut(
    psnId: string,
    reason = "user_request",
    knownAccountId?: string,
  ): Promise<{ readonly accountId: string | null }> {
    const normalized = psnId.toLowerCase();
    const existingProfile = this.profiles.get(normalized);
    const previousOptOut = this.optOuts.get(normalized);
    const resolvedAccountId =
      knownAccountId ?? existingProfile?.accountId ?? previousOptOut?.accountId ?? null;

    this.optOuts.set(normalized, {
      accountId: resolvedAccountId,
      reason,
      requestedAt: new Date(),
    });
    await this.purgeSnapshotsForPsnId(normalized, resolvedAccountId ?? undefined);
    return { accountId: resolvedAccountId };
  }

  async purgeSnapshotsForPsnId(psnId: string, knownAccountId?: string): Promise<void> {
    const normalized = psnId.toLowerCase();
    const existing = this.profiles.get(normalized);
    const optOutEntry = this.optOuts.get(normalized);
    const accountId = knownAccountId ?? existing?.accountId ?? optOutEntry?.accountId ?? undefined;

    this.profiles.delete(normalized);
    if (accountId) {
      for (const [k, rec] of [...this.profiles.entries()]) {
        if (rec.accountId === accountId) this.profiles.delete(k);
      }
      for (const k of [...this.titles.keys()]) {
        if (k.startsWith(`${accountId}:`)) this.titles.delete(k);
      }
      for (const k of [...this.trophies.keys()]) {
        if (k.startsWith(`${accountId}:`)) this.trophies.delete(k);
      }
    }
  }

  async deleteExpiredSnapshots(now = new Date()): Promise<number> {
    const nowMs = now.getTime();
    let removed = 0;
    for (const map of [this.profiles, this.titles, this.trophies]) {
      for (const [k, rec] of map) {
        if (rec.expiresAt.getTime() < nowMs) {
          map.delete(k);
          removed += 1;
        }
      }
    }
    // RT-05: purga TitlesSnapshot e TitleTrophiesSnapshot órfãos (sem ProfileSnapshot válido)
    const activeAccountIds = new Set<string>();
    for (const rec of this.profiles.values()) {
      if (rec.accountId) activeAccountIds.add(rec.accountId);
    }
    for (const k of [...this.titles.keys()]) {
      const accountId = k.split(":")[0];
      if (!accountId || !activeAccountIds.has(accountId)) {
        this.titles.delete(k);
        removed += 1;
      }
    }
    for (const k of [...this.trophies.keys()]) {
      const accountId = k.split(":")[0];
      if (!accountId || !activeAccountIds.has(accountId)) {
        this.trophies.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  async ping(): Promise<boolean> {
    return true;
  }
}
