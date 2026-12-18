import { describe, expect, it } from "vitest";
import { GameSchema, ProfileSchema, RARITY_TIER_LABELS, TrophySchema } from "@beplatinum/shared";
import {
  ConservativeRateLimiter,
  MockPsnProvider,
  PsnAdapterError,
  PsnApiProvider,
  PsnBudgetExceededError,
  PsnProfileNotFoundError,
  PsnProfilePrivateError,
  PsnRateLimitError,
  PsnUpstreamBlockedError,
  classifyPsnHttpError,
  decryptAuthSession,
  encryptAuthSession,
  extractHttpStatus,
  normalizePlatforms,
  toPublicProfile,
  withRateLimitRetry,
  withTimeout,
} from "../index";

describe("MockPsnProvider with real anonymized spike fixtures", () => {
  const provider = new MockPsnProvider();

  it("parses public profile fixture into valid domain Profile", async () => {
    const profile = await provider.getProfile("player_public_01");
    expect(ProfileSchema.safeParse(profile).success).toBe(true);
    expect(profile.privacy).toBe("public");
    expect(profile.trophySummary?.level).toBe(339);
    expect(profile.trophySummary?.earnedTrophies.platinum).toBe(67);
    expect(profile.trophySummary?.totalPoints).toBe(95715);
  });

  it("handles private profile cleanly and blocks titles lookup", async () => {
    const privateProfile = await provider.getProfile("priv_player_01");
    expect(privateProfile.privacy).toBe("private");
    expect(privateProfile.trophySummary).toBeNull();
    await expect(provider.getTitles(privateProfile.accountId)).rejects.toBeInstanceOf(
      PsnProfilePrivateError,
    );
  });

  it("throws PsnProfileNotFoundError for unknown profile", async () => {
    await expect(provider.getProfile("not_found_user")).rejects.toBeInstanceOf(
      PsnProfileNotFoundError,
    );
  });

  it("parses real titles fixture across PS5, PS4 and PS3 platforms", async () => {
    const page = await provider.getTitles("anon-player_public_01", { limit: 5, offset: 0 });
    expect(page.totalItemCount).toBe(90);
    expect(page.titles).toHaveLength(5);
    for (const game of page.titles) {
      expect(GameSchema.safeParse(game).success).toBe(true);
    }
    expect(page.titles.some((g) => g.platforms.includes("PS5"))).toBe(true);
    expect(page.titles.some((g) => g.platforms.includes("PS4"))).toBe(true);
    expect(page.titles.some((g) => g.platforms.includes("PS3"))).toBe(true);
    expect(page.titles.some((g) => g.hasPlatinum)).toBe(true);
  });

  it("merges trophy definitions and user earned state with 5-tier rarity normalization", async () => {
    const page = await provider.getTrophiesForTitle("anon-player_public_01", "NPWR21085_00", {
      limit: 15,
      offset: 0,
    });
    expect(page.totalItemCount).toBe(55);
    expect(page.trophies).toHaveLength(15);

    const observedTiers = new Set<string>();
    for (const trophy of page.trophies) {
      expect(TrophySchema.safeParse(trophy).success).toBe(true);
      expect(Object.values(RARITY_TIER_LABELS)).toContain(trophy.rarity.label);
      observedTiers.add(trophy.rarity.tier);
    }
    // Fixture real contém troféus ultraRare (0.1%), veryRare (10.1%), rare (26.8%), uncommon (56.5%) e common (96.1%)
    expect(observedTiers.has("ultraRare")).toBe(true);
    expect(observedTiers.has("veryRare")).toBe(true);
    expect(observedTiers.has("rare")).toBe(true);
    expect(observedTiers.has("uncommon")).toBe(true);
    expect(observedTiers.has("common")).toBe(true);

    const progressedTrophy = page.trophies.find((t) => t.trophyId === 13);
    expect(progressedTrophy?.progressTargetValue).toBe("100");
    expect(progressedTrophy?.currentProgress).toBe("53");
    expect(progressedTrophy?.progressRate).toBe(53);
  });
});

