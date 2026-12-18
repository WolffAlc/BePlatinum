# Revisão de Segurança — API & Backend (`@beplatinum/api` / `@beplatinum/psn-adapter` / `@beplatinum/shared`)

**Data:** 2026-12-18  
**Escopo auditado:**
- `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/core/env.ts`, `apps/api/src/core/error-handler.ts`, `apps/api/src/core/logger.ts`
- `apps/api/src/modules/psn/routes.ts`, `apps/api/src/modules/psn/psn-service.ts`, `apps/api/src/modules/system/routes.ts`
- `apps/api/src/infra/cache.ts`, `apps/api/src/flags/flags-service.ts`, `apps/api/src/jobs/npsso-monitor.ts`
- `packages/shared/src/contracts/v1/psn.ts`, `packages/shared/src/domain/profile.ts`
- `packages/psn-adapter/src/resilience/rate-limiter.ts`, `packages/psn-adapter/src/errors.ts` *(observação: não existe `resilience/errors.ts`; o arquivo real é `errors.ts`)*, `packages/psn-adapter/src/providers/psn-api-provider.ts`

---

## Resumo Executivo

| Severidade | Quantidade |
| --- | ---: |
| **Crítica** | 1 |
| **Alta** | 3 |
| **Média** | 5 |
| **Baixa** | 1 |
| **Total** | **10** |

**Principais pontos positivos já implementados:**
- Uso de `fastify-type-provider-zod` com `PsnIdSchema` (`^[a-zA-Z][a-zA-Z0-9_-]{2,15}$`) e `TitleParamsSchema` (`^[A-Za-z0-9_-]+$`), reduzindo superfície de injeção.
- `fastifyErrorHandler` (`apps/api/src/core/error-handler.ts`) normaliza respostas de erro com mensagens fixas, sem expor *stack traces* ou detalhes internos de banco/Redis ao cliente.
- `CORS` restrito a `methods: ["GET", "OPTIONS"]` (`apps/api/src/app.ts`).
- `PSN_NPSSO` e tokens OAuth não são expostos em rotas nem impressos diretamente pelo `NpssoRotationMonitor`.

**Principais riscos identificados:**
O risco mais severo é a exposição das rotas `/v1/profiles/*` sem qualquer autenticação/atestação de cliente aliada à ausência de *negative caching*, *singleflight* e *rate limiting* distribuído via Redis — o que transforma a API em um **proxy aberto da PSN** capaz de esgotar a cota e causar bloqueio/banimento da conta de serviço (`PSN_NPSSO`).

---

## Achados de Segurança

### `API-01` — Proxy aberto anônimo da PSN sem *negative caching* nem *request coalescing* (esgotamento da conta de serviço)
- **Severidade:** `Crítica`
- **Local:**
  - `apps/api/src/modules/psn/routes.ts` (linhas 44-121)
  - `apps/api/src/modules/psn/psn-service.ts` (linhas 55-109, 111-193, 195-283)
  - `packages/psn-adapter/src/providers/psn-api-provider.ts` (linhas 172-231)
- **Risco (OWASP API2 / API4 / API6):**
  1. As três rotas de consulta (`/v1/profiles/:psnId`, `/v1/profiles/:psnId/titles`, `/v1/profiles/:psnId/titles/:titleId/trophies`) são públicas e anônimas (sem API key rotacionável, App Attest/Play Integrity ou autenticação de usuário), permitindo que *scrapers* e atacantes externos usem a API como proxy gratuito da PSN.
  2. Em *cache miss*, uma única chamada a `GET /v1/profiles/:psnId` executa até **4 requisições sequenciais** na conta de serviço PSN em `PsnApiProvider.getProfile` (`makeUniversalSearch`, eventual `getProfileFromUserName`, `getProfileFromAccountId`, `getUserTrophyProfileSummary`).
  3. `CachedPsnService` **não faz *negative caching*** para `PsnProfileNotFoundError` (`404`) nem `PsnProfilePrivateError` (`403`) e **não implementa *singleflight* (*request coalescing*)** para requisições simultâneas ao mesmo `psnId`/`titleId`. Enumerar `psnId`s aleatórios ou inexistentes ou disparar rajadas paralelas gera *cache miss* permanente e consome diretamente o teto do `ConservativeRateLimiter` (`240 reqs / 15 min`), levando a `PSN_RATE_LIMITED`, bloqueio de WAF (`PSN_UPSTREAM_BLOCKED`) ou banimento do `PSN_NPSSO`.
