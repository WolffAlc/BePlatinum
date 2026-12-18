import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import type Redis from "ioredis";
import {
  EncryptedRedisSessionStore,
  MockPsnProvider,
  PsnApiProvider,
  type PsnProvider,
} from "@beplatinum/psn-adapter";
import { buildApp } from "./app";
import { parseEnv } from "./core/env";
import { PrismaFlagsRepository } from "./flags/flags-service";
import {
  InMemoryCacheStore,
  InMemorySnapshotRepository,
  PrismaSnapshotRepository,
  RedisCacheStore,
  type CacheStore,
  type SnapshotRepository,
} from "./infra/cache";
import { createRedisClient } from "./infra/redis";
import { NpssoRotationMonitor } from "./jobs/npsso-monitor";

async function start(): Promise<void> {
  const env = parseEnv();

  let prisma: PrismaClient | null = null;
  let redis: Redis | null = null;

  let snapshotRepo: SnapshotRepository = new InMemorySnapshotRepository();
  if (env.DATABASE_URL) {
    prisma = new PrismaClient();
    await prisma.$connect();
    snapshotRepo = new PrismaSnapshotRepository(prisma);
  }

  let cacheStore: CacheStore = new InMemoryCacheStore();
  if (env.REDIS_URL) {
    redis = createRedisClient({
      url: env.REDIS_URL,
      tlsRejectUnauthorized: env.REDIS_TLS_REJECT_UNAUTHORIZED,
    });
    await redis.connect();
    cacheStore = new RedisCacheStore(redis);
  }

  const flagsRepo = prisma ? new PrismaFlagsRepository(prisma) : undefined;

  let psnProvider: PsnProvider;
  if (env.PSN_PROVIDER === "psn-api") {
    if (!env.PSN_NPSSO) {
      throw new Error("PSN_PROVIDER=psn-api exige PSN_NPSSO configurado no ambiente.");
    }
    const sessionStore =
      redis && env.PSN_SESSION_SECRET
        ? new EncryptedRedisSessionStore(redis, env.PSN_SESSION_SECRET)
        : undefined;

    psnProvider = new PsnApiProvider({
      npsso: env.PSN_NPSSO,
      upstreamTimeoutMs: env.UPSTREAM_TIMEOUT_MS,
      sessionStore,
    });
  } else {
    psnProvider = new MockPsnProvider();
  }

  const app = await buildApp({
    env,
    redis: redis ?? undefined,
    psnProvider,
    cacheStore,
    snapshotRepo,
    flagsRepo,
  });

  if (psnProvider.warmupAuth) {
    await psnProvider.warmupAuth().catch((err) => {
      app.log.warn(
        { errName: (err as Error)?.name },
        "Falha no warmup inicial da sessão PSN; snapshots em modo stale habilitados",
      );
    });
  }

  const monitor = new NpssoRotationMonitor({
    provider: psnProvider,
    webhookUrl: env.ALERT_WEBHOOK_URL,
    logger: app.log,
  });
  monitor.start(env.NPSSO_ALERT_CHECK_INTERVAL_MS);

  const cleanupTimer = setInterval(() => {
    void snapshotRepo
      .deleteExpiredSnapshots()
      .then((removed) => {
        if (removed > 0) {
          app.log.info({ removed }, "Snapshots expirados removidos pela rotina de retenção");
        }
      })
      .catch((err) => {
        app.log.error({ errName: (err as Error)?.name }, "Falha na limpeza de snapshots expirados");
      });
  }, env.CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  const shutdown = async () => {
    clearInterval(cleanupTimer);
    monitor.stop();
    await app.close();
    if (redis) await redis.quit();
    if (prisma) await prisma.$disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());

  await app.listen({ port: env.PORT, host: env.HOST });
}

start().catch((err) => {
  const errName = err instanceof Error ? err.name : "StartupError";
  const errMessage = err instanceof Error ? err.message : "Erro ao iniciar API";
  console.error(`[BePlatinum API] Falha fatal no startup (${errName}): ${errMessage}`);
  process.exit(1);
});
