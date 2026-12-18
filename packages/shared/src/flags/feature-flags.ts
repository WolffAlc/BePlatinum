import { z } from "zod";

export const FeatureFlagKeySchema = z.enum([
  "psnPublicLookupEnabled",
  "psnNpssoLoginEnabled",
  "roadmapChecklistEnabled",
  "friendsCompareEnabled",
]);

export type FeatureFlagKey = z.infer<typeof FeatureFlagKeySchema>;

export const FeatureFlagsSchema = z.record(FeatureFlagKeySchema, z.boolean());

export const DEFAULT_FEATURE_FLAGS: Record<FeatureFlagKey, boolean> = {
  psnPublicLookupEnabled: true,
  psnNpssoLoginEnabled: false, // Desligado no MVP; apenas em fase posterior após revisão de segurança
  roadmapChecklistEnabled: true,
  friendsCompareEnabled: true,
};
