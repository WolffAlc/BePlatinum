import Fastify, { type FastifyInstance } from "fastify";
import type Redis from "ioredis";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { MockPsnProvider, toPublicProfile, type PsnProvider } from "@beplatinum/psn-adapter";
import { parseEnv, type ApiEnv } from "./core/env";
import { fastifyErrorHandler } from "./core/error-handler";
import { buildLoggerOptions, maskIpForLog } from "./core/logger";
import {
  FeatureFlagsService,
  InMemoryFlagsRepository,
  type FlagsRepository,
} from "./flags/flags-service";
import {
  InMemoryCacheStore,
  InMemorySnapshotRepository,
  type CacheStore,
  type SnapshotRepository,
} from "./infra/cache";
import { CachedPsnService } from "./modules/psn/psn-service";
import { registerPsnRoutes } from "./modules/psn/routes";
import { registerSystemRoutes } from "./modules/system/routes";

export interface BuildAppDependencies {
  readonly env?: ApiEnv;
  readonly redis?: Redis;
  readonly psnProvider?: PsnProvider;
  readonly cacheStore?: CacheStore;
  readonly snapshotRepo?: SnapshotRepository;
  readonly flagsRepo?: FlagsRepository;
  readonly globalBudgetPerMinute?: number;
  readonly missQuotaMax?: number;
  readonly missQuotaWindowMs?: number;
}

function toFastifyTrustProxy(
  value: ApiEnv["TRUST_PROXY"],
): false | string[] | ((_address: string, hop: number) => boolean) {
  if (typeof value === "number") {
    return (_address, hop) => hop < value;
  }
  return value;
}

export async function buildApp(deps: BuildAppDependencies = {}): Promise<FastifyInstance> {
  const env = deps.env ?? parseEnv();
  const loggerOpts = buildLoggerOptions(env);

  const app = Fastify({
    ...loggerOpts,
    trustProxy: toFastifyTrustProxy(env.TRUST_PROXY),
    bodyLimit: env.BODY_LIMIT_BYTES,
    requestTimeout: env.UPSTREAM_TIMEOUT_MS + 2000,
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler(fastifyErrorHandler);

  const enableSwagger = env.NODE_ENV !== "production" && env.ENABLE_SWAGGER;

  await app.register(helmet, {
    contentSecurityPolicy: enableSwagger
      ? false
      : {
          directives: {
            defaultSrc: ["'none'"],
            frameAncestors: ["'none'"],
            baseUri: ["'none'"],
            formAction: ["'none'"],
          },
        },
  });

  const allowedOrigins = env.CORS_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: allowedOrigins.length > 0 ? allowedOrigins : false,
    methods: ["GET", "OPTIONS"],
  });

  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_WINDOW_MS,
    ...(deps.redis ? { redis: deps.redis } : {}),
    onExceeded: (req, key) => {
      app.log.warn(
        { event: "rate_limit_exceeded", ipHash: maskIpForLog(key), route: req.routeOptions?.url },
        "Limite de taxa por IP excedido",
      );
    },
  });

  if (enableSwagger) {
    await app.register(swagger, {
      openapi: {
        info: {
          title: "BePlatinum API",
          description: "API BFF /v1 do BePlatinum (não afiliado à Sony Interactive Entertainment).",
          version: env.APP_VERSION,
        },
      },
      transform: jsonSchemaTransform,
    });

    await app.register(swaggerUi, {
      routePrefix: "/docs",
    });
  }

  const psnProvider = deps.psnProvider ?? new MockPsnProvider();
  const cacheStore = deps.cacheStore ?? new InMemoryCacheStore();
  const snapshotRepo = deps.snapshotRepo ?? new InMemorySnapshotRepository();
  const flagsRepo = deps.flagsRepo ?? new InMemoryFlagsRepository();

  // Em dev/test com MockPsnProvider, pré-semeia snapshot stale para E2E determinístico (stale_player_01)
  if (env.NODE_ENV !== "production" && psnProvider instanceof MockPsnProvider) {
    try {
      const sampleProfile = await psnProvider.getProfile("player_public_01");
      const sampleTitles = await psnProvider.getTitles(sampleProfile.accountId, {
        limit: 25,
        offset: 0,
      });
      const sampleTrophies = await psnProvider.getTrophiesForTitle(
        sampleProfile.accountId,
        "NPWR21085_00",
        { serviceName: "trophy2", trophyGroupId: "all", limit: 50, offset: 0 },
      );
      await snapshotRepo.saveProfileSnapshot(
        "stale_player_01",
        "anon-stale_player_01",
        { ...toPublicProfile(sampleProfile), psnId: "stale_player_01" },
        7 * 24 * 60 * 60,
      );
      await snapshotRepo.saveTitlesSnapshot(
        "anon-stale_player_01",
        0,
        25,
        sampleTitles.totalItemCount,
        sampleTitles,
        7 * 24 * 60 * 60,
      );
      await snapshotRepo.saveTitleTrophiesSnapshot(
        "anon-stale_player_01",
        "NPWR21085_00",
        "trophy2",
        "all",
        0,
        50,
        sampleTrophies,
        30 * 24 * 60 * 60,
      );
    } catch {
      // Sem impacto caso snapshots não estejam disponíveis no boot
    }
  }

  const flagsService = new FeatureFlagsService(flagsRepo, cacheStore);
  const psnService = new CachedPsnService(psnProvider, cacheStore, snapshotRepo, {
    globalBudgetPerMinute: deps.globalBudgetPerMinute ?? env.PSN_GLOBAL_BUDGET_PER_MIN,
    missQuotaMax: deps.missQuotaMax ?? env.PSN_MISS_QUOTA_MAX,
    missQuotaWindowMs: deps.missQuotaWindowMs ?? env.PSN_MISS_QUOTA_WINDOW_MS,
    logger: app.log,
  });

  registerSystemRoutes(app, {
    version: env.APP_VERSION,
    internalHealthToken: env.INTERNAL_HEALTH_TOKEN,
    psnProvider,
    cache: cacheStore,
    snapshots: snapshotRepo,
    flagsService,
  });

  registerPsnRoutes(app, {
    psnService,
    flagsService,
    routeRateLimitMax: Math.min(env.RATE_LIMIT_MAX, 30),
    routeRateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
  });

  return app;
}
