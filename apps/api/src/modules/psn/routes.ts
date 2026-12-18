import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  ApiErrorResponseSchema,
  CompareProfilesResponseSchema,
  GetProfileResponseSchema,
  GetProfileStatsResponseSchema,
  GetTitleTrophiesResponseSchema,
  GetTitlesResponseSchema,
  PaginationQuerySchema,
  PsnIdSchema,
  TitleIdSchema,
  TitleTrophiesQuerySchema,
} from "@beplatinum/shared";
import { FeatureDisabledError } from "../../core/error-handler";
import type { FeatureFlagsService } from "../../flags/flags-service";
import type { CachedPsnService } from "./psn-service";

const PsnIdParamsSchema = z.object({
  psnId: PsnIdSchema,
});

const TitleParamsSchema = z.object({
  psnId: PsnIdSchema,
  titleId: TitleIdSchema,
});

const CompareParamsSchema = z.object({
  psnId: PsnIdSchema,
  targetPsnId: PsnIdSchema,
});

export function registerPsnRoutes(
  app: FastifyInstance,
  deps: {
    psnService: CachedPsnService;
    flagsService: FeatureFlagsService;
    routeRateLimitMax?: number;
    routeRateLimitWindowMs?: number;
  },
): void {
  const server = app.withTypeProvider<ZodTypeProvider>();
  const psnRouteRateLimit = {
    max: deps.routeRateLimitMax ?? 30,
    timeWindow: deps.routeRateLimitWindowMs ?? 60_000,
  };
  const psnCompareRateLimit = {
    max: Math.max(1, Math.min(psnRouteRateLimit.max, 8)),
    timeWindow: psnRouteRateLimit.timeWindow,
  };

  const ensureLookupEnabled = async () => {
    const enabled = await deps.flagsService.isEnabled("psnPublicLookupEnabled");
    if (!enabled) {
      throw new FeatureDisabledError("Consultas públicas PSN estão temporariamente desativadas.");
    }
  };

  server.get(
    "/v1/profiles/:psnId",
    {
      config: { rateLimit: psnRouteRateLimit },
      schema: {
        tags: ["PSN"],
        summary: "Buscar perfil público por PSN ID",
        params: PsnIdParamsSchema,
        response: {
          200: GetProfileResponseSchema,
          400: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          429: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (req) => {
      await ensureLookupEnabled();
      return deps.psnService.getProfile(req.params.psnId, req.ip);
    },
  );

  server.get(
    "/v1/profiles/:psnId/titles",
    {
      config: { rateLimit: psnRouteRateLimit },
      schema: {
        tags: ["PSN"],
        summary: "Listar jogos e progresso de troféus de um PSN ID público",
        params: PsnIdParamsSchema,
        querystring: PaginationQuerySchema,
        response: {
          200: GetTitlesResponseSchema,
          400: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          429: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (req) => {
      await ensureLookupEnabled();
      return deps.psnService.getTitles(
        req.params.psnId,
        {
          limit: req.query.limit,
          offset: req.query.offset,
        },
        req.ip,
      );
    },
  );

  server.get(
    "/v1/profiles/:psnId/titles/:titleId/trophies",
    {
      config: { rateLimit: psnRouteRateLimit },
      schema: {
        tags: ["PSN"],
        summary: "Listar troféus e raridade de um jogo para um PSN ID público",
        params: TitleParamsSchema,
        querystring: TitleTrophiesQuerySchema,
        response: {
          200: GetTitleTrophiesResponseSchema,
          400: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          429: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (req) => {
      await ensureLookupEnabled();
      return deps.psnService.getTrophiesForTitle(
        req.params.psnId,
        req.params.titleId,
        {
          serviceName: req.query.serviceName,
          trophyGroupId: req.query.trophyGroupId,
          limit: req.query.limit,
          offset: req.query.offset,
        },
        req.ip,
      );
    },
  );

  server.get(
    "/v1/profiles/:psnId/stats",
    {
      config: { rateLimit: psnRouteRateLimit },
      schema: {
        tags: ["PSN"],
        summary: "Calcular estatísticas do perfil exclusivamente a partir de cache/snapshots",
        params: PsnIdParamsSchema,
        response: {
          200: GetProfileStatsResponseSchema,
          400: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          429: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (req) => {
      await ensureLookupEnabled();
      return deps.psnService.getProfileStats(req.params.psnId);
    },
  );

  server.get(
    "/v1/profiles/:psnId/compare/:targetPsnId",
    {
      config: { rateLimit: psnCompareRateLimit },
      schema: {
        tags: ["PSN"],
        summary: "Comparar dois perfis públicos e jogos em comum (cache simétrico e rate limit restrito)",
        params: CompareParamsSchema,
        response: {
          200: CompareProfilesResponseSchema,
          400: ApiErrorResponseSchema,
          403: ApiErrorResponseSchema,
          404: ApiErrorResponseSchema,
          429: ApiErrorResponseSchema,
          503: ApiErrorResponseSchema,
        },
      },
    },
    async (req) => {
      await ensureLookupEnabled();
      return deps.psnService.compareProfiles(
        req.params.psnId,
        req.params.targetPsnId,
        req.ip,
      );
    },
  );
}
