import {
  exchangeAccessCodeForAuthTokens,
  exchangeNpssoForAccessCode,
  exchangeRefreshTokenForAuthTokens,
  getProfileFromAccountId,
  getProfileFromUserName,
  getTitleTrophies,
  getUserTitles,
  getUserTrophiesEarnedForTitle,
  getUserTrophyProfileSummary,
  makeUniversalSearch,
  type AuthTokensResponse,
} from "psn-api";
import {
  PsnAdapterError,
  PsnAuthExpiredError,
  PsnBudgetExceededError,
  PsnProfileNotFoundError,
  PsnProfilePrivateError,
  PsnRateLimitError,
  PsnUpstreamBlockedError,
} from "../errors";
import {
  mapRawProfileToDomain,
  mapRawTitleToDomain,
  mergeTitleTrophies,
  type RawTitleTrophyDefinition,
  type RawTrophyTitle,
  type RawUserEarnedTrophy,
} from "../mappers";
import type {
  GetTitleTrophiesPage,
  GetTitlesOptions,
  GetTitlesPage,
  GetTrophiesForTitleOptions,
  PsnAuthHealth,
  PsnProvider,
  ResolvedPsnProfile,
} from "../provider";
import {
  ConservativeRateLimiter,
  classifyPsnHttpError,
  extractHttpStatus,
  withRateLimitRetry,
  withTimeout,
  type RateLimiterOptions,
} from "../resilience/rate-limiter";
import type { AuthSession, AuthSessionStore } from "../resilience/session-store";

export interface PsnApiProviderOptions {
  readonly npsso: string;
  readonly rateLimiter?: RateLimiterOptions;
  readonly upstreamTimeoutMs?: number;
  readonly sessionStore?: AuthSessionStore;
  readonly onBeforeUpstreamCall?: () => Promise<void> | void;
  readonly onAuthWarning?: (message: string) => void;
}

function isTransientInfrastructureError(err: unknown): boolean {
  if (
    err instanceof PsnRateLimitError ||
    err instanceof PsnBudgetExceededError ||
    err instanceof PsnUpstreamBlockedError ||
    (err instanceof PsnAdapterError && err.code === "PSN_UNAVAILABLE")
  ) {
    return true;
  }
  const status = extractHttpStatus(err);
  if (status === 429 || (status !== undefined && status >= 500)) {
    return true;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("enotfound") ||
    msg.includes("eai_again") ||
    msg.includes("fetch failed") ||
    msg.includes("network")
  );
}

