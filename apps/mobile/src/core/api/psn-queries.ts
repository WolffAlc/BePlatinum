import React, { createContext, useContext, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  CompareProfilesResponse,
  Game,
  GetProfileResponse,
  GetProfileStatsResponse,
  GetTitleTrophiesResponse,
  GetTitlesResponse,
  Trophy,
  TrophyServiceName,
} from "@beplatinum/shared";
import { APP_CONFIG } from "@/core/config";
import { ApiClientError, bePlatinumApi } from "@/core/api/client";
import { loadDevMocks } from "@/mocks/dev-only";
import type { GameMock, TrophyMock } from "@/mocks/types";

interface DataSourceContextValue {
  readonly useMocks: boolean;
  readonly setUseMocks: (value: boolean) => void;
  readonly activePsnId: string;
  readonly setActivePsnId: (psnId: string) => void;
}

const DataSourceContext = createContext<DataSourceContextValue | null>(null);

export function DataSourceProvider({
  children,
}: {
  readonly children: React.ReactNode;
}): React.JSX.Element {
  const [useMocksState, setUseMocksState] = useState<boolean>(APP_CONFIG.defaultUseMocks);
  const [activePsnId, setActivePsnId] = useState<string>(APP_CONFIG.defaultPsnId);
  const value = useMemo(
    () => ({
      useMocks: APP_CONFIG.isDev ? useMocksState : false,
      setUseMocks: (next: boolean) => {
        if (!APP_CONFIG.isDev) return;
        setUseMocksState(next);
      },
      activePsnId,
      setActivePsnId: (next: string) => setActivePsnId(next.trim()),
    }),
    [activePsnId, useMocksState],
  );
  return React.createElement(DataSourceContext.Provider, { value }, children);
}

export function useDataSource(): DataSourceContextValue {
  const ctx = useContext(DataSourceContext);
  if (ctx) return ctx;
  return {
    useMocks: APP_CONFIG.defaultUseMocks,
    setUseMocks: () => {},
    activePsnId: APP_CONFIG.defaultPsnId,
    setActivePsnId: () => {},
  };
}

function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiClientError) {
    if (
      error.code === "VALIDATION_ERROR" ||
      error.code === "PSN_PROFILE_NOT_FOUND" ||
      error.code === "PSN_PROFILE_PRIVATE" ||
      error.code === "PSN_RATE_LIMITED"
    ) {
      return false;
    }
  }
  return failureCount < 1;
}

function mockProfileResponse(psnId: string): GetProfileResponse {
  const mocks = loadDevMocks();
  const profile = mocks?.userProfile;
  return {
    data: {
      psnId,
      isPlus: true,
      isOfficiallyVerified: false,
      country: "BR",
      languages: ["pt-BR"],
      privacy: "public",
      trophySummary: {
        level: profile?.level ?? 1,
        progress: profile?.levelProgress ?? 0,
        tier: 4,
        earnedTrophies: {
          platinum: profile?.trophyTotals.platinum ?? 0,
          gold: profile?.trophyTotals.gold ?? 0,
          silver: profile?.trophyTotals.silver ?? 0,
          bronze: profile?.trophyTotals.bronze ?? 0,
        },
        totalEarned: profile?.trophyTotals.total ?? 0,
      },
    },
    meta: {
      source: "mock",
      cachedAt: new Date().toISOString(),
      stale: false,
      staleReason: null,
    },
  };
}

function mockTitlesResponse(): GetTitlesResponse {
  const mocks = loadDevMocks();
  const titles: Game[] = (mocks?.games ?? []).map((g) => ({
    communicationId: g.id,
    serviceName: g.platform === "PS5" ? "trophy2" : "trophy",
    title: g.title,
    platforms: [g.platform],
    progressPercent: g.progressPercent,
    hasTrophyGroups: false,
    definedTrophies: {
      platinum: 1,
      gold: g.earnedByType.gold + 1,
      silver: g.earnedByType.silver + 2,
      bronze: Math.max(0, g.totalTrophies - g.earnedByType.gold - g.earnedByType.silver - 4),
    },
    earnedTrophies: {
      platinum: g.earnedByType.platinum,
      gold: g.earnedByType.gold,
      silver: g.earnedByType.silver,
      bronze: g.earnedByType.bronze,
    },
    hasPlatinum: g.hasPlatinum,
    lastUpdatedAt: new Date().toISOString(),
  }));

  return {
    data: {
      totalItemCount: titles.length,
      nextOffset: null,
      previousOffset: null,
      titles,
    },
    meta: {
      source: "mock",
      cachedAt: new Date().toISOString(),
      stale: false,
      staleReason: null,
    },
  };
}

