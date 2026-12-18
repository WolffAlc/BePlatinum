import { z } from "zod";
import { GameSchema, PlatformSchema, TrophyServiceNameSchema } from "../../domain/game";
import { ProfilePrivacySchema, ProfileSchema } from "../../domain/profile";
import { TrophySchema, TrophySummarySchema } from "../../domain/trophy";
import { FeatureFlagKeySchema } from "../../flags/feature-flags";

/**
 * PSN Online ID: 3 a 16 caracteres alfanuméricos, hífen ou underscore.
 */
export const PsnIdSchema = z
  .string()
  .trim()
  .min(3, "PSN ID deve ter ao menos 3 caracteres")
  .max(16, "PSN ID deve ter no máximo 16 caracteres")
  .regex(/^[a-zA-Z][a-zA-Z0-9_-]{2,15}$/, "Formato de PSN ID inválido");

export const TitleIdSchema = z
  .string()
  .trim()
  .regex(/^NPWR\d{5}_\d{2}$/, "titleId inválido");

export const TrophyGroupIdSchema = z
  .string()
  .trim()
  .regex(/^(all|default|\d{3})$/, "trophyGroupId inválido");

export const PaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export const TitleTrophiesQuerySchema = PaginationQuerySchema.extend({
  serviceName: TrophyServiceNameSchema.default("trophy2"),
  trophyGroupId: TrophyGroupIdSchema.default("all"),
});

export type TitleTrophiesQuery = z.infer<typeof TitleTrophiesQuerySchema>;

export const CacheMetaSchema = z.object({
  source: z.enum(["live", "cache", "stale-cache", "mock"]),
  cachedAt: z.string().datetime().nullable(),
  stale: z.boolean().default(false),
  staleReason: z.string().nullable().optional(),
});
export type CacheMeta = z.infer<typeof CacheMetaSchema>;

export const GetProfileResponseSchema = z.object({
  data: ProfileSchema,
  meta: CacheMetaSchema,
});
export type GetProfileResponse = z.infer<typeof GetProfileResponseSchema>;

export const GetTitlesResponseSchema = z.object({
  data: z.object({
    totalItemCount: z.number().int().min(0),
    nextOffset: z.number().int().min(0).nullable(),
    previousOffset: z.number().int().min(0).nullable(),
    titles: z.array(GameSchema).max(100),
  }),
  meta: CacheMetaSchema,
});
export type GetTitlesResponse = z.infer<typeof GetTitlesResponseSchema>;

export const GetTitleTrophiesResponseSchema = z.object({
  data: z.object({
    communicationId: z.string().min(1),
    trophySetVersion: z.string().min(1),
    hasTrophyGroups: z.boolean(),
    totalItemCount: z.number().int().min(0),
    nextOffset: z.number().int().min(0).nullable(),
    previousOffset: z.number().int().min(0).nullable(),
    lastUpdatedAt: z.string().datetime().nullable(),
    trophies: z.array(TrophySchema).max(200),
  }),
  meta: CacheMetaSchema,
});
export type GetTitleTrophiesResponse = z.infer<typeof GetTitleTrophiesResponseSchema>;

export const GetFlagsResponseSchema = z.object({
  data: z.object({
    flags: z.record(FeatureFlagKeySchema, z.boolean()),
  }),
});
export type GetFlagsResponse = z.infer<typeof GetFlagsResponseSchema>;

export const TokenHealthStatusSchema = z.enum(["ok", "expiring", "failed", "mock"]);
export type TokenHealthStatus = z.infer<typeof TokenHealthStatusSchema>;

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  timestamp: z.string().datetime(),
  version: z.string().min(1).optional(),
  dependencies: z
    .object({
      database: z.enum(["ok", "unavailable"]),
      redis: z.enum(["ok", "unavailable"]),
    })
    .optional(),
  psnAuth: z.object({
    status: TokenHealthStatusSchema,
    provider: z.string().min(1).optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    hoursRemaining: z.number().nullable().optional(),
  }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const ApiErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "PSN_PROFILE_NOT_FOUND",
  "PSN_PROFILE_PRIVATE",
  "PSN_RATE_LIMITED",
  "PSN_UPSTREAM_BLOCKED",
  "PSN_AUTH_EXPIRED",
  "PSN_UNAVAILABLE",
  "INTERNAL_ERROR",
]);

