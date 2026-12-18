# Relatório de Auditoria Red Team (PASSO 6) — BePlatinum

- **Projeto:** BePlatinum (`d:\Projetos\BePlatinum`)
- **Data:** 2026-12-18
- **Executor:** `cacador-vulnerabilidades` (análise estática linha a linha) + verificação em memória/local pelo orquestrador sem modificar código-fonte do projeto.
- **Escopo:** Base remediada pós-PASSO 5 (`apps/api`, `apps/mobile`, `packages/shared`, `packages/psn-adapter`, Prisma, Redis/cache, LGPD, `pnpm-audit-after.json`).
- **Metodologia e Limitações:** Inspeção adversarial estática linha a linha, execução local em memória (`rt-poc.ts` no diretório scratch sobre `Fastify.inject` + `MockPsnProvider` + `InMemoryCacheStore`/`InMemorySnapshotRepository`) e leitura de `git status`/`git log`. Docker (PostgreSQL/Redis reais) está indisponível nesta máquina; nenhum arquivo de código do projeto foi modificado.

---

## 1. Resumo Executivo e Contagem por Severidade

| Severidade | Quantidade | IDs | Bloqueadores de Release |
| :--- | :---: | :--- | :---: |
| **Crítica** | **1** | `RT-01` | 1 |
| **Alta** | **4** | `RT-02`, `RT-03`, `RT-04`, `RT-05` | 4 |
| **Média** | **5** | `RT-06`, `RT-07`, `RT-08`, `RT-09`, `RT-10` | 0 |
| **Baixa** | **2** | `RT-11`, `RT-12` | 0 |
| **Total** | **12** | `RT-01`..`RT-12` | **5 novos/agravantes** |

