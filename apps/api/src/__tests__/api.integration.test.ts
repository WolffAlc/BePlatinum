import { describe, expect, it, vi } from "vitest";
import {
  MockPsnProvider,
  PsnAuthExpiredError,
  PsnProfileNotFoundError,
  PsnProfilePrivateError,
  PsnRateLimitError,
  type PsnAuthHealth,
  type PsnProvider,
} from "@beplatinum/psn-adapter";
import {
  GetFlagsResponseSchema,
  GetProfileResponseSchema,
  GetTitleTrophiesResponseSchema,
  GetTitlesResponseSchema,
  HealthResponseSchema,
} from "@beplatinum/shared";
import { isSafeWebhookUrl, parseEnv } from "../core/env";
import { serializeRedactedRequest } from "../core/logger";
import { FeatureFlagsService, InMemoryFlagsRepository } from "../flags/flags-service";
import { buildApp } from "../app";
import { InMemoryCacheStore, InMemorySnapshotRepository } from "../infra/cache";
import { buildRedisClientOptions } from "../infra/redis";
import { NpssoRotationMonitor } from "../jobs/npsso-monitor";
import { CachedPsnService } from "../modules/psn/psn-service";

describe("API /v1 integration tests (MockPsnProvider)", () => {
  it("GET /v1/health and GET /v1/flags return valid schemas without leaking tokens", async () => {
    const app = await buildApp({ psnProvider: new MockPsnProvider() });

    const healthRes = await app.inject({ method: "GET", url: "/v1/health" });
    expect(healthRes.statusCode).toBe(200);
    const healthJson = healthRes.json();
    expect(HealthResponseSchema.safeParse(healthJson).success).toBe(true);
    expect(healthJson.psnAuth.status).toBe("mock");

    const flagsRes = await app.inject({ method: "GET", url: "/v1/flags" });
    expect(flagsRes.statusCode).toBe(200);
    const flagsJson = flagsRes.json();
    expect(GetFlagsResponseSchema.safeParse(flagsJson).success).toBe(true);
    expect(flagsJson.data.flags.psnNpssoLoginEnabled).toBe(false);

    await app.close();
  });

  it("GET /v1/profiles/:psnId, /titles and /trophies work end-to-end with cache", async () => {
    const app = await buildApp({ psnProvider: new MockPsnProvider() });

    const profileRes = await app.inject({ method: "GET", url: "/v1/profiles/player_public_01" });
    expect(profileRes.statusCode).toBe(200);
    expect(GetProfileResponseSchema.safeParse(profileRes.json()).success).toBe(true);
    expect(profileRes.json().meta.stale).toBe(false);

    const titlesRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/titles?limit=5&offset=0",
    });
    expect(titlesRes.statusCode).toBe(200);
    const titlesParsed = GetTitlesResponseSchema.safeParse(titlesRes.json());
    expect(titlesParsed.success).toBe(true);
    expect(titlesRes.json().data.titles).toHaveLength(5);

    const trophiesRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/titles/NPWR21085_00/trophies?serviceName=trophy2&limit=15&offset=0",
    });
    expect(trophiesRes.statusCode).toBe(200);
    expect(GetTitleTrophiesResponseSchema.safeParse(trophiesRes.json()).success).toBe(true);
    expect(trophiesRes.json().data.trophies).toHaveLength(15);

    await app.close();
  });

  it("returns standardized 400, 403 and 404 errors in Portuguese", async () => {
    const app = await buildApp({ psnProvider: new MockPsnProvider() });

    const invalidRes = await app.inject({ method: "GET", url: "/v1/profiles/ab" });
    expect(invalidRes.statusCode).toBe(400);
    expect(invalidRes.json().error.code).toBe("VALIDATION_ERROR");

    const notFoundRes = await app.inject({ method: "GET", url: "/v1/profiles/not_found_user" });
    expect(notFoundRes.statusCode).toBe(404);
    expect(notFoundRes.json().error.code).toBe("PSN_PROFILE_NOT_FOUND");

    const privateTitlesRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/priv_player_01/titles",
    });
    expect(privateTitlesRes.statusCode).toBe(403);
    expect(privateTitlesRes.json().error.code).toBe("PSN_PROFILE_PRIVATE");

    await app.close();
  });

  it("serves snapshot with stale=true when Redis expires and PSN fails/token expires", async () => {
    const mock = new MockPsnProvider();
    const snapshots = new InMemorySnapshotRepository();
    const cache = new InMemoryCacheStore();

    let shouldFail = false;
    const flakyProvider: PsnProvider = {
      providerName: "flaky-test",
      getAuthHealth: (): PsnAuthHealth => ({
        status: shouldFail ? "failed" : "ok",
        expiresAt: null,
        hoursRemaining: shouldFail ? 0 : 120,
      }),
      getProfile: async (id) => {
        if (shouldFail) throw new PsnAuthExpiredError();
        return mock.getProfile(id);
      },
      getTitles: async (acc, opts) => {
        if (shouldFail) throw new PsnRateLimitError(30);
        return mock.getTitles(acc, opts);
      },
      getTrophiesForTitle: async (acc, titleId, opts) =>
        mock.getTrophiesForTitle(acc, titleId, opts),
    };

    const app = await buildApp({
      psnProvider: flakyProvider,
      cacheStore: new InMemoryCacheStore(),
      snapshotRepo: snapshots,
    });

    // 1. Popula snapshot inicial
    const first = await app.inject({ method: "GET", url: "/v1/profiles/player_public_01" });
    expect(first.statusCode).toBe(200);
    expect(first.json().meta.stale).toBe(false);

    // 2. Cria nova instância com cache Redis vazio (simulando TTL expirado) e provider falhando
    shouldFail = true;
    const appAfterExpiry = await buildApp({
      psnProvider: flakyProvider,
      cacheStore: cache,
      snapshotRepo: snapshots,
    });

    const staleRes = await appAfterExpiry.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01",
    });
    expect(staleRes.statusCode).toBe(200);
    expect(staleRes.json().meta.stale).toBe(true);
    expect(staleRes.json().meta.source).toBe("stale-cache");

    const healthAfterFailure = await appAfterExpiry.inject({ method: "GET", url: "/v1/health" });
    expect(healthAfterFailure.json().status).toBe("degraded");
    expect(healthAfterFailure.json().psnAuth.status).toBe("failed");

    await app.close();
    await appAfterExpiry.close();
  });

  it("redacts sensitive metadata from public /v1/health unless x-health-token matches (SEC-05 / RT-11)", async () => {
    const validToken = "super-secret-health-token-123456";
    const env = parseEnv({
      NODE_ENV: "test",
      INTERNAL_HEALTH_TOKEN: validToken,
    });
    const app = await buildApp({ env, psnProvider: new MockPsnProvider() });

    const pubRes = await app.inject({ method: "GET", url: "/v1/health" });
    expect(pubRes.statusCode).toBe(200);
    expect(pubRes.headers["cache-control"]).toBe("no-store");
    const pubJson = pubRes.json();
    expect(pubJson.version).toBeUndefined();
    expect(pubJson.dependencies).toBeUndefined();
    expect(pubJson.psnAuth.provider).toBeUndefined();
    expect(pubJson.psnAuth.expiresAt).toBeUndefined();

    const shortWrongRes = await app.inject({
      method: "GET",
      url: "/v1/health",
      headers: { "x-health-token": "short" },
    });
    expect(shortWrongRes.statusCode).toBe(200);
    expect(shortWrongRes.json().dependencies).toBeUndefined();

    const authRes = await app.inject({
      method: "GET",
      url: "/v1/health",
      headers: { "x-health-token": validToken },
    });
    expect(authRes.statusCode).toBe(200);
    const authJson = authRes.json();
    expect(authJson.version).toBeDefined();
    expect(authJson.dependencies.database).toBe("ok");
    expect(authJson.psnAuth.provider).toBe("mock-psn-fixtures");

    expect(() =>
      parseEnv({ NODE_ENV: "test", INTERNAL_HEALTH_TOKEN: "too-short" }),
    ).toThrow();

    await app.close();
  });

  it("omits accountId and returns 200 privacy=private on profile vs 403 on titles/trophies (SEC-20)", async () => {
    const app = await buildApp({ psnProvider: new MockPsnProvider() });

    const pubProfileRes = await app.inject({ method: "GET", url: "/v1/profiles/player_public_01" });
    expect(pubProfileRes.statusCode).toBe(200);
    expect("accountId" in pubProfileRes.json().data).toBe(false);

    const privProfileRes = await app.inject({ method: "GET", url: "/v1/profiles/priv_player_01" });
    expect(privProfileRes.statusCode).toBe(200);
    expect(privProfileRes.json().data.privacy).toBe("private");
    expect(privProfileRes.json().data.trophySummary).toBeNull();
    expect("accountId" in privProfileRes.json().data).toBe(false);

    const privTitlesRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/priv_player_01/titles",
    });
    expect(privTitlesRes.statusCode).toBe(403);

    const privTrophiesRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/priv_player_01/titles/NPWR21085_00/trophies",
    });
    expect(privTrophiesRes.statusCode).toBe(403);

    await app.close();
  });

  it("enforces negative caching and singleflight coalescing on upstream PSN calls (SEC-01)", async () => {
    const mock = new MockPsnProvider();
    let getProfileCalls = 0;
    const spiedProvider: PsnProvider = {
      providerName: "spied-psn",
      getAuthHealth: () => ({ status: "ok", expiresAt: null, hoursRemaining: 100 }),
      getProfile: async (psnId) => {
        getProfileCalls += 1;
        await new Promise((r) => setTimeout(r, 25));
        return mock.getProfile(psnId);
      },
      getTitles: (acc, opts) => mock.getTitles(acc, opts),
      getTrophiesForTitle: (acc, id, opts) => mock.getTrophiesForTitle(acc, id, opts),
    };

    const app = await buildApp({ psnProvider: spiedProvider });

    // Singleflight: 4 chamadas simultâneas para o mesmo cache miss disparam apenas 1 ida à PSN
    const concurrent = await Promise.all([
      app.inject({ method: "GET", url: "/v1/profiles/player_public_01" }),
      app.inject({ method: "GET", url: "/v1/profiles/player_public_01" }),
      app.inject({ method: "GET", url: "/v1/profiles/player_public_01" }),
      app.inject({ method: "GET", url: "/v1/profiles/player_public_01" }),
    ]);
    expect(concurrent.every((r) => r.statusCode === 200)).toBe(true);
    expect(getProfileCalls).toBe(1);

    // Negative cache: duas consultas a perfil 404 disparam apenas 1 ida à PSN
    const notFound1 = await app.inject({ method: "GET", url: "/v1/profiles/not_found_user" });
    const notFound2 = await app.inject({ method: "GET", url: "/v1/profiles/not_found_user" });
    expect(notFound1.statusCode).toBe(404);
    expect(notFound2.statusCode).toBe(404);
    expect(getProfileCalls).toBe(2);

    await app.close();
  });

  it("enforces per-IP miss quota and global PSN budget circuit breaker with stale fallback (SEC-01)", async () => {
    const mock = new MockPsnProvider();
    const snapshots = new InMemorySnapshotRepository();

    // App 1 popula snapshot de player_public_01
    const warmupApp = await buildApp({ psnProvider: mock, snapshotRepo: snapshots });
    expect(
      (await warmupApp.inject({ method: "GET", url: "/v1/profiles/player_public_01" })).statusCode,
    ).toBe(200);
    await warmupApp.close();

    // App 2 tem orçamento global=1/min e cache vazio: 1ª chamada consome orçamento, 2ª aciona circuit breaker
    let upstreamCalls = 0;
    const countingProvider: PsnProvider = {
      providerName: "counting-psn",
      getAuthHealth: () => ({ status: "ok", expiresAt: null, hoursRemaining: 100 }),
      getProfile: async (psnId) => {
        upstreamCalls += 1;
        return mock.getProfile(psnId);
      },
      getTitles: (acc, opts) => mock.getTitles(acc, opts),
      getTrophiesForTitle: (acc, id, opts) => mock.getTrophiesForTitle(acc, id, opts),
    };

    const appBreaker = await buildApp({
      psnProvider: countingProvider,
      snapshotRepo: snapshots,
      globalBudgetPerMinute: 1,
      missQuotaMax: 10,
    });

    const firstMiss = await appBreaker.inject({ method: "GET", url: "/v1/profiles/priv_player_01" });
    expect(firstMiss.statusCode).toBe(200);
    expect(upstreamCalls).toBe(1);

    // Próximo miss tem snapshot de player_public_01 -> serve stale=true sem chamar upstream!
    const circuitStale = await appBreaker.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01",
    });
    expect(circuitStale.statusCode).toBe(200);
    expect(circuitStale.json().meta.stale).toBe(true);
    expect(circuitStale.json().meta.source).toBe("stale-cache");
    expect(upstreamCalls).toBe(1);

    // Novo ID sem snapshot quando circuit breaker aberto -> 429
    const circuitBlocked = await appBreaker.inject({
      method: "GET",
      url: "/v1/profiles/AnotherUser_99",
    });
    expect(circuitBlocked.statusCode).toBe(429);
    await appBreaker.close();

    // App 3 testa cota de cache miss por IP (missQuotaMax = 1)
    const appMissQuota = await buildApp({
      psnProvider: mock,
      missQuotaMax: 1,
      missQuotaWindowMs: 60_000,
    });
    expect(
      (await appMissQuota.inject({ method: "GET", url: "/v1/profiles/player_public_01" })).statusCode,
    ).toBe(200);
    const quotaExceeded = await appMissQuota.inject({
      method: "GET",
      url: "/v1/profiles/priv_player_01",
    });
    expect(quotaExceeded.statusCode).toBe(429);
    await appMissQuota.close();
  });

  it("blocks opted-out PSN IDs, purges snapshots and cleans expired snapshots (SEC-13/SEC-14)", async () => {
    const snapshots = new InMemorySnapshotRepository();
    const app = await buildApp({ psnProvider: new MockPsnProvider(), snapshotRepo: snapshots });

    expect(
      (await app.inject({ method: "GET", url: "/v1/profiles/player_public_01" })).statusCode,
    ).toBe(200);
    await snapshots.optOut("player_public_01", "lgpd_request");
    expect(await snapshots.getProfileSnapshot("player_public_01")).toBeNull();

    const optedOutRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01",
    });
    expect(optedOutRes.statusCode).toBe(403);
    expect(optedOutRes.json().error.code).toBe("PSN_PROFILE_PRIVATE");

    await snapshots.saveProfileSnapshot("expired_user", "acc-exp", { psnId: "expired_user" }, -10);
    const removed = await snapshots.deleteExpiredSnapshots();
    expect(removed).toBeGreaterThanOrEqual(1);

    await app.close();
  });

  it("requires ENABLE_SWAGGER=true to expose /docs outside production (SEC-21)", async () => {
    const appDisabled = await buildApp({ psnProvider: new MockPsnProvider() });
    const closedRes = await appDisabled.inject({ method: "GET", url: "/docs/json" });
    expect(closedRes.statusCode).toBe(404);
    await appDisabled.close();

    const appEnabled = await buildApp({
      env: parseEnv({ NODE_ENV: "test", ENABLE_SWAGGER: "true" }),
      psnProvider: new MockPsnProvider(),
    });
    const docsRes = await appEnabled.inject({ method: "GET", url: "/docs/json" });
    expect(docsRes.statusCode).toBe(200);
    expect(docsRes.json().openapi).toBeDefined();
    await appEnabled.close();
  });
});