- **Correção recomendada:**
  - Exigir autenticação/atestação do aplicativo cliente (ex.: token de sessão ou *Device Attestation* via Play Integrity / App Attest, com *challenge* assinado) nas rotas `/v1/profiles/*`.
  - Implementar *negative caching* no Redis com TTL curto (ex.: 5 a 15 minutos) para perfis inexistentes (`404`) e privados (`403`).
  - Implementar *request coalescing* (*singleflight*) por chave de cache no `CachedPsnService` para deduplicar chamadas concorrentes idênticas.
  - Aplicar *rate limiting* e cota diária específicos para *cache miss* por cliente/IP.

---

### `API-02` — Rate limiting em memória (não usa Redis), sem `trustProxy` e sem limites por rota
- **Severidade:** `Alta`
- **Local:**
  - `apps/api/src/app.ts` (linhas 43-47 e 66-69)
  - `apps/api/src/server.ts` (linhas 31-39 e 55-61)
  - `apps/api/src/core/env.ts` (linhas 12-13)
  - `apps/api/src/modules/psn/routes.ts` (linhas 44-121)
- **Risco (OWASP API4 / API8):**
  1. `@fastify/rate-limit` é registrado apenas com `max` e `timeWindow` (store em memória), mesmo quando `REDIS_URL` está conectado em `server.ts`. Em escala horizontal, o limite efetivo se multiplica pelo número de réplicas e zera a cada *restart*.
  2. A instância `Fastify` (`app.ts`, linhas 43-47) não configura `trustProxy`. Atrás de qualquer *reverse proxy*/load balancer/CDN, `req.ip` será o IP do proxy, fazendo todos os usuários compartilharem um único balde global de `60 req/min` (negação de serviço trivial para toda a base). Por outro lado, habilitar `trustProxy: true` sem restringir hops/CIDRs permitiria *spoofing* de `X-Forwarded-For`.
  3. Não há configuração por rota (`config.rateLimit`): a rota mais cara (`.../trophies`, que executa `getProfile` + 2 chamadas em paralelo à PSN em *cache miss*) compartilha o mesmo teto que `/v1/health` e `/v1/flags`.
- **Correção recomendada:**
  - Injetar a instância `Redis` em `@fastify/rate-limit` quando `REDIS_URL` estiver presente.
  - Configurar `trustProxy` com a lista explícita de CIDRs confiáveis ou contagem exata de *hops* do proxy de borda.
  - Definir `config: { rateLimit: ... }` mais restrito nas rotas `/v1/profiles/*` (ex.: `20 req/min` por IP e teto por janela maior) e chaves combinadas (IP + dispositivo/identificador autenticado).

---

### `API-03` — Exposição de dados operacionais e expiração exata da credencial PSN em `/v1/health`
- **Severidade:** `Alta`
- **Local:**
  - `apps/api/src/modules/system/routes.ts` (linhas 20-52)
  - `packages/shared/src/contracts/v1/psn.ts` (linhas 81-96)
- **Risco (OWASP API3 / API9):**
  - O endpoint público `GET /v1/health` retorna sem autenticação: `version`, estado individual de `dependencies.database` e `dependencies.redis`, além de `psnAuth.provider`, `psnAuth.status`, `psnAuth.expiresAt` e `psnAuth.hoursRemaining`.
  - Isso expõe a topologia interna de infraestrutura, facilita monitoramento externo de falhas e permite que um atacante saiba exatamente quando o *refresh token* está prestes a expirar ou já falhou.
  - Adicionalmente, cada chamada a `/v1/health` executa `snapshots.ping()` (`SELECT 1` no PostgreSQL) e `cache.ping()` (`PING` no Redis) sem *cache* de saúde nem declaração de erros (`429`/`500`) no schema.
