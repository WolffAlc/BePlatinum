# Auditoria de Segurança — Privacidade (LGPD) & Dependências (Supply Chain)

- **Projeto:** BePlatinum (Fase 1 — MVP)
- **Data da Auditoria:** 2026-12-18
- **Especialidade:** Segurança — Privacidade (LGPD) & Dependências
- **Escopo Auditado:**
  - `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `node_modules/.modules.yaml`
  - `apps/api/package.json`, `apps/mobile/package.json`, `packages/design-tokens/package.json`, `packages/psn-adapter/package.json`, `packages/shared/package.json`, `scripts/psn-spike/package.json`
  - `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261218000000_init/migration.sql`
  - `apps/api/src/infra/cache.ts`, `apps/api/src/modules/psn/psn-service.ts`, `apps/api/src/modules/psn/routes.ts`, `apps/api/src/core/logger.ts`, `apps/api/src/app.ts`
  - `packages/psn-adapter/src/mappers.ts`, `packages/psn-adapter/src/providers/psn-api-provider.ts`, `packages/psn-adapter/fixtures/*`
  - `apps/mobile/src/features/profile/profile-screen.tsx`, `docs/psn-integration.md`, `docs/arquitetura.md`
  - Resultado do `pnpm audit`: `C:\Users\wolfg\.gemini\antigravity\brain\ae4f93c0-2362-4aad-99a6-f141c6ee4e7f\scratch\pnpm-audit.json` (1.009 dependências analisadas)

---

## 1. Resumo Executivo

A arquitetura do MVP do BePlatinum aplica boas práticas iniciais de **Privacy by Design**: não há cadastro de usuário, não há coleta de token `npsso` de usuários finais, as fixtures em `packages/psn-adapter/fixtures/*` estão anonimizadas e os mappers em `packages/psn-adapter/src/mappers.ts` descartam campos pessoais excessivos (`npId`, `aboutMe`, `personalDetail`, `presences` e URLs de avatar). No aplicativo mobile (`apps/mobile/src/features/profile/profile-screen.tsx`), o aviso de independência *"Aplicativo não afiliado à Sony Interactive Entertainment."* já está presente.

Contudo, foram identificados **9 achados** relevantes que precisam ser tratados antes da entrada em produção pública: **0 Críticos**, **3 Altos**, **5 Médios** e **1 Baixo**. Os principais riscos concentram-se em:
1. **LGPD (Retenção e Direitos do Titular):** snapshots no PostgreSQL possuem `expiresAt`, mas não têm rotina de expurgo físico (`DELETE`), e não há fluxo técnico de exclusão/opt-out para titulares consultados (Art. 16 e Art. 18 da LGPD).
2. **Supply Chain (`pnpm audit`):** 17 vulnerabilidades registradas no lockfile atual (2 *Critical* em dev/CI via `tinypool`/`vitest`, 4 *High* incluindo `zod` em runtime na API/mobile e `@fastify/static`/`deepmerge-ts`/`effect`, e 11 *Moderate*).
3. **Governança de Builds, Licenças e SBOM:** ausência de `onlyBuiltDependencies`/`ignoredBuiltDependencies` para o `pnpm@10.0.0`, ausência de SBOM e de inventário de licenças não triviais (`BSD-3-Clause OR GPL-2.0`, `MPL-2.0`, `CC-BY-4.0`, `Python-2.0`), além de `scripts/psn-spike` fora do workspace auditado.

| Severidade | Quantidade | IDs |
| :--- | :---: | :--- |
| **Crítica** | 0 | — |
| **Alta** | 3 | `PRIV-01`, `PRIV-02`, `PRIV-03` |
| **Média** | 5 | `PRIV-04`, `PRIV-05`, `PRIV-06`, `PRIV-07`, `PRIV-08` |
| **Baixa** | 1 | `PRIV-09` |
| **Total** | **9** | `PRIV-01` a `PRIV-09` |

---

## 2. Achados Detalhados

### `PRIV-01` — Ausência de rotina de expurgo (`DELETE`) para snapshots expirados no PostgreSQL
- **Severidade:** `Alta`
- **Local:**
  - `apps/api/prisma/schema.prisma` (`ProfileSnapshot`, `TitlesSnapshot`, `TitleTrophiesSnapshot`)
  - `apps/api/src/infra/cache.ts` (`PrismaSnapshotRepository`, linhas 122–276)
  - `apps/api/src/server.ts`
- **Risco:**
  Embora `CACHE_TTLS` (`apps/api/src/modules/psn/psn-service.ts:18-25`) defina janela *stale* de `7 dias` (perfil/títulos) e `30 dias` (troféus) gravada em `expiresAt`, o `PrismaSnapshotRepository` apenas ignora linhas vencidas durante leituras (`row.expiresAt.getTime() < Date.now()`). Não existe job periódico ou trigger de limpeza para executar `DELETE` dos registros expirados. Como `psnId`, `accountId` e o histórico de jogos/horários de troféus (`payload` JSONB) caracterizam dados pessoais nos termos da LGPD (mesmo quando públicos, conforme Art. 7º, §§ 3º e 4º), manter esses snapshots indefinidamente no banco e em backups viola os princípios da necessidade e da eliminação após o término do tratamento (LGPD Art. 6º, III e Art. 16).
- **Correção recomendada:**
  1. Implementar método `purgeExpiredSnapshots(now?: Date)` em `SnapshotRepository` executando `deleteMany({ where: { expiresAt: { lt: now } } })` nas tabelas `ProfileSnapshot`, `TitlesSnapshot` e `TitleTrophiesSnapshot` (aproveitando os índices `@@index([expiresAt])` já existentes no `schema.prisma`).
  2. Agendar execução recorrente em background no `server.ts` (ou worker dedicado, ex.: a cada 6–24h) com registro de métrica agregada (sem logar `psnId`).
  3. Definir política de rotação e retenção máxima de backups do PostgreSQL compatível com os prazos da Política de Privacidade.

---

### `PRIV-02` — Ausência de mecanismo técnico de exclusão e opt-out do titular (LGPD Art. 18)
- **Severidade:** `Alta`
- **Local:**
  - `apps/api/src/modules/psn/routes.ts`
  - `apps/api/src/modules/psn/psn-service.ts`
  - `apps/api/prisma/schema.prisma`
- **Risco:**
  Qualquer pessoa pode consultar o `psnId` público de terceiros na API (`/v1/profiles/:psnId`), disparando persistência em Redis e PostgreSQL. Atualmente não existe endpoint, tabela de bloqueio (*opt-out*) nem procedimento operacional automatizado para atender solicitações de eliminação imediata ou bloqueio de indexação/consulta por parte do titular do `psnId` (LGPD Art. 18, IV e VI). Mesmo apagando manualmente o snapshot, a próxima busca por outro usuário recriaria imediatamente os registros.
- **Correção recomendada:**
  1. Criar entidade `PrivacyOptOut` (armazenando hash HMAC-SHA256 do `accountId`/`psnId` normalizado para minimizar armazenamento de identificador bloqueado) e verificar a blocklist antes de consultar a PSN ou retornar cache em `CachedPsnService`.
  2. Implementar fluxo administrativo/endpoint protegido (ou autoatendimento mediante prova de posse do perfil público, ex.: código temporário no perfil ou solicitação via DPO) para apagar todas as chaves `beplatinum:v1:*` do Redis e registros nas 3 tabelas `*Snapshot` do PostgreSQL, inserindo o registro na `PrivacyOptOut`.
  3. Documentar o SLA de atendimento (até 15 dias, Art. 19 LGPD) e o canal do Encarregado (DPO).

---

### `PRIV-03` — Vulnerabilidades conhecidas (`Critical`, `High`, `Moderate`) no grafo de dependências (`pnpm audit`)
- **Severidade:** `Alta` *(contém 2 advisories `Critical` em dev/CI e 4 `High` incluindo pacote de runtime)*
- **Local:**
  - `pnpm-lock.yaml`
  - `apps/api/package.json`, `apps/mobile/package.json`, `packages/shared/package.json`, `packages/psn-adapter/package.json`
  - Relatório analisado: `C:\Users\wolfg\.gemini\antigravity\brain\ae4f93c0-2362-4aad-99a6-f141c6ee4e7f\scratch\pnpm-audit.json`
- **Risco:**
  O `pnpm audit` identificou **17 vulnerabilidades** em 1.009 dependências (`2 critical`, `4 high`, `11 moderate`):
  - **Críticas (`devDependencies` / risco em CI/CD):**
    - `tinypool@1.1.1` (via `vitest@3.2.7` em `apps/api`, `packages/psn-adapter`, `packages/shared`): **CVE-2026-104848** (`GHSA-5gmw-xhrv-c9v3`) e **CVE-2026-104849** (`GHSA-85c8-ppgw-ccpr`) — *Prototype Pollution gadget* em `execArgv`/`env`/`filename` levando a RCE nos workers de teste/CI (risco de comprometimento de segredos de CI e artefatos). Correção: `>=2.1.2` (via upgrade do `vitest`).
  - **Altas (`runtime` e tooling):**
    - `zod@3.25.76` (dependência direta de produção em `apps/api`, `apps/mobile`, `packages/shared`, `packages/psn-adapter`): **CVE-2023-54404** (`GHSA-mrhx-c7xc-m3w5`, CVSS `7.5`) — consumo descontrolado de memória / OOM DoS ao validar arrays sem limite superior de tamanho. Mitigado parcialmente porque os endpoints `/v1` atuais são `GET` sem bodies de array do usuário, mas expõe o backend caso arrays grandes retornem de upstream ou em futuras rotas `POST`/`PUT`. Correção declarada no advisory: `>=4.6.6` (e/ou impor `.max()` em todos os `z.array()`).
    - `@fastify/static@9.3.0` (via `apps/api > @fastify/swagger-ui@5.2.6`): **CVE-2026-15074** (`GHSA-83w8-p2f5-377r`, CVSS `7.5`) — bypass de guardas de rota via *path traversal* (`..` / `%2E%2E`). Mitigado em produção por `if (env.NODE_ENV !== "production")` em `apps/api/src/app.ts:71`, mas ativo em staging/dev se `NODE_ENV` não for `"production"`. Correção: `@fastify/static >=10.1.2`.
    - `deepmerge-ts@7.1.5` (via `apps/api > prisma@6.19.3 > @prisma/config`): **CVE-2026-40345** (`GHSA-ggr8-5vv4-36mx`) — exaustão de stack em grafos recursivos.
    - `effect@3.21.0` (via `apps/api > prisma@6.19.3 > @prisma/config`): **CVE-2026-121707** (`GHSA-7589-6fvf-x4pw`) — ReDoS em `Schema.TemplateLiteral`.
  - **Moderadas (11 advisories):**
    - `@fastify/static@9.3.0`: **CVE-2026-7120** (`GHSA-8pvw-jcv7-9cmj`, CVSS `5.3`).
    - `vitest@3.2.7` / `@vitest/mocker@3.2.7`: **CVE-2026-84373** (`GHSA-82fw-gwwq-j7x9`, CVSS `5.9`) e **CVE-2026-112949** (`GHSA-qxg6-89mg-rqv8`, CVSS `4.7`) — injeção/leitura arbitrária em dev server WebSocket não autenticado.
    - `minimatch@10.2.6` (via `@fastify/swagger-ui` e `apps/mobile > expo > @expo/fingerprint@0.22.0`): **CVE-2026-118764** (`GHSA-g3hv-75wg-m249`) e **CVE-2026-140006** (`GHSA-c859-jr93-m5j4`).
    - `glob@13.0.7` (via `@fastify/swagger-ui`): **CVE-2026-137196** (`GHSA-qxr8-q827-836c`) e **CVE-2026-144291** (`GHSA-c6wh-w8c3-cv3g`).
    - `css-what@6.2.2` (em runtime no `apps/mobile` via `react-native-svg@15.16.0 > css-select@5.2.2`): **CVE-2026-141401** (`GHSA-4x64-245j-54h4`), **CVE-2026-141400** (`GHSA-2xp8-p559-r942`) e **CVE-2026-141399** (`GHSA-9j36-46c5-8qff`).
- **Correção recomendada:**
  1. Atualizar `vitest` para `>=4.1.12` (elimina `tinypool`, `vitest` e `@vitest/mocker` vulneráveis — 2 Críticas + 3 Moderadas).
  2. Avaliar migração planejada de `zod` para `>=4.6.6` (em `packages/shared`, `apps/api`, `apps/mobile`) e adicionar `.max(...)` explícito em todos os `z.array(...)` de entrada/saída.
  3. Atualizar `prisma` / `@prisma/client` e `@fastify/swagger-ui` (ou aplicar `pnpm.overrides` compatíveis após testar regressão, garantindo `NODE_ENV=production` obrigatório no deploy para não expor `/docs`).
  4. Atualizar `react-native-svg` / aplicar override de `css-what >=8.1.0` e `minimatch >=11.0.8` onde compatível sem quebrar o Expo SDK 58.
  5. Adicionar etapa de `pnpm audit --prod --audit-level=high` (bloqueante) e `pnpm audit` (completo) no pipeline de CI.

---

### `PRIV-04` — Registro potencial de IP e `psnId` em logs HTTP sem anonimização, `trustProxy` explícito ou retenção
- **Severidade:** `Média`
- **Local:**
  - `apps/api/src/core/logger.ts` (linhas 1–28)
  - `apps/api/src/app.ts` (linhas 41–69)
- **Risco:**
  O Fastify utiliza o logger Pino padrão sempre que `NODE_ENV !== "test"`. Embora `logger.ts` redija cabeçalhos `authorization`, `cookie` e tokens (`*.npsso`, `*.accessToken`, `*.refreshToken`, `*.idToken`), os logs padrão de requisição e erro incluem endereço IP do cliente, `x-forwarded-for` (se presente) e URL completa contendo `:psnId` (`/v1/profiles/:psnId/...`), correlacionando o IP de quem busca com o perfil PSN pesquisado. Além disso, `app.ts` não configura `trustProxy` explicitamente, o que pode registrar o IP do proxy/load balancer em vez do IP real para o `@fastify/rate-limit`, e não há política documentada de rotação/retenção máxima de logs.
- **Correção recomendada:**
  1. Adicionar `req.headers["x-forwarded-for"]` à política de redação ou implementar serializer/mascaramento de IP (ex.: truncamento do último octeto IPv4 `/24` ou `/64` IPv6, ou HMAC com salt efêmero/diário para correlação de abuso sem guardar IP bruto em logs de aplicação).
  2. Configurar `trustProxy` explicitamente via variável de ambiente validada no Zod (`TRUST_PROXY`) conforme o proxy reverso de produção.
  3. Estabelecer retenção máxima (ex.: 30–90 dias) no agregador de logs em produção.

---

### `PRIV-05` — Ausência de acesso à Política de Privacidade, Termos de Uso e contato LGPD no app mobile
- **Severidade:** `Média`
- **Local:**
  - `apps/mobile/src/features/profile/profile-screen.tsx` (linhas 223–269)
  - `docs/privacidade.md` (rascunho criado nesta auditoria)
- **Risco:**
  A tela `ProfileScreen` exibe corretamente o aviso *"Aplicativo não afiliado à Sony Interactive Entertainment."*, porém não oferece link ou modal para **Política de Privacidade**, **Termos de Uso**, contato do **Encarregado (DPO)**, instruções de **opt-out**, nem botão para **limpar cache local**. Isso viola o princípio da transparência e livre acesso da LGPD (Art. 6º, VI e Art. 9º) e impede a aprovação nas revisões da App Store e Google Play (*Data Safety* / *App Privacy*).
- **Correção recomendada:**
  1. Revisar juridicamente e publicar o conteúdo de `docs/privacidade.md` em URL pública HTTPS e/ou rota offline no app.
  2. Adicionar links clicáveis para **Política de Privacidade**, **Termos de Uso**, contato de privacidade e ação de **Limpar cache local** no card *Sobre o BePlatinum* em `profile-screen.tsx`.
  3. Exibir o aviso *"não afiliado à Sony Interactive Entertainment"* e resumo de privacidade também no fluxo inicial/onboarding antes da primeira busca de PSN ID.

---

### `PRIV-06` — Risco de supply chain, ToS e fragilidade operacional da biblioteca não oficial `psn-api@2.18.1`
- **Severidade:** `Média`
- **Local:**
  - `packages/psn-adapter/package.json`
  - `packages/psn-adapter/src/providers/psn-api-provider.ts`
  - `docs/psn-integration.md`
  - `scripts/psn-spike/package.json`
- **Risco:**
  A inspeção de `packages/psn-adapter/node_modules/psn-api/package.json` confirma que `psn-api@2.18.1` possui licença `MIT`, `publishConfig.provenance: true` e **zero dependências de runtime** (usa `fetch` nativo do Node.js), o que reduz risco de dependências transitivas ocultas. Contudo, trata-se de biblioteca comunitária não oficial baseada em engenharia reversa de endpoints da Sony via cookie `npsso`:
  - Sujeita a quebra silenciosa se a Sony alterar endpoints/headers ou reforçar desafios WAF/anti-bot;
  - Risco de violação aos Termos de Serviço da Sony Interactive Entertainment (mitigado parcialmente pelo uso de conta secundária dedicada e rate limiter conservador);
  - Expiração observada de `refreshToken` de ~10 dias (`863999s`), exigindo rotação manual frequente do `PSN_NPSSO` em segredo de produção.
- **Correção recomendada:**
  1. Manter o lock estrito por integridade SHA-512 no `pnpm-lock.yaml` (`--frozen-lockfile` em CI/deploy) e revisão manual de diffs ao atualizar `psn-api`.
  2. Manter operacional a interface `PsnProvider` e testar periodicamente o Plano B documentado (`PSNAWP` em sidecar isolado).
  3. Monitorar alertas do `NpssoRotationMonitor` e garantir que a conta de serviço jamais possua compras, dados bancários ou dados pessoais vinculados.

---

### `PRIV-07` — Ausência de política explícita de scripts de build no `pnpm@10.0.0` (`onlyBuiltDependencies` / `ignoredBuiltDependencies`)
- **Severidade:** `Média`
- **Local:**
  - `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`
- **Risco:**
  O `pnpm@10.0.0` bloqueia scripts de ciclo de vida (`preinstall`, `install`, `postinstall`) por padrão como proteção contra ataques de supply chain, mas o repositório não declara explicitamente `pnpm.onlyBuiltDependencies` nem `pnpm.ignoredBuiltDependencies`. Na árvore instalada existem scripts em `esbuild@0.28.2` (`postinstall: node install.js`) e `prisma@6.19.3` (`preinstall: node scripts/preinstall-entry.js`), além de `requiresBuild` ausente no `pnpm-lock.yaml`. Sem lista explícita versionada, desenvolvedores ou pipelines de CI podem enfrentar falhas silenciosas de binários/engines ou aprovar `pnpm approve-builds` de forma ampla sem auditoria prévia.
- **Correção recomendada:**
  1. Declarar explicitamente no `package.json` raiz (ou `pnpm-workspace.yaml`) `pnpm.onlyBuiltDependencies` restrito apenas aos pacotes auditados cujo build script seja estritamente necessário (ex.: `esbuild`, `@prisma/engines`, `prisma`, conforme validação em build limpo) e manter todos os demais bloqueados via `ignoredBuiltDependencies` / política padrão.
  2. Rodar `pnpm install --frozen-lockfile --ignore-scripts` por padrão nos jobs de CI que não exigem geração nativa, habilitando somente na etapa controlada de `prisma:generate`.

---

### `PRIV-08` — Ausência de SBOM, inventário de licenças de terceiros (`THIRD-PARTY-NOTICES`) e isolamento de `scripts/psn-spike`
- **Severidade:** `Média`
- **Local:**
  - `package.json`, `pnpm-workspace.yaml`, `scripts/psn-spike/package.json`
- **Risco:**
  1. **Ausência de SBOM:** não existe geração automatizada de *Software Bill of Materials* (CycloneDX ou SPDX) para rastrear rapidamente componentes afetados em incidentes *zero-day* (ex.: novos CVEs em pacotes Node/Expo).
  2. **Auditoria de licenças:** levantamento em `node_modules/.pnpm` mostrou maioria de licenças permissivas (604 `MIT`, 33 `ISC`, 19 `BSD-2-Clause`, 14 `Apache-2.0`, 10 `BSD-3-Clause`, 8 `BlueOak-1.0.0`), porém há pacotes com obrigações específicas:
     - `node-forge@1.4.5`: `(BSD-3-Clause OR GPL-2.0)` — exige registro formal da opção pela licença `BSD-3-Clause` para evitar contaminação copyleft;
     - `lightningcss@1.33.0` e `lightningcss-win32-x64-msvc@1.33.0`: `MPL-2.0` (copyleft por arquivo; atualmente em fluxo de build/testes via `vitest`/Expo);
     - `caniuse-lite@1.0.30001835`: `CC-BY-4.0` (exige atribuição se redistribuído);
     - `argparse@2.0.1`: `Python-2.0`.
     Não há arquivo `THIRD-PARTY-NOTICES.md` nem mecanismo no app para exibir atribuições exigidas pelas licenças ao distribuir binários nas lojas.
  3. **Escopo excluído de auditoria:** `scripts/psn-spike/package.json` não faz parte de `pnpm-workspace.yaml` (`apps/*`, `packages/*`), ficando fora do `pnpm audit` e do lockfile principal do monorepo.
- **Correção recomendada:**
  1. Configurar geração automática de SBOM em formato CycloneDX JSON em cada release/CI (ex.: `@cyclonedx/cyclonedx-npm` ou ferramenta equivalente compatível com `pnpm`).
  2. Gerar e manter `THIRD-PARTY-NOTICES.md` (e seção no app para builds de produção), explicitando a adoção da opção `BSD-3-Clause` para `node-forge` e bloqueando licenças incompatíveis (`GPL-only`, `AGPL`) via gate de CI.
  3. Integrar `scripts/psn-spike` ao controle de auditoria (ou restringir explicitamente seu uso a ambiente local não empacotado, incluindo seu próprio `pnpm audit` periódico).

---

### `PRIV-09` — `InMemorySnapshotRepository` sem varredura de expiração e necessidade de governança para URLs de CDN externas
- **Severidade:** `Baixa`
- **Local:**
  - `apps/api/src/infra/cache.ts` (`InMemorySnapshotRepository`, linhas 278–365)
  - `docs/psn-integration.md` (linha 67)
  - `packages/psn-adapter/fixtures/*`
- **Risco:**
  1. `InMemorySnapshotRepository` verifica `expiresAt` apenas na leitura (`get*Snapshot`), não removendo entradas vencidas da memória — em execuções prolongadas sem PostgreSQL, snapshots expirados permanecem retidos em RAM até reinício do processo.
  2. Conforme `docs/psn-integration.md:67`, respostas originais da PSN incluem URLs de ícones na CDN da Sony (`psnobj.prod.dl.playstation.net` / `image.api.playstation.com`). Atualmente o MVP não expõe nem carrega essas URLs no app mobile (usa monogramas e ícones autorais), mas caso futuras fases passem a renderizá-las diretamente no cliente mobile, isso exporá o endereço IP dos usuários finais aos servidores da Sony.
- **Correção recomendada:**
  1. Implementar limpeza lazy/periódica com limite máximo de capacidade (LRU/TTL sweep) em `InMemorySnapshotRepository` e `InMemoryCacheStore`.
  2. Manter a política atual de não carregar ativos da CDN da Sony diretamente pelo app mobile (ou proxear/cachear com autorização de IP e atualizar a Política de Privacidade caso seja adotado no futuro).

---

## 3. Checklist de Requisitos Obrigatórios (Pré-Produção)

### 3.1 Privacidade & LGPD
- [ ] **Expurgo de snapshots vencidos:** implementar job recorrente removendo registros com `expiresAt < NOW()` em `ProfileSnapshot`, `TitlesSnapshot` e `TitleTrophiesSnapshot`.
- [ ] **Exclusão e Opt-Out (Art. 18 LGPD):** implementar mecanismo de remoção imediata (Redis + PostgreSQL) e lista `PrivacyOptOut` para impedir re-indexação de `psnId`/`accountId` bloqueado.
- [ ] **Política de Privacidade e Termos de Uso:** revisar juridicamente `docs/privacidade.md`, preencher dados do Controlador e e-mail do Encarregado (DPO — Art. 41 LGPD) e publicar em URL acessível no app e nas lojas.
- [ ] **Transparência no App Mobile:** adicionar links de Política de Privacidade, Termos de Uso, contato do DPO e botão de limpeza de cache local na tela `ProfileScreen` (mantendo em destaque o aviso *"Aplicativo não afiliado à Sony Interactive Entertainment."*).
- [ ] **Anonimização e retenção de logs:** anonimizar/mascarar IP nos logs Pino da API, configurar `trustProxy` explicitamente e definir retenção máxima de logs (ex.: 30–90 dias).
- [ ] **Minimização mantida em novas features:** ao introduzir sincronização autenticada ou roadmap em nuvem (Fase 2+), realizar novo DPIA/RIPD e exigir armazenamento seguro (`SecureStore`) + criptografia em repouso.

### 3.2 Dependências, Licenças & Supply Chain
- [ ] **Correção das vulnerabilidades críticas/altas:** atualizar `vitest` (`>=4.1.12`) para eliminar CVEs críticos em `tinypool`, planejar upgrade de `zod` (`>=4.6.6`) com `.max()` em todos os `z.array()`, atualizar `@fastify/swagger-ui`/`@fastify/static`, `prisma` e dependências mobile (`minimatch`/`css-what`).
- [ ] **Gate de auditoria no CI:** executar `pnpm audit --prod --audit-level=high` (bloqueante) e auditoria de `scripts/psn-spike` em pipeline automatizado.
- [ ] **Política de scripts `pnpm@10`:** definir explicitamente `onlyBuiltDependencies` / `ignoredBuiltDependencies` e instalar em CI com `--frozen-lockfile`.
- [ ] **SBOM e Licenças:** gerar SBOM (CycloneDX/SPDX) por release, criar `THIRD-PARTY-NOTICES.md` documentando escolha por `BSD-3-Clause` no `node-forge` e bloquear licenças copyleft incompatíveis (`GPL-only`/`AGPL`) no CI.
- [ ] **Monitoramento de `psn-api` e `PSN_NPSSO`:** manter lock por integridade no `pnpm-lock.yaml`, alertas ativos de rotação `NPSSO` (≤ 8 dias) e prontidão do Plano B (`PsnProvider`).
