import type { PrismaClient } from "@prisma/client";
import {
  DEFAULT_FEATURE_FLAGS,
  FeatureFlagKeySchema,
  FeatureFlagsSchema,
  type FeatureFlagKey,
} from "@beplatinum/shared";
import type { CacheStore } from "../infra/cache";

export interface FlagsRepository {
  getAll(): Promise<Record<FeatureFlagKey, boolean>>;
}

export class PrismaFlagsRepository implements FlagsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getAll(): Promise<Record<FeatureFlagKey, boolean>> {
    const rows = await this.prisma.featureFlag.findMany();
    const result: Record<FeatureFlagKey, boolean> = { ...DEFAULT_FEATURE_FLAGS };
    for (const row of rows) {
      const parsed = FeatureFlagKeySchema.safeParse(row.key);
      if (parsed.success) {
        result[parsed.data] = row.enabled;
      }
    }
    return result;
  }
}

export class InMemoryFlagsRepository implements FlagsRepository {
  constructor(
    private readonly initialFlags: Record<FeatureFlagKey, boolean> = {
      ...DEFAULT_FEATURE_FLAGS,
    },
  ) {}

  async getAll(): Promise<Record<FeatureFlagKey, boolean>> {
    return { ...this.initialFlags };
  }
}

export class FeatureFlagsService {
  private static readonly CACHE_KEY = "beplatinum:v1:flags";
  private static readonly TTL_SECONDS = 60;

  constructor(
    private readonly repo: FlagsRepository,
    private readonly cache: CacheStore,
  ) {}

  async getFlags(): Promise<Record<FeatureFlagKey, boolean>> {
    const cached = await this.cache.get<unknown>(FeatureFlagsService.CACHE_KEY);
    if (cached) {
      const parsed = FeatureFlagsSchema.safeParse(cached.value);
      if (parsed.success) {
        return { ...DEFAULT_FEATURE_FLAGS, ...parsed.data };
      }
      await this.cache.delete(FeatureFlagsService.CACHE_KEY);
    }

    const flags = await this.repo.getAll();
    await this.cache.set(FeatureFlagsService.CACHE_KEY, flags, FeatureFlagsService.TTL_SECONDS);
    return flags;
  }

  async isEnabled(key: FeatureFlagKey): Promise<boolean> {
    const flags = await this.getFlags();
    return flags[key];
  }
}
