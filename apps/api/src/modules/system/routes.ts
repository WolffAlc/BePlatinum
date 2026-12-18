import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type { PsnProvider } from "@beplatinum/psn-adapter";
import { GetFlagsResponseSchema, HealthResponseSchema } from "@beplatinum/shared";
import type { FeatureFlagsService } from "../../flags/flags-service";
import type { CacheStore, SnapshotRepository } from "../../infra/cache";

function hasValidHealthToken(providedHeader: unknown, expectedToken?: string): boolean {
  if (!expectedToken || expectedToken.trim().length === 0) return false;
  if (typeof providedHeader !== "string" || providedHeader.length === 0) return false;
  // RT-11: compara digests SHA-256 fixos de 32 bytes para não vazar comprimento via early return
  const providedDigest = createHash("sha256").update(providedHeader, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expectedToken, "utf8").digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

export function registerSystemRoutes(
  app: FastifyInstance,
  deps: {
    version: string;
    internalHealthToken?: string;
    psnProvider: PsnProvider;
    cache: CacheStore;
    snapshots: SnapshotRepository;
    flagsService: FeatureFlagsService;
  },
): void {
  const server = app.withTypeProvider<ZodTypeProvider>();

  server.get(
    "/v1/health",
    {
      schema: {
        tags: ["System"],
        summary: "Healthcheck da API e estado do NPSSO/refresh token",
        response: {
          200: HealthResponseSchema,
        },
      },
    },
    async (req, reply) => {
      void reply.header("Cache-Control", "no-store");
      const [dbOk, redisOk] = await Promise.all([deps.snapshots.ping(), deps.cache.ping()]);
      const auth = deps.psnProvider.getAuthHealth();
      const degraded = !dbOk || !redisOk || auth.status === "failed";
      const isAuthorizedDetail = hasValidHealthToken(
        req.headers["x-health-token"],
        deps.internalHealthToken,
      );

      if (!isAuthorizedDetail) {
        return {
          status: degraded ? ("degraded" as const) : ("ok" as const),
          timestamp: new Date().toISOString(),
          psnAuth: {
            status: auth.status,
          },
        };
      }

      return {
        status: degraded ? ("degraded" as const) : ("ok" as const),
        version: deps.version,
        timestamp: new Date().toISOString(),
        dependencies: {
          database: dbOk ? ("ok" as const) : ("unavailable" as const),
          redis: redisOk ? ("ok" as const) : ("unavailable" as const),
        },
        psnAuth: {
          provider: deps.psnProvider.providerName,
          status: auth.status,
          expiresAt: auth.expiresAt,
          hoursRemaining: auth.hoursRemaining,
        },
      };
    },
  );

  server.get(
    "/v1/flags",
    {
      schema: {
        tags: ["System"],
        summary: "Feature flags ativas para o aplicativo",
        response: {
          200: GetFlagsResponseSchema,
        },
      },
    },
    async (_req, reply) => {
      void reply.header("Cache-Control", "no-store");
      const flags = await deps.flagsService.getFlags();
      return { data: { flags } };
    },
  );
}
