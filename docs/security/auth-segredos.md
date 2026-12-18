# Auditoria de Segurança — Autenticação & Segredos (PASSO 5)

- **Projeto:** BePlatinum (`d:\Projetos\BePlatinum`)
- **Escopo:** Autenticação PSN (`NPSSO` / `accessToken` / `refreshToken`), gestão de segredos, `.env` e `.gitignore`, histórico Git, logs/erros/`/v1/health`, Redis/infraestrutura local, armazenamento seguro no mobile (`expo-secure-store`) e requisitos obrigatórios para futuro login `NPSSO`.
- **Status do Código:** Nenhuma alteração aplicada ao código de produção; ajustes recomendados registrados abaixo como tarefas.

---

## Resumo Executivo

| Severidade | Quantidade | IDs |
| --- | ---: | --- |
| **Crítica** | 0 | — |
| **Alta** | 3 | `AUTH-01`, `AUTH-02`, `AUTH-03` |
| **Média** | 3 | `AUTH-04`, `AUTH-05`, `AUTH-06` |
| **Baixa** | 2 | `AUTH-07`, `AUTH-08` |
| **Total** | **8** | |

### Controles Positivos Verificados
- **Ausência de segredos hardcoded:** a varredura em `apps/`, `packages/`, `scripts/psn-spike/run-spike.ts` e `packages/psn-adapter/fixtures/` confirmou que não há tokens `PSN_NPSSO`, `accessToken`, `refreshToken` ou URLs reais de webhook no código-fonte ou nas fixtures anonimizadas.
- **Histórico Git limpo (vazio):** `git log` ainda não possui commits (`master` sem histórico inicial) e nenhum arquivo `.env` foi versionado. `scripts/psn-spike/.env` existe apenas localmente e é coberto pelo `.gitignore` raiz.
- **Tratamento seguro de erros HTTP:** `fastifyErrorHandler` (`apps/api/src/core/error-handler.ts#L134-L144`) registra apenas `{ errName, reqId }` para erros `5xx` e devolve payloads padronizados sem `stack` nem tokens ao cliente.
- **OpenAPI restrito e flag desligada:** `/docs` (`apps/api/src/app.ts#L71-L86`) é registrado somente quando `NODE_ENV !== "production"`, e `psnNpssoLoginEnabled` permanece `false` por padrão (`packages/shared/src/flags/feature-flags.ts#L16`).
- **Endpoint `/v1/health` sem tokens:** `apps/api/src/modules/system/routes.ts#L44-L49` não expõe o valor de `NPSSO`, `accessToken`, `refreshToken` nem `reason`.

---

## Achados de Segurança

### [AUTH-01] Sessão `NPSSO`/`refreshToken` apenas em memória, sem persistência cifrada em Redis e sujeita a race condition
- **Severidade:** `Alta`
- **Local:**
  - `packages/psn-adapter/src/providers/psn-api-provider.ts#L44-L59`
  - `packages/psn-adapter/src/providers/psn-api-provider.ts#L112-L170`
  - `apps/api/src/server.ts#L43-L53`
  - Referência arquitetural: `docs/adr/ADR-0001-biblioteca-psn.md#L112`
- **Risco:**
  1. Embora a `ADR-0001` exija `refreshToken` armazenado em memória/Redis cifrado, `PsnApiProvider` mantém `private session: AuthSession | null = null` apenas na memória do processo. A cada restart de `apps/api`, `accessToken` e `refreshToken` são perdidos, forçando nova troca de `PSN_NPSSO` (`exchangeNpssoForAccessCode`). Se o projeto escalar para mais de uma instância/worker, cada processo trocará o mesmo `NPSSO` de forma independente, aumentando o risco de bloqueio/rate-limit ou invalidação cruzada pela Sony.
  2. Em `getAuthorization()` (`psn-api-provider.ts#L112-L158`), não há trava de concorrência (*single-flight* / mutex) para a renovação de sessão: chamadas paralelas quando `session === null` ou próximo da expiração disparam múltiplas trocas redundantes de `refreshToken`/`NPSSO`.
  3. No bloco `catch` do refresh (`psn-api-provider.ts#L136-L138`), qualquer falha transitória (timeout de rede, HTTP `5xx` ou `429`) zera `this.session = null` e cai imediatamente em `exchangeNpssoForAccessCode(this.npsso)`, queimando desnecessariamente o `NPSSO` sem distinguir erro transitório de revogação (`401`).
