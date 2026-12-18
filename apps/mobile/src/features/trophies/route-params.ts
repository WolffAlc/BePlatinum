import { z } from "zod";
import { PsnIdSchema, TitleIdSchema, TrophyServiceNameSchema, type TrophyServiceName } from "@beplatinum/shared";

export interface RawGameDetailParams {
  readonly id?: string | string[];
  readonly psnId?: string | string[];
  readonly serviceName?: string | string[];
  readonly title?: string | string[];
}

export interface ParsedGameDetailParams {
  readonly valid: boolean;
  readonly gameId: string;
  readonly psnId: string;
  readonly serviceName: TrophyServiceName;
  readonly headerTitle: string;
}

export function pickFirstParam(value: string | string[] | undefined): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return undefined;
}

const SafeDisplayTitleSchema = z
  .string()
  .transform((v) => v.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 120));

export function parseGameDetailParams(
  params: RawGameDetailParams,
  fallbackPsnId: string,
): ParsedGameDetailParams {
  const rawId = pickFirstParam(params.id) ?? "";
  const rawPsnId = pickFirstParam(params.psnId) ?? fallbackPsnId;
  const rawService = pickFirstParam(params.serviceName) ?? "trophy2";
  const rawTitle = pickFirstParam(params.title);

  const parsedGameId = TitleIdSchema.safeParse(rawId);
  const parsedPsnId = PsnIdSchema.safeParse(rawPsnId);
  const parsedService = TrophyServiceNameSchema.safeParse(rawService);
  const parsedTitle =
    rawTitle !== undefined ? SafeDisplayTitleSchema.safeParse(rawTitle) : null;

  const gameId = parsedGameId.success ? parsedGameId.data : "";
  const psnId = parsedPsnId.success ? parsedPsnId.data : "";
  const serviceName: TrophyServiceName = parsedService.success ? parsedService.data : "trophy2";
  const safeTitle =
    parsedTitle && parsedTitle.success && parsedTitle.data.length > 0 ? parsedTitle.data : "";

  return {
    valid: parsedGameId.success && parsedPsnId.success && parsedService.success,
    gameId,
    psnId,
    serviceName,
    headerTitle: safeTitle || gameId || "Detalhes do jogo",
  };
}