- **Correção recomendada:**
  - Restringir `/v1/health` público a um *liveness* mínimo (`{ status: "ok" | "degraded" }`), sem `version`, nomes de provedores, detalhes de dependências ou `expiresAt`/`hoursRemaining` de `psnAuth`.
  - Mover os detalhes completos de diagnóstico (`HealthResponseSchema`) para uma rota interna/administrativa protegida (ex.: rede privada, mTLS ou token administrativo).

---

### `API-04` — `UPSTREAM_TIMEOUT_MS` não aplicado às chamadas PSN e risco de *Head-of-Line Blocking* na fila global
- **Severidade:** `Alta`
- **Local:**
  - `packages/psn-adapter/src/resilience/rate-limiter.ts` (linhas 12-57 e 59-81)
  - `packages/psn-adapter/src/providers/psn-api-provider.ts` (linhas 129-157 e 175-292)
  - `apps/api/src/app.ts` (linha 46)
  - `apps/api/src/core/env.ts` (linha 15)
- **Risco (OWASP API4):**
  1. `env.UPSTREAM_TIMEOUT_MS` (padrão `10_000 ms`) é usado apenas para definir `requestTimeout: env.UPSTREAM_TIMEOUT_MS + 2000` no servidor Fastify (`app.ts`, linha 46), **não sendo propagado** para `PsnApiProvider` nem para as chamadas da biblioteca `psn-api`. Se o *upstream* da Sony travar, a tarefa dentro da fila serializada `this.queue` do `ConservativeRateLimiter` (`rate-limiter.ts`, linhas 50-55) bloqueia **todas as demais requisições da API**.
  2. Não há limite máximo de profundidade da fila (`maxQueueSize`) nem cancelamento quando a requisição HTTP do cliente já expirou ou foi abortada (`req.raw` close). Sob rajada, a fila acumula trabalho que estoura `requestTimeout` (`12s`), retorna erro ao usuário e continua consumindo cota PSN em segundo plano.
- **Correção recomendada:**
  - Envolver chamadas *upstream* no `PsnApiProvider` com *timeout* efetivo (`UPSTREAM_TIMEOUT_MS`) via `AbortSignal` ou `Promise.race` com erro mapeado de *timeout*.
  - Limitar o tamanho máximo da fila no `ConservativeRateLimiter` (retornando `PsnRateLimitError` imediatamente via *fail-fast* se a espera estimada exceder o orçamento de tempo da requisição) e propagar cancelamento quando a conexão HTTP fechar.

---

### `API-05` — Defaults inseguros para ambiente de produção e ausência de validação/checagem no webhook de alerta (SSRF)
- **Severidade:** `Média`
- **Local:**
  - `apps/api/src/core/env.ts` (linhas 4, 11, 16, 18)
  - `apps/api/src/app.ts` (linhas 57-64, 88)
  - `apps/api/src/jobs/npsso-monitor.ts` (linhas 6-19, 63-69)
- **Risco (OWASP API7 / API8):**
  1. `EnvSchema` define `NODE_ENV` com default `"development"`, `PSN_PROVIDER` com default `"mock"` e `CORS_ORIGINS` com default `"http://localhost:8081,http://localhost:19006"`. Um erro de *deploy* sem variáveis explícitas sobe a API com comportamento de desenvolvimento (`Swagger /docs` ativo, CSP desligada, provider *mock* ou origens `localhost`).
  2. `buildApp()` em `app.ts` (linha 88) também faz fallback silencioso para `new MockPsnProvider()` caso `deps.psnProvider` não seja fornecido.
  3. `ALERT_WEBHOOK_URL` (`env.ts`, linha 18) aceita qualquer string sem validação de esquema `https://` nem bloqueio de IPs internos/loopback (*metadata/SSRF*), e `defaultWebhookSender` (`npsso-monitor.ts`, linhas 10-15) não valida `res.ok`, fazendo com que falhas HTTP `4xx/5xx` do webhook atualizem `lastAlertAtMs` e suprimam alertas críticos pelo *cooldown* de 6h.
