# Relatório do Portão de Entrada da Fase 2 — BePlatinum (`2.1`)

> **STATUS GERAL DO PORTÃO: APROVADO, COM 1 PENDÊNCIA ADIADA**  
> `prisma:migrate:deploy`, `prisma:seed` e os testes reais de banco + Redis em `test:gate` passaram ao vivo contra **Neon PostgreSQL (`sa-east-1`)** e **Upstash Redis (`rediss://`)**. A validação ao vivo da conta PSN privada (`PSN_TEST_PRIVATE_ID`) está marcada como **ADIADA** em `2026-12-18` e permanece **bloqueador de release obrigatório** antes da produção.

- **Data:** 2026-12-18
- **Responsáveis:** `devops-infra`, `qa-testes`, `arquiteto-orquestrador`
- **Suíte automatizada do Portão:** [portao-fase-2.gate.ts](file:///d:/Projetos/BePlatinum/apps/api/src/__tests__/portao-fase-2.gate.ts) (`pnpm --filter @beplatinum/api test:gate`)
- **Ambiente executado:** `apps/api/.env` local (ignorado pelo Git) conectado a Neon PostgreSQL (conexão direta com `sslmode=require`) e Upstash Redis (`rediss://` com TLS).

---

## Checklist do Portão de Entrada (`2.1`)

| Item do Portão (`2.1`) | Status Atual | Evidência / Pendência Exata |
| :--- | :---: | :--- |
| **Suporte `rediss://` (TLS) para Upstash + validação `EnvSchema` + docs `.env.example`/`README.md`** | **Passou (local + Upstash)** | Implementado em [redis.ts](file:///d:/Projetos/BePlatinum/apps/api/src/infra/redis.ts), [env.ts](file:///d:/Projetos/BePlatinum/apps/api/src/core/env.ts), [server.ts](file:///d:/Projetos/BePlatinum/apps/api/src/server.ts), [api.integration.test.ts](file:///d:/Projetos/BePlatinum/apps/api/src/__tests__/api.integration.test.ts), [apps/api/.env.example](file:///d:/Projetos/BePlatinum/apps/api/.env.example) e [README.md](file:///d:/Projetos/BePlatinum/README.md). |
| **`migrate deploy` (incl. `20261218000002` e `PrivacyOptOut`) + `seed`** | **Passou (Neon ao vivo)** | Aplicadas as 3 migrations (`20261218000000_init`, `20261218000001_privacy_opt_out`, `20261218000002_rt05_opt_out_account_id`) e `prisma:seed` (`Seed de feature flags concluído.`) no PostgreSQL Neon (`sa-east-1`). |
| **`PrivacyOptOut`, `deleteExpiredSnapshots`, `deleteMany notIn` e ausência de `P2002`** | **Passou (Neon ao vivo)** | `portao-fase-2.gate.ts` (caso 1, `1556ms`): validou flags semeadas, 2 `ProfileSnapshot` com mesmo `accountId` sem `P2002` e remoção de snapshots órfãos. |
| **Redis real: `SCAN`, `INCREMENT_LUA`, `@fastify/rate-limit` e `EncryptedRedisSessionStore`** | **Passou (Upstash `rediss://` ao vivo)** | `portao-fase-2.gate.ts` (caso 2, `838ms`): validou concorrência atômica via `INCREMENT_LUA`, `SCAN`/`deleteByPrefix` e cifra/decifra AES-256-GCM no Redis TLS real. |
| **Persistência de rate limit/cache após restart e cold start com Redis** | **Passou após correção (Neon + Upstash ao vivo)** | `portao-fase-2.gate.ts` (caso 3, `6393ms`): validou hit de cache após `app1.close()` -> `app2` (`meta.source === "cache"`, zero chamadas extras ao provider) e estourar `429` na rota `/v1/profiles/:psnId` com contagem persistida no Redis. |
| **Cenário `optOut()` apagando Redis + snapshots (`RT-05`)** | **Passou (Neon + Upstash ao vivo)** | `portao-fase-2.gate.ts` (caso 3): após `optOut()`, confirmou remoção de todas as chaves no Upstash e 0 linhas nas 3 tabelas de snapshot no Neon, retornando `403` em seguida. |
| **Teste de fumaça `/v1` (`MockPsnProvider`)** | **Passou (local + Neon/Upstash)** | `api.integration.test.ts` (20/20) + `portao-fase-2.gate.ts` com perfil público, privado (`200 privacy="private"` / `403` em `/titles`) e `optOut`. |
| **`PSN_TEST_PRIVATE_ID`: perfil privado `200 privacy="private"` vs `403` em `/titles` e `/trophies`** | **ADIADO (bloqueador de release)** | **Data:** `2026-12-18`. **Motivo:** adiado a pedido; coberto por testes com `MockPsnProvider`; não verificado ao vivo. **Bloqueador de release obrigatório:** executar antes do lançamento em produção com conta secundária própria configurada para privacidade "somente eu" (máximo de 6 chamadas). |

---

## Correções Descobertas Durante o Portão Ao Vivo

1. **`meta.source` em cache hits com `MockPsnProvider` ([psn-service.ts](file:///d:/Projetos/BePlatinum/apps/api/src/modules/psn/psn-service.ts)):**
   - Os caminhos de hit no cache (`if (cached)`) em `resolveProfileInternal`, `getTitles` e `getTrophiesForTitle` retornavam `source: this.isMock() ? "mock" : "cache"`, mascarando hits reais do Redis como `"mock"`.
   - **Correção:** hits de cache agora retornam sempre `source: "cache"` (mantendo `"mock"`/`"live"` somente na busca upstream em cache miss), com teste de regressão em [api.integration.test.ts](file:///d:/Projetos/BePlatinum/apps/api/src/__tests__/api.integration.test.ts).
2. **Isolamento de bucket por rota no `@fastify/rate-limit` ([portao-fase-2.gate.ts](file:///d:/Projetos/BePlatinum/apps/api/src/__tests__/portao-fase-2.gate.ts)):**
   - Rotas com `config.rateLimit` próprio (`/v1/profiles/:psnId`, `/titles`, `/trophies`) usam chave Redis por rota (`fastify-rate-limit-GET/v1/profiles/:psnId-<ip>`), separada da chave global (`/v1/flags`).
   - **Correção no teste do Portão:** limpeza explícita de `fastify-rate-limit-` no início do caso 3 e exercício do limite `max: 6` até `429` diretamente sobre `/v1/profiles/player_public_01` após restart.

---

## Como Reexecutar ou Concluir `PSN_TEST_PRIVATE_ID`

1. Preencha em `apps/api/.env` apenas na etapa separada de validação ao vivo da PSN:
   - `PSN_NPSSO="<token_conta_secundaria>"`
   - `PSN_TEST_PRIVATE_ID="<id_privado>"`
2. Execute na raiz:
   ```powershell
   npx pnpm@10 --filter @beplatinum/api test:gate
   ```
3. **Docker / WSL2 local (`devops-infra` — tarefa secundária opcional):** permanece como melhoria opcional de DX para espelhar `docker-compose.yml` localmente sem nuvem.