- **Correção recomendada:**
  1. Implementar camada de `AuthSessionStore` opcional injetada em `PsnApiProvider` (usando `Redis` em produção) com **criptografia autenticada AES-256-GCM** (chave dedicada em variável de ambiente, ex.: `PSN_SESSION_ENCRYPTION_KEY`, distinta de `REDIS_URL`), armazenando `{ accessToken, refreshToken, accessExpiresAtMs, refreshExpiresAtMs, npssoFingerprint }` com TTL alinhado a `refreshTokenExpiresIn`.
  2. Adicionar mecanismo *single-flight* (`refreshInFlight: Promise<{ accessToken: string }> | null`) em `getAuthorization()` e lock distribuído curto no Redis quando houver múltiplas réplicas.
  3. Só invalidar `this.session` e recorrer ao `NPSSO` quando o erro de refresh for explicitamente de autenticação expirada/inválida (`400`/`401`), preservando a sessão em erros transitórios/rede/`429`.

---

### [AUTH-02] Cold start preguiçoso mascara expiração em `/v1/health` e atrasa/omite alertas `< 48h` do `NpssoRotationMonitor`
- **Severidade:** `Alta`
- **Local:**
  - `packages/psn-adapter/src/providers/psn-api-provider.ts#L70-L85`
  - `packages/psn-adapter/src/providers/psn-api-provider.ts#L160-L170`
  - `apps/api/src/jobs/npsso-monitor.ts#L40-L45`
  - `apps/api/src/server.ts#L63-L68`
- **Risco:**
  1. No boot da API (`server.ts#L48-L50`), `PsnApiProvider` não carrega sessão do Redis nem executa autenticação inicial. Enquanto nenhuma consulta pública chegar às rotas `/v1/profiles/*`, `this.session` permanece `null` e `getAuthHealth()` retorna `{ status: "ok", expiresAt: null, hoursRemaining: null }`.
  2. Como `NpssoRotationMonitor.checkNow()` só alerta para `"expiring"` ou `"failed"`, a API pode operar horas ou dias com um `PSN_NPSSO` já vencido ou revogado sem disparar nenhum alerta, enquanto `GET /v1/health` reporta falso positivo `"ok"`.
  3. Além disso, `refreshExpiresAtMs` é calculado localmente a partir do momento do `saveSession()` (`now + tokens.refreshTokenExpiresIn * 1000`). Se o `NPSSO` já estiver rodando há vários dias ou tiver sido rotacionado fora da janela esperada, a estimativa local de 10 dias (`863999s`) fica deslocada até a próxima renovação.
- **Correção recomendada:**
  1. Introduzir método `warmupAuth(): Promise<void>` em `PsnProvider` (no-op no `MockPsnProvider`) chamado no startup de `server.ts` (carregando sessão válida do Redis cifrado ou trocando o `PSN_NPSSO` uma única vez com tratamento sanitizado de erro).
  2. Quando `PSN_PROVIDER === "psn-api"` e `this.session === null` sem `lastAuthFailed`, não retornar `status: "ok"` — ou garantir o warmup antes do primeiro check do `NpssoRotationMonitor`, ou representar estado inicial não inicializado de forma explícita.
  3. Registrar a data de emissão do `PSN_NPSSO` (ex.: `PSN_NPSSO_ISSUED_AT` opcional ou timestamp persistido por `npssoFingerprint` no Redis) para alertar preventivamente aos **7–8 dias** mesmo que a API reinicie.