describe("NpssoRotationMonitor & Env hardening", () => {
  it("dispatches webhook alert when refresh token has < 48h remaining and retries after failure (SEC-16)", async () => {
    let shouldRejectWebhook = true;
    const sender = vi.fn().mockImplementation(async () => {
      if (shouldRejectWebhook) throw new Error("Webhook HTTP 500");
    });
    const provider: PsnProvider = {
      providerName: "test-psn",
      getAuthHealth: () => ({
        status: "expiring",
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        hoursRemaining: 24,
      }),
      getProfile: async () => {
        throw new Error("unused");
      },
      getTitles: async () => {
        throw new Error("unused");
      },
      getTrophiesForTitle: async () => {
        throw new Error("unused");
      },
    };

    const monitor = new NpssoRotationMonitor({
      provider,
      webhookUrl: "https://discord.invalid/api/webhooks/test",
      sender,
    });

    await expect(monitor.checkNow()).rejects.toThrow("Webhook HTTP 500");

    // Como o envio anterior falhou, cooldown NÃO pode ter sido ativado
    shouldRejectWebhook = false;
    const firstSuccess = await monitor.checkNow();
    expect(firstSuccess.alerted).toBe(true);
    expect(sender).toHaveBeenCalledTimes(2);

    // Próxima chamada imediata respeita cooldown de deduplicação
    const second = await monitor.checkNow();
    expect(second.alerted).toBe(false);
    expect(sender).toHaveBeenCalledTimes(2);
  });

  it("rejects unsafe ALERT_WEBHOOK_URL (SSRF including ::ffff:) and weak production env (SEC-16/RT-08)", () => {
    expect(() =>
      parseEnv({ NODE_ENV: "development", ALERT_WEBHOOK_URL: "http://127.0.0.1:8080/hook" }),
    ).toThrow();
    expect(() =>
      parseEnv({ NODE_ENV: "development", ALERT_WEBHOOK_URL: "https://169.254.169.254/latest" }),
    ).toThrow();
    expect(isSafeWebhookUrl("https://[::ffff:127.0.0.1]/hook")).toBe(false);
    expect(isSafeWebhookUrl("https://[::ffff:169.254.169.254]/latest")).toBe(false);
    expect(() =>
      parseEnv({ NODE_ENV: "production", PSN_PROVIDER: "mock" }),
    ).toThrow();
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        PSN_PROVIDER: "psn-api",
        PSN_NPSSO: "a".repeat(64),
        PSN_SESSION_SECRET: "secret-1234567890",
        DATABASE_URL: "postgresql://u:p@db.internal:5432/app",
        REDIS_URL: "redis://:strong@redis.internal:6379",
        CORS_ORIGINS: "http://app.beplatinum.app",
      }),
    ).toThrow();
  });
});

