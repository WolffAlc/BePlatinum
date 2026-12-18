# Consolidação de Segurança — PASSO 5 (BePlatinum)

- **Projeto:** BePlatinum (`d:\Projetos\BePlatinum`)
- **Data da Consolidação:** 2026-12-18
- **Fontes Consolidadas:**
  1. [auth-segredos.md](file:///d:/Projetos/BePlatinum/docs/security/auth-segredos.md) (`seguranca-auth-segredos`)
  2. [api-backend.md](file:///d:/Projetos/BePlatinum/docs/security/api-backend.md) (`seguranca-api-backend`)
  3. [mobile.md](file:///d:/Projetos/BePlatinum/docs/security/mobile.md) (`seguranca-mobile`)
  4. [privacidade-dependencias.md](file:///d:/Projetos/BePlatinum/docs/security/privacidade-dependencias.md) (`seguranca-privacidade-dependencias`)
- **Status:** **Remediação da Fundação concluída** (aguardando aprovação do usuário para iniciar **Passo 6 — `cacador-vulnerabilidades`**; bloqueadores de release registrados na Seção 6.2).

---

## 1. Tabela de Contagem Geral (Bruta vs. Consolidada)

### 1.1 Contagem Bruta por Agente

| Agente / Relatório | Crítica | Alta | Média | Baixa | Total |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `seguranca-api-backend` (`API-01`..`API-10`) | 1 | 3 | 5 | 1 | **10** |
| `seguranca-auth-segredos` (`AUTH-01`..`AUTH-08`) | 0 | 3 | 3 | 2 | **8** |
| `seguranca-mobile` (`MOB-01`..`MOB-10`) | 0 | 5 | 3 | 2 | **10** |
| `seguranca-privacidade-dependencias` (`PRIV-01`..`PRIV-09`) | 0 | 3 | 5 | 1 | **9** |
| **Total Bruto** | **1** | **14** | **16** | **6** | **37** |

### 1.2 Contagem Consolidada (Após Deduplicação)

| Severidade | Bruta | Consolidada | Diferença (Deduplicados / Reclassificados) |
| :--- | :---: | :---: | :--- |
| **Crítica** | 1 | **1** | `0` |
| **Alta** | 14 | **14** | `-1` (`AUTH-03` distribuído entre `SEC-07`, `SEC-08`, `SEC-09`), `+1` (`MOB-07` elevado para Alta ao absorver `AUTH-03`) |
| **Média** | 16 | **12** | `-4` (`PRIV-04` em `SEC-04`, `AUTH-05` em `SEC-16`, `AUTH-04` em `SEC-19`, `MOB-07` promovido a `SEC-09`) |
| **Baixa** | 6 | **3** | `-3` (`AUTH-07` em `SEC-05`, `PRIV-09` em `SEC-18`, `API-10` em `SEC-19`) |
| **Total** | **37** | **30** | **-7 achados redundantes removidos** |

---

## 2. Mapa de Deduplicação

Os 37 achados brutos foram consolidados em **30 itens únicos (`SEC-01` a `SEC-30`)**, mantendo a maior severidade aplicável quando achados de severidades distintas foram mesclados:

| ID Consolidado | IDs Originais Mesclados | Severidade Resultante | Justificativa da Mesclagem |
| :--- | :--- | :---: | :--- |
| `SEC-04` | `API-02` (Alta) + `PRIV-04` (Média) | **Alta** | Ambos tratam da configuração de `trustProxy` no Fastify, identificação real de IP do cliente e controle/proteção de IP e `psnId` no `@fastify/rate-limit` (Redis) e nos logs Pino. |
| `SEC-05` | `API-03` (Alta) + `AUTH-07` (Baixa) | **Alta** | Sobreposição direta sobre o endpoint público `GET /v1/health` expor `psnAuth.provider`, `expiresAt`, `hoursRemaining`, `dependencies` e estado operacional interno. |
| `SEC-07` | `MOB-01` (Alta) + `AUTH-03` (Alta, item 2) | **Alta** | Ambos apontam que `APP_CONFIG.apiBaseUrl` aceita `http://` (fallback `http://localhost:3333`) sem exigir `https://` em builds `!__DEV__`, somado ao bloqueio de cleartext no SO. |
| `SEC-08` | `MOB-05` (Alta) + `AUTH-03` (Alta, item 3) | **Alta** | Sobreposição sobre o custom scheme `beplatinum://` sem validação Zod de parâmetros de deep link (`/game/[id]`) e risco em futuros fluxos de redirecionamento/sessão. |
| `SEC-09` | `MOB-07` (Média) + `AUTH-03` (Alta, itens 1 e 4) | **Alta** | Ambos tratam da ausência de `expo-secure-store` (Keychain/Keystore), governança contra `AsyncStorage`, `allowBackup: false` e separação arquitetural de sessão para o futuro login `NPSSO`. |
| `SEC-16` | `API-05` (Média) + `AUTH-05` (Média) | **Média** | Sobreposição direta sobre validação anti-SSRF/`https://` de `ALERT_WEBHOOK_URL`, verificação de `res.ok` em `defaultWebhookSender`, checagem inicial no `NpssoRotationMonitor` e defaults inseguros de `EnvSchema` em produção. |
| `SEC-18` | `API-06` (Média) + `PRIV-09` (Baixa) | **Média** | Ambos cobrem a falta de limites e limpeza de expirados em `InMemoryCacheStore` / `InMemorySnapshotRepository`, unificando com a validação estrita de `trophyGroupId`/`offset` e governança de URLs de CDN externas. |
| `SEC-19` | `AUTH-04` (Média) + `API-08` (Média) + `API-10` (Baixa) | **Média** | Os três convergem na redação incompleta de segredos no Pino (`logger.ts`), propagação de `Error.cause` bruto da `psn-api`, confiança em `x-request-id`, captura de erro no boot (`server.ts`), logs de segurança (`429`/bloqueios) e validação de cache Redis no `get`. |

> **Observação sobre `AUTH-03`:** O achado `AUTH-03` consolida 4 requisitos mobile/API relacionados à preparação segura pré-NPSSO; seus sub-itens foram distribuídos sem perda de escopo entre `SEC-07` (HTTPS), `SEC-08` (deep links) e `SEC-09` (`expo-secure-store` e isolamento de sessão).

---

## 3. Backlog Priorizado de Correções

Ordenado rigorosamente por severidade (**Crítica → Alta → Média → Baixa**) e criticidade operacional para o Passo 6 e produção.

### Severidade Crítica

| ID | Origem | Sev. | Resumo do Risco & Arquivos Afetados | Responsável | Fase Alvo |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **`SEC-01`** | `API-01` | **Crítica** | **Proxy aberto anônimo da PSN sem *negative caching* nem *singleflight*:** rotas `/v1/profiles/*` públicas permitem enumeração e rajadas concorrentes que consomem até 4 chamadas upstream por *cache miss* na conta de serviço (`ConservativeRateLimiter`), causando `429` ou banimento do `PSN_NPSSO`. Afeta `apps/api/src/modules/psn/routes.ts`, `psn-service.ts`, `packages/psn-adapter/src/providers/psn-api-provider.ts`. | `backend-api` | **Pré-Passo 6 / Fundação** (negative caching + singleflight + cota cache-miss) e **Pré-Release Produção** (Device Attestation / Play Integrity / App Attest) |

### Severidade Alta

| ID | Origem | Sev. | Resumo do Risco & Arquivos Afetados | Responsável | Fase Alvo |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **`SEC-02`** | `AUTH-01` | **Alta** | **Sessão PSN apenas em memória e sem trava de concorrência:** `PsnApiProvider` perde `accessToken`/`refreshToken` a cada restart, não possui *single-flight* nem lock distribuído para refresh e descarta sessão em erros transitórios (`429`/timeout), queimando `PSN_NPSSO`. Afeta `packages/psn-adapter/src/providers/psn-api-provider.ts`, `apps/api/src/server.ts`. | `integracao-psn` | **Pré-Passo 6 / Fundação** (single-flight + tratamento de erro transitório + store cifrado AES-256-GCM opcional) |
| **`SEC-03`** | `AUTH-02` | **Alta** | **Cold start preguiçoso mascara expiração do `NPSSO`:** antes da primeira busca, `getAuthHealth()` retorna `"ok"` mesmo com `NPSSO` vencido/revogado, e `refreshExpiresAtMs` local desloca a contagem de ~10 dias. Afeta `packages/psn-adapter/src/providers/psn-api-provider.ts`, `apps/api/src/jobs/npsso-monitor.ts`, `apps/api/src/server.ts`. | `integracao-psn` + `backend-api` | **Pré-Passo 6 / Fundação** |
| **`SEC-04`** | `API-02` + `PRIV-04` | **Alta** | **Rate limit em memória sem `trustProxy` e exposição de IP/`psnId` em logs:** `@fastify/rate-limit` ignora Redis, `Fastify` não define `trustProxy` (compartilhando balde atrás de proxy ou permitindo spoofing), não há limites por rota e logs registram IP bruto + `:psnId`. Afeta `apps/api/src/app.ts`, `server.ts`, `core/env.ts`, `core/logger.ts`, `modules/psn/routes.ts`. | `backend-api` | **Pré-Passo 6 / Fundação** |
| **`SEC-05`** | `API-03` + `AUTH-07` | **Alta** | **Exposição de topologia e expiração exata em `GET /v1/health`:** endpoint público revela `version`, `dependencies.database/redis`, `psnAuth.provider`, `expiresAt` e `hoursRemaining` sem proteção. Afeta `apps/api/src/modules/system/routes.ts`, `packages/shared/src/contracts/v1/psn.ts`. | `backend-api` + `arquiteto-orquestrador` | **Pré-Passo 6 / Fundação** |
| **`SEC-06`** | `API-04` | **Alta** | **`UPSTREAM_TIMEOUT_MS` não propagado ao adaptador PSN e *Head-of-Line Blocking*:** travamento upstream paralisa fila global serializada do `ConservativeRateLimiter`, sem `maxQueueSize` nem cancelamento no abort da requisição. Afeta `packages/psn-adapter/src/resilience/rate-limiter.ts`, `psn-api-provider.ts`, `apps/api/src/app.ts`. | `integracao-psn` | **Pré-Passo 6 / Fundação** |
| **`SEC-07`** | `MOB-01` + `AUTH-03` | **Alta** | **Fallback HTTP em texto claro e ausência de bloqueio de cleartext no SO:** `APP_CONFIG.apiBaseUrl` aceita `http://localhost:3333` sem barreira `https://` em `!__DEV__`; faltam `usesCleartextTraffic: false` (Android) e política ATS restrita (iOS). Afeta `apps/mobile/src/core/config.ts`, `core/api/client.ts`, `app.json`, `.env.example`. | `frontend-mobile` | **Pré-Passo 6 / Fundação** |
| **`SEC-08`** | `MOB-05` + `AUTH-03` | **Alta** | **Deep link `beplatinum://` e `/game/[id]` sem validação Zod:** parâmetros `id`, `psnId`, `serviceName` e `title` não são validados em `GameDetailScreen`, permitindo requisições arbitrárias, spoofing visual e risco de *link hijacking* por custom scheme. Afeta `apps/mobile/app.json`, `src/app/game/[id].tsx`, `src/features/trophies/game-detail-screen.tsx`. | `frontend-mobile` | **Pré-Passo 6 / Fundação** (Zod em params) e **Pré-Release Produção / Fase 2** (Universal Links / App Links) |
| **`SEC-09`** | `MOB-07` + `AUTH-03` | **Alta** | **Ausência de `expo-secure-store`, regra anti-`AsyncStorage`, `allowBackup: false` e arquitetura de sessão NPSSO:** falta wrapper Keychain/Keystore, bloqueio ESLint contra `AsyncStorage`, desativação de backup Android e isolamento formal entre conta de serviço e futuras sessões de usuários. Afeta `apps/mobile/package.json`, `app.json`, `eslint.config.js`, `apps/api/src/app.ts`. | `frontend-mobile` + `arquiteto-orquestrador` | **Pré-Passo 6 / Fundação** (ESLint + `allowBackup: false` + ADR/wrapper) e **Fase 2** (sessão NPSSO completa) |
| **`SEC-10`** | `MOB-02` | **Alta** | **Rota `/dev/components` e botões de debug expostos em produção:** telas `HomeScreen` e `ProfileScreen` exibem links para `/dev/components` e a rota não tem guarda `!__DEV__`. Afeta `apps/mobile/src/app/_layout.tsx`, `app/dev/components.tsx`, `features/home/home-screen.tsx`, `features/profile/profile-screen.tsx`. | `frontend-mobile` | **Pré-Passo 6 / Fundação** |
| **`SEC-11`** | `MOB-03` | **Alta** | **`USE_MOCKS` e alternância manual `Mocks`/`API` ativos em produção:** usuários finais podem ativar `setUseMocks(true)` em runtime na aba Troféus, substituindo dados reais por mocks do bundle. Afeta `apps/mobile/src/core/config.ts`, `core/api/psn-queries.ts`, `features/trophies/trophies-screen.tsx`. | `frontend-mobile` | **Pré-Passo 6 / Fundação** |
| **`SEC-12`** | `MOB-04` | **Alta** | **Ausência de `eas.json`, Code Signing para OTA e hardening explícito Hermes/R8/sourcemaps:** sem perfis isolados (`development`/`preview`/`production`), sem `expo-build-properties` (`enableProguardInReleaseBuilds`) e sem `codeSigningCertificate` caso `expo-updates` seja ativado. Afeta `apps/mobile/` (`eas.json`), `app.json`, `package.json`. | `frontend-mobile` + `arquiteto-orquestrador` | **Pré-Passo 6 / Fundação** (`eas.json` + `jsEngine: "hermes"` + build properties) e **Pré-Release Produção** (Code Signing OTA) |
| **`SEC-13`** | `PRIV-01` | **Alta** | **Ausência de rotina de expurgo (`DELETE`) de snapshots expirados no PostgreSQL:** `PrismaSnapshotRepository` apenas ignora linhas vencidas na leitura, retendo dados pessoais (`psnId`, `accountId`, histórico de troféus) além de `expiresAt` (LGPD Art. 16). Afeta `apps/api/prisma/schema.prisma`, `src/infra/cache.ts`, `src/server.ts`. | `backend-api` | **Pré-Passo 6 / Fundação** |
| **`SEC-14`** | `PRIV-02` | **Alta** | **Ausência de mecanismo técnico de exclusão e opt-out do titular (LGPD Art. 18):** qualquer busca pública persiste snapshot sem meio de bloqueio/remoção definitiva (`PrivacyOptOut`), permitindo re-indexação imediata. Afeta `apps/api/prisma/schema.prisma`, `modules/psn/psn-service.ts`, `modules/psn/routes.ts`. | `backend-api` + `arquiteto-orquestrador` | **Pré-Release Produção** (ou Fundação após aprovação da migration/fluxo) |
| **`SEC-15`** | `PRIV-03` | **Alta** | **17 vulnerabilidades no lockfile (`pnpm audit`):** 2 Críticas em dev/CI (`tinypool` via `vitest@3.2.7`), 4 Altas (`zod@3.25.76` OOM em arrays sem limite, `@fastify/static@9.3.0` path traversal, `deepmerge-ts`, `effect`) e 11 Moderadas (`minimatch`, `glob`, `css-what`, etc.). Afeta `pnpm-lock.yaml` e `package.json` do monorepo. | `arquiteto-orquestrador` + `backend-api` + `frontend-mobile` | **Pré-Passo 6 / Fundação** (`vitest >= 4.1.12` + `.max()` em `z.array()` + audit CI) e **Pré-Release Produção** (upgrade planejado `zod >= 4.6.6` / overrides) |

### Severidade Média

| ID | Origem | Sev. | Resumo do Risco & Arquivos Afetados | Responsável | Fase Alvo |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **`SEC-16`** | `API-05` + `AUTH-05` | **Média** | **Defaults inseguros de produção e falhas silenciosas/SSRF no `NpssoRotationMonitor`:** `EnvSchema` tem defaults de dev (`NODE_ENV="development"`, `PSN_PROVIDER="mock"`, `CORS_ORIGINS=localhost`), `ALERT_WEBHOOK_URL` não exige `https://`/anti-SSRF, `defaultWebhookSender` ignora `!res.ok` (silenciando alertas por 6h) e `start()` não executa `checkNow()` imediato. Afeta `apps/api/src/core/env.ts`, `app.ts`, `jobs/npsso-monitor.ts`. | `backend-api` | **Pré-Passo 6 / Fundação** |
| **`SEC-17`** | `AUTH-06` | **Média** | **Validação Zod incompleta de `PSN_NPSSO`/URIs e `docker-compose.yml` exposto:** `PSN_NPSSO` não valida formato/obrigatoriedade em `parseEnv()` quando `PSN_PROVIDER=psn-api`; `DATABASE_URL`/`REDIS_URL` não validam esquema/credenciais em prod; Postgres/Redis bindam em `0.0.0.0` sem `requirepass` no Redis. Afeta `apps/api/src/core/env.ts`, `.env.example`, `docker-compose.yml`. | `backend-api` | **Pré-Passo 6 / Fundação** |
| **`SEC-18`** | `API-06` + `PRIV-09` | **Média** | **Validação permissiva em `trophyGroupId`/`offset`, falta de LRU/expiração em memória e governança de CDN:** `trophyGroupId` aceita delimitadores de chave Redis (`:`, `*`), `offset` não tem `.max()`, `InMemoryCacheStore`/`InMemorySnapshotRepository` crescem sem limite e sem sweep de expirados; manter bloqueio de carregamento direto de URLs da CDN da Sony no mobile. Afeta `packages/shared/src/contracts/v1/psn.ts`, `apps/api/src/infra/cache.ts`, `docs/psn-integration.md`. | `backend-api` + `arquiteto-orquestrador` | **Pré-Passo 6 / Fundação** |
| **`SEC-19`** | `AUTH-04` + `API-08` + `API-10` | **Média** | **Logs/erros com redaction incompleta, `cause` bruto, `x-request-id` confiável e Redis sem `safeParse`:** `logger.ts` só redige 1 nível e omite `DATABASE_URL`, `REDIS_URL`, `ALERT_WEBHOOK_URL`, `accessCode`, `x-api-key`, `set-cookie`; `PsnAdapterError` guarda `cause` bruto; `server.ts` não captura erro fatal no `start()`; falta log de segurança (`429`/WAF) e validação Zod ao ler cache Redis. Afeta `apps/api/src/core/logger.ts`, `error-handler.ts`, `server.ts`, `infra/cache.ts`, `packages/psn-adapter/src/errors.ts`, `resilience/rate-limiter.ts`. | `backend-api` + `integracao-psn` | **Pré-Passo 6 / Fundação** |
| **`SEC-20`** | `API-07` | **Média** | **Exposição de `accountId` interno da PSN e inconsistência de privacidade (`200` vs `403`):** `ProfileSchema` expõe `accountId`, `country`, `languages`, `isPlus` e `isOfficiallyVerified`; `/v1/profiles/:psnId` retorna `200` para privado enquanto sub-rotas lançam `403`. Afeta `packages/shared/src/domain/profile.ts`, `apps/api/src/modules/psn/routes.ts`, `psn-service.ts`. | `arquiteto-orquestrador` + `backend-api` | **Pré-Passo 6 / Fundação** |
| **`SEC-21`** | `API-09` | **Média** | **Exposição de `/docs` acoplada apenas a `NODE_ENV`, CSP padrão e falta de `Cache-Control: no-store`:** Swagger ativo em staging ou sem `NODE_ENV`; Helmet sem política estrita para API JSON (`default-src 'none'`); `/v1/health`, `/v1/flags` e erros sem `no-store`. Afeta `apps/api/src/app.ts`, `modules/system/routes.ts`. | `backend-api` | **Pré-Passo 6 / Fundação** |
| **`SEC-22`** | `MOB-06` | **Média** | **Ausência de Certificate / SPKI Pinning no cliente HTTP:** app confia no trust store do dispositivo, vulnerável a MitM com proxies/CAs instalados em produção (crítico na Fase 2 com tokens). Afeta `apps/mobile/src/core/api/client.ts`, `package.json`. | `frontend-mobile` | **Pré-Release Produção / Fase 2** |
| **`SEC-23`** | `MOB-08` | **Média** | **Governança de variáveis `EXPO_PUBLIC_*` e disparo automático com `defaultPsnId`:** risco de inclusão futura de segredos em `EXPO_PUBLIC_*`, falta de validação Zod de `APP_CONFIG` e chamada automática para `player_public_01` em produção ao abrir Troféus. Afeta `apps/mobile/src/core/config.ts`, `.env.example`, `features/trophies/trophies-screen.tsx`. | `frontend-mobile` | **Pré-Passo 6 / Fundação** |
| **`SEC-24`** | `PRIV-05` | **Média** | **Ausência de links legais (Política de Privacidade, Termos, DPO) e limpeza de cache local no app:** `ProfileScreen` exibe o aviso "não afiliado à Sony", mas sem acesso à política (`docs/privacidade.md`), contato LGPD nem ação de limpar cache. Afeta `apps/mobile/src/features/profile/profile-screen.tsx`, `docs/privacidade.md`. | `frontend-mobile` + `arquiteto-orquestrador` | **Pré-Release Produção** |
| **`SEC-25`** | `PRIV-06` | **Média** | **Risco de supply chain, ToS e fragilidade operacional da `psn-api@2.18.1`:** biblioteca não oficial sujeita a quebra/WAF da Sony e expiração de ~10 dias do `refreshToken`. Afeta `packages/psn-adapter/`, `docs/psn-integration.md`. | `integracao-psn` | **Contínuo / Pré-Release Produção** (lock `--frozen-lockfile`, prontidão Plano B `PSNAWP`, conta dedicada sem dados pessoais) |
| **`SEC-26`** | `PRIV-07` | **Média** | **Ausência de política explícita de scripts de build no `pnpm@10.0.0`:** faltam `onlyBuiltDependencies` / `ignoredBuiltDependencies` para controlar `esbuild` e `@prisma/engines`/`prisma`. Afeta `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`. | `arquiteto-orquestrador` | **Pré-Passo 6 / Fundação** |
| **`SEC-27`** | `PRIV-08` | **Média** | **Ausência de SBOM, inventário de licenças (`THIRD-PARTY-NOTICES`) e isolamento de `scripts/psn-spike`:** faltam CycloneDX/SPDX em CI, declaração de opção `BSD-3-Clause` para `node-forge` e inclusão de `scripts/psn-spike` na rotina de auditoria. Afeta `package.json`, `pnpm-workspace.yaml`, `scripts/psn-spike/package.json`. | `arquiteto-orquestrador` | **Pré-Release Produção** |

### Severidade Baixa

| ID | Origem | Sev. | Resumo do Risco & Arquivos Afetados | Responsável | Fase Alvo |
| :--- | :--- | :---: | :--- | :--- | :--- |
| **`SEC-28`** | `AUTH-08` | **Baixa** | **Lacunas no `.gitignore` para `.env.*`/chaves privadas e falta de secret scanning antes do 1º commit:** `.env.production`/`.env.staging`, `*.pem`/`*.key` e `apps/mobile/.env` não ignorados; sem `gitleaks` em `pre-commit`/CI. Afeta `.gitignore`, `apps/mobile/.gitignore`. | `arquiteto-orquestrador` | **Pré-Passo 6 / Fundação** |
| **`SEC-29`** | `MOB-09` | **Baixa** | **Endurecimento de `TextInput` (`maxLength`/`spellCheck`) e erros brutos em `GameDetailScreen`:** inputs sem limite de tamanho e `GameDetailScreen` exibindo `error.message` bruto em vez de `getErrorCopy`. Afeta `apps/mobile/src/components/search-input.tsx`, `features/roadmap/roadmap-screen.tsx`, `features/trophies/game-detail-screen.tsx`. | `frontend-mobile` | **Pré-Passo 6 / Fundação** |
| **`SEC-30`** | `MOB-10` | **Baixa** | **Postura explícita de permissões mínimas (`AndroidManifest`), `ios.privacyManifests` e proteção visual em background:** falta `android.blockedPermissions`, `ios.privacyManifests` em `app.json` e plano de ofuscação de snapshot para telas autenticadas futuras. Afeta `apps/mobile/app.json`. | `frontend-mobile` | **Pré-Release Produção / Fase 2** |

---

## 4. Checklist Consolidado de Gate para o Passo 6

Os itens **Pré-Passo 6 / Fundação** abaixo foram corrigidos e verificados em código e testes automatizados:

### 4.1 API, Backend & Integração PSN
- [x] **`SEC-01` (Fundação):** Implementados *negative caching* (`404`/`403`), *singleflight* (*request coalescing*), cota por IP para *cache misses* e orçamento global por minuto (*circuit breaker* servindo snapshots com `stale: true`) em `CachedPsnService`. *(Play Integrity / App Attest registrado como bloqueador de release.)*
- [x] **`SEC-02` + `SEC-03` + `SEC-06`:** Implementados *single-flight* no refresh de token, preservação da sessão em erros transitórios (`429`/rede/`5xx`), `EncryptedRedisSessionStore` (AES-256-GCM opcional via `PSN_SESSION_SECRET`), `warmupAuth()` no boot + `checkNow()` imediato no monitor, propagação de `UPSTREAM_TIMEOUT_MS` (`withTimeout` + `AbortSignal`) e `maxQueueSize` no `ConservativeRateLimiter`.
- [x] **`SEC-04` + `SEC-05` + `SEC-21`:** `@fastify/rate-limit` conectado ao Redis (`deps.redis`) + limites por rota em `/v1/profiles/*` + `TRUST_PROXY` configurável + `maskIpForLog`; `GET /v1/health` público redigido (`status`, `timestamp`, `psnAuth.status`, detalhes apenas via `x-health-token`); `/docs` atrás de `ENABLE_SWAGGER=true`; CSP estrito (`default-src 'none'`) e `Cache-Control: no-store`.
- [x] **`SEC-16` + `SEC-17` + `SEC-18` + `SEC-19`:** `EnvSchema` endurecido em produção, validação de `PSN_NPSSO` (`^[A-Za-z0-9]{64}$`), `ALERT_WEBHOOK_URL` (`https://` + anti-SSRF), `if (!res.ok) throw` no `defaultWebhookSender`, `docker-compose.yml` em `127.0.0.1` com senha Redis, regex estrita em `trophyGroupId` e `.max(10_000)` em `offset`, `maxEntries` + sweep em memória, `redact.paths` aninhados, `causeSummary` sanitizado no `psn-adapter`, validação UUID em `x-request-id`, handler fatal no `server.ts` e `safeParse` ao ler cache/snapshots.
- [x] **`SEC-13` + `SEC-14` + `SEC-20`:** Implementados `deleteExpiredSnapshots()` + timer periódico, tabela/migration `PrivacyOptOut` + purga e bloqueio, remoção de `accountId` do DTO público (`ProfileSchema`) e comportamento aprovado para perfil privado (`200` com `privacy: "private"`/`trophySummary: null` e `403` em `/titles` e `/trophies`).

### 4.2 Mobile (`apps/mobile`)
- [x] **`SEC-07` + `SEC-10` + `SEC-11` + `SEC-23` + `SEC-29`:** Bloqueado `http://` em `!__DEV__`, `/dev/components` e `USE_MOCKS` estritamente atrás de `__DEV__`, `APP_CONFIG` validado com Zod, `defaultPsnId` vazio em `!__DEV__`, `maxLength` + `spellCheck={false}` em inputs e erro amigável em `GameDetailScreen`.
- [x] **`SEC-08` + `SEC-09` + `SEC-12` + `SEC-24`:** Parâmetros de `/game/[id]` validados com Zod + sanitização de `title`; adicionados `expo-secure-store` + wrapper `secure-store.ts` + regra ESLint anti-`AsyncStorage` + `allowBackup: false`; criado `apps/mobile/eas.json`, `"jsEngine": "hermes"`, `expo-build-properties` (`usesCleartextTraffic: false`, ProGuard/R8); adicionada seção LGPD + "Limpar cache local" em `ProfileScreen` e placeholders `[PREENCHER ANTES DO RELEASE]` em [privacidade.md](file:///d:/Projetos/BePlatinum/docs/privacidade.md).

### 4.3 Supply Chain, Git & Governança
- [x] **`SEC-15` + `SEC-26` + `SEC-28`:** Atualizados `vitest@4.1.12` (eliminando CVEs críticos de `tinypool`), `zod@4.6.7`, `fastify@5.5.0`, `@fastify/swagger@9.5.1`, `@fastify/swagger-ui@6.1.5` e `fastify-type-provider-zod@7.0.0` (eliminando `zod` high e `@fastify/static` no `pnpm audit`), impostos `.max()` em todos os `z.array()`, declarado `pnpm.onlyBuiltDependencies` e endurecido `.gitignore`.

---

## 5. Decisões Aprovadas Pelo Usuário

Todas as 6 decisões originais foram aprovadas e aplicadas: `SEC-01` (com *circuit breaker* global + Device Attestation no Pré-Release), `SEC-20` (sem `accountId` público; `200` `privacy: "private"` no perfil e `403` em `/titles`/`/trophies` com risco aceito documentado), `SEC-15` (`vitest >= 4.1.12` e upgrade direto para `zod >= 4.6.6` após compatibilidade verificada com `fastify-type-provider-zod@7.0.0`), `SEC-14`/`SEC-24` (`PrivacyOptOut` agora + `[PREENCHER ANTES DO RELEASE]`), `SEC-23` (`activePsnId` vazio em `!__DEV__`) e `SEC-07`/`SEC-09`/`SEC-12` (`expo-build-properties`, `expo-secure-store`, `eas.json`, com Universal Links e OTA Code Signing como bloqueadores de release).

---

## 6. Registro de Remediação e Status Final (`SEC-01`..`SEC-30`)

### 6.1 Status Individual dos Achados

| ID | Sev. | Status | Justificativa & Evidência |
| :--- | :---: | :---: | :--- |
| **`SEC-01`** | **Crítica** | **parcial** | Controles da Fundação concluídos (*negative caching*, *singleflight*, cota de *cache miss* por IP e *circuit breaker* global `PSN_GLOBAL_BUDGET_PER_MIN` servindo snapshot `stale: true`), verificados por testes de integração. Play Integrity / App Attest adiado para Pré-Release (bloqueador de release). |
| **`SEC-02`** | **Alta** | **corrigido** | Adicionado *singleflight* em `PsnApiProvider.getAuthorization()`, preservação da sessão em erros transitórios (`429`/5xx/rede) e `EncryptedRedisSessionStore` (AES-256-GCM opcional via `PSN_SESSION_SECRET`), coberto por testes unitários. |
| **`SEC-03`** | **Alta** | **corrigido** | `PsnApiProvider.warmupAuth()` chamado no boot (`server.ts`), `getAuthHealth()` retorna `"failed"` antes de autenticar (sem falso `"ok"`) e `NpssoRotationMonitor.start()` executa `checkNow()` imediatamente. |
| **`SEC-04`** | **Alta** | **corrigido** | `@fastify/rate-limit` conectado a `redis` quando configurado, `TRUST_PROXY` em `EnvSchema`, limites por rota em `/v1/profiles/*` e IP mascarado com SHA-256 (`maskIpForLog`) nos eventos de segurança. |
| **`SEC-05`** | **Alta** | **corrigido** | Public `/v1/health` retorna apenas `{ status, timestamp, psnAuth: { status } }` com `Cache-Control: no-store`; detalhes completos (`version`, `dependencies`, `provider`, `expiresAt`, `hoursRemaining`) exigem header `x-health-token` com comparação em tempo constante. |
| **`SEC-06`** | **Alta** | **corrigido** | `UPSTREAM_TIMEOUT_MS` propagado via `withTimeout` + `AbortSignal` para `ConservativeRateLimiter.schedule()` e chamadas PSN; fila limitada por `maxQueueSize` (rejeitando excesso com `PsnRateLimitError`). |
| **`SEC-07`** | **Alta** | **corrigido** | `APP_CONFIG` em `!__DEV__` rejeita URL `http://` via Zod; `expo-build-properties` configurado em `app.json` com `android.usesCleartextTraffic: false`. *(Nota: validação nativa exige prebuild/EAS build; ver bloqueadores.)* |
| **`SEC-08`** | **Alta** | **parcial** | Validação Zod estrita (`TitleIdSchema`, `PsnIdSchema`, `TrophyServiceNameSchema`) e sanitização de `title` aplicadas em `GameDetailScreen`. Universal Links / App Links com domínio próprio adiados para Pré-Release (bloqueador de release). |
| **`SEC-09`** | **Alta** | **parcial** | Instalado `expo-secure-store` + wrapper `secure-store.ts`, regra ESLint anti-`AsyncStorage` e `android.allowBackup: false`. Implementação completa de fluxo/sessão NPSSO permanece fora do escopo do MVP (Fase 2). |
| **`SEC-10`** | **Alta** | **corrigido** | Rota `dev/components` e botões nas telas `HomeScreen` e `ProfileScreen` protegidos atrás de `__DEV__` + `<Redirect href="/" />` em `!__DEV__`. |
| **`SEC-11`** | **Alta** | **corrigido** | `APP_CONFIG.defaultUseMocks`, `DataSourceProvider` e os controles `Mocks`/`API` na `TrophiesScreen` bloqueados atrás de `APP_CONFIG.isDev` (`__DEV__`). |
| **`SEC-12`** | **Alta** | **parcial** | Criado `apps/mobile/eas.json` (`development`/`preview`/`production` com `EXPO_PUBLIC_USE_MOCKS=false`), explicitado `"jsEngine": "hermes"` e ProGuard/R8 via `expo-build-properties`. Code Signing de `expo-updates` adiado para Pré-Release (bloqueador de release). |
| **`SEC-13`** | **Alta** | **corrigido** | Implementado `deleteExpiredSnapshots()` em `PrismaSnapshotRepository` e `InMemorySnapshotRepository`, executado periodicamente em `server.ts` (`CLEANUP_INTERVAL_MS`), validado em teste. |
| **`SEC-14`** | **Alta** | **corrigido** | Adicionado model `PrivacyOptOut` no Prisma + migration `20261218000001_privacy_opt_out` + checagem e purga de snapshots no `CachedPsnService` (`403 PSN_PROFILE_PRIVATE`), validado em teste. *(Canal autoatendimento de titular fica para Pré-Release.)* |
| **`SEC-15`** | **Alta** | **corrigido** | Atualizados `vitest@4.1.12` (remove `tinypool` crítico) e `zod@4.6.7` + `fastify-type-provider-zod@7.0.0` + `@fastify/swagger-ui@6.1.5` (remove `zod` high e `@fastify/static` do `pnpm audit`); adicionados `.max()` nos arrays de `packages/shared`. Restam 2 highs apenas em tooling CLI do `@prisma/config` (`deepmerge-ts`, `effect`) e 5 moderadas transitórias (`minimatch`, `css-what`). |
| **`SEC-16`** | **Média** | **corrigido** | `EnvSchema` proíbe `PSN_PROVIDER=mock`, DB/Redis vazios e `CORS_ORIGINS` com `*`/`localhost` em `production`; `ALERT_WEBHOOK_URL` exige `https://` sem hosts privados/loopback; `defaultWebhookSender` lança erro em `!res.ok`; `monitor.start()` executa `checkNow()` no início. |
| **`SEC-17`** | **Média** | **corrigido** | `PSN_NPSSO` valida formato de 64 caracteres alfanuméricos quando `PSN_PROVIDER=psn-api`; `docker-compose.yml` restrito a `127.0.0.1` e Redis com `--requirepass`; `.env.example` atualizado. |
| **`SEC-18`** | **Média** | **corrigido** | Regex estrita `^[a-zA-Z0-9_-]{1,32}$` em `trophyGroupId`, `.max(10_000)` em `offset`, limite `maxEntries = 2000` + sweep em memória, mantendo bloqueio de URLs externas da CDN da Sony na UI. |
| **`SEC-19`** | **Média** | **corrigido** | Redação expandida em `logger.ts` (2 níveis e headers sensíveis), validação UUID estrita de `x-request-id`, remoção de `Error.cause` bruto em `PsnAdapterError`, handler `.catch()` fatal em `server.ts`, logs de abuso com IP mascarado e validação estrutural/`safeParse` ao ler cache. |
| **`SEC-20`** | **Média** | **corrigido** | Removido `accountId` de `ProfileSchema` (`ResolvedPsnProfile` interno no adapter); perfil privado retorna `200` com `privacy: "private"` e `trophySummary: null`, e `403` em `/titles`/`/trophies`. Risco de detectabilidade de existência do ID aceito e documentado em [psn-integration.md](file:///d:/Projetos/BePlatinum/docs/psn-integration.md). |
| **`SEC-21`** | **Média** | **corrigido** | Swagger/OpenAPI exige `ENABLE_SWAGGER=true` além de `NODE_ENV !== "production"`; Helmet CSP estrito (`defaultSrc: ["'none'"]`) quando Swagger desabilitado; `Cache-Control: no-store` em `/v1/health`, `/v1/flags` e respostas de erro. |
| **`SEC-22`** | **Média** | **adiado** | Certificate / SPKI Pinning adiado para Pré-Release / Fase 2 (exige domínio HTTPS final de produção e build nativo). |
| **`SEC-23`** | **Média** | **corrigido** | `APP_CONFIG` validado com Zod; em `!__DEV__`, `defaultPsnId` inicia vazio (`""`) e a aba `Troféus` exibe estado de busca sem disparo automático. |
| **`SEC-24`** | **Média** | **corrigido** | [privacidade.md](file:///d:/Projetos/BePlatinum/docs/privacidade.md) atualizado com placeholders `[PREENCHER ANTES DO RELEASE]` para Controlador/DPO; `ProfileScreen` ganhou seção LGPD e botão "Limpar cache local de consultas" (`queryClient.clear()`). |
| **`SEC-25`** | **Média** | **aceito** | Governança da conta secundária (`~10 dias` de `refreshToken`), risco ToS/escala e Plano B (`PSNAWP`) documentados em [psn-integration.md](file:///d:/Projetos/BePlatinum/docs/psn-integration.md); mitigação contínua via cache, orçamento global e `--frozen-lockfile`. |
| **`SEC-26`** | **Média** | **corrigido** | Declarado `pnpm.onlyBuiltDependencies` (`@prisma/client`, `@prisma/engines`, `prisma`, `esbuild`) no `package.json` raiz. |
| **`SEC-27`** | **Média** | **adiado** | Geração automatizada de SBOM CycloneDX/SPDX, `THIRD-PARTY-NOTICES` e integração de `scripts/psn-spike` no audit CI adiados para a esteira de Pré-Release. |
| **`SEC-28`** | **Baixa** | **corrigido** | `.gitignore` reforçado para `.env.*` (preservando `!.env.example`), `*.pem`, `*.key`, `*.p12` e `*.jks`. *(Secret scanner `gitleaks` em CI permanece no backlog de Pré-Release.)* |
| **`SEC-29`** | **Baixa** | **corrigido** | `maxLength` e `spellCheck={false}` aplicados em `SearchInput` e notas do `RoadmapScreen`; `GameDetailScreen` exibe mensagens mapeadas em português. |
| **`SEC-30`** | **Baixa** | **adiado** | `android.blockedPermissions`, `ios.privacyManifests` e ofuscação de snapshot em background mantidos no backlog documentado para Pré-Release / Fase 2. |

### 6.2 Bloqueadores de Release Registrados (Pré-Release / Fase 2)

1. **Device Attestation (Play Integrity / App Attest)** nas rotas `/v1/profiles/*` (`SEC-01`).
2. **Universal Links / App Links** com domínio HTTPS verificado e associação Apple/Android (`SEC-08`).
3. **EAS Update Code Signing** (`codeSigningCertificate` / `codeSigningMetadata`) antes de publicar OTA (`SEC-12`).
4. **Certificate / SPKI Pinning** no cliente HTTP após provisionar domínio HTTPS definitivo (`SEC-22`).
5. **Teste ao vivo com perfil privado real (`PSN_TEST_PRIVATE_ID`)** contra a PSN real + teste de fumaça completo em PostgreSQL/Redis reais.
6. **Revisão jurídica e preenchimento dos dados de Controlador / DPO** marcados como `[PREENCHER ANTES DO RELEASE]` em [privacidade.md](file:///d:/Projetos/BePlatinum/docs/privacidade.md) (`SEC-24`), mais SBOM/CI (`SEC-27`) e permissões/manifestos nativos (`SEC-30`).
