import { z } from "zod";

export const RarityTierSchema = z.enum(["common", "uncommon", "rare", "veryRare", "ultraRare"]);

export type RarityTier = z.infer<typeof RarityTierSchema>;

export const RARITY_TIER_LABELS: Record<RarityTier, string> = {
  common: "Comum",
  uncommon: "Incomum",
  rare: "Raro",
  veryRare: "Muito raro",
  ultraRare: "Ultra raro",
};

export const RaritySchema = z.object({
  tier: RarityTierSchema,
  label: z.string().min(1),
  earnedRatePercent: z.number().min(0).max(100),
});

export type Rarity = z.infer<typeof RaritySchema>;

/**
 * Normaliza o percentual real de obtenção (ex.: "0.1", "26.8", "96.1")
 * ou o enum bruto da PSN (0..3) para as 5 faixas do Design System.
 */
export function normalizeRarity(
  earnedRateRaw?: string | number | null,
  psnRareCode?: number | null,
): Rarity {
  let percent: number;
  if (typeof earnedRateRaw === "number" && Number.isFinite(earnedRateRaw)) {
    percent = Math.max(0, Math.min(100, earnedRateRaw));
  } else if (typeof earnedRateRaw === "string" && earnedRateRaw.trim().length > 0) {
    const parsed = Number(earnedRateRaw);
    percent = Number.isFinite(parsed)
      ? Math.max(0, Math.min(100, parsed))
      : fallbackPercentFromCode(psnRareCode);
  } else {
    percent = fallbackPercentFromCode(psnRareCode);
  }

  const roundedPercent = Number(percent.toFixed(1));

  let tier: RarityTier;
  if (roundedPercent <= 5.0) {
    tier = "ultraRare";
  } else if (roundedPercent <= 15.0) {
    tier = "veryRare";
  } else if (roundedPercent <= 35.0) {
    tier = "rare";
  } else if (roundedPercent <= 65.0) {
    tier = "uncommon";
  } else {
    tier = "common";
  }

  return {
    tier,
    label: RARITY_TIER_LABELS[tier],
    earnedRatePercent: roundedPercent,
  };
}

function fallbackPercentFromCode(psnRareCode?: number | null): number {
  switch (psnRareCode) {
    case 0:
      return 2.5; // UltraRare
    case 1:
      return 10.0; // VeryRare
    case 2:
      return 25.0; // Rare
    default:
      return 75.0; // Common
  }
}
