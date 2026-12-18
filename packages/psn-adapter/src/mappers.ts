import {
  GameSchema,
  ProfileSchema,
  TrophySchema,
  normalizeRarity,
  type Game,
  type Platform,
  type Trophy,
  type TrophyCounts,
  type TrophySummary,
} from "@beplatinum/shared";
import type { ResolvedPsnProfile } from "./provider";

export interface RawProfileBundle {
  readonly psnId: string;
  readonly accountId: string;
  readonly isPlus?: boolean;
  readonly isOfficiallyVerified?: boolean;
  readonly country?: string | null;
  readonly languages?: readonly string[];
  readonly trophySummary?: {
    readonly trophyLevel?: number | string;
    readonly level?: number | string;
    readonly progress?: number;
    readonly tier?: number;
    readonly trophyPoint?: number;
    readonly earnedTrophies?: Partial<TrophyCounts>;
  } | null;
}

export interface RawTrophyTitle {
  readonly npServiceName: "trophy" | "trophy2";
  readonly npCommunicationId: string;
  readonly trophyTitleName: string;
  readonly trophyTitlePlatform?: string;
  readonly hasTrophyGroups?: boolean;
  readonly trophyGroupCount?: number;
  readonly definedTrophies?: Partial<TrophyCounts>;
  readonly earnedTrophies?: Partial<TrophyCounts>;
  readonly progress?: number;
  readonly lastUpdatedDateTime?: string;
}

export interface RawTitleTrophyDefinition {
  readonly trophyId: number;
  readonly trophyHidden?: boolean;
  readonly trophyType: "platinum" | "gold" | "silver" | "bronze";
  readonly trophyName?: string;
  readonly trophyDetail?: string;
  readonly trophyGroupId?: string;
  readonly trophyProgressTargetValue?: string;
}

export interface RawUserEarnedTrophy {
  readonly trophyId: number;
  readonly trophyHidden?: boolean;
  readonly earned?: boolean;
  readonly earnedDateTime?: string;
  readonly trophyType?: "platinum" | "gold" | "silver" | "bronze";
  readonly trophyRare?: number;
  readonly trophyEarnedRate?: string;
  readonly progress?: string;
  readonly progressRate?: number;
}

function normalizeCounts(counts?: Partial<TrophyCounts>): TrophyCounts {
  return {
    platinum: counts?.platinum ?? 0,
    gold: counts?.gold ?? 0,
    silver: counts?.silver ?? 0,
    bronze: counts?.bronze ?? 0,
  };
}

export function normalizePlatforms(rawPlatform?: string): Platform[] {
  if (!rawPlatform) return ["UNKNOWN"];
  const tokens = rawPlatform
    .split(",")
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);

  const mapped: Platform[] = tokens.map((token) => {
    if (token === "PS5" || token === "PS4" || token === "PS3" || token === "PSVITA") {
      return token;
    }
    return "UNKNOWN";
  });

  return mapped.length > 0 ? mapped : ["UNKNOWN"];
}

export function mapRawProfileToDomain(raw: RawProfileBundle): ResolvedPsnProfile {
  let summary: TrophySummary | null = null;
  if (raw.trophySummary) {
    const rawLevel = raw.trophySummary.trophyLevel ?? raw.trophySummary.level;
    const numericLevel = typeof rawLevel === "string" ? Number(rawLevel) : rawLevel;
    const earned = normalizeCounts(raw.trophySummary.earnedTrophies);
    const totalEarned = earned.platinum + earned.gold + earned.silver + earned.bronze;

    if (typeof numericLevel === "number" && Number.isFinite(numericLevel) && numericLevel >= 1) {
      summary = {
        level: Math.trunc(numericLevel),
        progress: raw.trophySummary.progress ?? 0,
        tier: raw.trophySummary.tier,
        totalPoints: raw.trophySummary.trophyPoint,
        earnedTrophies: earned,
        totalEarned,
      };
    }
  }

  const accountId = raw.accountId.trim();
  if (!accountId) {
    throw new Error("accountId ausente no mapeamento interno de perfil PSN");
  }

  const publicProfile = ProfileSchema.parse({
    psnId: raw.psnId,
    isPlus: Boolean(raw.isPlus),
    isOfficiallyVerified: Boolean(raw.isOfficiallyVerified),
    country: raw.country ?? null,
    languages: [...(raw.languages ?? [])].slice(0, 10),
    privacy: summary ? "public" : "private",
    trophySummary: summary,
  });

  return {
    ...publicProfile,
    accountId,
  };
}

export function mapRawTitleToDomain(raw: RawTrophyTitle): Game {
  const defined = normalizeCounts(raw.definedTrophies);
  const earned = normalizeCounts(raw.earnedTrophies);

  return GameSchema.parse({
    communicationId: raw.npCommunicationId,
    serviceName: raw.npServiceName,
    title: raw.trophyTitleName,
    platforms: normalizePlatforms(raw.trophyTitlePlatform),
    progressPercent: raw.progress ?? 0,
    hasTrophyGroups: Boolean(raw.hasTrophyGroups),
    trophyGroupCount: raw.trophyGroupCount,
    definedTrophies: defined,
    earnedTrophies: earned,
    hasPlatinum: earned.platinum > 0,
    lastUpdatedAt: raw.lastUpdatedDateTime ?? null,
  });
}

export function mergeTitleTrophies(
  definitions: readonly RawTitleTrophyDefinition[],
  earnedList: readonly RawUserEarnedTrophy[],
): Trophy[] {
  const earnedById = new Map<number, RawUserEarnedTrophy>();
  for (const item of earnedList) {
    earnedById.set(item.trophyId, item);
  }

  return definitions.map((def) => {
    const userState = earnedById.get(def.trophyId);
    const earned = Boolean(userState?.earned);
    const rarity = normalizeRarity(userState?.trophyEarnedRate, userState?.trophyRare);

    return TrophySchema.parse({
      trophyId: def.trophyId,
      groupId: def.trophyGroupId ?? "default",
      type: def.trophyType,
      name: def.trophyName ?? `Troféu #${def.trophyId}`,
      detail: def.trophyDetail ?? "",
      hidden: Boolean(def.trophyHidden ?? userState?.trophyHidden),
      earned,
      earnedAt: earned && userState?.earnedDateTime ? userState.earnedDateTime : null,
      progressTargetValue: def.trophyProgressTargetValue ?? null,
      currentProgress: userState?.progress ?? null,
      progressRate: userState?.progressRate ?? null,
      rarity,
    });
  });
}