function isExplicitNotFoundError(err: unknown): boolean {
  const status = extractHttpStatus(err);
  if (status === 429 || status === 401 || status === 403 || (status !== undefined && status >= 500)) {
    return false;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return status === 404 || msg.includes("not found") || msg.includes("user not found");
}

function isExplicitPrivateError(err: unknown): boolean {
  const status = extractHttpStatus(err);
  if (status === 429 || status === 401 || status === 404 || (status !== undefined && status >= 500)) {
    return false;
  }
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return (
    status === 403 ||
    msg.includes("not permitted") ||
    msg.includes("private") ||
    msg.includes("restricted")
  );
}

export class PsnApiProvider implements PsnProvider {
  readonly providerName = "psn-api";

  private readonly npsso: string;
  private readonly limiter: ConservativeRateLimiter;
  private readonly upstreamTimeoutMs: number;
  private readonly sessionStore?: AuthSessionStore;
  private readonly onAuthWarning?: (message: string) => void;
  private beforeUpstreamCallHook?: () => Promise<void> | void;
  private session: AuthSession | null = null;
  private authInFlight: Promise<{ accessToken: string }> | null = null;
  private lastAuthFailed = false;
  private refreshWarningSent = false;

  constructor(options: PsnApiProviderOptions) {
    if (!options.npsso || options.npsso.trim().length === 0) {
      throw new PsnAuthExpiredError("PSN_NPSSO não fornecido para PsnApiProvider");
    }
    this.npsso = options.npsso.trim();
    this.limiter = new ConservativeRateLimiter(options.rateLimiter);
    this.upstreamTimeoutMs = options.upstreamTimeoutMs ?? 10_000;
    this.sessionStore = options.sessionStore;
    this.beforeUpstreamCallHook = options.onBeforeUpstreamCall;
    this.onAuthWarning = options.onAuthWarning;
  }

  setBeforeUpstreamCallHook(hook?: () => Promise<void> | void): void {
    this.beforeUpstreamCallHook = hook;
  }

  async warmupAuth(): Promise<void> {
    await this.getAuthorization();
  }

  getAuthHealth(): PsnAuthHealth {
    if (this.lastAuthFailed) {
      return {
        status: "failed",
        expiresAt: null,
        hoursRemaining: 0,
        reason: "Última autenticação ou renovação do NPSSO falhou",
      };
    }
    if (!this.session) {
      return {
        status: "failed",
        expiresAt: null,
        hoursRemaining: null,
        reason: "Sessão PSN ainda não inicializada",
      };
    }
    const remainingMs = this.session.refreshExpiresAtMs - Date.now();
    const hoursRemaining = Number(Math.max(0, remainingMs / (60 * 60 * 1000)).toFixed(1));
    const expiresAt = new Date(this.session.refreshExpiresAtMs).toISOString();
    if (remainingMs <= 0) {
      return {
        status: "failed",
        expiresAt,
        hoursRemaining: 0,
        reason: "Refresh token expirado",
      };
    }
    if (hoursRemaining < 48) {
      return {
        status: "expiring",
        expiresAt,
        hoursRemaining,
        reason: "Refresh token com menos de 48h restantes",
      };
    }
    return {
      status: "ok",
      expiresAt,
      hoursRemaining,
    };
  }

  /**
   * Executa 1 operação upstream com:
   * - backoff fora da fila serializada (evita Head-of-Line Blocking `RT-02`),
   * - contagem de CADA tentativa/retry no hook de orçamento global (`RT-01`),
   * - cancelamento propagado via AbortSignal (`withTimeout`).
   */
  private async runLimited<T>(fn: () => Promise<T>): Promise<T> {
    return withTimeout(
      (signal) =>
        withRateLimitRetry(
          async (retrySignal) => {
            await this.beforeUpstreamCallHook?.();
            return this.limiter.schedule(() => fn(), retrySignal);
          },
          { signal },
        ),
      this.upstreamTimeoutMs,
    );
  }

  private async getAuthorization(): Promise<{ accessToken: string }> {
    const now = Date.now();
    if (this.session) {
      const twoDaysMs = 2 * 24 * 60 * 60 * 1000;
      if (!this.refreshWarningSent && this.session.refreshExpiresAtMs - now < twoDaysMs) {
        this.refreshWarningSent = true;
        this.onAuthWarning?.(
          "Refresh token PSN próximo de expirar (< 48h). Reemita o NPSSO da conta secundária.",
        );
      }

      if (now < this.session.accessExpiresAtMs - 60_000) {
        return { accessToken: this.session.accessToken };
      }
    }

    if (this.authInFlight) {
      return this.authInFlight;
    }

    this.authInFlight = this.refreshOrAuthenticate().finally(() => {
      this.authInFlight = null;
    });

    return this.authInFlight;
  }

  private async refreshOrAuthenticate(): Promise<{ accessToken: string }> {
    const now = Date.now();

    if (!this.session && this.sessionStore) {
      try {
        const persisted = await this.sessionStore.load();
        if (persisted && now < persisted.accessExpiresAtMs - 60_000) {
          this.session = persisted;
          this.lastAuthFailed = false;
          return { accessToken: persisted.accessToken };
        }
        if (persisted && now < persisted.refreshExpiresAtMs - 60_000) {
          this.session = persisted;
        }
      } catch {
        // Store persistente indisponível não impede fluxo em memória
      }
    }

    if (this.session && now < this.session.refreshExpiresAtMs - 60_000) {
      try {
        const currentRefreshToken = this.session.refreshToken;
        const refreshed = await this.runLimited(() =>
          exchangeRefreshTokenForAuthTokens(currentRefreshToken),
        );
        await this.saveSession(refreshed);
        return { accessToken: refreshed.accessToken };
      } catch (err) {
        const classified = classifyPsnHttpError(err);
        if (isTransientInfrastructureError(classified)) {
          throw classified;
        }
        this.session = null;
        await this.sessionStore?.clear().catch(() => undefined);
      }
    }

    try {
      const accessCode = await this.runLimited(() => exchangeNpssoForAccessCode(this.npsso));
      const tokens = await this.runLimited(() => exchangeAccessCodeForAuthTokens(accessCode));
      await this.saveSession(tokens);
      return { accessToken: tokens.accessToken };
    } catch (err) {
      const classified = classifyPsnHttpError(err);
      if (isTransientInfrastructureError(classified)) {
        throw classified;
      }
      this.lastAuthFailed = true;
      this.onAuthWarning?.(
        "Falha ao autenticar NPSSO na conta de serviço. Verifique se o token expirou.",
      );
      throw classified instanceof PsnAuthExpiredError
        ? classified
        : new PsnAuthExpiredError("Falha ao autenticar NPSSO da conta de serviço", err);
    }
  }

  private async saveSession(tokens: AuthTokensResponse): Promise<void> {
    const now = Date.now();
    this.lastAuthFailed = false;
    this.refreshWarningSent = false;
    const nextSession: AuthSession = {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      accessExpiresAtMs: now + tokens.expiresIn * 1000,
      refreshExpiresAtMs: now + tokens.refreshTokenExpiresIn * 1000,
    };
    this.session = nextSession;
    await this.sessionStore?.save(nextSession).catch(() => undefined);
  }

  async getProfile(psnId: string): Promise<ResolvedPsnProfile> {
    const auth = await this.getAuthorization();

    const searchRes = await this.runLimited(() =>
      makeUniversalSearch(auth, psnId, "SocialAllAccounts"),
    );

    const exactHit = searchRes.domainResponses[0]?.results?.find(
      (r) => r.socialMetadata?.onlineId?.toLowerCase() === psnId.toLowerCase(),
    )?.socialMetadata;

    let accountId = exactHit?.accountId ?? null;
    let legacyProfileData: Awaited<ReturnType<typeof getProfileFromUserName>> | null = null;

    if (!accountId) {
      try {
        legacyProfileData = await this.runLimited(() => getProfileFromUserName(auth, psnId));
        accountId = legacyProfileData.profile?.accountId ?? null;
      } catch (err) {
        if (isExplicitPrivateError(err)) {
          throw new PsnProfilePrivateError(psnId, err);
        }
        if (isExplicitNotFoundError(err)) {
          throw new PsnProfileNotFoundError(psnId, err);
        }
        throw classifyPsnHttpError(err);
      }
    }

    if (!accountId) {
      throw new PsnProfileNotFoundError(psnId);
    }

    let accountProfile: Awaited<ReturnType<typeof getProfileFromAccountId>>;
    try {
      accountProfile = await this.runLimited(() => getProfileFromAccountId(auth, accountId));
    } catch (err) {
      if (isExplicitNotFoundError(err)) {
        throw new PsnProfileNotFoundError(psnId, err);
      }
      if (isExplicitPrivateError(err)) {
        throw new PsnProfilePrivateError(psnId, err);
      }
      throw classifyPsnHttpError(err);
    }

    let summary: Awaited<ReturnType<typeof getUserTrophyProfileSummary>> | null = null;
    try {
      summary = await this.runLimited(() => getUserTrophyProfileSummary(auth, accountId));
    } catch (err) {
      // RT-04: somente 403/private resulta em summary=null; erros transitórios (429/5xx/timeout) falham explícito sem envenenar cache
      if (!isExplicitPrivateError(err)) {
        throw classifyPsnHttpError(err);
      }
      summary = null;
    }

    return mapRawProfileToDomain({
      psnId: accountProfile.onlineId || psnId,
      accountId,
      isPlus: accountProfile.isPlus ?? exactHit?.isPsPlus,
      isOfficiallyVerified: accountProfile.isOfficiallyVerified,
      country: exactHit?.country ?? null,
      languages: accountProfile.languages ?? [],
      trophySummary: summary
        ? {
            trophyLevel: summary.trophyLevel,
            progress: summary.progress,
            tier: summary.tier,
            trophyPoint: (summary as unknown as { trophyPoint?: number }).trophyPoint,
            earnedTrophies: summary.earnedTrophies,
          }
        : (legacyProfileData?.profile?.trophySummary ?? null),
    });
  }

  async getTitles(accountId: string, options?: GetTitlesOptions): Promise<GetTitlesPage> {
    const auth = await this.getAuthorization();
    const limit = options?.limit ?? 25;
    const offset = options?.offset ?? 0;

    let res: Awaited<ReturnType<typeof getUserTitles>>;
    try {
      res = await this.runLimited(() => getUserTitles(auth, accountId, { limit, offset }));
    } catch (err) {
      if (isExplicitPrivateError(err)) {
        throw new PsnProfilePrivateError(accountId, err);
      }
      if (isExplicitNotFoundError(err)) {
        throw new PsnProfileNotFoundError(accountId, err);
      }
      throw classifyPsnHttpError(err);
    }

    return {
      totalItemCount: res.totalItemCount,
      nextOffset: res.nextOffset ?? null,
      previousOffset: res.previousOffset ?? null,
      titles: res.trophyTitles.map((title) =>
        mapRawTitleToDomain(title as unknown as RawTrophyTitle),
      ),
    };
  }

  async getTrophiesForTitle(
    accountId: string,
    communicationId: string,
    options?: GetTrophiesForTitleOptions,
  ): Promise<GetTitleTrophiesPage> {
    const auth = await this.getAuthorization();
    const limit = options?.limit ?? 50;
    const offset = options?.offset ?? 0;
    const groupId = options?.trophyGroupId ?? "all";
    const serviceOpts =
      options?.serviceName === "trophy" ? { npServiceName: "trophy" as const } : {};

    let defsRes: Awaited<ReturnType<typeof getTitleTrophies>>;
    let earnedRes: Awaited<ReturnType<typeof getUserTrophiesEarnedForTitle>>;
    try {
      [defsRes, earnedRes] = await Promise.all([
        this.runLimited(() =>
          getTitleTrophies(auth, communicationId, groupId, {
            ...serviceOpts,
            limit,
            offset,
          }),
        ),
        this.runLimited(() =>
          getUserTrophiesEarnedForTitle(auth, accountId, communicationId, groupId, {
            ...serviceOpts,
            limit,
            offset,
          }),
        ),
      ]);
    } catch (err) {
      if (isExplicitPrivateError(err)) {
        throw new PsnProfilePrivateError(accountId, err);
      }
      if (isExplicitNotFoundError(err)) {
        throw new PsnProfileNotFoundError(communicationId, err);
      }
      throw classifyPsnHttpError(err);
    }

    const trophies = mergeTitleTrophies(
      defsRes.trophies as unknown as RawTitleTrophyDefinition[],
      earnedRes.trophies as unknown as RawUserEarnedTrophy[],
    );

    return {
      communicationId,
      trophySetVersion: defsRes.trophySetVersion,
      hasTrophyGroups: defsRes.hasTrophyGroups,
      totalItemCount: defsRes.totalItemCount,
      nextOffset: defsRes.nextOffset ?? null,
      previousOffset: defsRes.previousOffset ?? null,
      lastUpdatedAt: earnedRes.lastUpdatedDateTime ?? null,
      trophies,
    };
  }
}