- **Correção recomendada:**
  - Validar em `EnvSchema` (via `.superRefine`) que, quando `NODE_ENV === "production"`, `CORS_ORIGINS` não contenha `*` nem `http://`, `PSN_PROVIDER` não seja `"mock"` sem flag explícita, e `DATABASE_URL`/`REDIS_URL` estejam configurados.
  - Validar `ALERT_WEBHOOK_URL` com `z.string().url()` exigindo protocolo `https:` e *allowlist* de domínios (ou bloqueio de faixas privadas); verificar `if (!res.ok) throw new Error(...)` em `defaultWebhookSender`.

---

### `API-06` — Validação Zod permissiva em `trophyGroupId` e `offset` (explosão/poluição de chaves de cache e DB) e falta de limites em memória
- **Severidade:** `Média`
- **Local:**
  - `packages/shared/src/contracts/v1/psn.ts` (linhas 17-27)
  - `apps/api/src/modules/psn/psn-service.ts` (linhas 121 e 211)
  - `apps/api/src/infra/cache.ts` (linhas 46-72 e 278-365)
- **Risco (OWASP API3 / API4):**
  1. `TitleTrophiesQuerySchema` (`psn.ts`, linha 26) define `trophyGroupId: z.string().min(1).max(32).default("all")` sem `.trim()` nem *regex*. Um cliente pode enviar caracteres delimitadores (`:`, `*`, espaços, `%`, `../`), injetando segmentos na chave Redis (`beplatinum:v1:trophies:${accountId}:${titleId}:${options.serviceName}:${options.trophyGroupId}:...`) e no parâmetro enviado ao *upstream* PSN.
  2. `PaginationQuerySchema` (`psn.ts`, linha 19) define `offset: z.coerce.number().int().min(0).default(0)` **sem limite máximo** (`.max(...)`). Um atacante pode iterar `offset` arbitrários (`0, 1, 2, ...` ou `999999999`) e `trophyGroupId` variados para gerar infinitas entradas distintas no Redis e linhas nas tabelas `TitlesSnapshot` / `TitleTrophiesSnapshot` no PostgreSQL, além de forçar *cache miss* contínuo na PSN.
  3. `InMemoryCacheStore` e `InMemorySnapshotRepository` (`cache.ts`) utilizam `Map` sem teto de entradas (*LRU eviction*) nem limpeza de registros expirados, podendo causar esgotamento de memória (OOM) se usados em produção/fallback.
- **Correção recomendada:**
  - Restringir `trophyGroupId` com regex estrita (ex.: `z.string().trim().regex(/^(all|default|\d{3})$/)` ou `/^[A-Za-z0-9_-]{1,16}$/`).
  - Definir teto para `offset` em `PaginationQuerySchema` (ex.: `.max(50_000)`).
  - Aplicar limite máximo de chaves (LRU) em `InMemoryCacheStore` / `InMemorySnapshotRepository` e criar rotina de expurgo para `expiresAt < NOW()` no PostgreSQL.

---

### `API-07` — Exposição de `accountId` interno da PSN e inconsistência de privacidade entre rotas
- **Severidade:** `Média`
- **Local:**
  - `packages/shared/src/domain/profile.ts` (linhas 7-16)
  - `apps/api/src/modules/psn/routes.ts` (linhas 44-92)
  - `apps/api/src/modules/psn/psn-service.ts` (linhas 115-118 e 205-208)
- **Risco (OWASP API1 / API3):**
  1. `ProfileSchema` expõe publicamente o `accountId` interno da Sony, além de `country`, `languages`, `isPlus` e `isOfficiallyVerified`, facilitando enumeração e correlação de contas entre plataformas.
  2. Há inconsistência de contrato/privacidade: `GET /v1/profiles/:psnId` declara resposta `403` em `routes.ts` (linha 54), mas `getProfile()` retorna `200` com `privacy: "private"` (enquanto `getTitles` e `getTrophiesForTitle` lançam `403 PsnProfilePrivateError`).
- **Correção recomendada:**
  - Avaliar a remoção de `accountId` do DTO público (`ProfileSchema`) caso o aplicativo móvel não dependa dele diretamente, mantendo o mapeamento `psnId -> accountId` apenas no BFF/cache.
  - Alinhar e documentar explicitamente o comportamento de perfis privados entre `/v1/profiles/:psnId` e as sub-rotas.