---

### [AUTH-03] Ausência de preparação de armazenamento seguro (`expo-secure-store`) e barreiras obrigatórias no Mobile/API para futuro login `NPSSO`
- **Severidade:** `Alta`
- **Local:**
  - `apps/mobile/package.json#L5-L37`
  - `apps/mobile/src/core/config.ts#L1-L6`
  - `apps/mobile/src/core/api/client.ts#L55-L59`
  - `apps/mobile/app.json#L8`
  - `apps/api/src/app.ts#L61-L64`
- **Risco:**
  1. Embora `docs/arquitetura.md#L150` proíba guardar tokens em `AsyncStorage` e `packages/shared/src/flags/feature-flags.ts#L16` bloqueie `psnNpssoLoginEnabled: false` no MVP, o app `apps/mobile` ainda não possui `expo-secure-store` nem módulo `SecureStorage` abstraindo Keychain (iOS) / Keystore (Android), criando risco de desenvolvedores usarem `AsyncStorage`, estado React persistido ou cache do TanStack Query ao implementar a Fase 2+.
  2. `APP_CONFIG.apiBaseUrl` (`apps/mobile/src/core/config.ts#L2`) aceita qualquer esquema (`http://`) sem validação de HTTPS em builds não-dev (`!__DEV__`), o que exporia futuros tokens de sessão/NPSSO em texto claro caso configurado erroneamente em staging/produção.
  3. `apps/mobile/app.json#L8` define `"scheme": "beplatinum"`, mas ainda não existem validadores de deep link / sanitização de URLs para impedir vazamento ou injeção de parâmetros de sessão caso um fluxo de login futuro utilize redirecionamento por URI.
  4. Em `apps/api/src/app.ts#L63`, o CORS está restrito a `["GET", "OPTIONS"]` (adequado para o MVP read-only), mas ainda não há arquitetura definida de sessão própria do BePlatinum separando a conta de serviço (`PSN_NPSSO`) das futuras sessões de usuários finais.
- **Correção recomendada:**
  1. Manter `psnNpssoLoginEnabled: false` até aprovação formal de segurança da Fase 2+.
  2. Antes de habilitar qualquer login: adicionar `expo-secure-store` em `apps/mobile`, encapsulado em um serviço dedicado com `keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY` (iOS) e Keystore/EncryptedSharedPreferences (Android), aplicando limpeza explícita no logout/expiração.
  3. Enforce de `https://` em `APP_CONFIG.apiBaseUrl` quando `!__DEV__` (falha segura/bloqueio de envio de credenciais sobre HTTP claro).
  4. Adotar os requisitos formais listados no **Checklist de Requisitos Obrigatórios** (seção final deste documento) para o fluxo futuro de login `NPSSO`.

---

### [AUTH-04] Política de `redact` do logger Pino incompleta e propagação de `Error.cause` bruto da `psn-api`
- **Severidade:** `Média`
- **Local:**
  - `apps/api/src/core/logger.ts#L14-L25`
  - `packages/psn-adapter/src/providers/psn-api-provider.ts#L156`
  - `packages/psn-adapter/src/resilience/rate-limiter.ts#L88-L96`
  - `apps/api/src/server.ts#L84`
- **Risco:**
  1. Em `logger.ts#L15-L23`, os caminhos `*.npsso`, `*.PSN_NPSSO`, `*.accessToken`, `*.refreshToken` e `*.idToken` no Pino redigem **apenas objetos exatamente com 1 nível de profundidade**. Se um objeto logado tiver o campo na raiz (`log.info({ npsso })`) ou em 2+ níveis (`log.error({ err: { cause: { accessToken } } })` ou `req.body.npsso`), o segredo **não será redigido**. Além disso, faltam campos como `accessCode`, `code`, `cookie`, `set-cookie`, `x-api-key`, `webhookUrl` e `err.config.headers`.
  2. `PsnApiProvider` (`psn-api-provider.ts#L156`) e `classifyPsnHttpError` (`rate-limiter.ts#L89,L94,L96`) anexam o objeto `err` bruto lançado por `psn-api`/`fetch` em `Error.cause`. Caso esse erro seja serializado em logs de bootstrap/rejeição não tratada (`server.ts#L84` usa `void start()` sem `try/catch` sanitizado), headers ou payloads de troca OAuth podem ir para `stderr`.