function mockTrophiesResponse(titleId: string): GetTitleTrophiesResponse {
  const mocks = loadDevMocks();
  const games = mocks?.games ?? [];
  const game = games.find((g) => g.id === titleId) ?? games[0];
  const trophies: Trophy[] = (game?.trophies ?? []).map((t, index) => ({
    trophyId: index,
    groupId: "default",
    type: t.type,
    name: t.title,
    detail: t.description,
    hidden: t.hidden,
    earned: t.unlocked,
    earnedAt: t.unlocked ? new Date().toISOString() : null,
    progressTargetValue: null,
    currentProgress: null,
    progressRate: null,
    rarity: {
      tier: t.rarityTier,
      label: t.rarityTier,
      earnedRatePercent: t.rarityPercent,
    },
  }));

  return {
    data: {
      communicationId: game?.id ?? titleId,
      trophySetVersion: "01.00",
      hasTrophyGroups: false,
      totalItemCount: trophies.length,
      nextOffset: null,
      previousOffset: null,
      lastUpdatedAt: new Date().toISOString(),
      trophies,
    },
    meta: {
      source: "mock",
      cachedAt: new Date().toISOString(),
      stale: false,
      staleReason: null,
    },
  };
}

function mockProfileStatsResponse(psnId: string): GetProfileStatsResponse {
  const mocks = loadDevMocks();
  const profile = mocks?.userProfile;
  const totals = profile?.trophyTotals ?? {
    platinum: 0,
    gold: 0,
    silver: 0,
    bronze: 0,
    total: 0,
  };
  const total = Math.max(1, totals.total);
  const pct = (v: number) => Number(((v / total) * 100).toFixed(1));
  const games = mocks?.games ?? [];
  const avgCompletion =
    games.length > 0
      ? Number(
          (games.reduce((acc, g) => acc + g.progressPercent, 0) / games.length).toFixed(1),
        )
      : null;

  return {
    data: {
      psnId,
      isPlus: true,
      isOfficiallyVerified: false,
      country: "BR",
      languages: ["pt-BR"],
      privacy: "public",
      trophySummary: {
        level: profile?.level ?? 1,
        progress: profile?.levelProgress ?? 0,
        tier: 4,
        earnedTrophies: {
          platinum: totals.platinum,
          gold: totals.gold,
          silver: totals.silver,
          bronze: totals.bronze,
        },
        totalEarned: totals.total,
      },
      stats: {
        totalEarned: totals.total,
        distributionPercent: {
          platinum: pct(totals.platinum),
          gold: pct(totals.gold),
          silver: pct(totals.silver),
          bronze: pct(totals.bronze),
        },
        cachedTitlesCount: games.length,
        platinumGamesCount: games.filter((g) => g.hasPlatinum).length,
        averageCompletionPercent: avgCompletion,
        averageRarityPercent: profile?.avgRarity ?? null,
        raritySampleCount: games.reduce((acc, g) => acc + g.trophies.length, 0),
      },
    },
    meta: {
      source: "mock",
      cachedAt: new Date().toISOString(),
      stale: false,
      staleReason: null,
    },
  };
}

