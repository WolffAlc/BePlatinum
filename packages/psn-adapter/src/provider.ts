import {
  ProfileSchema,
  type Game,
  type Profile,
  type TokenHealthStatus,
  type Trophy,
  type TrophyServiceName,
} from "@beplatinum/shared";

/**
 * Representação interna resolvida pelo adapter.
 * `accountId` NUNCA deve ser exposto em respostas HTTP públicas (`SEC-20`).
 */
export interface ResolvedPsnProfile extends Profile {
  readonly accountId: string;
}

export function toPublicProfile(profile: ResolvedPsnProfile | Profile): Profile {
  return ProfileSchema.parse(profile);
}

export interface PsnAuthHealth {
  readonly status: TokenHealthStatus;
  readonly expiresAt: string | null;
  readonly hoursRemaining: number | null;
  readonly reason?: string;
}

export interface GetTitlesOptions {
  readonly limit?: number;
  readonly offset?: number;
}

export interface GetTitlesPage {
  readonly totalItemCount: number;
  readonly nextOffset: number | null;
  readonly previousOffset: number | null;
  readonly titles: readonly Game[];
}

export interface GetTrophiesForTitleOptions {
  readonly serviceName?: TrophyServiceName;
  readonly trophyGroupId?: string;
  readonly limit?: number;
  readonly offset?: number;
}

export interface GetTitleTrophiesPage {
  readonly communicationId: string;
  readonly trophySetVersion: string;
  readonly hasTrophyGroups: boolean;
  readonly totalItemCount: number;
  readonly nextOffset: number | null;
  readonly previousOffset: number | null;
  readonly lastUpdatedAt: string | null;
  readonly trophies: readonly Trophy[];
}

/**
 * Interface agnóstica de integração PSN.
 * O restante do sistema (apps/api) depende exclusivamente deste contrato.
 */
export interface PsnProvider {
  readonly providerName: string;
  setBeforeUpstreamCallHook?(hook?: () => Promise<void> | void): void;
  warmupAuth?(): Promise<void>;
  getAuthHealth(): PsnAuthHealth;
  getProfile(psnId: string): Promise<ResolvedPsnProfile>;
  getTitles(accountId: string, options?: GetTitlesOptions): Promise<GetTitlesPage>;
  getTrophiesForTitle(
    accountId: string,
    communicationId: string,
    options?: GetTrophiesForTitleOptions,
  ): Promise<GetTitleTrophiesPage>;
}