describe("normalizePlatforms and error classification", () => {
  it("maps comma-separated legacy platforms", () => {
    expect(normalizePlatforms("PS4,PSVITA")).toEqual(["PS4", "PSVITA"]);
    expect(normalizePlatforms(undefined)).toEqual(["UNKNOWN"]);
  });

  it("classifies WAF HTML and 429 errors", () => {
    const wafErr = classifyPsnHttpError(new SyntaxError("Unexpected token '<', \"<html>..."));
    expect(wafErr).toBeInstanceOf(PsnUpstreamBlockedError);

    const rateErr = classifyPsnHttpError(new Error("HTTP 429 Too Many Requests retry-after: 30"));
    expect(rateErr).toBeInstanceOf(PsnRateLimitError);
    expect((rateErr as PsnRateLimitError).retryAfterSeconds).toBe(30);
  });

  it("schedules sequential tasks inside ConservativeRateLimiter", async () => {
    const limiter = new ConservativeRateLimiter({ minIntervalMs: 10, maxRequestsPerWindow: 10 });
    const results = await Promise.all([
      limiter.schedule(async () => 1),
      limiter.schedule(async () => 2),
    ]);
    expect(results).toEqual([1, 2]);
  });

  it("strips accountId in toPublicProfile (SEC-20)", async () => {
    const mock = new MockPsnProvider();
    const resolved = await mock.getProfile("player_public_01");
    expect(resolved.accountId).toBeTruthy();
    const pub = toPublicProfile(resolved);
    expect("accountId" in pub).toBe(false);
  });

  it("bounds ConservativeRateLimiter queue size and rejects overflow (SEC-06)", async () => {
    const limiter = new ConservativeRateLimiter({
      minIntervalMs: 50,
      maxRequestsPerWindow: 10,
      maxQueueSize: 1,
    });
    const slowFirst = limiter.schedule(() => new Promise((r) => setTimeout(() => r(1), 60)));
    await expect(limiter.schedule(async () => 2)).rejects.toBeInstanceOf(PsnRateLimitError);
    await expect(slowFirst).resolves.toBe(1);
  });

  it("sanitizes upstream error cause and reports uninitialized auth as failed (SEC-03/SEC-19)", () => {
    const rawErr = new Error("Bearer secret_token_123 HTTP 429");
    const wrapped = new PsnRateLimitError(10, rawErr);
    expect(wrapped.cause).toBeUndefined();
    expect(wrapped.causeSummary).toBe("Error(HTTP_429)");

    const liveProvider = new PsnApiProvider({ npsso: "a".repeat(64) });
    expect(liveProvider.getAuthHealth().status).toBe("failed");
  });

  it("encrypts and decrypts AuthSession with AES-256-GCM (SEC-02)", () => {
    const secret = "test-session-secret-with-32-chars!";
    const sample = {
      accessToken: "acc-123",
      refreshToken: "ref-456",
      accessExpiresAtMs: 1_900_000_000_000,
      refreshExpiresAtMs: 1_900_500_000_000,
    };
    const encrypted = encryptAuthSession(sample, secret);
    expect(encrypted).not.toContain("acc-123");
    expect(decryptAuthSession(encrypted, secret)).toEqual(sample);
    expect(decryptAuthSession(`${encrypted}tampered`, secret)).toBeNull();
  });

  it("prevents Head-of-Line Blocking during 429 retry and respects AbortSignal (RT-02)", async () => {
    const limiter = new ConservativeRateLimiter({ minIntervalMs: 5, maxRequestsPerWindow: 20 });
    let retryAttempts = 0;

    // Requisição A dorme no Retry-After fora de limiter.schedule(); B deve concluir sem esperar A
    const taskA = withRateLimitRetry(
      () =>
        limiter.schedule(async () => {
          retryAttempts += 1;
          if (retryAttempts === 1) {
            throw new PsnRateLimitError(1);
          }
          return "A-ok";
        }),
      { maxRetries: 1, baseDelayMs: 50 },
    );

    const startB = Date.now();
    const taskB = limiter.schedule(async () => "B-fast");
    const resB = await taskB;
    const elapsedB = Date.now() - startB;
    expect(resB).toBe("B-fast");
    expect(elapsedB).toBeLessThan(300);
    await expect(taskA).resolves.toBe("A-ok");

    // AbortSignal de withTimeout cancela backoff sleep imediatamente e não retenta PsnBudgetExceededError
    const startAbort = Date.now();
    await expect(
      withTimeout(
        (signal) =>
          withRateLimitRetry(
            async () => {
              throw new PsnRateLimitError(10);
            },
            { maxRetries: 2, signal },
          ),
        60,
      ),
    ).rejects.toThrow(/excedeu o limite|cancelada/i);
    expect(Date.now() - startAbort).toBeLessThan(500);

    let budgetCalls = 0;
    await expect(
      withRateLimitRetry(async () => {
        budgetCalls += 1;
        throw new PsnBudgetExceededError();
      }),
    ).rejects.toBeInstanceOf(PsnBudgetExceededError);
    expect(budgetCalls).toBe(1);
  });

  it("extracts Retry-After from structured Axios/fetch 429 errors (RT-04)", () => {
    const structured429 = {
      message: "Request failed",
      response: {
        status: 429,
        headers: { "retry-after": "17" },
      },
    };
    const parsed = classifyPsnHttpError(structured429);
    expect(parsed).toBeInstanceOf(PsnRateLimitError);
    expect((parsed as PsnRateLimitError).retryAfterSeconds).toBe(17);
  });

  it("preserves transient errors in refreshOrAuthenticate without setting lastAuthFailed (RT-04 hotfix)", async () => {
    const unavailable = new PsnAdapterError("PSN_UNAVAILABLE", "Gateway timeout", {
      httpStatus: 504,
    });
    expect(extractHttpStatus(unavailable)).toBe(504);

    let warned = false;
    const liveProvider = new PsnApiProvider({
      npsso: "a".repeat(64),
      onBeforeUpstreamCall: () => {
        throw new PsnBudgetExceededError();
      },
      onAuthWarning: () => {
        warned = true;
      },
    });

    await expect(liveProvider.getProfile("player_public_01")).rejects.toBeInstanceOf(
      PsnBudgetExceededError,
    );
    expect(warned).toBe(false);
    expect(liveProvider.getAuthHealth().reason).toBe("Sessão PSN ainda não inicializada");
  });
});