function mockCompareResponse(
  primaryPsnId: string,
  secondaryPsnId: string,
): CompareProfilesResponse {
  const mocks = loadDevMocks();
  const mine = mocks?.userProfile;
  const friend =
    mocks?.friends.find((f) => f.psnId.toLowerCase() === secondaryPsnId.toLowerCase()) ??
    mocks?.friends[0];
  const myLevel = mine?.level ?? 300;
  const myPlat = mine?.trophyTotals.platinum ?? 40;
  const myTotal = mine?.trophyTotals.total ?? 1800;
  const friendLevel = friend?.level ?? 250;
  const friendPlat = friend?.trophyTotals.platinum ?? 30;
  const friendTotal = friend?.trophyTotals.total ?? 1400;

  return {
    data: {
      primary: {
        psnId: primaryPsnId,
        isPlus: true,
        isOfficiallyVerified: false,
        trophySummary: {
          level: myLevel,
          progress: mine?.levelProgress ?? 60,
          earnedTrophies: {
            platinum: myPlat,
            gold: mine?.trophyTotals.gold ?? 150,
            silver: mine?.trophyTotals.silver ?? 450,
            bronze: mine?.trophyTotals.bronze ?? 1160,
          },
          totalEarned: myTotal,
        },
        cachedTitlesCount: mocks?.games.length ?? 0,
        platinumGamesCount: mocks?.games.filter((g) => g.hasPlatinum).length ?? 0,
        averageProgressPercent: mine?.completionRate ?? 74,
      },
      secondary: {
        psnId: friend?.psnId ?? secondaryPsnId,
        isPlus: true,
        isOfficiallyVerified: false,
        trophySummary: {
          level: friendLevel,
          progress: 50,
          earnedTrophies: {
            platinum: friendPlat,
            gold: Math.round(friendTotal * 0.1),
            silver: Math.round(friendTotal * 0.25),
            bronze: Math.max(0, friendTotal - friendPlat - Math.round(friendTotal * 0.35)),
          },
          totalEarned: friendTotal,
        },
        cachedTitlesCount: mocks?.games.length ?? 0,
        platinumGamesCount: friendPlat,
        averageProgressPercent: friend?.completionRate ?? 68,
      },
      leaders: {
        level: myLevel > friendLevel ? "primary" : myLevel < friendLevel ? "secondary" : "tie",
        platinum: myPlat > friendPlat ? "primary" : myPlat < friendPlat ? "secondary" : "tie",
        totalTrophies: myTotal > friendTotal ? "primary" : myTotal < friendTotal ? "secondary" : "tie",
        averageProgress: "primary",
      },
      commonGames: (mocks?.games ?? []).slice(0, 4).map((g, idx) => ({
        communicationId: `NPWR2108${idx}_00`,
        serviceName: "trophy2" as const,
        title: g.title,
        platforms: [g.platform],
        primaryProgressPercent: g.progressPercent,
        secondaryProgressPercent: Math.max(15, g.progressPercent - 12),
        primaryEarnedCount: g.earnedTrophies,
        secondaryEarnedCount: Math.max(1, g.earnedTrophies - 5),
        totalTrophies: g.totalTrophies,
        leader: "primary" as const,
      })),
    },
    meta: {
      source: "mock",
      cachedAt: new Date().toISOString(),
      stale: false,
      staleReason: null,
    },
  };
}

export function usePsnProfileQuery(psnId: string) {
  const { useMocks } = useDataSource();
  const normalized = psnId.trim();

  return useQuery({
    queryKey: ["psn", "profile", normalized, useMocks ? "mock" : "api"],
    enabled: normalized.length >= 3,
    retry: shouldRetryQuery,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      if (useMocks) return mockProfileResponse(normalized);
      return bePlatinumApi.getProfile(normalized);
    },
  });
}

export function usePsnTitlesQuery(
  psnId: string,
  limit = 25,
  offset = 0,
  enabled = true,
) {
  const { useMocks } = useDataSource();
  const normalized = psnId.trim();

  return useQuery({
    queryKey: ["psn", "titles", normalized, limit, offset, useMocks ? "mock" : "api"],
    enabled: enabled && normalized.length >= 3,
    retry: shouldRetryQuery,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      if (useMocks) return mockTitlesResponse();
      return bePlatinumApi.getTitles(normalized, { limit, offset });
    },
  });
}

