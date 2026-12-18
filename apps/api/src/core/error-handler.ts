import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import {
  PsnAuthExpiredError,
  PsnBudgetExceededError,
  PsnProfileNotFoundError,
  PsnProfilePrivateError,
  PsnRateLimitError,
  PsnUpstreamBlockedError,
} from "@beplatinum/psn-adapter";
import type { ApiErrorResponse } from "@beplatinum/shared";

export class FeatureDisabledError extends Error {
  constructor(message = "Esta funcionalidade está temporariamente desativada.") {
    super(message);
    this.name = "FeatureDisabledError";
  }
}

export class DomainValidationError extends Error {
  constructor(message = "Parâmetros inválidos na requisição.") {
    super(message);
    this.name = "DomainValidationError";
  }
}

export function mapErrorToResponse(err: unknown): {
  statusCode: number;
  body: ApiErrorResponse;
} {
  if (err instanceof ZodError || err instanceof DomainValidationError || (err as FastifyError)?.validation) {
    return {
      statusCode: 400,
      body: {
        error: {
          code: "VALIDATION_ERROR",
          message:
            err instanceof DomainValidationError
              ? err.message
              : "Parâmetros inválidos na requisição.",
        },
      },
    };
  }

  if (err instanceof PsnProfileNotFoundError) {
    return {
      statusCode: 404,
      body: {
        error: {
          code: "PSN_PROFILE_NOT_FOUND",
          message: "Perfil PSN não encontrado.",
        },
      },
    };
  }

  if (err instanceof PsnProfilePrivateError) {
    return {
      statusCode: 403,
      body: {
        error: {
          code: "PSN_PROFILE_PRIVATE",
          message:
            "Este perfil da PlayStation Network é privado ou restringe o acesso aos troféus.",
        },
      },
    };
  }

  if (err instanceof PsnRateLimitError || err instanceof PsnBudgetExceededError) {
    return {
      statusCode: 429,
      body: {
        error: {
          code: "PSN_RATE_LIMITED",
          message: "Limite de consultas à PSN atingido no momento. Tente novamente em instantes.",
          retryAfterSeconds: err.retryAfterSeconds,
        },
      },
    };
  }

  if (err instanceof PsnUpstreamBlockedError) {
    return {
      statusCode: 502,
      body: {
        error: {
          code: "PSN_UPSTREAM_BLOCKED",
          message: "Serviço externo da PSN temporariamente indisponível.",
        },
      },
    };
  }

  if (err instanceof PsnAuthExpiredError) {
    return {
      statusCode: 503,
      body: {
        error: {
          code: "PSN_AUTH_EXPIRED",
          message:
            "Atualização com a PSN temporariamente indisponível. Tente novamente mais tarde.",
        },
      },
    };
  }

  if ((err as FastifyError)?.statusCode === 429) {
    return {
      statusCode: 429,
      body: {
        error: {
          code: "PSN_RATE_LIMITED",
          message: "Muitas requisições do seu dispositivo. Aguarde um momento.",
          retryAfterSeconds: 60,
        },
      },
    };
  }

  if (err instanceof FeatureDisabledError) {
    return {
      statusCode: 503,
      body: {
        error: {
          code: "PSN_UNAVAILABLE",
          message: err.message,
        },
      },
    };
  }

  return {
    statusCode: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: "Erro interno ao processar a solicitação.",
      },
    },
  };
}

export function fastifyErrorHandler(
  err: FastifyError,
  req: FastifyRequest,
  reply: FastifyReply,
): void {
  const mapped = mapErrorToResponse(err);
  if (mapped.statusCode >= 500) {
    req.log.error({ errName: err.name, reqId: req.id }, "Unhandled server error");
  }
  void reply.header("Cache-Control", "no-store").status(mapped.statusCode).send(mapped.body);
}