---

### `API-08` — Redação de segredos incompleta nos logs, confiança em `x-request-id` externo e ausência de logs de segurança
- **Severidade:** `Média`
- **Local:**
  - `apps/api/src/core/logger.ts` (linhas 7-26)
  - `apps/api/src/core/error-handler.ts` (linhas 134-144)
- **Risco (OWASP API8 / API10):**
  1. `redact.paths` em `logger.ts` cobre `req.headers.authorization`, `req.headers.cookie`, `*.npsso`, `*.PSN_NPSSO`, `*.accessToken`, `*.refreshToken` e `*.idToken`, mas **omite** caminhos críticos caso objetos de erro ou configuração sejam logados: `*.DATABASE_URL`, `*.REDIS_URL` (contêm usuário/senha em texto claro na URI), `*.ALERT_WEBHOOK_URL`, `*.webhookUrl`, `req.headers["x-api-key"]`, `res.headers["set-cookie"]` e `err.cause.*`.
  2. `requestIdHeader: "x-request-id"` (`logger.ts`, linha 8) faz o Fastify aceitar qualquer string enviada pelo cliente no header `x-request-id` como `req.id`, possibilitando *Log Injection* / forjamento de correlação em logs estruturados.
  3. `fastifyErrorHandler` só registra log quando `mapped.statusCode >= 500` (e sem `route`, `method` ou `errCode`), deixando eventos de segurança (`429` por abuso, `400` recorrente de fuzzing, `403`/`404` em massa por enumeração, `PsnAuthExpiredError` / `PsnUpstreamBlockedError`) sem trilha de auditoria/alerta.
- **Correção recomendada:**
  - Expandir `redact.paths` para incluir URIs com credenciais, tokens genéricos (`*.token`, `*.secret`), headers de autenticação futuros (`req.headers["x-api-key"]`) e `res.headers["set-cookie"]`.
  - Validar `x-request-id` com formato UUID estrito antes de reutilizá-lo (ou gerar sempre um UUID novo no servidor e armazenar o header externo sanitizado em campo separado se necessário).
  - Emitir logs estruturados (sem PII) para eventos `429`, `PsnUpstreamBlockedError`, `PsnAuthExpiredError` e erros `>= 500` com `method`, `routeOptions.url` e `errCode`.

---

### `API-09` — Exposição de `/docs` acoplada apenas a `NODE_ENV`, CSP permissiva e ausência de `Cache-Control: no-store`
- **Severidade:** `Média`
- **Local:**
  - `apps/api/src/app.ts` (linhas 53-55, 61-64, 71-86)
  - `apps/api/src/modules/system/routes.ts` (linhas 20-69)
- **Risco (OWASP API8 / API9):**
  1. `/docs` (`@fastify/swagger` + `@fastify/swagger-ui`) só é ocultado quando `env.NODE_ENV === "production"`. Em ambientes de *staging* ou caso `NODE_ENV` não seja definido (default `"development"`), o esquema OpenAPI completo fica exposto publicamente.
  2. `@fastify/helmet` é configurado apenas com `contentSecurityPolicy: env.NODE_ENV === "production"`, usando política padrão orientada a páginas HTML em vez de uma política restrita para API JSON (`default-src 'none'; frame-ancestors 'none'`).
  3. `/v1/health`, `/v1/flags` e respostas de erro não definem `Cache-Control: no-store`, permitindo que proxies intermediários cacheiem estados de saúde ou feature flags de forma indevida.
- **Correção recomendada:**
  - Controlar `/docs` por flag explícita (`ENABLE_SWAGGER=false` por padrão) e habilitá-lo apenas quando `NODE_ENV === "development"` e a flag estiver ativa.
  - Configurar `@fastify/helmet` com CSP estrita em produção para endpoints JSON (`defaultSrc: ["'none'"]`, `frameAncestors: ["'none'"]`) e `referrerPolicy: { policy: "no-referrer" }`.
  - Adicionar `Cache-Control: no-store` em `/v1/health`, `/v1/flags` e respostas de erro.

