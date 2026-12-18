import {
  toPublicProfile,
  type GetTitleTrophiesPage,
  type GetTitlesPage,
  type PsnProvider,
  PsnAuthExpiredError,
  PsnBudgetExceededError,
  PsnProfileNotFoundError,
  PsnProfilePrivateError,
  PsnRateLimitError,
  PsnUpstreamBlockedError,
} from "@beplatinum/psn-adapter";
import {
  CompareProfilesResponseSchema,
  GetProfileStatsResponseSchema,
  GetTitleTrophiesResponseSchema,
  GetTitlesResponseSchema,
  ProfileSchema,
  type CompareCommonGame,
  type CompareParticipant,
  type CompareProfilesResponse,
  type CompareSide,
  type Game,
  type GetProfileResponse,
  type GetProfileStatsResponse,
  type GetTitleTrophiesResponse,
  type GetTitlesResponse,
  type Profile,
  type TrophyServiceName,
} from "@beplatinum/shared";
import { z } from "zod";
import { DomainValidationError } from "../../core/error-handler";
import { maskIdentifierForLog, maskIpForLog } from "../../core/logger";
import type { CacheStore, SnapshotRepository } from "../../infra/cache";

export const CACHE_TTLS = {
  profileFreshSeconds: 300, // 5 min
  profileStaleSeconds: 7 * 24 * 60 * 60, // 7 dias
  titlesFreshSeconds: 600, // 10 min
  titlesStaleSeconds: 7 * 24 * 60 * 60, // 7 dias
  trophiesFreshSeconds: 900, // 15 min
  trophiesStaleSeconds: 30 * 24 * 60 * 60, // 30 dias
  negativeCacheSeconds: 300, // 5 min para 404/403
} as const;

const CachedProfileInternalSchema = z.object({
  profile: ProfileSchema,
  accountId: z.string().min(1),
});
type CachedProfileInternal = z.infer<typeof CachedProfileInternalSchema>;

const CachedTitlesPageSchema = GetTitlesResponseSchema.shape.data;
const CachedTrophiesPageSchema = GetTitleTrophiesResponseSchema.shape.data;
const CachedCompareInternalSchema = z.object({
  data: CompareProfilesResponseSchema.shape.data,
  accountIds: z.tuple([z.string().min(1), z.string().min(1)]),
});

function pickLeader(a: number, b: number): CompareSide {
  if (a > b) return "primary";
  if (b > a) return "secondary";
  return "tie";
}

function flipSide(side: CompareSide): CompareSide {
  if (side === "primary") return "secondary";
  if (side === "secondary") return "primary";
  return "tie";
}

function orientCompareData(
  data: CompareProfilesResponse["data"],
  reversed: boolean,
): CompareProfilesResponse["data"] {
  if (!reversed) return data;
  return {
    primary: data.secondary,
    secondary: data.primary,
    leaders: {
      level: flipSide(data.leaders.level),
      platinum: flipSide(data.leaders.platinum),
      totalTrophies: flipSide(data.leaders.totalTrophies),
      averageProgress: flipSide(data.leaders.averageProgress),
    },
    commonGames: data.commonGames.map((game) => ({
      ...game,
      primaryProgressPercent: game.secondaryProgressPercent,
      secondaryProgressPercent: game.primaryProgressPercent,
      primaryEarnedCount: game.secondaryEarnedCount,
      secondaryEarnedCount: game.primaryEarnedCount,
      leader: flipSide(game.leader),
    })),
  };
}

function summarizeParticipant(profile: Profile, titles: readonly Game[]): CompareParticipant {
  const summary = profile.trophySummary ?? {
    level: 1,
    progress: 0,
    earnedTrophies: { platinum: 0, gold: 0, silver: 0, bronze: 0 },
    totalEarned: 0,
  };
  const platinumGamesCount = titles.filter((g) => g.hasPlatinum).length;
  const averageProgressPercent =
    titles.length > 0
      ? Number(
          (titles.reduce((acc, g) => acc + g.progressPercent, 0) / titles.length).toFixed(1),
        )
      : 0;

  return {
    psnId: profile.psnId,
    isPlus: profile.isPlus,
    isOfficiallyVerified: profile.isOfficiallyVerified,
    trophySummary: summary,
    cachedTitlesCount: titles.length,
    platinumGamesCount,
    averageProgressPercent,
  };
}

