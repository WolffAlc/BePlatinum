import { z } from "zod";
import { RaritySchema } from "./rarity";

export const TrophyTypeSchema = z.enum(["platinum", "gold", "silver", "bronze"]);
export type TrophyType = z.infer<typeof TrophyTypeSchema>;

export const TrophyCountsSchema = z.object({
  platinum: z.number().int().min(0),
  gold: z.number().int().min(0),
  silver: z.number().int().min(0),
  bronze: z.number().int().min(0),
});
export type TrophyCounts = z.infer<typeof TrophyCountsSchema>;

export const TrophySummarySchema = z.object({
  level: z.number().int().min(1),
  progress: z.number().min(0).max(100),
  tier: z.number().int().min(1).max(10).optional(),
  totalPoints: z.number().int().min(0).optional(),
  earnedTrophies: TrophyCountsSchema,
  totalEarned: z.number().int().min(0),
});
export type TrophySummary = z.infer<typeof TrophySummarySchema>;

export const TrophySchema = z.object({
  trophyId: z.number().int().min(0),
  groupId: z.string().min(1),
  type: TrophyTypeSchema,
  name: z.string().min(1),
  detail: z.string(),
  hidden: z.boolean(),
  earned: z.boolean(),
  earnedAt: z.string().datetime().nullable(),
  progressTargetValue: z.string().nullable(),
  currentProgress: z.string().nullable(),
  progressRate: z.number().min(0).max(100).nullable(),
  rarity: RaritySchema,
});
export type Trophy = z.infer<typeof TrophySchema>;
