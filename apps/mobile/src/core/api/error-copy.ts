import { ApiClientError } from "@/core/api/client";

export interface UiErrorCopy {
  readonly title: string;
  readonly message: string;
  readonly isOffline: boolean;
}

export function mapApiErrorToCopy(
  err: unknown,
  fallbackMessage = "Não foi possível carregar os dados solicitados.",
): UiErrorCopy {
  if (err instanceof ApiClientError) {
    switch (err.code) {
      case "PSN_PROFILE_PRIVATE":
        return {
          title: "Perfil privado",
          message: err.message || "Este perfil restringe a visualização de troféus na PlayStation Network.",
          isOffline: false,
        };
      case "PSN_PROFILE_NOT_FOUND":
        return {
          title: "Perfil não encontrado",
          message: "Verifique se o PSN ID foi digitado corretamente.",
          isOffline: false,
        };
      case "PSN_RATE_LIMITED":
        return {
          title: "Limite de consultas atingido",
          message: err.retryAfterSeconds
            ? `A PSN pediu pausa temporária. Tente novamente em ${err.retryAfterSeconds}s.`
            : "Muitas consultas no momento. Aguarde alguns instantes.",
          isOffline: false,
        };
      case "VALIDATION_ERROR":
        return {
          title: "Parâmetros inválidos",
          message: err.message,
          isOffline: false,
        };
      case "OFFLINE":
      case "TIMEOUT":
        return {
          title: "API indisponível ou offline",
          message: err.message,
          isOffline: true,
        };
      default:
        return {
          title: "Erro ao consultar API",
          message: err.message,
          isOffline: false,
        };
    }
  }
  return {
    title: "Erro inesperado",
    message: fallbackMessage,
    isOffline: false,
  };
}