describe("Red Team Remediation Verification (RT-01..RT-12)", () => {
  it("RT-01: rejects titleId/trophyGroupId case bypass with 400 and counts every real upstream call against global budget", async () => {
    const mock = new MockPsnProvider();
    let trophyCalls = 0;
    let hookFn: (() => Promise<void> | void) | undefined;

    const multiCallProvider: PsnProvider = {
      providerName: "multi-call-psn",
      setBeforeUpstreamCallHook: (hook) => {
        hookFn = hook;
      },
      getAuthHealth: () => ({ status: "ok", expiresAt: null, hoursRemaining: 100 }),
      getProfile: async (psnId) => {
        // Simula 3 chamadas upstream reais (search + accountProfile + summary)
        await hookFn?.();
        await hookFn?.();
        await hookFn?.();
        return mock.getProfile(psnId);
      },
      getTitles: async (acc, opts) => {
        await hookFn?.();
        return mock.getTitles(acc, opts);
      },
      getTrophiesForTitle: async (acc, id, opts) => {
        trophyCalls += 1;
        // Simula 2 chamadas paralelas (defs + earned)
        await hookFn?.();
        await hookFn?.();
        return mock.getTrophiesForTitle(acc, id, opts);
      },
    };

    const app = await buildApp({
      psnProvider: multiCallProvider,
      globalBudgetPerMinute: 4,
      missQuotaMax: 20,
    });

    // Variação de caixa em titleId ou trophyGroupId retorna 400 com 0 chamadas upstream (trophyCallsOnCaseDiff)
    const lowerTitle = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/titles/npwr21085_00/trophies",
    });
    const upperGroup = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/titles/NPWR21085_00/trophies?trophyGroupId=ALL",
    });
    expect(lowerTitle.statusCode).toBe(400);
    expect(upperGroup.statusCode).toBe(400);
    expect(trophyCalls).toBe(0);

    // 1ª busca de perfil gasta 3 dos 4 slots do orçamento global
    const profileRes = await app.inject({ method: "GET", url: "/v1/profiles/player_public_01" });
    expect(profileRes.statusCode).toBe(200);

    // /trophies precisa de 2 chamadas -> excede os 4 slots na 2ª tentativa -> retorna 429 sem snapshot!
    const trophiesBlocked = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/titles/NPWR21085_00/trophies",
    });
    expect(trophiesBlocked.statusCode).toBe(429);

    await app.close();
  });

  it("RT-01/RT-04: caches negative 404/403 in /trophies and prevents 403 from leaking stale snapshots", async () => {
    const mock = new MockPsnProvider();
    let titleCalls = 0;
    let mode: "ok" | "not_found" | "private" = "ok";

    const mutableProvider: PsnProvider = {
      providerName: "mutable-psn",
      getAuthHealth: () => ({ status: "ok", expiresAt: null, hoursRemaining: 100 }),
      getProfile: (id) => mock.getProfile(id),
      getTitles: (acc, opts) => mock.getTitles(acc, opts),
      getTrophiesForTitle: async (acc, id, opts) => {
        titleCalls += 1;
        if (mode === "not_found") throw new PsnProfileNotFoundError(id);
        if (mode === "private") throw new PsnProfilePrivateError(acc);
        return mock.getTrophiesForTitle(acc, id, opts);
      },
    };

    const cache = new InMemoryCacheStore();
    const snapshots = new InMemorySnapshotRepository();
    const app = await buildApp({ psnProvider: mutableProvider, cacheStore: cache, snapshotRepo: snapshots });

    // Popula perfil e snapshot de troféus de NPWR21085_00
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/v1/profiles/player_public_01/titles/NPWR21085_00/trophies",
        })
      ).statusCode,
    ).toBe(200);
    expect(titleCalls).toBe(1);

    // 404 repetido para título inexistente dispara apenas 1 chamada upstream (negative cache em /trophies)
    mode = "not_found";
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/v1/profiles/player_public_01/titles/NPWR99999_00/trophies",
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/v1/profiles/player_public_01/titles/NPWR99999_00/trophies",
        })
      ).statusCode,
    ).toBe(404);
    expect(titleCalls).toBe(2);

    // RT-04: quando jogo passa a retornar 403 e cache expira, NUNCA serve snapshot stale antigo
    await cache.deleteByPrefix("beplatinum:v1:trophies:");
    mode = "private";
    const blockedRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/titles/NPWR21085_00/trophies",
    });
    expect(blockedRes.statusCode).toBe(403);
    expect(blockedRes.json().error.code).toBe("PSN_PROFILE_PRIVATE");

    await app.close();
  });

  it("RT-03: rejects TRUST_PROXY=true and blocks X-Forwarded-For spoofing when TRUST_PROXY=false", async () => {
    expect(() => parseEnv({ NODE_ENV: "development", TRUST_PROXY: "true" })).toThrow();
    expect(parseEnv({ NODE_ENV: "development" }).TRUST_PROXY).toBe(false);
    expect(parseEnv({ NODE_ENV: "development", TRUST_PROXY: "1" }).TRUST_PROXY).toBe(1);
    expect(parseEnv({ NODE_ENV: "development", TRUST_PROXY: "127.0.0.1,10.0.0.0/8" }).TRUST_PROXY).toEqual([
      "127.0.0.1",
      "10.0.0.0/8",
    ]);

    const app = await buildApp({
      env: parseEnv({ NODE_ENV: "test", TRUST_PROXY: "false" }),
      psnProvider: new MockPsnProvider(),
      missQuotaMax: 2,
      missQuotaWindowMs: 60_000,
    });

    const r1 = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01",
      headers: { "x-forwarded-for": "1.1.1.1" },
    });
    const r2 = await app.inject({
      method: "GET",
      url: "/v1/profiles/priv_player_01",
      headers: { "x-forwarded-for": "1.1.1.2" },
    });
    const r3 = await app.inject({
      method: "GET",
      url: "/v1/profiles/not_found_user",
      headers: { "x-forwarded-for": "1.1.1.3" },
    });

    expect(r1.statusCode).toBe(200);
    expect(r2.statusCode).toBe(200);
    expect(r3.statusCode).toBe(429);

    await app.close();
  });

  it("RT-05: optOut purges hot Redis/cache + orphaned TitleTrophiesSnapshot + blocks renamed Online ID", async () => {
    const cache = new InMemoryCacheStore();
    const snapshots = new InMemorySnapshotRepository();
    const service = new CachedPsnService(new MockPsnProvider(), cache, snapshots);

    await service.getProfile("player_public_01", "10.0.0.1");
    await service.getTitles("player_public_01", { limit: 5, offset: 0 }, "10.0.0.1");
    await service.getTrophiesForTitle(
      "player_public_01",
      "NPWR21085_00",
      { serviceName: "trophy2", trophyGroupId: "all", limit: 15, offset: 0 },
      "10.0.0.1",
    );

    expect(await cache.get("beplatinum:v1:profile:v2:player_public_01")).not.toBeNull();
    expect(await cache.get("beplatinum:v1:titles:anon-player_public_01:0:5")).not.toBeNull();
    expect(
      await cache.get("beplatinum:v1:trophies:anon-player_public_01:NPWR21085_00:trophy2:all:0:15"),
    ).not.toBeNull();
    await service.optOut("player_public_01", "lgpd_request");

    expect(await cache.get("beplatinum:v1:profile:v2:player_public_01")).toBeNull();
    expect(await cache.get("beplatinum:v1:titles:anon-player_public_01:0:5")).toBeNull();
    expect(
      await cache.get("beplatinum:v1:trophies:anon-player_public_01:NPWR21085_00:trophy2:all:0:15"),
    ).toBeNull();
    expect(await snapshots.getProfileSnapshot("player_public_01")).toBeNull();

    // accountId bloqueado mesmo se PSN ID mudar no futuro
    expect(await snapshots.isOptedOut("RenamedOnlineId_02", "anon-player_public_01")).toBe(true);

    // Simula TitleTrophiesSnapshot órfão após expiração do ProfileSnapshot
    await snapshots.saveProfileSnapshot("ghost_user", "acc-ghost", { psnId: "ghost_user" }, -1);
    await snapshots.saveTitleTrophiesSnapshot(
      "acc-ghost",
      "NPWR21085_00",
      "trophy2",
      "all",
      0,
      50,
      { communicationId: "NPWR21085_00", trophies: [] },
      30 * 24 * 60 * 60,
    );
    const cleaned = await snapshots.deleteExpiredSnapshots();
    expect(cleaned).toBeGreaterThanOrEqual(2);
    expect(
      await snapshots.getTitleTrophiesSnapshot("acc-ghost", "NPWR21085_00", "trophy2", "all", 0, 50),
    ).toBeNull();
  });

  it("RT-07 / RT-12: masks IP & psnId in logger, bounds InMemoryCacheStore counters, and recovers corrupt flags cache", async () => {
    const serialized = serializeRedactedRequest({
      method: "GET",
      url: "/v1/profiles/SecretPlayer_99/titles",
      ip: "203.0.113.42",
      socket: { remotePort: 54321 },
    } as never);
    const dump = JSON.stringify(serialized);
    expect(dump).not.toContain("SecretPlayer_99");
    expect(dump).not.toContain("203.0.113.42");
    expect(serialized.url).toContain("[psn:");

    const boundedCache = new InMemoryCacheStore(5);
    for (let i = 0; i < 20; i++) {
      await boundedCache.incrementWithTtl(`ip:${i}`, 60_000);
    }
    expect(boundedCache.getCounterCountForTest()).toBeLessThanOrEqual(5);

    await boundedCache.set("beplatinum:v1:flags", { invalidKey: "not-boolean" }, 60);
    const flagsService = new FeatureFlagsService(new InMemoryFlagsRepository(), boundedCache);
    const flags = await flagsService.getFlags();
    expect(flags.psnNpssoLoginEnabled).toBe(false);
    expect(flags.psnPublicLookupEnabled).toBe(true);
  });

  it("2.1: configures TLS options for rediss:// (Upstash) and validates REDIS_URL/DATABASE_URL schemes", () => {
    const tlsOpts = buildRedisClientOptions({
      url: "rediss://default:secret@example-redis.upstash.io:6379",
    });
    expect(tlsOpts.tls).toEqual({
      servername: "example-redis.upstash.io",
      rejectUnauthorized: true,
    });

    const plainOpts = buildRedisClientOptions({ url: "redis://localhost:6379" });
    expect(plainOpts.tls).toBeUndefined();

    expect(() => buildRedisClientOptions({ url: "https://invalid-scheme" })).toThrow();
    expect(() => parseEnv({ NODE_ENV: "development", REDIS_URL: "http://localhost:6379" })).toThrow();
    expect(() =>
      parseEnv({ NODE_ENV: "development", DATABASE_URL: "mysql://user:pass@localhost:3306/db" }),
    ).toThrow();
    expect(
      parseEnv({
        NODE_ENV: "development",
        REDIS_URL: "rediss://default:secret@example.upstash.io:6379",
        DATABASE_URL: "postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=require",
      }).REDIS_URL,
    ).toContain("rediss://");
  });

  it("2.3: serves deterministic stale_player_01 snapshot for Maestro E2E stale banner check", async () => {
    const app = await buildApp({ psnProvider: new MockPsnProvider() });
    const res = await app.inject({ method: "GET", url: "/v1/profiles/stale_player_01" });
    expect(res.statusCode).toBe(200);
    expect(res.json().meta.stale).toBe(true);
    expect(res.json().meta.source).toBe("stale-cache");

    const titlesRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/stale_player_01/titles?limit=25&offset=0",
    });
    expect(titlesRes.statusCode).toBe(200);
    expect(titlesRes.json().meta.stale).toBe(true);
    await app.close();
  });

  it("2.1: reports meta.source='mock' on miss and meta.source='cache' on subsequent cache hit", async () => {
    const app = await buildApp({ psnProvider: new MockPsnProvider() });
    const first = await app.inject({ method: "GET", url: "/v1/profiles/player_public_01" });
    expect(first.statusCode).toBe(200);
    expect(first.json().meta.source).toBe("mock");

    const second = await app.inject({ method: "GET", url: "/v1/profiles/player_public_01" });
    expect(second.statusCode).toBe(200);
    expect(second.json().meta.source).toBe("cache");
    await app.close();
  });

  it("2.4: /stats computes profile stats strictly from cache/snapshots with zero PSN calls", async () => {
    const base = new MockPsnProvider();
    let providerCalls = 0;
    const counted: PsnProvider = {
      providerName: base.providerName,
      getAuthHealth: () => base.getAuthHealth(),
      getProfile: async (psnId) => {
        providerCalls += 1;
        return base.getProfile(psnId);
      },
      getTitles: async (acc, opts) => {
        providerCalls += 1;
        return base.getTitles(acc, opts);
      },
      getTrophiesForTitle: async (acc, titleId, opts) => {
        providerCalls += 1;
        return base.getTrophiesForTitle(acc, titleId, opts);
      },
    };

    const app = await buildApp({ psnProvider: counted });

    // Sem cache prévio: /stats retorna 404 sem acionar a PSN
    const uncachedStats = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/stats",
    });
    expect(uncachedStats.statusCode).toBe(404);
    expect(providerCalls).toBe(0);

    // Popula perfil + jogos + troféus de 1 jogo em cache/snapshot
    await app.inject({ method: "GET", url: "/v1/profiles/player_public_01" });
    await app.inject({ method: "GET", url: "/v1/profiles/player_public_01/titles?limit=25&offset=0" });
    await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/titles/NPWR21085_00/trophies?limit=50&offset=0",
    });
    const callsBeforeStats = providerCalls;
    expect(callsBeforeStats).toBe(3);

    const statsRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/stats",
    });
    expect(statsRes.statusCode).toBe(200);
    expect(providerCalls).toBe(callsBeforeStats);
    const body = statsRes.json();
    expect(body.data.stats.totalEarned).toBeGreaterThan(0);
    expect(body.data.stats.cachedTitlesCount).toBeGreaterThan(0);
    expect(body.data.stats.raritySampleCount).toBeGreaterThan(0);
    expect(body.data.stats.averageRarityPercent).not.toBeNull();
    expect(JSON.stringify(body)).not.toContain("accountId");

    // Perfil privado já em cache retorna 200 privacy="private" e stats=null sem chamar PSN
    await app.inject({ method: "GET", url: "/v1/profiles/priv_player_01" });
    const callsBeforePrivStats = providerCalls;
    const privStats = await app.inject({
      method: "GET",
      url: "/v1/profiles/priv_player_01/stats",
    });
    expect(privStats.statusCode).toBe(200);
    expect(privStats.json().data.privacy).toBe("private");
    expect(privStats.json().data.stats).toBeNull();
    expect(providerCalls).toBe(callsBeforePrivStats);

    await app.close();
  });

  it("2.4: /compare validates equal IDs (400), shares symmetric cache, blocks private profiles (403) and enforces stricter rate limit", async () => {
    const base = new MockPsnProvider();
    let profileCalls = 0;
    let titlesCalls = 0;
    let trophyCalls = 0;
    const tracked: PsnProvider = {
      providerName: base.providerName,
      getAuthHealth: () => base.getAuthHealth(),
      getProfile: async (psnId) => {
        profileCalls += 1;
        return base.getProfile(psnId);
      },
      getTitles: async (acc, opts) => {
        titlesCalls += 1;
        return base.getTitles(acc, opts);
      },
      getTrophiesForTitle: async (acc, titleId, opts) => {
        trophyCalls += 1;
        return base.getTrophiesForTitle(acc, titleId, opts);
      },
    };

    const app = await buildApp({ psnProvider: tracked });

    // Rejeita mesma conta com diferença de caixa/espaço (400) e 0 chamadas PSN
    const sameRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/compare/%20PLAYER_PUBLIC_01%20",
      remoteAddress: "198.51.100.10",
    });
    expect(sameRes.statusCode).toBe(400);
    expect(sameRes.json().error.code).toBe("VALIDATION_ERROR");
    expect(profileCalls + titlesCalls + trophyCalls).toBe(0);

    // Compara A vs B: apenas perfil + títulos (0 chamadas de troféus individuais), sem accountId
    const cmp1 = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/compare/player_public_02",
      remoteAddress: "198.51.100.10",
    });
    expect(cmp1.statusCode).toBe(200);
    const body1 = cmp1.json();
    expect(body1.data.primary.psnId).toBe("player_public_01");
    expect(body1.data.secondary.psnId).toBe("player_public_02");
    expect(body1.data.commonGames.length).toBeGreaterThan(0);
    expect(trophyCalls).toBe(0);
    expect(profileCalls).toBe(2);
    expect(titlesCalls).toBe(2);
    expect(JSON.stringify(body1)).not.toContain("accountId");

    // Chave de cache simétrica: B vs A não chama PSN novamente e inverte os lados corretamente
    const cmpReversed = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_02/compare/player_public_01",
      remoteAddress: "198.51.100.10",
    });
    expect(cmpReversed.statusCode).toBe(200);
    const bodyReversed = cmpReversed.json();
    expect(bodyReversed.meta.source).toBe("cache");
    expect(bodyReversed.data.primary.psnId).toBe("player_public_02");
    expect(bodyReversed.data.secondary.psnId).toBe("player_public_01");
    expect(bodyReversed.data.leaders.level).toBe("secondary");
    expect(profileCalls).toBe(2);
    expect(titlesCalls).toBe(2);

    // Perfil privado em um dos lados retorna 403 padronizado
    const privCmp = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/compare/priv_player_01",
      remoteAddress: "198.51.100.11",
    });
    expect(privCmp.statusCode).toBe(403);
    expect(privCmp.json().error.code).toBe("PSN_PROFILE_PRIVATE");
    expect(JSON.stringify(privCmp.json())).not.toContain("accountId");

    // Limite por IP mais restrito na rota /compare (max 8/min vs 30/min nas demais rotas; 3 chamadas já feitas acima)
    for (let i = 0; i < 5; i += 1) {
      const ok = await app.inject({
        method: "GET",
        url: "/v1/profiles/player_public_01/compare/player_public_02",
        remoteAddress: "198.51.100.10",
      });
      expect(ok.statusCode).toBe(200);
    }
    const rateLimited = await app.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/compare/player_public_02",
      remoteAddress: "198.51.100.10",
    });
    expect(rateLimited.statusCode).toBe(429);

    await app.close();
  });

  it("2.4 (API-2.4-01/02): /compare short-circuits private primary, rejects colliding accountId (400) and respects optOut", async () => {
    const base = new MockPsnProvider();
    let getProfileCount = 0;
    const collisionProvider: PsnProvider = {
      providerName: base.providerName,
      getAuthHealth: () => base.getAuthHealth(),
      getProfile: async (psnId) => {
        getProfileCount += 1;
        // Dois IDs distintos que resolvem para o mesmo accountId
        if (psnId.toLowerCase() === "alias_a" || psnId.toLowerCase() === "alias_b") {
          const p = await base.getProfile("player_public_01");
          return { ...p, psnId };
        }
        return base.getProfile(psnId);
      },
      getTitles: (acc, opts) => base.getTitles(acc, opts),
      getTrophiesForTitle: (acc, titleId, opts) => base.getTrophiesForTitle(acc, titleId, opts),
    };

    const cache = new InMemoryCacheStore();
    const snapshots = new InMemorySnapshotRepository();
    const psnService = new CachedPsnService(collisionProvider, cache, snapshots);
    const app = await buildApp({ psnProvider: collisionProvider, cacheStore: cache, snapshotRepo: snapshots });

    // API-2.4-01: priv_player_01 ordena antes de zzz_public_01 -> curto-circuito evita buscar perfil B
    const callsBeforePriv = getProfileCount;
    const privFirst = await app.inject({
      method: "GET",
      url: "/v1/profiles/zzz_public_01/compare/priv_player_01",
      remoteAddress: "198.51.100.21",
    });
    expect(privFirst.statusCode).toBe(403);
    expect(getProfileCount - callsBeforePriv).toBe(1);

    // Colisão de accountId entre dois Online IDs diferentes retorna 400
    const collideRes = await app.inject({
      method: "GET",
      url: "/v1/profiles/alias_a/compare/alias_b",
      remoteAddress: "198.51.100.22",
    });
    expect(collideRes.statusCode).toBe(400);
    expect(collideRes.json().error.code).toBe("VALIDATION_ERROR");

    // optOut invalida /stats e /compare já em cache
    await app.inject({ method: "GET", url: "/v1/profiles/player_public_01/compare/player_public_02", remoteAddress: "198.51.100.23" });
    await psnService.optOut("player_public_01", "lgpd_test");
    const afterOptStats = await app.inject({ method: "GET", url: "/v1/profiles/player_public_01/stats", remoteAddress: "198.51.100.24" });
    expect(afterOptStats.statusCode).toBe(403);
    const afterOptCmp = await app.inject({ method: "GET", url: "/v1/profiles/player_public_01/compare/player_public_02", remoteAddress: "198.51.100.24" });
    expect(afterOptCmp.statusCode).toBe(403);

    await app.close();
  });
});
