import { z } from "zod";
import {
  ApiErrorResponseSchema,
  CompareProfilesResponseSchema,
  GetProfileResponseSchema,
  GetProfileStatsResponseSchema,
  GetTitleTrophiesResponseSchema,
  GetTitlesResponseSchema,
  type CompareProfilesResponse,
  type GetProfileResponse,
  type GetProfileStatsResponse,
  type GetTitleTrophiesResponse,
  type GetTitlesResponse,
  type TrophyServiceName,
} from "@beplatinum/shared";
import { APP_CONFIG } from "@/core/config";

export type ApiClientErrorCode =
  | "OFFLINE"
  | "TIMEOUT"
  | "INVALID_RESPONSE"
  | "VALIDATION_ERROR"
  | "PSN_PROFILE_NOT_FOUND"
  | "PSN_PROFILE_PRIVATE"
  | "PSN_RATE_LIMITED"
  | "PSN_UPSTREAM_BLOCKED"
  | "PSN_AUTH_EXPIRED"
  | "PSN_UNAVAILABLE"
  | "INTERNAL_ERROR";

export class ApiClientError extends Error {
  readonly code: ApiClientErrorCode;
  readonly statusCode: number;
  readonly retryAfterSeconds?: number;

  constructor(
    code: ApiClientErrorCode,
    message: string,
    statusCode = 0,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.statusCode = statusCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function fetchAndParse<TSchema extends z.ZodTypeAny>(
  path: string,
  schema: TSchema,
): Promise<z.infer<TSchema>> {
  if (!APP_CONFIG.apiBaseUrl) {
    throw new ApiClientError(
      "OFFLINE",
      "Endpoint HTTPS da API não configurado para este build.",
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), APP_CONFIG.requestTimeoutMs);

  let response: Response;
  try {
    response = await fetch(`${APP_CONFIG.apiBaseUrl}${path}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiClientError(
        "TIMEOUT",
        "Tempo limite excedido ao conectar com o servidor BePlatinum.",
      );
    }
    throw new ApiClientError(
      "OFFLINE",
      "Sem conexão com a API. Verifique sua rede ou se o servidor local está ativo.",
    );
  } finally {
    clearTimeout(timer);
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new ApiClientError(
      "INVALID_RESPONSE",
      "Resposta inválida recebida do servidor.",
      response.status,
    );
  }

  if (!response.ok) {
    const parsedErr = ApiErrorResponseSchema.safeParse(json);
    if (parsedErr.success) {
      throw new ApiClientError(
        parsedErr.data.error.code,
        parsedErr.data.error.message,
        response.status,
        parsedErr.data.error.retryAfterSeconds,
      );
    }
    throw new ApiClientError(
      "INTERNAL_ERROR",
      "Erro inesperado ao consultar o servidor.",
      response.status,
    );
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiClientError(
      "INVALID_RESPONSE",
      "Contrato de resposta inválido recebido da API /v1.",
      response.status,
    );
  }
  return parsed.data;
}

export const bePlatinumApi = {
  getProfile(psnId: string): Promise<GetProfileResponse> {
    return fetchAndParse(`/v1/profiles/${encodeURIComponent(psnId)}`, GetProfileResponseSchema);
  },

  getTitles(
    psnId: string,
    params: { limit?: number; offset?: number } = {},
  ): Promise<GetTitlesResponse> {
    const limit = params.limit ?? 25;
    const offset = params.offset ?? 0;
    return fetchAndParse(
      `/v1/profiles/${encodeURIComponent(psnId)}/titles?limit=${limit}&offset=${offset}`,
      GetTitlesResponseSchema,
    );
  },

  getTitleTrophies(
    psnId: string,
    titleId: string,
    params: {
      serviceName?: TrophyServiceName;
      trophyGroupId?: string;
      limit?: number;
      offset?: number;
    } = {},
  ): Promise<GetTitleTrophiesResponse> {
    const qs = new URLSearchParams({
      serviceName: params.serviceName ?? "trophy2",
      trophyGroupId: params.trophyGroupId ?? "all",
      limit: String(params.limit ?? 50),
      offset: String(params.offset ?? 0),
    });
    return fetchAndParse(
      `/v1/profiles/${encodeURIComponent(psnId)}/titles/${encodeURIComponent(titleId)}/trophies?${qs.toString()}`,
      GetTitleTrophiesResponseSchema,
    );
  },

  getProfileStats(psnId: string): Promise<GetProfileStatsResponse> {
    return fetchAndParse(
      `/v1/profiles/${encodeURIComponent(psnId)}/stats`,
      GetProfileStatsResponseSchema,
    );
  },

  compareProfiles(psnId: string, targetPsnId: string): Promise<CompareProfilesResponse> {
    return fetchAndParse(
      `/v1/profiles/${encodeURIComponent(psnId)}/compare/${encodeURIComponent(targetPsnId)}`,
      CompareProfilesResponseSchema,
    );
  },
};