- **Correção recomendada:**
  1. Expandir `redact.paths` em `logger.ts` para incluir nível raiz (`npsso`, `PSN_NPSSO`, `accessToken`, `refreshToken`, `idToken`, `accessCode`, `webhookUrl`), wildcards profundos (`*.*.npsso`, `*.*.accessToken`, `*.*.refreshToken`, `*.*.accessCode`, `req.headers["set-cookie"]`, `res.headers["set-cookie"]`, `err.cause`, `err.config`, `err.response`) e considerar redação em query strings caso futuras rotas recebam parâmetros sensíveis.
  2. Criar helper `sanitizeUpstreamError(err)` em `packages/psn-adapter` (similar ao de `scripts/psn-spike/run-spike.ts#L35-L45`, mas ainda mais restritivo) para **nunca** anexar `cause` bruto com payloads HTTP/headers em `PsnAuthExpiredError` ou `PsnUpstreamBlockedError`, preservando apenas `name`, status HTTP e mensagem redigida.
  3. Envolver `start()` em `apps/api/src/server.ts#L84` com `.catch((err) => ...)` que registre apenas `{ errName, messageSanitized }` e encerre com `process.exit(1)`.

---

### [AUTH-05] `NpssoRotationMonitor` silencia falhas de entrega do webhook, não valida URL e atrasa a primeira verificação
- **Severidade:** `Média`
- **Local:**
  - `apps/api/src/jobs/npsso-monitor.ts#L6-L19`
  - `apps/api/src/jobs/npsso-monitor.ts#L63-L84`
  - `apps/api/src/core/env.ts#L18-L19`
- **Risco:**
  1. `defaultWebhookSender` (`npsso-monitor.ts#L10-L15`) não verifica `if (!res.ok) throw new Error(...)`. Se o webhook (ex.: Discord) responder `400`, `401`, `404` ou `429`, o monitor considera o envio bem-sucedido e grava `this.lastAlertAtMs = now`, silenciando alertas por `6 horas` (`cooldownMs`) sem que a equipe tenha sido notificada.
  2. `monitor.start(intervalMs)` (`npsso-monitor.ts#L76-L84`) só agenda o `setInterval` (padrão `3_600_000 ms` = 1h), não executando `checkNow()` imediatamente após o startup/warmup. Em caso de crash-loop ou reinícios frequentes, o alerta pode nunca disparar.
  3. `ALERT_WEBHOOK_URL` em `env.ts#L18` é `z.string().optional()` sem validação `.url()` nem restrição `https://` em `NODE_ENV=production`; strings com espaços passam em `if (this.options.webhookUrl)` e falham no `fetch`.
- **Correção recomendada:**
  1. Validar `res.ok` em `defaultWebhookSender` lançando erro tipado (sem incluir a URL do webhook na mensagem/log, pois URLs de Discord Webhook contêm token secreto no path).
  2. Em `env.ts`, validar `ALERT_WEBHOOK_URL` com `z.string().trim().url().optional()` (tratando string vazia `""` do `.env.example` como `undefined`) e exigir prefixo `https://` quando `NODE_ENV === "production"`.
  3. Disparar `void this.checkNow()` imediatamente dentro de `start()` (após `warmupAuth()`) com captura de erro sanitizada.

---

### [AUTH-06] Validação Zod incompleta em `env.ts` e Redis/Postgres sem autenticação/bind local restrito no `docker-compose.yml`
- **Severidade:** `Média`
- **Local:**
  - `apps/api/src/core/env.ts#L9-L10`
  - `apps/api/src/core/env.ts#L16-L17`
  - `apps/api/.env.example#L9-L10`
  - `docker-compose.yml#L6-L33`
