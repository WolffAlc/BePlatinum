import { describe, expect, it } from "vitest";
import { normalizeRarity } from "./rarity";
import { ProfileSchema } from "./profile";
import {
  PaginationQuerySchema,
  PsnIdSchema,
  TitleIdSchema,
  TitleTrophiesQuerySchema,
} from "../contracts/v1/psn";

describe("normalizeRarity", () => {
  it("normalizes real PSN earned rates into the 5 Design System tiers", () => {
    expect(normalizeRarity("0.1", 0)).toEqual({
      tier: "ultraRare",
      label: "Ultra raro",
      earnedRatePercent: 0.1,
    });
    expect(normalizeRarity("10.1", 1)).toEqual({
      tier: "veryRare",
      label: "Muito raro",
      earnedRatePercent: 10.1,
    });
    expect(normalizeRarity("26.8", 2)).toEqual({
      tier: "rare",
      label: "Raro",
      earnedRatePercent: 26.8,
    });
    expect(normalizeRarity("56.5", 3)).toEqual({
      tier: "uncommon",
      label: "Incomum",
      earnedRatePercent: 56.5,
    });
    expect(normalizeRarity("96.1", 3)).toEqual({
      tier: "common",
      label: "Comum",
      earnedRatePercent: 96.1,
    });
  });

  it("falls back cleanly when earned rate is missing", () => {
    expect(normalizeRarity(undefined, 0).tier).toBe("ultraRare");
    expect(normalizeRarity(null, 1).tier).toBe("veryRare");
    expect(normalizeRarity("", 2).tier).toBe("rare");
    expect(normalizeRarity(undefined, 3).tier).toBe("common");
  });
});

describe("PsnIdSchema", () => {
  it("validates PSN IDs according to PlayStation rules", () => {
    expect(PsnIdSchema.safeParse("Wolf_Alc-01").success).toBe(true);
    expect(PsnIdSchema.safeParse("ab").success).toBe(false);
    expect(PsnIdSchema.safeParse("1invalid").success).toBe(false);
    expect(PsnIdSchema.safeParse("bad id!").success).toBe(false);
  });

  it("strips accountId from public ProfileSchema (SEC-20)", () => {
    const parsed = ProfileSchema.parse({
      psnId: "Wolf_Alc-01",
      accountId: "1234567890",
      isPlus: true,
      isOfficiallyVerified: false,
      country: "BR",
      languages: ["pt-BR"],
      privacy: "public",
      trophySummary: null,
    });
    expect("accountId" in parsed).toBe(false);
  });

  it("bounds offset, trophyGroupId and titleId strictly (SEC-18 / RT-01 / RT-09)", () => {
    expect(PaginationQuerySchema.safeParse({ limit: 25, offset: 10_001 }).success).toBe(false);
    expect(PaginationQuerySchema.safeParse({ limit: 25, offset: 10_000 }).success).toBe(true);
    expect(TitleTrophiesQuerySchema.safeParse({ trophyGroupId: "all" }).success).toBe(true);
    expect(TitleTrophiesQuerySchema.safeParse({ trophyGroupId: "default" }).success).toBe(true);
    expect(TitleTrophiesQuerySchema.safeParse({ trophyGroupId: "001" }).success).toBe(true);
    expect(TitleTrophiesQuerySchema.safeParse({ trophyGroupId: "ALL" }).success).toBe(false);
    expect(TitleTrophiesQuerySchema.safeParse({ trophyGroupId: "../secret" }).success).toBe(false);
    expect(TitleIdSchema.safeParse("NPWR21085_00").success).toBe(true);
    expect(TitleIdSchema.safeParse("npwr21085_00").success).toBe(false);
    expect(TitleIdSchema.safeParse("bad/title").success).toBe(false);
    expect(normalizeRarity(5.04, 1).tier).toBe("ultraRare");
    expect(normalizeRarity(5.04, 1).earnedRatePercent).toBe(5.0);
  });
});