function countTrophies(counts: { platinum: number; gold: number; silver: number; bronze: number }): number {
  return counts.platinum + counts.gold + counts.silver + counts.bronze;
}

interface NegativeCacheEntry {
  readonly kind: "not_found" | "private";
}

export interface PsnServiceSecurityOptions {
  readonly globalBudgetPerMinute?: number;
  readonly missQuotaMax?: number;
  readonly missQuotaWindowMs?: number;
  readonly logger?: { warn: (obj: Record<string, unknown>, msg: string) => void };
}

interface ResolvedInternalProfile {
  readonly response: GetProfileResponse;
  readonly accountId: string;
}

export class CachedPsnService {
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly globalBudgetPerMinute: number;
  private readonly missQuotaMax: number;
  private readonly missQuotaWindowMs: number;
  private readonly providerTracksUpstreamCalls: boolean;

  constructor(
    private readonly provider: PsnProvider,
    private readonly cache: CacheStore,
    private readonly snapshots: SnapshotRepository,
    private readonly options: PsnServiceSecurityOptions = {},
  ) {
    this.globalBudgetPerMinute = options.globalBudgetPerMinute ?? 15;
    this.missQuotaMax = options.missQuotaMax ?? 15;
    this.missQuotaWindowMs = options.missQuotaWindowMs ?? 60_000;
    this.providerTracksUpstreamCalls = typeof provider.setBeforeUpstreamCallHook === "function";
    if (this.providerTracksUpstreamCalls) {
      provider.setBeforeUpstreamCallHook?.(() => this.consumeGlobalBudgetOrTrip());
    }
  }

  private isMock(): boolean {
    return this.provider.providerName.includes("mock");
  }

  private staleReasonFromError(err: unknown): string {
    if (err instanceof PsnBudgetExceededError) {
      return "Orçamento global de consultas à PSN atingido; exibindo snapshot salvo.";
    }
    if (err instanceof PsnAuthExpiredError) {
      return "Token de serviço expirado; exibindo snapshot salvo.";
    }
    if (err instanceof PsnRateLimitError) {
      return "Limite temporário de consultas na PSN; exibindo snapshot salvo.";
    }
    if (err instanceof PsnUpstreamBlockedError) {
      return "Bloqueio temporário do gateway PSN; exibindo snapshot salvo.";
    }
    return "Instabilidade temporária ao atualizar dados na PSN.";
  }

  private isNonRecoverableLookupError(err: unknown): boolean {
    return err instanceof PsnProfileNotFoundError || err instanceof PsnProfilePrivateError;
  }

  private runSingleflight<T>(key: string, work: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) return existing;