- **Risco:**
  1. `PSN_NPSSO` em `env.ts#L17` é apenas `z.string().optional()`, sem validar o formato esperado de 64 caracteres (`^[A-Za-z0-9_-]{64}$` ou comprimento mínimo seguro) nem aplicar `.superRefine()` exigindo `PSN_NPSSO` não vazio já no `parseEnv()` quando `PSN_PROVIDER === "psn-api"` (atualmente só falha em `server.ts#L45` após abrir conexões com Postgres e Redis).
  2. `DATABASE_URL` e `REDIS_URL` não possuem validação de URL/scheme nem exigência de senha/TLS (`rediss://`, `sslmode=require`) quando `NODE_ENV === "production"`.
  3. `docker-compose.yml#L10-L11` e `#L24-L25` expõem `5432:5432` e `6379:6379` em todas as interfaces (`0.0.0.0`), com Redis sem `requirepass`/ACL e PostgreSQL com senha fixa `beplatinum_dev_password`. Caso o Redis passe a guardar sessões/tokens cifrados (ou mesmo em ambiente dev em rede compartilhada/Wi-Fi), qualquer máquina na mesma sub-rede pode acessar o Redis diretamente.
- **Correção recomendada:**
  1. Em `env.ts`, adicionar `.superRefine()` validando: se `PSN_PROVIDER === "psn-api"`, `PSN_NPSSO` é obrigatório e deve corresponder ao padrão esperado (`trim().length >= 32`, preferencialmente 64 chars alfanuméricos); se `NODE_ENV === "production"`, exigir `REDIS_URL` e `DATABASE_URL` válidos e rejeitar credenciais padrão de exemplo (`beplatinum_dev_password`).
  2. No `docker-compose.yml`, restringir os binds locais para `127.0.0.1:5432:5432` e `127.0.0.1:6379:6379`, e configurar `--requirepass` no Redis local alinhado ao `.env.example` (ou documentar claramente que é exclusivo de loopback local).

---

### [AUTH-07] Endpoint público `GET /v1/health` expõe provedor interno e janela exata de expiração do token de serviço
- **Severidade:** `Baixa`
- **Local:**
  - `apps/api/src/modules/system/routes.ts#L20-L52`
  - `packages/shared/src/contracts/v1/psn.ts#L81-L96`
- **Risco:**
  Embora `GET /v1/health` não exponha segredos, ele é público sem autenticação e retorna `psnAuth.provider` (`"psn-api"` vs `"mock-psn-fixtures"`), `psnAuth.expiresAt` (timestamp ISO exato), `psnAuth.hoursRemaining` e o estado de `database`/`redis`. Em produção, isso auxilia reconhecimento externo sobre a janela exata em que o serviço ficará degradado ou sem capacidade de sincronização ao vivo.
- **Correção recomendada:**
  Em `NODE_ENV === "production"`, manter no `/v1/health` público apenas `{ status: "ok" | "degraded" }` (para load balancers/probes) e mover os detalhes (`dependencies`, `psnAuth.provider`, `expiresAt`, `hoursRemaining`) para um endpoint interno/protegido (ex.: `/v1/internal/health` protegido por bearer token de ops ou rede privada).

---

### [AUTH-08] Lacunas no `.gitignore` para variantes `.env.*`/chaves privadas e ausência de secret scanning antes do primeiro commit
- **Severidade:** `Baixa`
- **Local:**
  - `.gitignore#L7-L11`
  - `apps/mobile/.gitignore#L33-L35`
  - Estado Git do repositório (`git log` vazio; `scripts/psn-spike/.env` presente localmente)
