import { z } from "zod";
import { TrophyCountsSchema } from "./trophy";

export const PlatformSchema = z.enum(["PS5", "PS4", "PS3", "PSVITA", "UNKNOWN"]);
export type Platform = z.infer<typeof PlatformSchema>;

export const TrophyServiceNameSchema = z.enum(["trophy", "trophy2"]);
export type TrophyServiceName = z.infer<typeof TrophyServiceNameSchema>;

export const GameSchema = z.object({
  communicationId: z.string().min(1),
  serviceName: TrophyServiceNameSchema,
  title: z.string().min(1),
  platforms: z.array(PlatformSchema).min(1).max(8),
  progressPercent: z.number().min(0).max(100),
  hasTrophyGroups: z.boolean(),
  trophyGroupCount: z.number().int().min(1).optional(),
  definedTrophies: TrophyCountsSchema,
  earnedTrophies: TrophyCountsSchema,
  hasPlatinum: z.boolean(),
  lastUpdatedAt: z.string().datetime().nullable(),
});
export type Game = z.infer<typeof GameSchema>;