export function usePsnTitleTrophiesQuery(
  psnId: string,
  titleId: string,
  serviceName: TrophyServiceName = "trophy2",
) {
  const { useMocks } = useDataSource();
  const normalized = psnId.trim();

  return useQuery({
    queryKey: ["psn", "trophies", normalized, titleId, serviceName, useMocks ? "mock" : "api"],
    enabled: normalized.length >= 3 && titleId.length > 0,
    retry: shouldRetryQuery,
    staleTime: 15 * 60 * 1000,
    queryFn: async () => {
      if (useMocks) return mockTrophiesResponse(titleId);
      return bePlatinumApi.getTitleTrophies(normalized, titleId, {
        serviceName,
        limit: 50,
        offset: 0,
      });
    },
  });
}

export function usePsnProfileStatsQuery(psnId: string, enabled = true) {
  const { useMocks } = useDataSource();
  const normalized = psnId.trim();

  return useQuery({
    queryKey: ["psn", "stats", normalized, useMocks ? "mock" : "api"],
    enabled: enabled && normalized.length >= 3,
    retry: shouldRetryQuery,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      if (useMocks) return mockProfileStatsResponse(normalized);
      return bePlatinumApi.getProfileStats(normalized);
    },
  });
}

export function usePsnCompareQuery(
  primaryPsnId: string,
  secondaryPsnId: string,
  enabled = true,
) {
  const { useMocks } = useDataSource();
  const normA = primaryPsnId.trim();
  const normB = secondaryPsnId.trim();

  return useQuery({
    queryKey: ["psn", "compare", normA.toLowerCase(), normB.toLowerCase(), useMocks ? "mock" : "api"],
    enabled:
      enabled &&
      normA.length >= 3 &&
      normB.length >= 3 &&
      normA.toLowerCase() !== normB.toLowerCase(),
    retry: shouldRetryQuery,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      if (useMocks) return mockCompareResponse(normA, normB);
      return bePlatinumApi.compareProfiles(normA, normB);
    },
  });
}

const ACCENT_PALETTE = ["#2E6BFF", "#00E5FF", "#A855F7", "#FFC83D", "#22C55E"] as const;

export function mapDomainGameToCard(
  game: Game,
  index: number,
): Pick<
  GameMock,
  | "id"
  | "title"
  | "platform"
  | "coverAccent"
  | "coverSecondary"
  | "coverMonogram"
  | "progressPercent"
  | "earnedTrophies"
  | "totalTrophies"
  | "hasPlatinum"
  | "estimatedHoursLeft"
> & { readonly serviceName: TrophyServiceName } {
  const words = game.title
    .replace(/[^A-Za-z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const monogram =
    words.length >= 2
      ? `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase()
      : (game.title.slice(0, 2) || "BP").toUpperCase();

  const totalTrophies =
    game.definedTrophies.platinum +
    game.definedTrophies.gold +
    game.definedTrophies.silver +
    game.definedTrophies.bronze;

  const earnedTrophies =
    game.earnedTrophies.platinum +
    game.earnedTrophies.gold +
    game.earnedTrophies.silver +
    game.earnedTrophies.bronze;

  const firstKnown = game.platforms.find(
    (p): p is GameMock["platform"] =>
      p === "PS5" || p === "PS4" || p === "PS3" || p === "PSVITA",
  );
  const primaryPlatform = firstKnown ?? "PS4";

  return {
    id: game.communicationId,
    serviceName: game.serviceName,
    title: game.title,
    platform: primaryPlatform,
    coverAccent: ACCENT_PALETTE[index % ACCENT_PALETTE.length] ?? "#2E6BFF",
    coverSecondary: "#17213B",
    coverMonogram: monogram,
    progressPercent: game.progressPercent,
    earnedTrophies,
    totalTrophies,
    hasPlatinum: game.hasPlatinum,
    estimatedHoursLeft: 0,
  };
}

export function mapDomainTrophyToCard(trophy: Trophy, gameId: string): TrophyMock {
  return {
    id: `${gameId}-${trophy.trophyId}`,
    gameId,
    title: trophy.name,
    description: trophy.detail || "Sem descrição disponível.",
    type: trophy.type,
    rarityPercent: trophy.rarity.earnedRatePercent,
    rarityTier: trophy.rarity.tier,
    unlocked: trophy.earned,
    unlockedAt: trophy.earnedAt ? new Date(trophy.earnedAt).toLocaleDateString("pt-BR") : undefined,
    hidden: trophy.hidden,
  };
}
