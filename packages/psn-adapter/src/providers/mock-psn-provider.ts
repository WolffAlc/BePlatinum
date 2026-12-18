import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PsnProfileNotFoundError, PsnProfilePrivateError, PsnRateLimitError } from "../errors";
import {
  mapRawProfileToDomain,
  mapRawTitleToDomain,
  mergeTitleTrophies,
  type RawTitleTrophyDefinition,
  type RawTrophyTitle,
  type RawUserEarnedTrophy,
} from "../mappers";
import type {
  GetTitleTrophiesPage,
  GetTitlesOptions,
  GetTitlesPage,
  GetTrophiesForTitleOptions,
  PsnAuthHealth,
  PsnProvider,
  ResolvedPsnProfile,
} from "../provider";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_FIXTURES_DIR = path.resolve(__dirname, "../../fixtures");

interface PublicProfileFixture {
  readonly searchMetadata: {
    readonly accountId: string;
    readonly onlineId: string;
    readonly isPsPlus?: boolean;
    readonly country?: string | null;
    readonly language?: string;
  } | null;
  readonly accountProfile: {
    readonly onlineId: string;
    readonly isPlus?: boolean;
    readonly isOfficiallyVerified?: boolean;
    readonly languages?: string[];
  } | null;
  readonly trophySummary: {
    readonly accountId: string;
    readonly trophyLevel: number | string;
    readonly trophyPoint?: number;
    readonly progress: number;
    readonly tier?: number;
    readonly earnedTrophies: {
      readonly platinum: number;
      readonly gold: number;
      readonly silver: number;
      readonly bronze: number;
    };
  } | null;
}

interface TitlesFixture {
  readonly totalItemCount: number;
  readonly nextOffset?: number;
  readonly previousOffset?: number;
  readonly trophyTitles: RawTrophyTitle[];
}

interface TitleTrophiesFixture {
  readonly trophySetVersion: string;
  readonly hasTrophyGroups: boolean;
  readonly totalItemCount: number;
  readonly nextOffset?: number;
  readonly previousOffset?: number;
  readonly trophies: RawTitleTrophyDefinition[];
}

interface UserEarnedTrophiesFixture {
  readonly lastUpdatedDateTime?: string;
  readonly trophies: RawUserEarnedTrophy[];
}

/**
 * Provider determinístico baseado nas fixtures reais anonimizadas do spike.
 */
export class MockPsnProvider implements PsnProvider {
  readonly providerName = "mock-psn-fixtures";
  private readonly fixturesDir: string;

  constructor(fixturesDir = DEFAULT_FIXTURES_DIR) {
    this.fixturesDir = fixturesDir;
  }

  getAuthHealth(): PsnAuthHealth {
    return {
      status: "mock",
      expiresAt: null,
      hoursRemaining: null,
    };
  }

  private readJson<T>(fileName: string): T {
    const filePath = path.join(this.fixturesDir, fileName);
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  }

  async getProfile(psnId: string): Promise<ResolvedPsnProfile> {
    if (psnId.toLowerCase() === "stale_player_01") {
      throw new PsnRateLimitError(30);
    }
    if (psnId.toLowerCase() === "not_found_user") {
      throw new PsnProfileNotFoundError(psnId);
    }
    if (psnId.toLowerCase() === "priv_player_01") {
      return mapRawProfileToDomain({
        psnId: "priv_player_01",
        accountId: "anon-priv_player_01",
        isPlus: false,
        isOfficiallyVerified: false,
        country: "BR",
        languages: ["pt-BR"],
        trophySummary: null,
      });
    }

    if (psnId.toLowerCase() === "player_public_02") {
      return mapRawProfileToDomain({
        psnId: "player_public_02",
        accountId: "anon-player_public_02",
        isPlus: true,
        isOfficiallyVerified: false,
        country: "BR",
        languages: ["pt-BR", "en"],
        trophySummary: {
          trophyLevel: 284,
          trophyPoint: 68420,
          progress: 48,
          tier: 3,
          earnedTrophies: {
            platinum: 42,
            gold: 188,
            silver: 540,
            bronze: 1620,
          },
        },
      });
    }

    const fixture = this.readJson<PublicProfileFixture>("profile-public.json");
    return mapRawProfileToDomain({
      psnId: fixture.accountProfile?.onlineId ?? psnId,
      accountId: fixture.trophySummary?.accountId ?? "anon-player_public_01",
      isPlus: fixture.accountProfile?.isPlus ?? fixture.searchMetadata?.isPsPlus ?? false,
      isOfficiallyVerified: fixture.accountProfile?.isOfficiallyVerified ?? false,
      country: fixture.searchMetadata?.country ?? null,
      languages: fixture.accountProfile?.languages ?? [],
      trophySummary: fixture.trophySummary,
    });
  }

  async getTitles(accountId: string, options?: GetTitlesOptions): Promise<GetTitlesPage> {
    if (accountId === "anon-stale_player_01") {
      throw new PsnRateLimitError(30);
    }
    if (accountId === "anon-priv_player_01") {
      throw new PsnProfilePrivateError(accountId);
    }
    const fixture = this.readJson<TitlesFixture>("titles.json");
    const offset = options?.offset ?? 0;
    const limit = options?.limit ?? 25;
    const sliced = fixture.trophyTitles.slice(offset, offset + limit).map(mapRawTitleToDomain);

    if (accountId === "anon-player_public_02") {
      const varied = sliced.map((g, idx) => ({
        ...g,
        progressPercent: idx === 0 ? 94 : Math.max(12, (g.progressPercent + 17) % 100),
        hasPlatinum: idx === 0 ? false : idx % 2 === 1,
      }));
      return {
        totalItemCount: fixture.totalItemCount,
        nextOffset: offset + limit < fixture.trophyTitles.length ? offset + limit : null,
        previousOffset: offset > 0 ? Math.max(0, offset - limit) : null,
        titles: varied,
      };
    }

    return {
      totalItemCount: fixture.totalItemCount,
      nextOffset: offset + limit < fixture.trophyTitles.length ? offset + limit : null,
      previousOffset: offset > 0 ? Math.max(0, offset - limit) : null,
      titles: sliced,
    };
  }

  async getTrophiesForTitle(
    accountId: string,
    communicationId: string,
    options?: GetTrophiesForTitleOptions,
  ): Promise<GetTitleTrophiesPage> {
    if (accountId === "anon-stale_player_01") {
      throw new PsnRateLimitError(30);
    }
    if (accountId === "anon-priv_player_01") {
      throw new PsnProfilePrivateError(accountId);
    }
    const defs = this.readJson<TitleTrophiesFixture>("title-trophies.json");
    const earned = this.readJson<UserEarnedTrophiesFixture>("user-earned-trophies.json");
    const offset = options?.offset ?? 0;
    const limit = options?.limit ?? 50;

    const merged = mergeTitleTrophies(defs.trophies, earned.trophies);
    const sliced = merged.slice(offset, offset + limit);

    return {
      communicationId,
      trophySetVersion: defs.trophySetVersion,
      hasTrophyGroups: defs.hasTrophyGroups,
      totalItemCount: defs.totalItemCount,
      nextOffset: offset + limit < merged.length ? offset + limit : null,
      previousOffset: offset > 0 ? Math.max(0, offset - limit) : null,
      lastUpdatedAt: earned.lastUpdatedDateTime ?? null,
      trophies: sliced,
    };
  }
}
