export type PsnAdapterErrorCode =
  | "PSN_PROFILE_NOT_FOUND"
  | "PSN_PROFILE_PRIVATE"
  | "PSN_RATE_LIMITED"
  | "PSN_UPSTREAM_BLOCKED"
  | "PSN_AUTH_EXPIRED"
  | "PSN_UNAVAILABLE";

function sanitizeCauseSummary(cause: unknown): string | undefined {
  if (!cause) return undefined;
  if (cause instanceof Error) {
    const statusMatch = cause.message.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
    return statusMatch ? `${cause.name}(HTTP_${statusMatch[1]})` : cause.name;
  }
  return "UnknownUpstreamError";
}

export class PsnAdapterError extends Error {
  readonly code: PsnAdapterErrorCode;
  readonly httpStatus?: number;
  readonly retryAfterSeconds?: number;
  readonly causeSummary?: string;

  constructor(
    code: PsnAdapterErrorCode,
    message: string,
    options?: { httpStatus?: number; retryAfterSeconds?: number; cause?: unknown },
  ) {
    // Nunca propaga objeto cause bruto para evitar retenção de headers/tokens/URLs em stack traces
    super(message);
    this.name = "PsnAdapterError";
    this.code = code;
    this.httpStatus = options?.httpStatus;
    this.retryAfterSeconds = options?.retryAfterSeconds;
    this.causeSummary = sanitizeCauseSummary(options?.cause);
  }
}

export class PsnProfileNotFoundError extends PsnAdapterError {
  constructor(psnId: string, cause?: unknown) {
    super("PSN_PROFILE_NOT_FOUND", `Perfil PSN não encontrado: ${psnId}`, {
      httpStatus: 404,
      cause,
    });
    this.name = "PsnProfileNotFoundError";
  }
}

export class PsnProfilePrivateError extends PsnAdapterError {
  constructor(_psnIdOrAccount: string, cause?: unknown) {
    super("PSN_PROFILE_PRIVATE", "Perfil PSN privado ou restrito", {
      httpStatus: 403,
      cause,
    });
    this.name = "PsnProfilePrivateError";
  }
}

export class PsnRateLimitError extends PsnAdapterError {
  constructor(retryAfterSeconds?: number, cause?: unknown) {
    super("PSN_RATE_LIMITED", "Limite de requisições da PSN atingido (HTTP 429)", {
      httpStatus: 429,
      retryAfterSeconds,
      cause,
    });
    this.name = "PsnRateLimitError";
  }
}

export class PsnUpstreamBlockedError extends PsnAdapterError {
  constructor(message = "Resposta bloqueada pelo WAF da PSN (HTML inesperado)", cause?: unknown) {
    super("PSN_UPSTREAM_BLOCKED", message, { httpStatus: 502, cause });
    this.name = "PsnUpstreamBlockedError";
  }
}

export class PsnAuthExpiredError extends PsnAdapterError {
  constructor(
    message = "Token NPSSO/Refresh expirado ou inválido na conta de serviço",
    cause?: unknown,
  ) {
    super("PSN_AUTH_EXPIRED", message, { httpStatus: 401, cause });
    this.name = "PsnAuthExpiredError";
  }
}

export class PsnBudgetExceededError extends PsnAdapterError {
  constructor(
    message = "Orçamento global de chamadas à PSN atingido no momento.",
    retryAfterSeconds = 60,
  ) {
    super("PSN_RATE_LIMITED", message, { httpStatus: 429, retryAfterSeconds });
    this.name = "PsnBudgetExceededError";
  }
}