---

### `API-10` — Encadeamento de `cause` bruto em `PsnAdapterError` e desserialização sem validação no Redis
- **Severidade:** `Baixa`
- **Local:**
  - `packages/psn-adapter/src/errors.ts` (linhas 14-45)
  - `packages/psn-adapter/src/resilience/rate-limiter.ts` (linhas 83-97)
  - `apps/api/src/infra/cache.ts` (linhas 18-26)
- **Risco (OWASP API8 / API10):**
  1. `PsnAdapterError` armazena `cause: options?.cause` com o objeto de erro bruto vindo de `psn-api` / cliente HTTP. Se algum logger/APM futuro serializar `err.cause`, headers de requisição (`Cookie` com `npsso` ou `Authorization: Bearer ...`) podem ser expostos fora das regras atuais de `redact`. Além disso, `PsnProfileNotFoundError` e `PsnProfilePrivateError` embutem `psnId` em `err.message` (seguro hoje porque `error-handler.ts` substitui por mensagem fixa, mas frágil se `err.message` for logado diretamente).
  2. `RedisCacheStore.get` (`cache.ts`, linha 22) faz `JSON.parse(raw) as CachedEnvelope<T>` sem validar o schema/versão do objeto retornado, podendo propagar payload malformado em caso de mudança de contrato ou corrupção no Redis.
- **Correção recomendada:**
  - Sanitizar `cause` em `PsnAdapterError` (extraindo apenas `name`, `message` resumida e `statusCode`, descartando objetos de request/response HTTP).
  - Versionar chaves de cache ou validar envelopes críticos ao ler do Redis com Zod (`safeParse`).

---

## Checklist de Requisitos Obrigatórios

- [ ] **Autenticação/Atestação de Cliente (Anti-Open Proxy):** Exigir Play Integrity / App Attest ou token de sessão assinado nas rotas `/v1/profiles/*` para impedir uso anônimo como proxy da PSN.
- [ ] **Rate Limiting Distribuído e por Rota:** Conectar `@fastify/rate-limit` ao `Redis`, configurar `trustProxy` restrito e aplicar limites mais baixos para rotas PSN (especialmente *cache miss*).
- [ ] **Proteção contra Enumeração & Cota PSN:** Implementar *negative caching* (`404`/`403` com TTL curto) e *request coalescing* (*singleflight*) no `CachedPsnService`.
- [ ] **Timeouts e Fila Resiliente:** Propagar `UPSTREAM_TIMEOUT_MS` via `AbortSignal`/timeout efetivo para todas as chamadas do `PsnApiProvider` e limitar profundidade da fila no `ConservativeRateLimiter`.
- [ ] **Validação Zod Estrita:** Restringir `trophyGroupId` com regex segura, impor `.max(...)` em `offset` e validar `EnvSchema` para impedir defaults inseguros em `NODE_ENV=production`.
- [ ] **Hardening de `/v1/health` e `/docs`:** Remover `expiresAt`, `hoursRemaining`, `provider` e detalhes de dependências do `/v1/health` público; desabilitar `/docs` fora de desenvolvimento local explícito.
- [ ] **Headers HTTP & CORS:** Endurecer CSP no `@fastify/helmet` (`default-src 'none'`, `frame-ancestors 'none'`), garantir `Cache-Control: no-store` em sistema/erros e bloquear `*` / `http://` no `CORS_ORIGINS` em produção.
- [ ] **SSRF & Integridade de Alertas:** Exigir `https://` e validação anti-SSRF em `ALERT_WEBHOOK_URL`, além de checar `res.ok` em `defaultWebhookSender`.
- [ ] **Logs Seguros & Auditoria:** Expandir `redact.paths` (incluindo URIs `DATABASE_URL`/`REDIS_URL` e `cause`), validar formato UUID de `x-request-id` e logar eventos de segurança (`429`, bloqueios WAF e falhas de auth PSN) sem PII/segredos.
- [ ] **Minimização de Dados e Limites de Memória:** Avaliar remoção de `accountId` do DTO público de perfil e impor limites LRU em `InMemoryCacheStore`/`InMemorySnapshotRepository`.
