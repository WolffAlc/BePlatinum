# Relatório de Viabilidade e Integração PSN (`psn-api` + `PsnProvider`)

> **Veredito:** **GO COM RESSALVAS**  
> A integração não oficial via `psn-api@2.18.1` encapsulada atrás de `PsnProvider` (`packages/psn-adapter`) mostrou-se viável, estável e com baixa latência em testes reais controlados, desde que operada com **conta secundária dedicada**, **cache agressivo (Redis/PostgreSQL)**, **rate limiter conservador** e **rotina de renovação de NPSSO a cada ≤ 8 dias**.

---

## 1. O que Funcionou no Spike Real (Etapa B)

Spike executado com `scripts/psn-spike/run-spike.ts` (espaçamento mínimo de `1500ms` entre chamadas, conta secundária dedicada + perfil público de teste, zero varreduras):

| Etapa                                                 |    Status | Latência (ms) | Observação Real                                                      |
| ----------------------------------------------------- | --------: | ------------: | -------------------------------------------------------------------- |
| `auth.exchangeNpssoForAccessCode`                     |      `ok` |         `590` | Troca do NPSSO por `accessCode`                                      |
| `auth.exchangeAccessCodeForAuthTokens`                |      `ok` |         `560` | `accessExpiresIn=3599s` (~1h), `refreshExpiresIn=863999s` (~10 dias) |
| `profile.makeUniversalSearch` (secundária)            |      `ok` |         `339` | `results=0` (conta nova não indexada na busca universal)             |
| `profile.getProfileFromUserName` (secundária)         |      `ok` |         `719` | Resolveu `accountId` mesmo com busca universal vazia                 |
| `profile.getProfileFromAccountId` (secundária)        |      `ok` |         `312` | Dados básicos da conta                                               |
| `profile.getUserTrophyProfileSummary` (secundária)    |      `ok` |         `295` | Sumário retornado                                                    |
| `trophies.getUserTitles` (secundária, `limit=5`)      |      `ok` |         `307` | `totalItemCount=0, returned=0`                                       |
| `profile.makeUniversalSearch` (público)               |      `ok` |         `274` | `results=15` (exige filtro por `onlineId` exato)                     |
| `profile.getProfileFromUserName` (público)            |      `ok` |         `341` | `legacyProfile` com `presences`/`personalDetail` ausentes            |
| `profile.getProfileFromAccountId` (público)           |      `ok` |         `308` | Avatares e idiomas retornados                                        |
| `profile.getUserTrophyProfileSummary` (público)       |      `ok` |         `305` | `trophyLevel` numérico (`339`), `trophyPoint` e `tier`               |
| `trophies.getUserTitles` (público, `limit=5`)         |      `ok` |         `441` | `totalItemCount=90, returned=5` (`PS5`, `PS4` e `PS3`)               |
| `trophies.getTitleTrophies` (`limit=15`)              |      `ok` |         `272` | `totalItemCount=55, returned=15` + `trophyProgressTargetValue`       |
| `trophies.getUserTrophiesEarnedForTitle` (`limit=15`) |      `ok` |         `302` | `trophyEarnedRate`, `trophyRare` e `progress`/`progressRate`         |
| `profile.privateCheck`                                | `skipped` |           `0` | `PSN_TEST_PRIVATE_ID` não informado nesta rodada                     |

- **Latência observada:** `272ms` a `719ms` (média ~`386ms` em 14 chamadas bem-sucedidas, `0` erros).
- **Fixtures reais anonimizadas:** salvas em `packages/psn-adapter/fixtures/` (`profile-public.json`, `titles.json`, `title-trophies.json`, `user-earned-trophies.json`, `spike-metrics.json`) com remoção de `onlineId`, `accountId`, `npId`, `aboutMe` e URLs de avatar.

---

## 2. O que Não Funcionou / Divergências Encontradas

1. **Conta recém-criada invisível na busca universal (`makeUniversalSearch`):** retornou `results=0` para a conta secundária nova, enquanto `getProfileFromUserName` resolveu normalmente. **Correção aplicada no `PsnApiProvider`:** fazer correspondência exata em `makeUniversalSearch` e fallback automático para `getProfileFromUserName`.
2. **Tipagem vs. Payload real do `psn-api`:**
   - `getUserTrophyProfileSummary` retornou `trophyLevel` como `number` (`339`) e campos extras (`trophyPoint`, `trophyLevelBasePoint`, `trophyLevelNextPoint`), embora o `.d.ts` do pacote declare `trophyLevel: string`.
   - `legacyProfile` omitiu `presences`, `personalDetail` e `consoleAvailability` quando o usuário restringe compartilhamento.
   - `trophyTitles` omitiu `trophyTitleDetail` em jogos `PS5` (`trophy2`) e trouxe `trophyGroupCount`.
   - Os mappers em `packages/psn-adapter/src/mappers.ts` e os schemas Zod em `packages/shared` foram ajustados para o payload real observado.
3. **Cenários pendentes de validação ao vivo:**
   - **Perfil privado real:** `PSN_TEST_PRIVATE_ID` não foi informado neste spike; `MockPsnProvider` e `PsnApiProvider` já modelam `privacy: "private"` e `PsnProfilePrivateError` (`403`), mas falta um teste único com conta privada real antes de produção.
   - **HTTP `429` / WAF HTML:** não foi forçado (conforme regra); tratado preventivamente por `ConservativeRateLimiter` (`240 req / 15 min`, espaçamento mínimo `350ms`), `withRateLimitRetry` (respeitando `Retry-After`) e classificação de HTML `<` em `PsnUpstreamBlockedError`.

---