- **Risco:**
  1. O `.gitignore` raiz ignora `.env`, `**/.env`, `.env.local`, `.env.*.local` e `scripts/psn-spike/.env`, mas **não** ignora `.env.development`, `.env.staging`, `.env.production` (arquivos `.env.*` sem sufixo `.local`) nem arquivos de chave/certificado (`*.pem`, `*.key`, `*.p12`, `*.jks`) na raiz/API.
  2. `apps/mobile/.gitignore#L34` ignora apenas `.env*.local`, omitindo `.env` e `.env.*`.
  3. Como `git log` está vazio e `scripts/psn-spike/.env` existe no disco, qualquer execução futura de `git add` sem ferramentas de proteção pode acidentalmente incluir novos arquivos de ambiente ou chaves.
- **Correção recomendada:**
  1. Atualizar o `.gitignore` raiz para incluir:
     - `.env.*` e `**/.env.*` com exceções explícitas `!.env.example` e `!**/.env.example`
     - `*.pem`, `*.key`, `*.p12`, `*.jks`
  2. Alinhar `apps/mobile/.gitignore` para ignorar `.env` e `.env.*` (mantendo `!.env.example`).
  3. Configurar `gitleaks` (ou equivalente) em hook `pre-commit` e em CI antes de realizar o primeiro commit do repositório.

---

## Checklist de Requisitos Obrigatórios

### 1. Segredos, Variáveis de Ambiente e Higiene Git
- [ ] Nenhum segredo (`PSN_NPSSO`, `accessToken`, `refreshToken`, `ALERT_WEBHOOK_URL`, chaves de criptografia, senhas de banco/Redis) hardcoded em código, fixtures ou documentação.
- [ ] `apps/api/.env.example`, `apps/mobile/.env.example` e `scripts/psn-spike/.env.example` contêm apenas placeholders vazios ou credenciais estritamente de loopback local sem valores reais.
- [ ] `.gitignore` raiz e `apps/mobile/.gitignore` bloqueiam `.env`, `.env.*`, `**/.env`, `**/.env.*` (exceto `!.env.example` / `!**/.env.example`) e arquivos de chave (`*.pem`, `*.key`, `*.p12`, `*.jks`).
- [ ] Secret scanning (`gitleaks` / `detect-secrets`) ativo em `pre-commit` e CI antes do primeiro commit no repositório.
- [ ] `PSN_NPSSO` em produção injetado via Secrets Manager / cofre do provedor (nunca via arquivo `.env` em repositório ou imagem Docker), pertencendo exclusivamente a **conta secundária dedicada de serviço**.
- [ ] `env.ts` valida formato de `PSN_NPSSO`, exige `PSN_NPSSO` quando `PSN_PROVIDER=psn-api`, valida `ALERT_WEBHOOK_URL` (`https://` em produção) e rejeita credenciais de exemplo em `NODE_ENV=production`.

### 2. Ciclo de Vida do `NPSSO`, `refreshToken` e Monitoramento (`< 48h` / ~10 dias)
- [ ] Sessão de autenticação (`accessToken` + `refreshToken` + timestamps) persistida de forma **cifrada (AES-256-GCM)** em Redis quando `REDIS_URL` estiver configurada, evitando re-troca de `NPSSO` em restarts ou múltiplas instâncias.
- [ ] Renovação de token protegida por *single-flight* em memória e lock curto distribuído no Redis, evitando chamadas paralelas a `exchangeRefreshTokenForAuthTokens` / `exchangeNpssoForAccessCode`.
- [ ] Erros transitórios (`429`, timeout, `5xx`) no refresh não descartam sessão válida nem consomem o `NPSSO` prematuramente.
- [ ] `warmupAuth()` executado no boot antes de iniciar o `NpssoRotationMonitor`, garantindo que `/v1/health` e o monitor não reportem falso `"ok"` em cold start.
- [ ] `NpssoRotationMonitor` executa verificação inicial no `start()`, verifica `response.ok` no webhook e só atualiza `lastAlertAtMs` após entrega confirmada (mantendo alerta ativo quando `< 48h` para janela de rotação de ~10 dias).
- [ ] Fallbacks em modo degradado (`stale: true` com snapshots no PostgreSQL) preservados quando o token expirar antes da rotação manual.