    const promise = work().finally(() => {
      this.inFlight.delete(key);
    });
    this.inFlight.set(key, promise);
    return promise;
  }

  private async enforceMissQuota(clientIp: string, targetPsnId: string): Promise<void> {
    const ipHash = maskIpForLog(clientIp);
    const key = `beplatinum:v1:quota:miss:${ipHash}`;
    const count = await this.cache.incrementWithTtl(key, this.missQuotaWindowMs);
    if (count > this.missQuotaMax) {
      this.options.logger?.warn(
        {
          event: "miss_quota_exceeded",
          ipHash,
          targetHash: maskIdentifierForLog(targetPsnId),
          count,
        },
        "Cota de cache miss por IP excedida",
      );
      throw new PsnRateLimitError(Math.ceil(this.missQuotaWindowMs / 1000));
    }
  }

  private async consumeGlobalBudgetOrTrip(): Promise<void> {
    const minuteBucket = Math.floor(Date.now() / 60_000);
    const key = `beplatinum:v1:budget:global:${minuteBucket}`;
    const count = await this.cache.incrementWithTtl(key, 65_000);
    if (count > this.globalBudgetPerMinute) {
      this.options.logger?.warn(
        { event: "global_psn_circuit_breaker", count, limit: this.globalBudgetPerMinute },
        "Circuit breaker global de chamadas PSN ativado",
      );
      throw new PsnBudgetExceededError();
    }
  }

  private async purgeHotCacheForUser(normalizedPsnId: string, accountId?: string | null): Promise<void> {
    await this.cache.delete(`beplatinum:v1:profile:v2:${normalizedPsnId}`);
    await this.cache.delete(`beplatinum:v1:neg:profile:${normalizedPsnId}`);
    if (accountId) {
      await Promise.all([
        this.cache.delete(`beplatinum:v1:neg:titles:${accountId}`),
        this.cache.deleteByPrefix(`beplatinum:v1:titles:${accountId}:`),
        this.cache.deleteByPrefix(`beplatinum:v1:trophies:${accountId}:`),
        this.cache.deleteByPrefix(`beplatinum:v1:neg:trophies:${accountId}:`),
      ]);
    }
    await this.cache.deleteByPrefix("beplatinum:v1:compare:v1:");
  }

  /**
   * RT-05: Aplica opt-out LGPD completo — grava bloqueio (com accountId se conhecido),
   * purga snapshots PostgreSQL/memória e apaga chaves quentes no Redis/CacheStore.
   */
  async optOut(psnId: string, reason = "user_request"): Promise<void> {
    const normalized = psnId.trim().toLowerCase();
    const profileKey = `beplatinum:v1:profile:v2:${normalized}`;
    const cachedProfile = await this.cache.get<CachedProfileInternal>(profileKey);
    const parsedCached = cachedProfile
      ? CachedProfileInternalSchema.safeParse(cachedProfile.value)
      : null;
    const cachedAccountId = parsedCached?.success ? parsedCached.data.accountId : undefined;

    const { accountId } = await this.snapshots.optOut(normalized, reason, cachedAccountId);
    await this.purgeHotCacheForUser(normalized, accountId ?? cachedAccountId);
  }

  private async resolveProfileInternal(
    psnId: string,
    clientIp = "unknown",
  ): Promise<ResolvedInternalProfile> {
    const normalized = psnId.trim().toLowerCase();

    if (await this.snapshots.isOptedOut(normalized)) {
      throw new PsnProfilePrivateError(psnId);
    }

    const negKey = `beplatinum:v1:neg:profile:${normalized}`;
    const negative = await this.cache.get<NegativeCacheEntry>(negKey);
    if (negative?.value.kind === "not_found") {
      throw new PsnProfileNotFoundError(psnId);
    }

    const cacheKey = `beplatinum:v1:profile:v2:${normalized}`;
    const cached = await this.cache.get<CachedProfileInternal>(cacheKey);
    if (cached) {
      const parsed = CachedProfileInternalSchema.safeParse(cached.value);
      if (parsed.success) {
        if (await this.snapshots.isOptedOut(normalized, parsed.data.accountId)) {
          await this.purgeHotCacheForUser(normalized, parsed.data.accountId);
          throw new PsnProfilePrivateError(psnId);
        }
        return {
          accountId: parsed.data.accountId,
          response: {
            data: toPublicProfile(parsed.data.profile),
            meta: {
              source: "cache",
              cachedAt: cached.cachedAt,
              stale: false,
              staleReason: null,
            },
          },
        };
      }
      await this.cache.delete(cacheKey);
    }

    return this.runSingleflight(`profile:${normalized}`, async () => {
      await this.enforceMissQuota(clientIp, normalized);

      try {
        if (!this.providerTracksUpstreamCalls) {
          await this.consumeGlobalBudgetOrTrip();
        }
        const resolved = await this.provider.getProfile(psnId.trim());
        if (await this.snapshots.isOptedOut(normalized, resolved.accountId)) {
          await this.snapshots.optOut(normalized, "account_id_match", resolved.accountId);
          await this.purgeHotCacheForUser(normalized, resolved.accountId);
          throw new PsnProfilePrivateError(psnId);
        }

        const publicProfile = toPublicProfile(resolved);
        const nowIso = new Date().toISOString();

        const internalValue: CachedProfileInternal = {
          profile: publicProfile,
          accountId: resolved.accountId,
        };
        await this.cache.set(cacheKey, internalValue, CACHE_TTLS.profileFreshSeconds);
        await this.snapshots.saveProfileSnapshot(
          normalized,
          resolved.accountId,
          publicProfile,
          CACHE_TTLS.profileStaleSeconds,
        );

        return {
          accountId: resolved.accountId,
          response: {
            data: publicProfile,
            meta: {
              source: this.isMock() ? "mock" : "live",
              cachedAt: nowIso,
              stale: false,
              staleReason: null,
            },
          },
        };
      } catch (err) {
        if (err instanceof PsnProfileNotFoundError) {
          await this.cache.set<NegativeCacheEntry>(
            negKey,
            { kind: "not_found" },
            CACHE_TTLS.negativeCacheSeconds,
          );
          throw err;
        }

        if (!this.isNonRecoverableLookupError(err)) {
          const snapshot = await this.snapshots.getProfileSnapshot<Profile>(normalized);
          if (snapshot?.accountId && !(await this.snapshots.isOptedOut(normalized, snapshot.accountId))) {
            const parsedSnap = ProfileSchema.safeParse(snapshot.payload);
            if (parsedSnap.success) {
              return {
                accountId: snapshot.accountId,
                response: {
                  data: toPublicProfile(parsedSnap.data),
                  meta: {
                    source: "stale-cache",
                    cachedAt: snapshot.fetchedAt.toISOString(),
                    stale: true,
                    staleReason: this.staleReasonFromError(err),
                  },
                },
              };
            }
          }
          if (err instanceof PsnBudgetExceededError) {
            throw err;
          }
        }
        throw err;
      }
    });
  }

  async getProfile(psnId: string, clientIp = "unknown"): Promise<GetProfileResponse> {
    const resolved = await this.resolveProfileInternal(psnId, clientIp);
    return resolved.response;
  }

  async getTitles(
    psnId: string,
    options: { limit: number; offset: number },
    clientIp = "unknown",
  ): Promise<GetTitlesResponse> {
    const resolvedProfile = await this.resolveProfileInternal(psnId, clientIp);
    if (resolvedProfile.response.data.privacy === "private") {
      throw new PsnProfilePrivateError(psnId);
    }

    const accountId = resolvedProfile.accountId;
    const negKey = `beplatinum:v1:neg:titles:${accountId}`;
    const negative = await this.cache.get<NegativeCacheEntry>(negKey);
    if (negative?.value.kind === "private") {
      throw new PsnProfilePrivateError(psnId);
    }
    if (negative?.value.kind === "not_found") {
      throw new PsnProfileNotFoundError(psnId);
    }

    const cacheKey = `beplatinum:v1:titles:${accountId}:${options.offset}:${options.limit}`;
    const cached = await this.cache.get<GetTitlesPage>(cacheKey);
    if (cached) {
      const parsed = CachedTitlesPageSchema.safeParse(cached.value);
      if (parsed.success) {
        return {
          data: parsed.data,
          meta: {
            source: "cache",
            cachedAt: cached.cachedAt,
            stale: resolvedProfile.response.meta.stale,
            staleReason: resolvedProfile.response.meta.staleReason ?? null,
          },
        };
      }
      await this.cache.delete(cacheKey);
    }

    return this.runSingleflight(cacheKey, async () => {
      await this.enforceMissQuota(clientIp, psnId.trim().toLowerCase());

      try {
        if (!this.providerTracksUpstreamCalls) {
          await this.consumeGlobalBudgetOrTrip();
        }
        const page = await this.provider.getTitles(accountId, options);
        const nowIso = new Date().toISOString();
        await this.cache.set(cacheKey, page, CACHE_TTLS.titlesFreshSeconds);
        await this.snapshots.saveTitlesSnapshot(
          accountId,
          options.offset,
          options.limit,
          page.totalItemCount,
          page,
          CACHE_TTLS.titlesStaleSeconds,
        );

        return {
          data: {
            totalItemCount: page.totalItemCount,
            nextOffset: page.nextOffset,
            previousOffset: page.previousOffset,
            titles: [...page.titles],
          },
          meta: {
            source: this.isMock() ? "mock" : "live",
            cachedAt: nowIso,
            stale: false,
            staleReason: null,
          },
        };
      } catch (err) {
        if (err instanceof PsnProfilePrivateError) {
          await this.cache.set<NegativeCacheEntry>(
            negKey,
            { kind: "private" },
            CACHE_TTLS.negativeCacheSeconds,
          );
          throw err;
        }
        if (err instanceof PsnProfileNotFoundError) {
          await this.cache.set<NegativeCacheEntry>(
            negKey,
            { kind: "not_found" },
            CACHE_TTLS.negativeCacheSeconds,
          );
          throw err;
        }

        if (!this.isNonRecoverableLookupError(err)) {
          const snapshot = await this.snapshots.getTitlesSnapshot<GetTitlesPage>(
            accountId,
            options.offset,
            options.limit,
          );
          if (snapshot) {
            const parsedSnap = CachedTitlesPageSchema.safeParse(snapshot.payload);
            if (parsedSnap.success) {
              return {
                data: parsedSnap.data,
                meta: {
                  source: "stale-cache",
                  cachedAt: snapshot.fetchedAt.toISOString(),
                  stale: true,
                  staleReason: this.staleReasonFromError(err),
                },
              };
            }
          }
          if (err instanceof PsnBudgetExceededError) {
            throw err;
          }
        }
        throw err;
      }
    });
  }

  async getTrophiesForTitle(
    psnId: string,
    titleId: string,
    options: {
      serviceName: TrophyServiceName;
      trophyGroupId: string;
      limit: number;
      offset: number;
    },
    clientIp = "unknown",
  ): Promise<GetTitleTrophiesResponse> {
    const resolvedProfile = await this.resolveProfileInternal(psnId, clientIp);
    if (resolvedProfile.response.data.privacy === "private") {
      throw new PsnProfilePrivateError(psnId);
    }

    const accountId = resolvedProfile.accountId;
    const negTitlesKey = `beplatinum:v1:neg:titles:${accountId}`;
    const negativeTitles = await this.cache.get<NegativeCacheEntry>(negTitlesKey);
    if (negativeTitles?.value.kind === "private") {
      throw new PsnProfilePrivateError(psnId);
    }

    // RT-01: negative caching específico para /trophies (404 titleId/groupId ou 403 restrito)
    const negTrophiesKey = `beplatinum:v1:neg:trophies:${accountId}:${titleId}:${options.serviceName}:${options.trophyGroupId}`;
    const negativeTrophies = await this.cache.get<NegativeCacheEntry>(negTrophiesKey);
    if (negativeTrophies?.value.kind === "private") {
      throw new PsnProfilePrivateError(psnId);
    }
    if (negativeTrophies?.value.kind === "not_found") {
      throw new PsnProfileNotFoundError(titleId);
    }

    const cacheKey = `beplatinum:v1:trophies:${accountId}:${titleId}:${options.serviceName}:${options.trophyGroupId}:${options.offset}:${options.limit}`;
    const cached = await this.cache.get<GetTitleTrophiesPage>(cacheKey);
    if (cached) {
      const parsed = CachedTrophiesPageSchema.safeParse(cached.value);
      if (parsed.success) {
        return {
          data: parsed.data,
          meta: {
            source: "cache",
            cachedAt: cached.cachedAt,
            stale: resolvedProfile.response.meta.stale,
            staleReason: resolvedProfile.response.meta.staleReason ?? null,
          },
        };
      }
      await this.cache.delete(cacheKey);
    }

    return this.runSingleflight(cacheKey, async () => {
      await this.enforceMissQuota(clientIp, psnId.trim().toLowerCase());

      try {
        if (!this.providerTracksUpstreamCalls) {
          await this.consumeGlobalBudgetOrTrip();
        }
        const page = await this.provider.getTrophiesForTitle(accountId, titleId, options);
        const nowIso = new Date().toISOString();
        await this.cache.set(cacheKey, page, CACHE_TTLS.trophiesFreshSeconds);
        await this.snapshots.saveTitleTrophiesSnapshot(
          accountId,
          titleId,
          options.serviceName,
          options.trophyGroupId,
          options.offset,
          options.limit,
          page,
          CACHE_TTLS.trophiesStaleSeconds,
        );

        return {
          data: {
            ...page,
            trophies: [...page.trophies],
          },
          meta: {
            source: this.isMock() ? "mock" : "live",
            cachedAt: nowIso,
            stale: false,
            staleReason: null,
          },
        };
      } catch (err) {
        if (err instanceof PsnProfilePrivateError) {
          await this.cache.set<NegativeCacheEntry>(
            negTrophiesKey,
            { kind: "private" },
            CACHE_TTLS.negativeCacheSeconds,
          );
          throw err;
        }
        if (err instanceof PsnProfileNotFoundError) {
          await this.cache.set<NegativeCacheEntry>(
            negTrophiesKey,
            { kind: "not_found" },
            CACHE_TTLS.negativeCacheSeconds,
          );
          throw err;
        }

        if (!this.isNonRecoverableLookupError(err)) {
          const snapshot = await this.snapshots.getTitleTrophiesSnapshot<GetTitleTrophiesPage>(
            accountId,
            titleId,
            options.serviceName,
            options.trophyGroupId,
            options.offset,
            options.limit,
          );
          if (snapshot) {
            const parsedSnap = CachedTrophiesPageSchema.safeParse(snapshot.payload);
            if (parsedSnap.success) {
              return {
                data: parsedSnap.data,
                meta: {
                  source: "stale-cache",
                  cachedAt: snapshot.fetchedAt.toISOString(),
                  stale: true,
                  staleReason: this.staleReasonFromError(err),
                },
              };
            }
          }
          if (err instanceof PsnBudgetExceededError) {
            throw err;
          }
        }
        throw err;
      }
    });
  }

  /**
   * Calcula estatísticas de perfil exclusivamente a partir de cache/snapshots existentes (0 chamadas à PSN).
   */
  async getProfileStats(psnId: string): Promise<GetProfileStatsResponse> {
    const normalized = psnId.trim().toLowerCase();

    if (await this.snapshots.isOptedOut(normalized)) {
      throw new PsnProfilePrivateError(psnId);
    }

    const negKey = `beplatinum:v1:neg:profile:${normalized}`;
    const negative = await this.cache.get<NegativeCacheEntry>(negKey);
    if (negative?.value.kind === "not_found") {
      throw new PsnProfileNotFoundError(psnId);
    }

    let resolvedProfile: Profile | null = null;
    let resolvedAccountId: string | null = null;
    let cachedAt: string | null = null;
    let source: "cache" | "stale-cache" = "cache";
    let stale = false;
    let staleReason: string | null = null;

    const cacheKey = `beplatinum:v1:profile:v2:${normalized}`;
    const cached = await this.cache.get<CachedProfileInternal>(cacheKey);
    if (cached) {
      const parsed = CachedProfileInternalSchema.safeParse(cached.value);
      if (parsed.success) {
        resolvedProfile = toPublicProfile(parsed.data.profile);
        resolvedAccountId = parsed.data.accountId;
        cachedAt = cached.cachedAt;
      }
    }

    if (!resolvedProfile || !resolvedAccountId) {
      const snapshot = await this.snapshots.getProfileSnapshot<Profile>(normalized);
      if (snapshot?.accountId) {
        const parsedSnap = ProfileSchema.safeParse(snapshot.payload);
        if (parsedSnap.success) {
          resolvedProfile = toPublicProfile(parsedSnap.data);
          resolvedAccountId = snapshot.accountId;
          cachedAt = snapshot.fetchedAt.toISOString();
          source = "stale-cache";
          stale = true;
          staleReason = "Estatísticas calculadas a partir do snapshot salvo.";
        }
      }
    }

    if (!resolvedProfile || !resolvedAccountId) {
      throw new PsnProfileNotFoundError(psnId);
    }

    if (await this.snapshots.isOptedOut(normalized, resolvedAccountId)) {
      await this.purgeHotCacheForUser(normalized, resolvedAccountId);
      throw new PsnProfilePrivateError(psnId);
    }

    if (resolvedProfile.privacy === "private" || !resolvedProfile.trophySummary) {
      return {
        data: {
          ...resolvedProfile,
          stats: null,
        },
        meta: {
          source,
          cachedAt,
          stale,
          staleReason,
        },
      };
    }

    let cachedTitles: Game[] = [];
    const titlesKey = `beplatinum:v1:titles:${resolvedAccountId}:0:25`;
    const cachedTitlesEnvelope = await this.cache.get<GetTitlesPage>(titlesKey);
    if (cachedTitlesEnvelope) {
      const parsedTitles = CachedTitlesPageSchema.safeParse(cachedTitlesEnvelope.value);
      if (parsedTitles.success) {
        cachedTitles = [...parsedTitles.data.titles];
      }
    } else {
      const titlesSnap = await this.snapshots.getTitlesSnapshot<GetTitlesPage>(
        resolvedAccountId,
        0,
        25,
      );
      if (titlesSnap) {
        const parsedSnap = CachedTitlesPageSchema.safeParse(titlesSnap.payload);
        if (parsedSnap.success) {
          cachedTitles = [...parsedSnap.data.titles];
        }
      }
    }

    const trophySnapshots = await this.snapshots.listTitleTrophiesSnapshots<GetTitleTrophiesPage>(
      resolvedAccountId,
      20,
    );
    const earnedRates: number[] = [];
    for (const snap of trophySnapshots) {
      const parsedPage = CachedTrophiesPageSchema.safeParse(snap.payload);
      if (!parsedPage.success) continue;
      for (const trophy of parsedPage.data.trophies) {
        if (trophy.earned) {
          earnedRates.push(trophy.rarity.earnedRatePercent);
        }
      }
    }

    const counts = resolvedProfile.trophySummary.earnedTrophies;
    const totalEarned = Math.max(resolvedProfile.trophySummary.totalEarned, countTrophies(counts));
    const toPercent = (value: number) =>
      totalEarned > 0 ? Number(((value / totalEarned) * 100).toFixed(1)) : 0;

    const platinumGamesCount = cachedTitles.filter((g) => g.hasPlatinum).length;
    const averageCompletionPercent =
      cachedTitles.length > 0
        ? Number(
            (
              cachedTitles.reduce((acc, g) => acc + g.progressPercent, 0) / cachedTitles.length
            ).toFixed(1),
          )
        : null;
    const averageRarityPercent =
      earnedRates.length > 0
        ? Number((earnedRates.reduce((acc, v) => acc + v, 0) / earnedRates.length).toFixed(1))
        : null;

    return {
      data: {
        ...resolvedProfile,
        stats: {
          totalEarned,
          distributionPercent: {
            platinum: toPercent(counts.platinum),
            gold: toPercent(counts.gold),
            silver: toPercent(counts.silver),
            bronze: toPercent(counts.bronze),
          },
          cachedTitlesCount: cachedTitles.length,
          platinumGamesCount,
          averageCompletionPercent,
          averageRarityPercent,
          raritySampleCount: earnedRates.length,
        },
      },
      meta: {
        source,
        cachedAt,
        stale,
        staleReason,
      },
    };
  }

  /**
   * Compara dois perfis públicos usando apenas perfis + listas de jogos (sem buscar troféus por jogo),
   * chave de cache simétrica compare(A,B) == compare(B,A), e contabilização no orçamento global.
   */
  async compareProfiles(
    primaryPsnId: string,
    secondaryPsnId: string,
    clientIp = "unknown",
  ): Promise<CompareProfilesResponse> {
    const leftNorm = primaryPsnId.trim().toLowerCase();
    const rightNorm = secondaryPsnId.trim().toLowerCase();

    if (leftNorm === rightNorm) {
      throw new DomainValidationError("Informe dois PSN IDs diferentes para comparar.");
    }

    if (
      (await this.snapshots.isOptedOut(leftNorm)) ||
      (await this.snapshots.isOptedOut(rightNorm))
    ) {
      throw new PsnProfilePrivateError("compare");
    }

    const [negLeft, negRight] = await Promise.all([
      this.cache.get<NegativeCacheEntry>(`beplatinum:v1:neg:profile:${leftNorm}`),
      this.cache.get<NegativeCacheEntry>(`beplatinum:v1:neg:profile:${rightNorm}`),
    ]);
    if (negLeft?.value.kind === "not_found") {
      throw new PsnProfileNotFoundError(primaryPsnId);
    }
    if (negRight?.value.kind === "not_found") {
      throw new PsnProfileNotFoundError(secondaryPsnId);
    }

    const isReversed = leftNorm > rightNorm;
    const [canonicalA, canonicalB] = isReversed ? [rightNorm, leftNorm] : [leftNorm, rightNorm];
    const compareCacheKey = `beplatinum:v1:compare:v1:${canonicalA}:${canonicalB}`;

    const cachedCompare = await this.cache.get<unknown>(compareCacheKey);
    if (cachedCompare) {
      const parsedCompare = CachedCompareInternalSchema.safeParse(cachedCompare.value);
      if (parsedCompare.success) {
        const [accA, accB] = parsedCompare.data.accountIds;
        if (
          (await this.snapshots.isOptedOut(canonicalA, accA)) ||
          (await this.snapshots.isOptedOut(canonicalB, accB))
        ) {
          await this.cache.delete(compareCacheKey);
          throw new PsnProfilePrivateError("compare");
        }
        return {
          data: orientCompareData(parsedCompare.data.data, isReversed),
          meta: {
            source: "cache",
            cachedAt: cachedCompare.cachedAt,
            stale: false,
            staleReason: null,
          },
        };
      }
      await this.cache.delete(compareCacheKey);
    }

    return this.runSingleflight(`compare:${canonicalA}:${canonicalB}`, async () => {
      let profA: ResolvedInternalProfile;
      let profB: ResolvedInternalProfile;
      try {
        profA = await this.resolveProfileInternal(canonicalA, clientIp);
        if (profA.response.data.privacy === "private" || !profA.response.data.trophySummary) {
          throw new PsnProfilePrivateError("compare");
        }
        profB = await this.resolveProfileInternal(canonicalB, clientIp);
      } catch (err) {
        if (err instanceof PsnProfilePrivateError) {
          throw new PsnProfilePrivateError("compare");
        }
        throw err;
      }

      if (profA.accountId === profB.accountId) {
        throw new DomainValidationError("Os dois PSN IDs pertencem à mesma conta.");
      }

      if (profB.response.data.privacy === "private" || !profB.response.data.trophySummary) {
        throw new PsnProfilePrivateError("compare");
      }

      let titlesResA: GetTitlesResponse;
      let titlesResB: GetTitlesResponse;
      try {
        titlesResA = await this.getTitles(canonicalA, { limit: 25, offset: 0 }, clientIp);
        titlesResB = await this.getTitles(canonicalB, { limit: 25, offset: 0 }, clientIp);
      } catch (err) {
        if (err instanceof PsnProfilePrivateError) {
          throw new PsnProfilePrivateError("compare");
        }
        throw err;
      }

      const titlesA = titlesResA.data.titles;
      const titlesB = titlesResB.data.titles;
      const byCommIdB = new Map<string, Game>(titlesB.map((g) => [g.communicationId, g]));

      const commonGames: CompareCommonGame[] = [];
      for (const gameA of titlesA) {
        const gameB = byCommIdB.get(gameA.communicationId);
        if (!gameB) continue;
        const totalTrophies = countTrophies(gameA.definedTrophies);
        const earnedA = countTrophies(gameA.earnedTrophies);
        const earnedB = countTrophies(gameB.earnedTrophies);
        commonGames.push({
          communicationId: gameA.communicationId,
          serviceName: gameA.serviceName,
          title: gameA.title,
          platforms: gameA.platforms,
          primaryProgressPercent: gameA.progressPercent,
          secondaryProgressPercent: gameB.progressPercent,
          primaryEarnedCount: earnedA,
          secondaryEarnedCount: earnedB,
          totalTrophies,
          leader: pickLeader(gameA.progressPercent, gameB.progressPercent),
        });
      }

      commonGames.sort(
        (x, y) =>
          y.primaryProgressPercent +
          y.secondaryProgressPercent -
          (x.primaryProgressPercent + x.secondaryProgressPercent),
      );

      const participantA = summarizeParticipant(profA.response.data, titlesA);
      const participantB = summarizeParticipant(profB.response.data, titlesB);

      const canonicalData: CompareProfilesResponse["data"] = {
        primary: participantA,
        secondary: participantB,
        leaders: {
          level: pickLeader(participantA.trophySummary.level, participantB.trophySummary.level),
          platinum: pickLeader(
            participantA.trophySummary.earnedTrophies.platinum,
            participantB.trophySummary.earnedTrophies.platinum,
          ),
          totalTrophies: pickLeader(
            participantA.trophySummary.totalEarned,
            participantB.trophySummary.totalEarned,
          ),
          averageProgress: pickLeader(
            participantA.averageProgressPercent,
            participantB.averageProgressPercent,
          ),
        },
        commonGames: commonGames.slice(0, 100),
      };

      const nowIso = new Date().toISOString();
      await this.cache.set(
        compareCacheKey,
        { data: canonicalData, accountIds: [profA.accountId, profB.accountId] },
        CACHE_TTLS.profileFreshSeconds,
      );

      const anyStale =
        profA.response.meta.stale ||
        profB.response.meta.stale ||
        titlesResA.meta.stale ||
        titlesResB.meta.stale;
      const allCached =
        profA.response.meta.source === "cache" &&
        profB.response.meta.source === "cache" &&
        titlesResA.meta.source === "cache" &&
        titlesResB.meta.source === "cache";

      return {
        data: orientCompareData(canonicalData, isReversed),
        meta: {
          source: anyStale
            ? "stale-cache"
            : allCached
              ? "cache"
              : this.isMock()
                ? "mock"
                : "live",
          cachedAt: nowIso,
          stale: anyStale,
          staleReason: anyStale
            ? (profA.response.meta.staleReason ??
              profB.response.meta.staleReason ??
              titlesResA.meta.staleReason ??
              titlesResB.meta.staleReason ??
              null)
            : null,
        },
      };
    });
  }
}
