# ADR-0004: Monitoramento e Alerta de Rotação do `PSN_NPSSO`

- **Status:** Aceito
- **Data:** 2026-12-18
- **Responsáveis:** `arquiteto-orquestrador`, `integracao-psn`, `backend-api`

## Contexto

O spike real revelou que o `refreshToken` obtido via `NPSSO` expira em `863999s` (~10 dias). Depender apenas de logs locais para detectar expiração pode interromper atualizações sem visibilidade operacional.

## Decisão

1. Expor `getAuthHealth()` em `PsnProvider` retornando `{ status: "ok" | "expiring" | "failed" | "mock", expiresAt, hoursRemaining }` sem nunca expor o token.
2. Publicar esse estado resumido em `GET /v1/health` (campo `psnAuth`).
3. Executar job periódico (`NPSSO_ALERT_CHECK_INTERVAL_MS`) que dispara alerta via webhook configurável (`ALERT_WEBHOOK_URL`, formato compatível com Discord Webhook) quando o `refreshToken` estiver com **menos de 48h** (`expiring`) ou em estado `failed`, com janela de deduplicação para evitar spam.

## Consequências

- A equipe recebe aviso ativo no canal monitorado antes do vencimento de 10 dias e continua servindo snapshots em cache (`stale: true`) caso o token expire antes da rotação.