### 3. Logs, Tratamento de Erros e Exposição em Endpoints
- [ ] Logger Pino (`apps/api/src/core/logger.ts`) redige tokens e segredos em **todos os níveis** (raiz, `*.*`, `err.cause`, headers `authorization`/`cookie`/`set-cookie`/`x-api-key`) incluindo `npsso`, `PSN_NPSSO`, `accessCode`, `accessToken`, `refreshToken`, `idToken` e `webhookUrl`.
- [ ] Nenhum erro encapsulado por `packages/psn-adapter` carrega `Error.cause` bruto contendo headers, cookies ou payloads HTTP OAuth.
- [ ] `server.ts` captura falhas fatais de inicialização sem imprimir variáveis de ambiente ou causas brutas no `stderr`.
- [ ] Em produção, `GET /v1/health` público não expõe `provider`, `expiresAt` ou `hoursRemaining` detalhados (restritos a rota interna autenticada).

### 4. Armazenamento Seguro no Mobile (`apps/mobile`)
- [ ] `expo-secure-store` instalado e encapsulado para armazenar exclusivamente tokens de sessão no **iOS Keychain** (`SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY`) e **Android Keystore / EncryptedSharedPreferences**.
- [ ] **Proibido** armazenar tokens, cookies ou credenciais em `AsyncStorage`, `localStorage`, `MMKV` não cifrado, cache em disco do TanStack Query, logs (`console.log`), parâmetros de URL ou estado persistido de navegação.
- [ ] `APP_CONFIG.apiBaseUrl` bloqueia transporte sem `https://` em builds de release (`!__DEV__`).
- [ ] Deep links (`scheme: "beplatinum"`) validados contra allowlist de rotas internas, sem aceitar nem repassar tokens via query string.

### 5. Requisitos Obrigatórios para Futuro Login `NPSSO` (Fase 2+, atrás de `psnNpssoLoginEnabled`)
- [ ] **Isolamento total de contas:** a conta secundária de serviço (`PSN_NPSSO` do backend) e as sessões de usuários finais nunca compartilham `AuthSessionStore`, cache de tokens privados ou chaves de criptografia.
- [ ] **Sessão própria do BePlatinum:** o usuário final recebe um token de sessão BePlatinum de curta duração + refresh token rotativo (com revogação server-side em logout/troca de dispositivo), evitando tráfego contínuo do `npsso` bruto a cada chamada.
- [ ] **Captura e descarte seguro do `npsso` do usuário:**
  - Se capturado via fluxo web isolado/WebView no mobile, desabilitar persistência de cookies/cache da WebView, limpar cookies e memória imediatamente após obter o token e **nunca** logar URLs ou headers.
  - Enviar o `npsso` do cliente ao backend apenas uma vez via `POST` sobre **TLS (`https://`)**, com rate limit estrito por IP/dispositivo e sem log de `req.body`.
  - O backend troca o `npsso` por `accessToken` + `refreshToken` imediatamente, descarta o `npsso` bruto (sem armazená-lo em banco ou logs) e armazena apenas os tokens de sessão derivados cifrados com envelope encryption / AES-256-GCM por usuário.
- [ ] **Expiração, rotação e revogação:** sessões de usuário vinculam-se ao ciclo de vida do `refreshToken` (~10 dias), notificam o usuário antes da expiração, suportam endpoint `POST /v1/auth/logout` (revogando tokens em Redis/DB e limpando `expo-secure-store`) e invalidam dados privados em cache ao encerrar sessão.
- [ ] **Proteção contra acesso cruzado (IDOR/BOLA) e privacidade:** rotas autenticadas futuras devem derivar o `accountId` exclusivamente da sessão autenticada (nunca de parâmetro de rota/query manipulável) e aplicar consentimento explícito/LGPD antes de habilitar `psnNpssoLoginEnabled = true`.