### Ordem de Prioridade Recomendada
1. **P0 (Imediato — Pré-produção obrigatório):** `RT-01`, `RT-02`, `RT-03`, `RT-04`, `RT-05` (somados aos bloqueadores já registrados em [consolidado.md](file:///d:/Projetos/BePlatinum/docs/security/consolidado.md): Device Attestation, Universal/App Links, OTA Code Signing, SPKI Pinning, SBOM, revisão jurídica LGPD, `SEC-30` e teste ao vivo com perfil privado real + Postgres/Redis reais).
2. **P1 (Curto prazo — Pré-release):** `RT-06`, `RT-07`, `RT-08`, `RT-09`, `RT-10`.
3. **P2 (Hardening contínuo):** `RT-11`, `RT-12`.

---

## 2. Achados Red Team (`RT-01`..`RT-12`)

### `RT-01` — Amplificação de chamadas upstream, descasamento `PSN_GLOBAL_BUDGET_PER_MIN` vs. `ConservativeRateLimiter` e ausência de *negative caching* em `/trophies`
- **Severidade:** Crítica
- **Local:**
  - `apps/api/src/modules/psn/psn-service.ts` (`#L79-L81`, `#L132-L143`, `#L186-L187`, `#L297-L298`, `#L408-L409`, `#L435-L443`)
  - `packages/psn-adapter/src/providers/psn-api-provider.ts` (`#L130-L135`, `#L229-L282`, `#L310-L354`)
  - `packages/psn-adapter/src/resilience/rate-limiter.ts` (`#L23-L28`, `#L52-L62`, `#L92-L114`)
  - `packages/shared/src/contracts/v1/psn.ts` (`#L17-L41`)
- **Descrição do risco:**
  1. `consumeGlobalBudgetOrTrip()` incrementa apenas **1 unidade** no orçamento global de `60/min`, mas `PsnApiProvider.getProfile()` dispara até **4 chamadas sequenciais** (`makeUniversalSearch` -> `getProfileFromUserName` -> `getProfileFromAccountId` -> `getUserTrophyProfileSummary`) e `getTrophiesForTitle()` dispara **2 chamadas paralelas** (cada uma com até 3 tentativas via `withRateLimitRetry` em HTTP `429`).
  2. O orçamento global (`60 operações/min`) excede em **3,75x a 15x** a taxa sustentável do `ConservativeRateLimiter` (`240 req / 15 min` = `16 req/min` médios). Em ~60 segundos, `60` *cache misses* disparam `120` a `240` requisições reais à PSN e esgotam a janela de 15 minutos do `ConservativeRateLimiter`, passando a rejeitar novas consultas com `PsnRateLimitError` (`waitForWindow > 10_000`) pelos ~14 minutos seguintes.
  3. `getTrophiesForTitle` não aplica *negative caching* para `titleId`/`trophyGroupId` inexistentes e `TitleIdSchema`/`TrophyGroupIdSchema` aceitam variações de maiúsculas/minúsculas (`NPWR21085_00` vs. `npwr21085_00`, `all` vs. `ALL`) além de `offset` `0..10_000` e `limit` `1..100`, gerando *cache misses* distintos sobre um único `psnId` em cache (confirmado localmente via `Fastify.inject`: `trophyCallsOnCaseDiff = 2`).
- **Cenário de ataque conceitual:** Um atacante com 4 IPs distintos (respeitando `missQuotaMax = 15/min` por IP, ou 1 IP se `TRUST_PROXY=true`) dispara `60` consultas em 1 minuto para `psnId`s aleatórios ou combinações distintas de `titleId`/`trophyGroupId`/`offset`/`limit` em `/trophies`. A conta de serviço esgota os `240` slots/15min em 1 minuto, derrubando sincronizações ao vivo para toda a base de usuários e elevando o risco de bloqueio do `PSN_NPSSO`.
- **Correção sugerida:** Contabilizar no orçamento global o peso real de chamadas upstream (ou reduzir o orçamento para `<= 15 chamadas upstream/min` com janela de 15 min), normalizar `titleId`/`trophyGroupId` para caixa canônica, adicionar *negative caching* em `getTitles`/`getTrophiesForTitle` e exigir Device Attestation (Play Integrity / App Attest) nas rotas `/v1/profiles/*`.
- **Bloqueador de release?** **Sim** — permite DoS completo da integração PSN por poucos clientes anônimos.

---

### `RT-02` — *Head-of-Line Blocking* no `ConservativeRateLimiter`: `withRateLimitRetry` e `psn-api` ignoram `AbortSignal` dentro da fila global
- **Severidade:** Alta
- **Local:**
  - `packages/psn-adapter/src/providers/psn-api-provider.ts` (`#L130-L135`)
  - `packages/psn-adapter/src/resilience/rate-limiter.ts` (`#L34-L89`, `#L92-L114`, `#L132-L156`)
- **Descrição do risco:** Em `PsnApiProvider.runLimited()`, `withTimeout(..., 10_000)` aborta o `AbortSignal` passado a `limiter.schedule()`, porém `withRateLimitRetry(fn)` é executado *dentro* da fila serializada `this.queue` sem receber `signal`. Nem `sleep(waitMs)` em `withRateLimitRetry` nem as chamadas `fetch` do `psn-api` respeitam o `AbortSignal`. Se a Sony retornar `429` com `Retry-After: 15`, a tarefa dorme até `15s` por tentativa (até `30s` em 2 retries) mantendo o lock da fila global e `pendingCount` ocupados mesmo após o timeout HTTP de `10s`.
- **Cenário de ataque conceitual:** Diante de um único `429` ou lentidão upstream da Sony, requisições subsequentes acumulam em `this.queue`, atingem `maxQueueSize = 25` ou `UPSTREAM_TIMEOUT_MS` e retornam `429`/`503`/`504` em cascata para todos os usuários.
- **Correção sugerida:** Propagar `signal` para `withRateLimitRetry` e `sleep`, mover o retry/backoff para fora da fila serializada de despacho e aplicar timeout/abort efetivo na camada HTTP.
- **Bloqueador de release?** **Sim** — uma única resposta `429` upstream ou socket lento paralisa a fila global de requisições PSN.

---

### `RT-03` — `TRUST_PROXY` restrito a booleano em `EnvSchema`: dilema entre DoS global (`false`) e spoofing irrestrito de `X-Forwarded-For` (`true`)
- **Severidade:** Alta
- **Local:**
  - `apps/api/src/core/env.ts` (`#L4-L6`, `#L57`)
  - `apps/api/src/app.ts` (`#L48-L53`, `#L83-L93`)
  - `apps/api/src/modules/psn/psn-service.ts` (`#L119-L130`)
- **Descrição do risco:** `EnvSchema` restringe `TRUST_PROXY` a `BooleanFlagSchema` (`true` | `false`), impedindo configurar contagem exata de *hops* ou CIDRs confiáveis no Fastify. Atrás de reverse proxy/load balancer em produção: com `TRUST_PROXY=false`, `req.ip` é o IP do proxy e todos os usuários compartilham o mesmo bucket; com `TRUST_PROXY=true`, o Fastify aceita qualquer header `X-Forwarded-For` enviado pelo cliente (confirmado localmente via `Fastify.inject` com `missQuotaMax=2` e `TRUST_PROXY=true`: 3 misses seguidos retornaram `200`, sem acionar `429`).
- **Cenário de ataque conceitual:** Com `TRUST_PROXY=true`, um atacante rotaciona `X-Forwarded-For` a cada requisição, contornando simultaneamente `@fastify/rate-limit` e `enforceMissQuota` a partir de um único IP real.
- **Correção sugerida:** Alterar `EnvSchema` para aceitar `TRUST_PROXY` como número inteiro de *hops* (`>= 0`) ou lista de CIDRs confiáveis, proibindo `true` irrestrito em produção.
- **Bloqueador de release?** **Sim** — em infraestrutura real com proxy reverso, nenhuma das opções booleanas atuais protege contra bypass ou DoS.

---

### `RT-04` — Envenenamento de cache e exposição *stale* por mapeamento incorreto de erros no `PsnApiProvider`
- **Severidade:** Alta
- **Local:**
  - `packages/psn-adapter/src/providers/psn-api-provider.ts` (`#L243-L263`, `#L322-L337`)
  - `packages/psn-adapter/src/mappers.ts` (`#L92-L125`)
  - `apps/api/src/modules/psn/psn-service.ts` (`#L195-L201`, `#L216-L243`, `#L435-L472`)
- **Descrição do risco:**
  1. Em `getProfile()`, se `makeUniversalSearch` não retornar `accountId` e `getProfileFromUserName` falhar por `429`, timeout, erro de rede ou `401`, o `catch` converte qualquer falha em `PsnProfileNotFoundError` (`404`), gravando *negative cache* por 5 min e impedindo fallback para snapshot *stale*.
  2. Em `getProfile()`, `getUserTrophyProfileSummary` engole qualquer exceção (`catch { summary = null; }`), fazendo `mapRawProfileToDomain` classificar um perfil **público** como `privacy: "private"` e sobrescrever o cache Redis (5 min) e o `ProfileSnapshot` (7 dias) com `trophySummary: null`.
  3. Em `getTrophiesForTitle()`, não há tratamento de HTTP `403` / perfil privado. Se um perfil restringir troféus após ter sido consultado, o erro bruto cai em `!isNonRecoverableLookupError(err)` e continua servindo `TitleTrophiesSnapshot` *stale* por até 30 dias (ou responde `500 INTERNAL_ERROR` se não houver snapshot).
- **Cenário de ataque conceitual:** Induzir `429`/timeout durante buscas de perfis públicos corrompe snapshots válidos para `private` ou cache negativo `404`; e um titular que oculte seus troféus na PSN ainda pode ter seus dados de `TitleTrophiesSnapshot` servidos via `/trophies` por até 30 dias.
- **Correção sugerida:** Mapear estritamente HTTP `404` e `403` em todas as chamadas de `PsnApiProvider` (`getProfileFromUserName`, `getProfileFromAccountId`, `getUserTrophyProfileSummary` e `getTrophiesForTitle`), propagando erros transitórios (`429`, `5xx`, timeout, WAF, auth) para ativar corretamente o fallback *stale* sem envenenar cache/snapshots.
- **Bloqueador de release?** **Sim** — afeta integridade de dados públicos e respeito à mudança de privacidade na PSN.

---

### `RT-05` — Lacunas na exclusão LGPD (`PrivacyOptOut`): `TitleTrophiesSnapshot` órfão, cache Redis não purgado, contorno por troca de Online ID e erro `500` em `@unique(accountId)`
- **Severidade:** Alta
- **Local:**
  - `apps/api/prisma/schema.prisma` (`#L10-L20`, `#L38-L54`, `#L63-L67`)
  - `apps/api/prisma/migrations/20261218000001_privacy_opt_out/migration.sql` (`#L1-L8`)
  - `apps/api/src/infra/cache.ts` (`#L220-L230`, `#L350-L382`, `#L502-L521`)
  - `apps/api/src/modules/psn/psn-service.ts` (`#L28-L32`, `#L151-L153`)
  - `docs/privacidade.md` (`#L80-L83`)
- **Descrição do risco:**
  1. **Snapshots órfãos (7d vs. 30d):** `ProfileSnapshot` expira em 7 dias, mas `TitleTrophiesSnapshot` expira em 30 dias. Após `deleteExpiredSnapshots()` remover `ProfileSnapshot` no 8º dia, `purgeSnapshotsForPsnId()` não encontra `existing.accountId` e **não remove as linhas remanescentes em `TitleTrophiesSnapshot`** (confirmado em memória: `orphanedTrophiesStillPresentAfterOptOut = true`).
  2. **Cache quente não é limpo:** `optOut()` atua apenas no repositório de snapshots, deixando chaves `beplatinum:v1:profile:v2:*`, `titles:*` e `trophies:*` no cache até expiração (confirmado em memória: `cacheAfterOptOutStillInCache = true`).
  3. **Troca de Online ID e colisão `@unique`:** `PrivacyOptOut` indexa apenas `psnId` (sem `accountId`), permitindo re-indexação se o usuário mudar seu Online ID na PSN. Ademais, `ProfileSnapshot.accountId` possui `@unique`: se dois `psnId`s resolverem para o mesmo `accountId` dentro de 7 dias, `saveProfileSnapshot` falha com `P2002` (`500 INTERNAL_ERROR`).
  4. **Inferência da lista de opt-out e falta de fluxo operacional:** `GET /v1/profiles/:psnId` retorna `403` para opted-out e `200` (`privacy: "private"`) para perfis privados reais; ainda não há endpoint/CLI administrativo chamando `optOut()`.
- **Cenário de ataque conceitual:** Titular solicita remoção entre o 8º e o 30º dia após consulta e seus registros em `TitleTrophiesSnapshot` permanecem retidos; ou troca de Online ID na PSN dispara `500` em `saveProfileSnapshot`.
- **Correção sugerida:** Armazenar/relacionar `accountId` em `PrivacyOptOut` e nas buscas de purga, integrar invalidação de chaves Redis no `optOut()`, ajustar a constraint `@unique` de `ProfileSnapshot.accountId` e implementar comando/fluxo administrativo auditado de `optOut()`.
- **Bloqueador de release?** **Sim** — compromete cumprimento integral da exclusão LGPD Art. 18 e estabilidade do `upsert` em troca de PSN ID.

---

### `RT-06` — Crash (DoS local) em `/game/[id]` via parâmetro repetido (`string[]`) em `useLocalSearchParams` e spoofing visual de `title`
- **Severidade:** Média
- **Local:**
  - `apps/mobile/src/features/trophies/game-detail-screen.tsx` (`#L29-L56`, `#L76-L94`)
- **Descrição do risco:** `sanitizeDisplayTitle(params.title, ...)` (`#L55`) é chamada **antes** da verificação `if (!validParams)` (`#L76`) e executa `rawTitle.replace(...)` (`#L31`) assumindo `string`. No Expo Router, parâmetros duplicados na URL (`?title=a&title=b`) geram um `string[]`, causando `TypeError: rawTitle.replace is not a function`. Quando string única, `params.title` continua permitindo spoofing do título exibido no cabeçalho via deep link externo.
- **Cenário de ataque conceitual:** Deep link `beplatinum://game/NPWR21085_00?title=a&title=b` derruba a tela por exceção não tratada; `beplatinum://game/NPWR21085_00?psnId=player_public_01&title=Texto%20Falso` exibe texto arbitrário no header.
- **Correção sugerida:** Validar `params.title` com Zod (`z.string().max(120).optional()`) com guarda `typeof rawTitle === "string"` antes de chamar `.replace()`, e priorizar o título obtido pela API/cache local.
- **Bloqueador de release?** **Não** (mitigar junto à migração para Universal/App Links).

---

### `RT-07` — Logs HTTP do Fastify/Pino registram IP bruto (`remoteAddress` / `x-forwarded-for`) e `:psnId` em `req.url`, com redação incompleta
- **Severidade:** Média
- **Local:**
  - `apps/api/src/core/logger.ts` (`#L11-L45`)
- **Descrição do risco:** Apenas os eventos `rate_limit_exceeded` e `miss_quota_exceeded` usam `maskIpForLog`. O serializer padrão `req` do Fastify/Pino registra `remoteAddress` bruto, headers de proxy e o `:psnId` completo em `req.url` a cada requisição HTTP em produção. Ademais, `redact.paths` omite `*.DATABASE_URL`, `*.REDIS_URL`, `*.ALERT_WEBHOOK_URL`, `*.PSN_SESSION_SECRET`, `*.webhookUrl`, `*.accessCode`, `res.headers['set-cookie']` e campos no nível raiz.
- **Cenário de ataque conceitual:** Acesso aos logs de requisição permite correlacionar IPs brutos e `psnId`s consultados (PII/LGPD) ou expor URIs de infraestrutura caso objetos de config/erro sejam logados.
- **Correção sugerida:** Configurar `serializers.req` customizado mascarando IP e `:psnId` em logs de acesso, e expandir `redact.paths` para URIs de conexão, `set-cookie`, `accessCode` e chaves raiz.
- **Bloqueador de release?** **Não**.

---

### `RT-08` — Contorno anti-SSRF via IPv4-mapped IPv6 (`::ffff:...`) e redirects em `ALERT_WEBHOOK_URL`, além de `CORS_ORIGINS` aceitando `http://` em produção
- **Severidade:** Média
- **Local:**
  - `apps/api/src/core/env.ts` (`#L8-L45`, `#L96-L104`, `#L128-L140`)
  - `apps/api/src/jobs/npsso-monitor.ts` (`#L6-L22`)
  - `apps/api/src/server.ts` (`#L53-L56`)
- **Descrição do risco:** `isPrivateOrLoopbackHost()` não trata IPv4-mapped IPv6 (`::ffff:127.0.0.1` / `::ffff:169.254.169.254`), e `defaultWebhookSender` usa `fetch` com `redirect: "follow"` padrão. Em `NODE_ENV=production`, `EnvSchema` não exige `https://` em `CORS_ORIGINS`, não torna `PSN_SESSION_SECRET` obrigatório e não rejeita senhas padrão de dev.
- **Cenário de ataque conceitual:** URL `https://[::ffff:169.254.169.254]/...` ou redirect `302` contorna a validação SSRF do webhook; deploy sem `PSN_SESSION_SECRET` reverte silenciosamente para sessão em memória.
- **Correção sugerida:** Bloquear `::ffff:` (validando o IPv4 embutido), definir `redirect: "error"` em `defaultWebhookSender`, exigir `https://` em `CORS_ORIGINS` e tornar obrigatórios `PSN_SESSION_SECRET` e credenciais não-padrão em produção.
- **Bloqueador de release?** **Não**.

---

### `RT-09` — Exposição de `MOCK_*` hardcoded em 4 abas em produção, disparo paralelo redundante em `TrophiesScreen` e desalinhamento de filtros/paginação
- **Severidade:** Média
- **Local:**
  - `apps/mobile/src/features/home/home-screen.tsx` (`#L17`, `#L25-L31`, `#L63`, `#L153`)
  - `apps/mobile/src/features/profile/profile-screen.tsx` (`#L9`, `#L27`, `#L45`, `#L316`)
  - `apps/mobile/src/features/roadmap/roadmap-screen.tsx` (`#L7`, `#L16`)
  - `apps/mobile/src/features/friends/friends-screen.tsx` (`#L6`, `#L69-L80`, `#L127`)
  - `apps/mobile/src/features/trophies/trophies-screen.tsx` (`#L89-L91`, `#L197-L200`, `#L276-L279`)
  - `apps/mobile/src/features/trophies/game-detail-screen.tsx` (`#L70`, `#L131-L135`, `#L193`)
  - `apps/mobile/src/core/api/psn-queries.ts` (`#L229-L233`, `#L279`)
  - `packages/shared/src/domain/rarity.ts` (`#L44-L59`)
- **Descrição do risco:**
  1. `HomeScreen`, `ProfileScreen`, `RoadmapScreen` e `FriendsScreen` renderizam `MOCK_*` diretamente mesmo em `!__DEV__` (e `OfflineBanner` na `TrophiesScreen` ainda menciona alternar para Mocks).
  2. Em `TrophiesScreen`, `titlesQuery` dispara em paralelo antes de `profileQuery` concluir (enquanto `isPrivateProfile === false`), consumindo `2` créditos de `missQuota` em perfis privados/inexistentes.
  3. `GameDetailScreen` filtra `"Raro (≤ 20%)"` em desacordo com `rarity.ts` (`<= 35%` / `<= 15%`), `normalizeRarity` classifica `tier` antes do arredondamento `toFixed(1)` (`5.04` -> `veryRare` exibido como `5.0%`), as consultas truncam em `limit=25`/`50` sem paginação na UI e `mapDomainGameToCard` rotula `PS3`/`PSVITA` como `PS4`.
- **Cenário de ataque conceitual:** Consultas seguidas de perfis na aba Troféus dobram o consumo de `missQuota` por perfil pesquisado.
- **Correção sugerida:** Habilitar `titlesQuery` apenas após `Boolean(profileQuery.data) && !isPrivateProfile`; remover menção a Mocks em `!__DEV__`; alinhar filtros de raridade e `getErrorCopy` em `GameDetailScreen`; e substituir `MOCK_*` antes da publicação nas lojas.
- **Bloqueador de release?** **Não**.

---

### `RT-10` — Vulnerabilidades residuais de supply chain (`deepmerge-ts` / `effect` via `@prisma/client`, `css-what` no mobile) e `scripts/psn-spike` fora do workspace
- **Severidade:** Média
- **Local:**
  - `C:\Users\wolfg\.gemini\antigravity\brain\ae4f93c0-2362-4aad-99a6-f141c6ee4e7f\scratch\pnpm-audit-after.json`
  - `pnpm-workspace.yaml`, `scripts/psn-spike/package.json`, `apps/mobile/package.json`
- **Descrição do risco:** Após os upgrades (`vitest@4.1.12`, `zod@4.6.7`, `fastify@5.5.0`, `@fastify/swagger-ui@6.1.5`), o `pnpm audit` ainda aponta **2 High** (`deepmerge-ts@7.1.5`, `effect@3.21.0` via `@prisma/client > prisma > @prisma/config`) e **5 Moderate** (`minimatch@10.2.6` no tooling Expo e 3 CVEs em `css-what@6.2.2` via `react-native-svg > css-select`). Além disso, `scripts/psn-spike` não integra o workspace raiz do `pnpm audit`, e `apps/mobile` usa `typescript ~6.0.3` contra `^5.8.3` no restante do monorepo.
- **Cenário de ataque conceitual:** Renderização futura de SVGs externos com seletores CSS profundamente aninhados no mobile pode causar estouro de pilha; pacotes em `scripts/psn-spike` ficam fora da auditoria automática raiz.
- **Correção sugerida:** Manter proibição de SVGs externos não confiáveis, acompanhar atualização de `@prisma/config`, incluir `scripts/psn-spike` no audit de CI e gerar SBOM + `THIRD-PARTY-NOTICES.md` antes do release.
- **Bloqueador de release?** **Não**.

---

### `RT-11` — Validação de `x-health-token` vaza comprimento em bytes e `INTERNAL_HEALTH_TOKEN` não exige entropia mínima
- **Severidade:** Baixa
- **Local:**
  - `apps/api/src/modules/system/routes.ts` (`#L9-L16`)
  - `apps/api/src/core/env.ts` (`#L59`)
- **Descrição do risco:** `hasValidHealthToken` compara `a.length !== b.length` antes de `timingSafeEqual(a, b)`, e `INTERNAL_HEALTH_TOKEN` não exige tamanho mínimo em `EnvSchema`.
- **Cenário de ataque conceitual:** Medição de timing em rede local para inferir o tamanho do token caso seja configurado um segredo curto.
- **Correção sugerida:** Comparar hashes SHA-256 fixos de 32 bytes com `timingSafeEqual` e exigir `>= 32` caracteres em `EnvSchema`.
- **Bloqueador de release?** **Não**.

---

### `RT-12` — Lacunas pontuais de resiliência e configuração: `InMemoryCacheStore.counters`, `FeatureFlagsService` sem `safeParse`, `.gitignore` mobile e `eas.json`
- **Severidade:** Baixa
- **Local:**
  - `apps/api/src/infra/cache.ts` (`#L123-L135`)
  - `apps/api/src/flags/flags-service.ts` (`#L50-L59`)
  - `apps/mobile/.gitignore` (`#L33-L34`), `apps/mobile/eas.json` (`#L23-L28`), `apps/mobile/src/core/storage/secure-store.ts` (`#L16-L39`)
- **Descrição do risco:** `InMemoryCacheStore.incrementWithTtl` não evicta entradas de `this.counters` dentro da janela ativa se passar de `maxEntries`; `FeatureFlagsService.getFlags()` não valida o JSON lido do cache com `FeatureFlagsSchema.safeParse`; `apps/mobile/.gitignore` cobre apenas `.env*.local`; `eas.json` (`production`) não define `EXPO_PUBLIC_API_BASE_URL`; e `secure-store.ts` é no-op silencioso no target Web.
- **Cenário de ataque conceitual:** Rajada de >2000 IPs/min em fallback in-memory cresce `counters` além de `maxEntries`; valor corrompido em `beplatinum:v1:flags` no Redis propaga formato inesperado.
- **Correção sugerida:** Aplicar limite/evicção em `this.counters`, validar `FeatureFlagsSchema.safeParse` na leitura do cache, alinhar `apps/mobile/.gitignore` e preencher `EXPO_PUBLIC_API_BASE_URL` HTTPS no `eas.json` de produção.
- **Bloqueador de release?** **Não**.

---

## 3. Tentativas que NÃO Funcionaram (Controles que Resistiram)

1. **Injeção de delimitadores de chave Redis (`:`, `*`), path traversal (`../`) e homoglyphs/URL-encoding Unicode (`%20`, `%C3%A1`) em `:psnId`, `:titleId` e `trophyGroupId`:** Resistiu em [psn.ts](file:///d:/Projetos/BePlatinum/packages/shared/src/contracts/v1/psn.ts) (`PsnIdSchema` ASCII estrito, `TitleIdSchema`, `TrophyGroupIdSchema`) — confirmado via `Fastify.inject`: `/v1/profiles/player%20bad` -> `400`, `/v1/profiles/pl%C3%A1yer_01` -> `400`.
2. **Prototype Pollution (`__proto__`/`constructor`) e DoS via arrays sem limite no Zod 4:** Resistiu em `FeatureFlagsSchema` (`z.enum` + `z.record`), limites `.max()` em todos os `z.array()` e todas as rotas `/v1` serem somente `GET` (`/v1/flags?__proto__[x]=1` retornou `200` sem poluição).
3. **Vazamento de `accountId` em DTOs públicos de perfil e stack traces/causas brutas HTTP:** Resistiu em [profile.ts](file:///d:/Projetos/BePlatinum/packages/shared/src/domain/profile.ts), [provider.ts](file:///d:/Projetos/BePlatinum/packages/psn-adapter/src/provider.ts) (`toPublicProfile`), [errors.ts](file:///d:/Projetos/BePlatinum/packages/psn-adapter/src/errors.ts) (`sanitizeCauseSummary`) e [error-handler.ts](file:///d:/Projetos/BePlatinum/apps/api/src/core/error-handler.ts).
4. **SQL Injection no PostgreSQL / Prisma:** Resistiu em [cache.ts](file:///d:/Projetos/BePlatinum/apps/api/src/infra/cache.ts) e `flags-service.ts` (exclusivamente queries parametrizadas e `$queryRaw` com literal estático `SELECT 1`).
5. **Exposição de `/dev/components`, `USE_MOCKS` em `TrophiesScreen`, transporte `http://` em `!__DEV__` e segredos no histórico/working tree Git:** Resistiu em [components.tsx](file:///d:/Projetos/BePlatinum/apps/mobile/src/app/dev/components.tsx), [config.ts](file:///d:/Projetos/BePlatinum/apps/mobile/src/core/config.ts), [psn-queries.ts](file:///d:/Projetos/BePlatinum/apps/mobile/src/core/api/psn-queries.ts), [app.json](file:///d:/Projetos/BePlatinum/apps/mobile/app.json) (`allowBackup: false`, `usesCleartextTraffic: false`) e `git status -s` (`scripts/psn-spike/.env` ignorado e branch `master` ainda sem commits).
6. **Controles verificados pela suíte local pós-remediação:** `tsc --noEmit` (5 projetos: `0`), `contrast.test.ts` (`0`), `packages/shared` (`5/5`), `packages/psn-adapter` (`12/12`), `apps/api` (`12/12`) e `apps/mobile` ESLint (`0`).

---

## 4. Não Verificado (Requer Infraestrutura Real / Build Nativo)

| Item | Motivo | Teste Exato a Executar Quando Disponível |
| :--- | :--- | :--- |
| **Migrations & Schema PostgreSQL real (`PrivacyOptOut`)** | Docker offline (NÃO VERIFICADO — requer Postgres real) | Subir `docker compose up -d`, rodar `pnpm --filter @beplatinum/api prisma:migrate:deploy` + `prisma:seed` e inspecionar tabela `PrivacyOptOut` e constraint `ProfileSnapshot_accountId_key`. |
| **`PrismaSnapshotRepository` (`optOut`, `deleteExpiredSnapshots`, `P2002`)** | Docker offline (NÃO VERIFICADO — requer Postgres real) | Teste de integração inserindo `ProfileSnapshot` expirado + `TitleTrophiesSnapshot` (30d), rodando `deleteExpiredSnapshots()` e depois `optOut()` (confirmando correção de `RT-05`), além de testar atualização com dois `psnId`s para o mesmo `accountId`. |
| **`RedisCacheStore` (`INCREMENT_LUA` e `@fastify/rate-limit`)** | Docker offline (NÃO VERIFICADO — requer Redis real) | Com Redis 7 ativo, disparar rajadas concorrentes contra `GET /v1/profiles/:psnId`, conferir TTL (`PEXPIRE`) nas chaves de cota/orçamento e validar compartilhamento do `@fastify/rate-limit` entre 2 processos da API. |
| **`EncryptedRedisSessionStore` em cold start** | Docker offline (NÃO VERIFICADO — requer Redis real) | Executar fluxo `save()` -> reiniciar processo Node -> `load()` com `PSN_SESSION_SECRET`, validando também rejeição de ciphertext adulterado no Redis. |
| **Hardening nativo Android/iOS (`expo prebuild` / EAS)** | Requer build nativo / EAS | Executar `npx expo prebuild` e inspecionar `AndroidManifest.xml` (`allowBackup="false"`, `usesCleartextTraffic="false"`, permissões bloqueadas `SEC-30`) e `Info.plist`. |
| **Perfil privado real e gate pré-publicação** | Bloqueador de release | Rodar 1 teste controlado com `PSN_TEST_PRIVATE_ID` real contra a PSN após concluir Device Attestation, Universal/App Links, OTA Code Signing, SPKI Pinning, SBOM e revisão jurídica de [privacidade.md](file:///d:/Projetos/BePlatinum/docs/privacidade.md). |

---

## 5. Registro de Remediação (`RT-01`..`RT-12`)

| ID | Sev. | Status | Justificativa & Evidência Verificada |
| :--- | :---: | :---: | :--- |
| **`RT-01`** | **Crítica** | **parcial** | Orçamento global (`PSN_GLOBAL_BUDGET_PER_MIN=15`) agora contabiliza **cada chamada real e retry** à PSN via `setBeforeUpstreamCallHook`; adicionados *negative caching* em `/titles` e `/trophies` e regex estrita em `TitleIdSchema` (`^NPWR\d{5}_\d{2}$`) e `TrophyGroupIdSchema` (`^(all|default|\d{3})$`) rejeitando variação de caixa com HTTP `400` (`0` chamadas upstream, testado em `api.integration.test.ts`). Permanece **parcial** apenas pela ausência de Device Attestation (Play Integrity / App Attest), bloqueador de release já documentado. |
| **`RT-02`** | **Alta** | **corrigido** | `withRateLimitRetry` foi movido para fora de `ConservativeRateLimiter.schedule()`, recebendo e propagando `AbortSignal` para `sleep` e cancelamento (`raceWithAbort`), com fila limitada (`maxQueueSize=25`) e `withTimeout` sem *Head-of-Line Blocking* (verificado em `psn-adapter.test.ts`). |
| **`RT-03`** | **Alta** | **corrigido** | `TRUST_PROXY` em [env.ts](file:///d:/Projetos/BePlatinum/apps/api/src/core/env.ts) aceita apenas `false` (padrão), inteiro de saltos (`1..10`) ou lista de IPs/CIDRs validados via `isIP`, rejeitando booleano `true`. Spoofing via `X-Forwarded-For` bloqueado (`429` na 3ª falha, testado em `api.integration.test.ts`). |
| **`RT-04`** | **Alta** | **corrigido** | `PsnApiProvider` passou a mapear explicitamente HTTP `403`, `404` e `429` (`Retry-After` de mensagem/headers) em `getProfileFromUserName`, `getProfileFromAccountId`, `getUserTrophyProfileSummary`, `getTitles` e `getTrophiesForTitle`. **Hotfix pós-re-verificação aplicado:** `refreshOrAuthenticate()` usa `isTransientInfrastructureError()` para não marcar `lastAuthFailed = true` nem converter `429`/`PsnBudgetExceededError`/`PSN_UNAVAILABLE`/erros de rede em `PsnAuthExpiredError`, e `extractHttpStatus()` passa a ler `record.httpStatus` (15/15 testes em `psn-adapter.test.ts`). |
| **`RT-05`** | **Alta** | **parcial** | `CachedPsnService.optOut()` agora apaga snapshots relacionados e todas as chaves quentes no `CacheStore`/`Redis` (`deleteByPrefix` com `SCAN` no Redis); `deleteExpiredSnapshots()` remove também `TitlesSnapshot`/`TitleTrophiesSnapshot` órfãos; removida constraint `@unique` de `ProfileSnapshot.accountId` e adicionado `accountId` em `PrivacyOptOut` na migration [20261218000002_rt05_opt_out_account_id](file:///d:/Projetos/BePlatinum/apps/api/prisma/migrations/20261218000002_rt05_opt_out_account_id/migration.sql); retenção documentada em [privacidade.md](file:///d:/Projetos/BePlatinum/docs/privacidade.md). Testado em memória; execução em PostgreSQL/Redis reais permanece **NÃO VERIFICADA** (Docker offline). |
| **`RT-06`** | **Média** | **corrigido** | Extraído [route-params.ts](file:///d:/Projetos/BePlatinum/apps/mobile/src/features/trophies/route-params.ts) tratando `string | string[] | undefined` via `pickFirstParam` antes da validação Zod e sanitização de `title` (verificado com entrada `title: ["JogoA", "JogoB"]`). |
| **`RT-07`** | **Média** | **corrigido** | `serializeRedactedRequest` em [logger.ts](file:///d:/Projetos/BePlatinum/apps/api/src/core/logger.ts) aplica hash SHA-256 em IP (`ipHash`) e `:psnId` em `url`, e `redact.paths` foi expandido para headers de proxy, `set-cookie`, `accessCode` e URIs de conexão (testado em `api.integration.test.ts`). |
| **`RT-08`** | **Média** | **corrigido** | `isPrivateOrLoopbackHost` passa a extrair e validar IPv4 embutido em endereços IPv4-mapped IPv6 (`::ffff:127.0.0.1`, `::ffff:7f00:1`, `::ffff:169.254.169.254`); `defaultWebhookSender` define `redirect: "error"`; produção exige `https://` em `CORS_ORIGINS`, `PSN_SESSION_SECRET` e rejeita credenciais de dev (testado em `api.integration.test.ts`). |
| **`RT-09`** | **Média** | **corrigido** | `TrophiesScreen` dispara `/titles` apenas após `Boolean(profileQuery.data) && !isPrivateProfile` e condiciona `onRetry` para reconsultar `profileQuery` antes de `titlesQuery` (**hotfix pós-re-verificação**); mocks em `HomeScreen`, `ProfileScreen`, `RoadmapScreen`, `FriendsScreen` e `psn-queries.ts` isolados via [dev-only.ts](file:///d:/Projetos/BePlatinum/apps/mobile/src/mocks/dev-only.ts) (`if (!__DEV__) return null`); `normalizeRarity` classifica após arredondamento e filtros de raridade/plataformas foram alinhados (`tsc` e `eslint`: `0`). |
| **`RT-10`** | **Média** | **aceito** | Riscos residuais justificados e mitigados: **`deepmerge-ts@7.1.5` e `effect@3.21.0` (High)** residem exclusivamente no tooling CLI de build/migration `@prisma/config` (`prisma@6.19.3`), inacessíveis pela API HTTP Fastify em runtime; **`css-what@6.2.2` (3x Moderate)** via `react-native-svg@15.16.0 > css-select@5.2.2` atua somente sobre ícones estáticos autorais embutidos no app (sem renderização de SVGs/CSS externos); **`minimatch@10.2.6` (Moderate)** afeta apenas CLI de dev do Expo; adicionado script `audit:all` incluindo `scripts/psn-spike` no [package.json](file:///d:/Projetos/BePlatinum/package.json). |
| **`RT-11`** | **Baixa** | **corrigido** | `hasValidHealthToken` em [system/routes.ts](file:///d:/Projetos/BePlatinum/apps/api/src/modules/system/routes.ts) compara digests SHA-256 fixos de 32 bytes com `timingSafeEqual` sem early return por tamanho, e `INTERNAL_HEALTH_TOKEN` exige `>= 32` caracteres em `EnvSchema` (testado em `api.integration.test.ts`). |
| **`RT-12`** | **Baixa** | **corrigido** | `InMemoryCacheStore.incrementWithTtl` limita e evicta `counters` ao atingir `maxEntries`; `FeatureFlagsService.getFlags()` valida cache com `FeatureFlagsSchema.safeParse`; [apps/mobile/.gitignore](file:///d:/Projetos/BePlatinum/apps/mobile/.gitignore) ignora `.env` / `.env.*`; e [eas.json](file:///d:/Projetos/BePlatinum/apps/mobile/eas.json) define `EXPO_PUBLIC_API_BASE_URL` HTTPS para `production`. |

---

## 6. Re-verificação (Red Team — Somente Leitura)

- **Data da Re-verificação:** 2026-12-18
- **Executor:** `cacador-vulnerabilidades` (leitura estática, nenhum arquivo modificado).
- **Infraestrutura:** PostgreSQL e Redis reais indisponíveis (Docker offline); itens dependentes de banco/Redis mantidos como **NÃO VERIFICADO (requer Postgres/Redis reais)**.

| ID | Status na Re-verificação | Resumo Objetivo |
| :--- | :---: | :--- |
| **`RT-01`** | **PARCIAL** | Amplificação e case-variation bloqueadas; falta Device Attestation (bloqueador de release). |
| **`RT-02`** | **PASSOU — corrigido** | `withRateLimitRetry` fora de `schedule()` com `AbortSignal`; sem Head-of-Line Blocking. |
| **`RT-03`** | **PASSOU — corrigido** | `TRUST_PROXY=true` bloqueado; aceita apenas `false`, saltos (`1..10`) ou IPs/CIDRs. |
| **`RT-04`** | **PASSOU — corrigido (pós-hotfix)** | Envenenamento de `404`/`private` e vazamento *stale* `403` corrigidos; hotfix aplicado em `refreshOrAuthenticate()` e `extractHttpStatus()` (testado em `psn-adapter.test.ts`). |
| **`RT-05`** | **PARCIAL** | Código corrigido para órfãos, cache quente e `@unique`; **NÃO VERIFICADO (requer Postgres/Redis reais)** + caso de troca de Online ID pré-consulta. |
| **`RT-06`** | **PASSOU — corrigido** | `pickFirstParam` + Zod eliminam crash por `string[]` antes da sanitização. |
| **`RT-07`** | **PASSOU — corrigido** | `serializeRedactedRequest` e `redact.paths` mascaram IP, `:psnId` e headers/URIs sensíveis. |
| **`RT-08`** | **PASSOU — corrigido** | `::ffff:` / `64:ff9b:` / `redirect: "error"` / HTTPS em `CORS_ORIGINS` e segredos em prod verificados. |
| **`RT-09`** | **PASSOU — corrigido** | `dev-only.ts`, `titlesQuery` sequencial, `rarity.ts` e `GameDetailScreen` alinhados (ressalva menor em `onRetry`). |
| **`RT-10`** | **PARCIAL (aceito)** | `audit:all` adicionado; riscos residuais de tooling Prisma / `css-what` permanecem aceitos conforme Seção 5. |
| **`RT-11`** | **PASSOU — corrigido** | SHA-256 + `timingSafeEqual` e mínimo de 32 chars em `INTERNAL_HEALTH_TOKEN`. |
| **`RT-12`** | **PASSOU — corrigido** | Evicção em `counters`, `FeatureFlagsSchema.safeParse`, `.gitignore` mobile e `eas.json` corrigidos. |

### Detalhamento da Re-verificação

1. **`RT-01` (`PARCIAL`):** Regex estrita em [psn.ts](file:///d:/Projetos/BePlatinum/packages/shared/src/contracts/v1/psn.ts), contagem por tentativa real em `PsnApiProvider.runLimited()` com `PSN_GLOBAL_BUDGET_PER_MIN=15` e *negative cache* em `/titles` e `/trophies` resistiram. Permanece parcial apenas pelo bloqueador de release **Device Attestation** (4 IPs distintos ainda consomem 15 chamadas/min no minuto corrente, sem esgotar a janela de 15 min).
2. **`RT-02` (`PASSOU — corrigido`):** `withRateLimitRetry` executa fora de `ConservativeRateLimiter.schedule()` propagando `AbortSignal` (`sleep` + `raceWithAbort`), eliminando Head-of-Line Blocking. *(Nota informativa: `psn-api@2.18.1` não aceita `AbortSignal` no `fetch` interno; `raceWithAbort` libera fila e cliente no timeout).*
3. **`RT-03` (`PASSOU — corrigido`):** `TrustProxySchema` bloqueia `true` e valida saltos `1..10` ou IPs/CIDRs; `toFastifyTrustProxy` converte saltos para `(_addr, hop) => hop < value`. *(Observação menor: validar `entry.split("/").length <= 2` em `isValidCidrOrIp` e preferir CIDRs explícitos em produção).*
4. **`RT-04` (`PASSOU — corrigido pós-hotfix`):** Na re-verificação inicial, identificou-se que `refreshOrAuthenticate()` marcava `lastAuthFailed = true` quando `session === null` e `runLimited()` falhava por `PsnBudgetExceededError`/`429`/`PSN_UNAVAILABLE`, além de `extractHttpStatus()` não ler `record.httpStatus`. Ambos foram corrigidos com `isTransientInfrastructureError()` em [psn-api-provider.ts](file:///d:/Projetos/BePlatinum/packages/psn-adapter/src/providers/psn-api-provider.ts) e `record.httpStatus` em [rate-limiter.ts](file:///d:/Projetos/BePlatinum/packages/psn-adapter/src/resilience/rate-limiter.ts), cobertos por novo teste em `psn-adapter.test.ts`.
5. **`RT-05` (`PARCIAL` — `NÃO VERIFICADO` em Postgres/Redis reais):** Lógica de purga no cache (`deleteByPrefix`), remoção de órfãos e `PrivacyOptOut.accountId` implementadas; **NÃO VERIFICADO (requer Postgres/Redis reais)** para migration `20261218000002`, `deleteMany({ notIn })` e `Redis.scan` em runtime. Lacunas residuais: troca de Online ID com pedido de opt-out pelo novo ID *antes* de ele existir no cache deixa `accountId: null`; falta endpoint/CLI administrativo invocando `psnService.optOut()`.
6. **`RT-06` (`PASSOU — corrigido`):** `pickFirstParam()` + Zod eliminam crash com parâmetros `string[]` (`?title=a&title=b`) em [route-params.ts](file:///d:/Projetos/BePlatinum/apps/mobile/src/features/trophies/route-params.ts).
7. **`RT-07` (`PASSOU — corrigido`):** `serializeRedactedRequest` e `redact.paths` em [logger.ts](file:///d:/Projetos/BePlatinum/apps/api/src/core/logger.ts) mascaram IP, `:psnId`, headers de proxy, `set-cookie` e URIs sensíveis.
8. **`RT-08` (`PASSOU — corrigido`):** Bloqueio de IPv4-mapped IPv6 (`::ffff:...`, `64:ff9b:...`), `redirect: "error"` no webhook e HTTPS obrigatório em `CORS_ORIGINS`/`PSN_SESSION_SECRET` em produção verificados.
9. **`RT-09` (`PASSOU — corrigido pós-hotfix`):** Mocks isolados via [dev-only.ts](file:///d:/Projetos/BePlatinum/apps/mobile/src/mocks/dev-only.ts), `titlesQuery` sequencial após `profileQuery.data`, e filtros/raridades alinhados. A ressalva de `onRetry` na `TrophiesScreen` foi corrigida condicionando o refetch (`if (profileQuery.error || !profileQuery.data) return profileQuery.refetch()`).
10. **`RT-10` (`PARCIAL — aceito`):** `audit:all` adicionado; advisories de tooling CLI `@prisma/config` e `css-what` (apenas ícones estáticos autorais) aceitos com justificativa na Seção 5.
11. **`RT-11` (`PASSOU — corrigido`):** `hasValidHealthToken` usa digests SHA-256 fixos de 32 bytes antes de `timingSafeEqual`; mínimo de 32 chars em `INTERNAL_HEALTH_TOKEN`.
12. **`RT-12` (`PASSOU — corrigido`):** Evicção em `counters`, `FeatureFlagsSchema.safeParse`, `.gitignore` mobile e `EXPO_PUBLIC_API_BASE_URL` HTTPS em `eas.json` verificados.