export const ApiErrorResponseSchema = z.object({
  error: z.object({
    code: ApiErrorCodeSchema,
    message: z.string().min(1),
    retryAfterSeconds: z.number().int().min(0).optional(),
  }),
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

export const TrophyDistributionPercentSchema = z.object({
  platinum: z.number().min(0).max(100),
  gold: z.number().min(0).max(100),
  silver: z.number().min(0).max(100),
  bronze: z.number().min(0).max(100),
});
export type TrophyDistributionPercent = z.infer<typeof TrophyDistributionPercentSchema>;

export const ProfileStatsPayloadSchema = z.object({
  totalEarned: z.number().int().min(0),
  distributionPercent: TrophyDistributionPercentSchema,
  cachedTitlesCount: z.number().int().min(0),
  platinumGamesCount: z.number().int().min(0),
  averageCompletionPercent: z.number().min(0).max(100).nullable(),
  averageRarityPercent: z.number().min(0).max(100).nullable(),
  raritySampleCount: z.number().int().min(0),
});
export type ProfileStatsPayload = z.infer<typeof ProfileStatsPayloadSchema>;

export const GetProfileStatsResponseSchema = z.object({
  data: z.object({
    psnId: z.string().min(3).max(16),
    isPlus: z.boolean(),
    isOfficiallyVerified: z.boolean(),
    country: z.string().min(2).max(5).nullable(),
    languages: z.array(z.string().min(1).max(16)).max(10),
    privacy: ProfilePrivacySchema,
    trophySummary: TrophySummarySchema.nullable(),
    stats: ProfileStatsPayloadSchema.nullable(),
  }),
  meta: CacheMetaSchema,
});
export type GetProfileStatsResponse = z.infer<typeof GetProfileStatsResponseSchema>;

export const CompareSideSchema = z.enum(["primary", "secondary", "tie"]);
export type CompareSide = z.infer<typeof CompareSideSchema>;

export const CompareParticipantSchema = z.object({
  psnId: z.string().min(3).max(16),
  isPlus: z.boolean(),
  isOfficiallyVerified: z.boolean(),
  trophySummary: TrophySummarySchema,
  cachedTitlesCount: z.number().int().min(0),
  platinumGamesCount: z.number().int().min(0),
  averageProgressPercent: z.number().min(0).max(100),
});
export type CompareParticipant = z.infer<typeof CompareParticipantSchema>;

export const CompareCommonGameSchema = z.object({
  communicationId: TitleIdSchema,
  serviceName: TrophyServiceNameSchema,
  title: z.string().min(1),
  platforms: z.array(PlatformSchema).min(1).max(8),
  primaryProgressPercent: z.number().min(0).max(100),
  secondaryProgressPercent: z.number().min(0).max(100),
  primaryEarnedCount: z.number().int().min(0),
  secondaryEarnedCount: z.number().int().min(0),
  totalTrophies: z.number().int().min(0),
  leader: CompareSideSchema,
});
export type CompareCommonGame = z.infer<typeof CompareCommonGameSchema>;

export const CompareProfilesResponseSchema = z.object({
  data: z.object({
    primary: CompareParticipantSchema,
    secondary: CompareParticipantSchema,
    leaders: z.object({
      level: CompareSideSchema,
      platinum: CompareSideSchema,
      totalTrophies: CompareSideSchema,
      averageProgress: CompareSideSchema,
    }),
    commonGames: z.array(CompareCommonGameSchema).max(100),
  }),
  meta: CacheMetaSchema,
});
export type CompareProfilesResponse = z.infer<typeof CompareProfilesResponseSchema>;
