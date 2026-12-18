import { z } from "zod";
import { PsnIdSchema } from "@beplatinum/shared";

const IS_DEV =
  typeof __DEV__ !== "undefined" ? __DEV__ : process.env.NODE_ENV !== "production";

const ApiBaseUrlSchema = z
  .string()
  .url("EXPO_PUBLIC_API_BASE_URL deve ser uma URL válida")
  .refine(
    (url) => IS_DEV || url.startsWith("https://"),
    "Em builds de produção (!__DEV__), EXPO_PUBLIC_API_BASE_URL deve usar https://.",
  );

const rawBaseUrl = (
  process.env.EXPO_PUBLIC_API_BASE_URL ?? (IS_DEV ? "http://localhost:3333" : "")
)
  .trim()
  .replace(/\/+$/, "");

const validatedBaseUrl = rawBaseUrl.length > 0 ? ApiBaseUrlSchema.parse(rawBaseUrl) : "";

const rawDefaultPsnId = IS_DEV ? (process.env.EXPO_PUBLIC_DEFAULT_PSN_ID ?? "player_public_01") : "";
const validatedDefaultPsnId =
  rawDefaultPsnId.trim().length > 0 ? PsnIdSchema.parse(rawDefaultPsnId) : "";

export const APP_CONFIG = {
  isDev: IS_DEV,
  apiBaseUrl: validatedBaseUrl,
  defaultUseMocks: IS_DEV && process.env.EXPO_PUBLIC_USE_MOCKS === "true",
  defaultPsnId: validatedDefaultPsnId,
  requestTimeoutMs: 12_000,
} as const;
