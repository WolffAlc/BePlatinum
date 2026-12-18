import type { FriendMock, GameMock, RoadmapItemMock, UserProfileMock } from "./types";

export interface DevMocksBundle {
  readonly userProfile: UserProfileMock;
  readonly games: readonly GameMock[];
  readonly recentUnlocks: readonly {
    readonly id: string;
    readonly gameTitle: string;
    readonly trophyTitle: string;
    readonly type: "platinum" | "gold" | "silver" | "bronze";
    readonly rarityPercent: number;
    readonly rarityTier: "common" | "uncommon" | "rare" | "veryRare" | "ultraRare";
    readonly unlockedAt: string;
  }[];
  readonly roadmapItems: readonly RoadmapItemMock[];
  readonly friends: readonly FriendMock[];
}

/**
 * RT-09: Carrega mocks somente em __DEV__ para permitir remoção por tree-shaking em produção.
 */
export function loadDevMocks(): DevMocksBundle | null {
  if (!__DEV__) {
    return null;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const data = require("./data") as typeof import("./data");
  return {
    userProfile: data.MOCK_USER_PROFILE,
    games: data.MOCK_GAMES,
    recentUnlocks: data.MOCK_RECENT_UNLOCKS,
    roadmapItems: data.MOCK_ROADMAP_ITEMS,
    friends: data.MOCK_FRIENDS,
  };
}