## 3. Política de Conta Secundária, Expiração e Plano de Renovação

- **Regra obrigatória:** o `PSN_NPSSO` utilizado pelo backend **pertence exclusivamente a uma conta PSN secundária dedicada de serviço**, nunca à conta pessoal dos desenvolvedores ou de usuários finais. Se a Sony limitar ou suspender a conta de serviço, nenhuma biblioteca ou histórico pessoal é afetado.
- **Expiração real observada:**
  - `accessToken`: `3599s` (**~1 hora**). Renovado automaticamente em memória/cache pelo `PsnApiProvider` via `refreshToken`.
  - `refreshToken`: `863999s` (**~10 dias** — bem menor que os ~60 dias mencionados em docs antigas da comunidade).
- **Plano de renovação:**
  1. Armazenar `PSN_NPSSO` apenas em variável de ambiente local (`.env` ignorado pelo Git) ou _Secrets Manager_ em produção.
  2. Emitir alerta operacional (`onAuthWarning`) quando restarem `< 48h` no `refreshToken` (ciclo recomendado de rotação preventiva: **a cada 7–8 dias**).
  3. Ao expirar ou falhar (`PsnAuthExpiredError` / `401`), reemitir novo `npsso` via sessão autenticada da conta secundária e atualizar o segredo sem downtime (mantendo cache Redis/PostgreSQL servindo dados recentes em modo degradado).
  4. Após testes locais em que o token tenha sido manipulado fora de cofre, regerar imediatamente um novo `npsso`.

---

## 4. Riscos de Termos de Serviço (ToS), Escala e Propriedade Intelectual

- **Risco aceito na Fase 1 (Conta Única de Serviço — Gargalo de Escala):** na arquitetura do MVP, **toda requisição do aplicativo inteiro sai de uma única conta secundária de serviço** (`PSN_NPSSO`). Com poucos usuários, cache agressivo em Redis/PostgreSQL + rate limiter conservador (`240 req/15 min`) + *negative caching*, *singleflight*, cota de *cache miss* por IP e *circuit breaker* global por minuto (`PSN_GLOBAL_BUDGET_PER_MIN`) mantêm a operação estável. Porém, se o app crescer significativamente, o teto de requisições por conta/IP e o risco de bloqueio pela Sony tornam-se o principal gargalo operacional (exigindo em fases futuras pool de contas/proxies ou integração oficial/parceira).
- **Risco aceito na Fase 1 (`SEC-20` — Detectabilidade de existência do PSN ID):** `GET /v1/profiles/:psnId` retorna `200` com `privacy: "private"` e `trophySummary: null` para perfis privados (e `404` para inexistentes), enquanto `/titles` e `/trophies` retornam `403 PSN_PROFILE_PRIVATE`. `accountId` foi removido do contrato público (`ProfileSchema`), porém permanece inerente à consulta pública da PSN que terceiros possam distinguir se um PSN ID existe.
- **ToS da Sony Interactive Entertainment:** não existe API pública oficial de troféus para terceiros. O acesso automatizado via cookie `npsso` está sujeito a bloqueios de WAF, HTTP `429` ou suspensão da conta secundária. Mitigações obrigatórias na Fase 1/2: cache em Redis + snapshots em PostgreSQL (evitar reconsultas frequentes), rate limiting distribuído por IP/rota na Fastify, orçamento global por minuto e fila assíncrona controlada.
- **Marcas e ativos:** `titles.json` retorna URLs de ícones hospedados na CDN da Sony (`psnobj.prod.dl.playstation.net` / `image.api.playstation.com`). O app mobile permanece sem logotipos/marcas da PlayStation e sem carregamento direto da CDN da Sony nesta fase, exibindo o aviso _"Aplicativo não afiliado à Sony Interactive Entertainment"_.

---

## 5. Plano B (Troca de Provider)

Todo o restante do sistema (`apps/api` e `apps/mobile`) comunica-se apenas com a interface `PsnProvider` (`getProfile`, `getTitles`, `getTrophiesForTitle`) e contratos Zod de `@beplatinum/shared`. Caso `psn-api` quebre de forma prolongada:

1. Subir um _sidecar_ interno em Python com **`PSNAWP` (`v3.1.x`)** expondo os mesmos 3 métodos internamente.
2. Criar `PsnAwpHttpProvider implements PsnProvider` em `packages/psn-adapter`.
3. Alternar a injeção de dependência em `apps/api` sem alterar contratos `/v1`, schemas Zod ou telas do app.

---

## 6. Recomendação Final

**GO COM RESSALVAS:** prosseguir para o Passo 4 (scaffold de `apps/api`, PostgreSQL/Prisma, Redis e fatia vertical `/v1`) usando `psn-api` encapsulada em `PsnApiProvider` + `MockPsnProvider` para testes determinísticos, mantendo as 3 ressalvas abaixo no checklist de entrada em produção:

1. Validar 1 perfil privado real (`PSN_TEST_PRIVATE_ID`) antes do release público **(bloqueador de release)**.
2. Configurar monitoramento/alerta para renovação do `NPSSO` da conta secundária a cada **7–8 dias** (dado o `refreshExpiresIn` real de 10 dias).
3. Nunca expor `PSN_NPSSO`, `accessToken`, `refreshToken` ou `accountId` em logs, respostas `/v1` ou app mobile.
4. Habilitar **Device Attestation** (Play Integrity / App Attest), **Universal Links / App Links**, **Code Signing de OTA (`expo-updates`)**, **Certificate/SPKI Pinning** e revisão jurídica de [privacidade.md](file:///d:/Projetos/BePlatinum/docs/privacidade.md) antes de publicar em produção **(bloqueadores de release)**.
