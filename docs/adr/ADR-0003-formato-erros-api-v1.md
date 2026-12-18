# ADR-0003: Formato Padronizado de Erros da API `/v1`

- **Status:** Aceito
- **Data:** 2026-12-18
- **Responsáveis:** `arquiteto-orquestrador`, `backend-api`

## Contexto

O aplicativo mobile precisa diferenciar de forma determinística entre perfil privado, perfil inexistente, rate limit (`429`), expiração do token de serviço e indisponibilidade genérica — sem expor stack traces ou detalhes internos da infraestrutura.

## Decisão

Todas as respostas de erro sob `/v1` seguem o envelope Zod `ApiErrorResponseSchema`:

```json
{
  "error": {
    "code": "PSN_PROFILE_PRIVATE",
    "message": "Este perfil da PlayStation Network é privado ou restringe o acesso aos troféus.",
    "retryAfterSeconds": 30
  }
}
```

Mapeamento de status HTTP:

- `400` -> `VALIDATION_ERROR`
- `403` -> `PSN_PROFILE_PRIVATE`
- `404` -> `PSN_PROFILE_NOT_FOUND`
- `429` -> `PSN_RATE_LIMITED` (com `retryAfterSeconds`)
- `502` / `503` -> `PSN_UPSTREAM_BLOCKED`, `PSN_AUTH_EXPIRED`, `PSN_UNAVAILABLE`
- `500` -> `INTERNAL_ERROR` (mensagem genérica em português, detalhes apenas no log estruturado por `requestId`)

## Consequências

- O cliente mobile mapeia cada `code` para estados visuais claros em português sem depender de texto livre de exceções.
