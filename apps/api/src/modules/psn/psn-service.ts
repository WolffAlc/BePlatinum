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
  GetTitleTrophiesResponseSchema,
  GetTitlesResponseSchema,
  ProfileSchema,
  type GetProfileResponse,
  type GetTitleTrophiesResponse,
  type GetTitlesResponse,
  type Profile,
  type TrophyServiceName,
} from "@beplatinum/shared";
import { z } from "zod";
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
              source: this.isMock() ? "mock" : "cache",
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
            source: this.isMock() ? "mock" : "cache",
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
            source: this.isMock() ? "mock" : "cache",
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
}
