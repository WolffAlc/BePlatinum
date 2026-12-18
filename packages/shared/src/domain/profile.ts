import { z } from "zod";
import { TrophySummarySchema } from "./trophy";

export const ProfilePrivacySchema = z.enum(["public", "partial", "private"]);
export type ProfilePrivacy = z.infer<typeof ProfilePrivacySchema>;

export const ProfileSchema = z.object({
  psnId: z.string().min(3).max(16),
  isPlus: z.boolean(),
  isOfficiallyVerified: z.boolean(),
  country: z.string().min(2).max(5).nullable(),
  languages: z.array(z.string().min(1).max(16)).max(10),
  privacy: ProfilePrivacySchema,
  trophySummary: TrophySummarySchema.nullable(),
});
export type Profile = z.infer<typeof ProfileSchema>;
