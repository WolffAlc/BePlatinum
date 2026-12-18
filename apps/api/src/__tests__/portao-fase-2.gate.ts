import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import type Redis from "ioredis";
import {
  EncryptedRedisSessionStore,
  MockPsnProvider,
  PsnApiProvider,
  type PsnProvider,
} from "@beplatinum/psn-adapter";
import { buildApp } from "../app";
import { parseEnv } from "../core/env";
import { PrismaFlagsRepository } from "../flags/flags-service";
import { PrismaSnapshotRepository, RedisCacheStore } from "../infra/cache";
import { createRedisClient } from "../infra/redis";
import { CachedPsnService } from "../modules/psn/psn-service";

const GATE_PREFIX = "beplatinum:v1:";

describe("Portão de Entrada Fase 2 (PostgreSQL + Redis reais)", () => {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const redisUrl = process.env.REDIS_URL?.trim();

  if (!databaseUrl || !redisUrl) {
    throw new Error(
      "Portão da Fase 2 exige DATABASE_URL e REDIS_URL reais configurados no ambiente (.env ou CI).",
    );
  }

  let prisma: PrismaClient;
  let redis: Redis;
  let cacheStore: RedisCacheStore;
  let snapshotRepo: PrismaSnapshotRepository;
  let flagsRepo: PrismaFlagsRepository;

  beforeAll(async () => {
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    await prisma.$connect();
    redis = createRedisClient({
      url: redisUrl,
      tlsRejectUnauthorized: process.env.REDIS_TLS_REJECT_UNAUTHORIZED !== "false",
    });
    await redis.connect();
    cacheStore = new RedisCacheStore(redis);
    snapshotRepo = new PrismaSnapshotRepository(prisma);
    flagsRepo = new PrismaFlagsRepository(prisma);
  });

  afterAll(async () => {
    await redis?.quit().catch(() => undefined);
    await prisma?.$disconnect().catch(() => undefined);
  });

  it("validates Prisma migrations, seed flags, Online ID change (no P2002), and orphan snapshot cleanup", async () => {
    const seededFlags = await flagsRepo.getAll();
    expect(seededFlags.psnPublicLookupEnabled).toBe(true);
    expect(seededFlags.psnNpssoLoginEnabled).toBe(false);

    // Garante ausência de P2002 quando dois PSN IDs compartilham o mesmo accountId
    const sharedAccountId = "gate-acc-shared-01";
    await prisma.profileSnapshot.deleteMany({ where: { accountId: sharedAccountId } });
    await snapshotRepo.saveProfileSnapshot("gate_old_id", sharedAccountId, { psnId: "gate_old_id" }, 300);
    await snapshotRepo.saveProfileSnapshot("gate_new_id", sharedAccountId, { psnId: "gate_new_id" }, 300);

    const rows = await prisma.profileSnapshot.findMany({ where: { accountId: sharedAccountId } });
    expect(rows).toHaveLength(2);

    // Testa deleteExpiredSnapshots com órfãos em TitlesSnapshot/TitleTrophiesSnapshot + caso activeAccountIds vazio
    await prisma.profileSnapshot.deleteMany({ where: { accountId: sharedAccountId } });
    await snapshotRepo.saveTitlesSnapshot(sharedAccountId, 0, 25, 0, { titles: [] }, 3600);
    await snapshotRepo.saveTitleTrophiesSnapshot(
      sharedAccountId,
      "NPWR21085_00",
      "trophy2",
      "all",
      0,
      50,
      { communicationId: "NPWR21085_00", trophies: [] },
      30 * 24 * 60 * 60,
    );

    const removed = await snapshotRepo.deleteExpiredSnapshots();
    expect(removed).toBeGreaterThanOrEqual(2);
    expect(await prisma.titlesSnapshot.count({ where: { accountId: sharedAccountId } })).toBe(0);
    expect(await prisma.titleTrophiesSnapshot.count({ where: { accountId: sharedAccountId } })).toBe(0);
  });

  it("validates real Redis INCREMENT_LUA, SCAN/deleteByPrefix, and EncryptedRedisSessionStore", async () => {
    const key = `${GATE_PREFIX}gate-test:lua:${Date.now()}`;
    await redis.del(key);

    const results = await Promise.all([
      cacheStore.incrementWithTtl(key, 30_000),
      cacheStore.incrementWithTtl(key, 30_000),
      cacheStore.incrementWithTtl(key, 30_000),
      cacheStore.incrementWithTtl(key, 30_000),
    ]);
    expect(results.sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
    const pttl = await redis.pttl(key);
    expect(pttl).toBeGreaterThan(0);

    await cacheStore.set(`${GATE_PREFIX}gate-scan:a`, { ok: 1 }, 60);
    await cacheStore.set(`${GATE_PREFIX}gate-scan:b`, { ok: 2 }, 60);
    await cacheStore.set(`${GATE_PREFIX}gate-keep:c`, { ok: 3 }, 60);

    const removedScan = await cacheStore.deleteByPrefix(`${GATE_PREFIX}gate-scan:`);
    expect(removedScan).toBeGreaterThanOrEqual(2);
    expect(await cacheStore.get(`${GATE_PREFIX}gate-scan:a`)).toBeNull();
    expect(await cacheStore.get(`${GATE_PREFIX}gate-keep:c`)).not.toBeNull();

    await cacheStore.delete(`${GATE_PREFIX}gate-keep:c`);
    await redis.del(key);

    const sessionKey = `${GATE_PREFIX}gate-test:session:${Date.now()}`;
    const secret = "gate-session-secret-32-characters!!";
    const store1 = new EncryptedRedisSessionStore(redis, secret, sessionKey);
    const sampleSession = {
      accessToken: "gate-acc-token",
      refreshToken: "gate-ref-token",
      accessExpiresAtMs: Date.now() + 3600_000,
      refreshExpiresAtMs: Date.now() + 86400_000,
    };
    await store1.save(sampleSession);

    const rawCiphertext = await redis.get(sessionKey);
    expect(rawCiphertext).toBeTruthy();
    expect(rawCiphertext).not.toContain("gate-acc-token");

    // Simula cold start com nova instância do store lendo a sessão cifrada do Redis real
    const store2 = new EncryptedRedisSessionStore(redis, secret, sessionKey);
    expect(await store2.load()).toEqual(sampleSession);

    await redis.set(sessionKey, "corrupted.cipher.payload", "EX", 60);
    expect(await store2.load()).toBeNull();
    await store2.clear();
  });

  it("persists cache and rate-limit across API restarts and verifies full RT-05 optOut purge", async () => {
    const testIp = "198.51.100.77";
    await prisma.privacyOptOut.deleteMany({ where: { psnId: "player_public_01" } });
    await snapshotRepo.purgeSnapshotsForPsnId("player_public_01", "anon-player_public_01");
    await cacheStore.deleteByPrefix(`${GATE_PREFIX}`);
    await cacheStore.deleteByPrefix("fastify-rate-limit-");

    let upstreamProfileCalls = 0;
    const mock = new MockPsnProvider();
    const countedProvider: PsnProvider = {
      providerName: "mock-gate-counted",
      getAuthHealth: () => mock.getAuthHealth(),
      getProfile: async (psnId) => {
        upstreamProfileCalls += 1;
        return mock.getProfile(psnId);
      },
      getTitles: (acc, opts) => mock.getTitles(acc, opts),
      getTrophiesForTitle: (acc, id, opts) => mock.getTrophiesForTitle(acc, id, opts),
    };

    const env = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      REDIS_URL: redisUrl,
      RATE_LIMIT_MAX: "6",
      RATE_LIMIT_WINDOW_MS: "60000",
    });

    // Instância 1 popula cache Redis, snapshots Postgres e consome rate-limit distribuído
    const app1 = await buildApp({
      env,
      redis,
      psnProvider: countedProvider,
      cacheStore,
      snapshotRepo,
      flagsRepo,
    });

    const p1 = await app1.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01",
      remoteAddress: testIp,
    });
    expect(p1.statusCode).toBe(200);
    expect(p1.headers["x-ratelimit-remaining"]).toBe("5");
    expect(upstreamProfileCalls).toBe(1);

    const t1 = await app1.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/titles?limit=5&offset=0",
      remoteAddress: testIp,
    });
    expect(t1.statusCode).toBe(200);

    const tr1 = await app1.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01/titles/NPWR21085_00/trophies?limit=10&offset=0",
      remoteAddress: testIp,
    });
    expect(tr1.statusCode).toBe(200);

    await app1.close();

    // Instância 2 (cold start após restart) deve ler cache Redis e manter rate-limit persistente
    const app2 = await buildApp({
      env,
      redis,
      psnProvider: countedProvider,
      cacheStore,
      snapshotRepo,
      flagsRepo,
    });

    const p2 = await app2.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01",
      remoteAddress: testIp,
    });
    expect(p2.statusCode).toBe(200);
    expect(p2.json().meta.source).toBe("cache");
    expect(upstreamProfileCalls).toBe(1);
    expect(Number(p2.headers["x-ratelimit-remaining"])).toBeLessThan(5);

    // Estoura o rate-limit persistido no Redis para a rota /v1/profiles/:psnId (6 reqs max; já houve p1 + p2 = 2)
    for (let i = 0; i < 4; i += 1) {
      const okRes = await app2.inject({
        method: "GET",
        url: "/v1/profiles/player_public_01",
        remoteAddress: testIp,
      });
      expect(okRes.statusCode).toBe(200);
    }
    const limitedRes = await app2.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01",
      remoteAddress: testIp,
    });
    expect(limitedRes.statusCode).toBe(429);

    // Testa rotas /v1 com perfil privado e 404 de outro IP
    const privProfile = await app2.inject({
      method: "GET",
      url: "/v1/profiles/priv_player_01",
      remoteAddress: "198.51.100.88",
    });
    expect(privProfile.statusCode).toBe(200);
    expect(privProfile.json().data.privacy).toBe("private");
    const privTitles = await app2.inject({
      method: "GET",
      url: "/v1/profiles/priv_player_01/titles",
      remoteAddress: "198.51.100.88",
    });
    expect(privTitles.statusCode).toBe(403);

    // Executa optOut real (RT-05) limpando Redis + PostgreSQL
    const psnService = new CachedPsnService(countedProvider, cacheStore, snapshotRepo);
    await psnService.optOut("player_public_01", "gate_test_cleanup");

    expect(await cacheStore.get(`${GATE_PREFIX}profile:v2:player_public_01`)).toBeNull();
    expect(await cacheStore.get(`${GATE_PREFIX}titles:anon-player_public_01:0:5`)).toBeNull();
    expect(
      await cacheStore.get(
        `${GATE_PREFIX}trophies:anon-player_public_01:NPWR21085_00:trophy2:all:0:10`,
      ),
    ).toBeNull();
    expect(await prisma.profileSnapshot.count({ where: { psnId: "player_public_01" } })).toBe(0);
    expect(await prisma.titlesSnapshot.count({ where: { accountId: "anon-player_public_01" } })).toBe(
      0,
    );
    expect(
      await prisma.titleTrophiesSnapshot.count({ where: { accountId: "anon-player_public_01" } }),
    ).toBe(0);

    const blockedAfterOptOut = await app2.inject({
      method: "GET",
      url: "/v1/profiles/player_public_01",
      remoteAddress: "198.51.100.88",
    });
    expect(blockedAfterOptOut.statusCode).toBe(403);

    await prisma.privacyOptOut.deleteMany({ where: { psnId: "player_public_01" } });
    await cacheStore.deleteByPrefix(`${GATE_PREFIX}`);
    await app2.close();
  });

  it("verifies real PSN private profile (PSN_TEST_PRIVATE_ID) when credentials are provided", async () => {
    const npsso = process.env.PSN_NPSSO?.trim();
    const privateId = process.env.PSN_TEST_PRIVATE_ID?.trim();
    if (!npsso || !privateId) {
      // Apenas registra explicitamente ausência no CI público (não mascarado como passe ao vivo sem token)
      console.warn(
        "[Portão 2.1] PSN_NPSSO / PSN_TEST_PRIVATE_ID ausentes: verificação ao vivo da PSN pulada neste ambiente.",
      );
      return;
    }

    const liveProvider = new PsnApiProvider({ npsso });
    await liveProvider.warmupAuth();
    const app = await buildApp({
      env: parseEnv({ NODE_ENV: "test", DATABASE_URL: databaseUrl, REDIS_URL: redisUrl }),
      redis,
      psnProvider: liveProvider,
      cacheStore,
      snapshotRepo,
      flagsRepo,
    });

    const profRes = await app.inject({ method: "GET", url: `/v1/profiles/${privateId}` });
    expect(profRes.statusCode).toBe(200);
    expect(profRes.json().data.privacy).toBe("private");
    expect(profRes.json().data.trophySummary).toBeNull();

    const titlesRes = await app.inject({ method: "GET", url: `/v1/profiles/${privateId}/titles` });
    expect(titlesRes.statusCode).toBe(403);

    const trophiesRes = await app.inject({
      method: "GET",
      url: `/v1/profiles/${privateId}/titles/NPWR21085_00/trophies`,
    });
    expect(trophiesRes.statusCode).toBe(403);

    await app.close();
  });
});
