import type { RarityTier, TrophyType } from "@beplatinum/design-tokens";

export type PlatformType = "PS5" | "PS4" | "PS3" | "PSVITA";

export interface TrophyTotals {
  readonly platinum: number;
  readonly gold: number;
  readonly silver: number;
  readonly bronze: number;
  readonly total: number;
}

export interface UserProfileMock {
  readonly psnId: string;
  readonly displayName: string;
  readonly level: number;
  readonly levelProgress: number;
  readonly avatarInitials: string;
  readonly avatarAccent: string;
  readonly trophyTotals: TrophyTotals;
  readonly avgRarity: number;
  readonly completionRate: number;
  readonly activeGamesCount: number;
}

export interface TrophyMock {
  readonly id: string;
  readonly gameId: string;
  readonly title: string;
  readonly description: string;
  readonly type: TrophyType;
  readonly rarityPercent: number;
  readonly rarityTier: RarityTier;
  readonly unlocked: boolean;
  readonly unlockedAt?: string;
  readonly hidden: boolean;
}

export interface GameMock {
  readonly id: string;
  readonly title: string;
  readonly platform: PlatformType;
  readonly coverAccent: string;
  readonly coverSecondary: string;
  readonly coverMonogram: string;
  readonly progressPercent: number;
  readonly earnedTrophies: number;
  readonly totalTrophies: number;
  readonly earnedByType: TrophyTotals;
  readonly hasPlatinum: boolean;
  readonly estimatedHoursLeft: number;
  readonly difficulty: number;
  readonly lastPlayedAt: string;
  readonly trophies: readonly TrophyMock[];
}

export interface RoadmapStepMock {
  readonly id: string;
  readonly label: string;
  readonly trophyType: TrophyType;
  readonly completed: boolean;
}

export interface RoadmapItemMock {
  readonly id: string;
  readonly gameId: string;
  readonly gameTitle: string;
  readonly platform: PlatformType;
  readonly difficulty: number;
  readonly estimatedHours: number;
  readonly progressPercent: number;
  readonly missableAlert?: string;
  readonly notes: string;
  readonly steps: readonly RoadmapStepMock[];
}

export interface FriendMock {
  readonly id: string;
  readonly psnId: string;
  readonly level: number;
  readonly avatarInitials: string;
  readonly avatarAccent: string;
  readonly statusText: string;
  readonly isOnline: boolean;
  readonly trophyTotals: TrophyTotals;
  readonly avgRarity: number;
  readonly completionRate: number;
  readonly sharedPlatinums: number;
}
