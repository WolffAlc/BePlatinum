# ADR-0001: Escolha da Biblioteca de Integração PSN (`psn-api` vs `PSNAWP`)

- **Status:** Aceito (Etapa A — Pesquisa e Decisão Arquitetural)
- **Data:** 2026-12-18
- **Responsável:** `integracao-psn`
- **Relacionado a:** [ADR-001 (Monorepo e Stack)](../adrs/ADR-001-monorepo-pnpm-e-stack.md), [ADR-002 (Proxy Backend e `PsnProvider`)](../adrs/ADR-002-proxy-backend-e-psn-provider.md), [Arquitetura do Projeto](../arquitetura.md)

---

## 1. Contexto

Conforme definido na [Arquitetura do BePlatinum](../arquitetura.md) e no [ADR-002](../adrs/ADR-002-proxy-backend-e-psn-provider.md):

1. O backend do BePlatinum (`apps/api`) é construído em **Node.js + TypeScript estrito + Fastify** dentro de um **monorepo `pnpm` workspaces**, utilizando PostgreSQL (Prisma) e Redis.
2. Toda comunicação com a PlayStation Network (PSN) deve ocorrer **exclusivamente no backend**, encapsulada em `packages/psn-adapter` atrás da interface agnóstica `PsnProvider`.
3. No **MVP**, o aplicativo mobile **não** realiza login PSN do usuário final: suporta apenas consulta por **PSN ID público**, protegida por cache (Redis/PostgreSQL), controle de concorrência e tratamento explícito de HTTP `429`.

Como a Sony Interactive Entertainment **não** disponibiliza uma API pública oficial documentada para dados de troféus e perfis, a integração depende de bibliotecas não oficiais mantidas pela comunidade. Este ADR avalia objetivamente as duas principais candidatas — **`psn-api` (npm / TypeScript)** e **`PSNAWP` (PyPI / Python)** — com dados reais verificados, e registra a decisão para o _spike_ técnico (Etapa B) e implementação do `PsnProvider` (Etapa C).

> **Observação crítica de autenticação (aplicável a ambas):** A Sony não oferece endpoints de leitura de troféus ou busca de perfil sem autenticação OAuth. Mesmo para consultar apenas o **PSN ID público** de terceiros (`makeUniversalSearch` / `getProfileFromUserName` no `psn-api` ou `user(online_id=...)` no `PSNAWP`), **ambas as bibliotecas exigem** um token de sessão (`npsso` de 64 caracteres) obtido de uma conta PSN de serviço no backend, trocado por `accessToken` (~1h de vida) e `refreshToken` (~2 meses de vida). O princípio "MVP sem login PSN" refere-se a **não exigir credenciais/NPSSO do usuário final** do aplicativo.

---

## 2. Dados Coletados das Bibliotecas Avaliadas

### 2.1 `psn-api` (JavaScript / TypeScript — npm)

- **Repositório GitHub:** https://github.com/achievements-app/psn-api (~438 stars)
- **Pacote npm:** https://www.npmjs.com/package/psn-api
- **Documentação:** https://psn-api.achievements.app
- **Última release observada:** `v2.18.1` no npm (publicada por volta de **15/08/2026**); `v2.18.0` em **04/03/2026**; `v2.17.0` em **01/12/2025**; `v2.16.0` em **19/11/2025**.
- **Atividade e manutenção:** Publicação automatizada via `semantic-release` a partir da branch `main`; releases espaçadas (última publicação há ~4 meses), acompanhando ajustes pontuais de endpoints da Sony.
- **Mantenedores / contribuidores:** Mantenedor principal **Wes Copeland (`wescopeland`)** sob a organização `achievements-app`, com contribuições da comunidade open-source (incluindo sincronizações de mapeamento inspiradas no `PSNAWP`).
- **Licença:** **MIT**.
- **Requisitos e dependências:** **0 dependências de produção** (usa `fetch` nativo); `engines` exige `node >= 20` e `pnpm >= 10`; tipagem TypeScript nativa embutida (`dist/index.d.ts`).
- **Breaking changes recentes:** Linha **`2.x` estável** sem breaking changes recentes. Uma `v3.0.0` (branch `v3.0.0-dev`) foi discutida em issues, mas não foi lançada.
- **Issues e limitações relevantes:**
  - **Auth / NPSSO (ex.: Issue #220):** erros 500 ou rejeições na troca de `npsso` quando a Sony altera fluxos de login ou cabeçalhos de segurança.
  - **WAF / HTTP `429` (ex.: Issue #212):** erro `Unexpected token '<'` em chamadas como `makeUniversalSearch` quando o gateway/WAF da Sony (Cloudflare/Akamai) responde com página HTML de bloqueio/rate-limit em vez de JSON.
  - **Rate limiting:** **não** possui rate limiter nem retry/backoff embutidos — exige implementação explícita em `packages/psn-adapter`.
  - **Peculiaridades de endpoints:** `getUserTrophiesEarnedForTitle` retorna apenas estado de conquista (sem metadados descritivos), exigindo cruzamento com `getTitleTrophies`; títulos legados PS3/PS Vita requerem `npServiceName: "trophy"`; quirks pontuais em `getProfileFromAccountId` (ex.: `aboutMe`).

### 2.2 `PSNAWP` (Python — PyPI / Codeberg)

- **Repositório principal:** https://codeberg.org/YoshikageKira/psnawp _(o desenvolvimento migrou do GitHub para o Codeberg; `https://github.com/isFakeAccount/psnawp` é mantido apenas como mirror read-only)_.
- **Pacote PyPI:** https://pypi.org/project/PSNAWP/
- **Documentação:** https://psnawp.readthedocs.io/
- **Última release observada:** `v3.1.0` no PyPI (**24/10/2026**); `v3.0.0` em **23/05/2025**.
- **Atividade e manutenção:** Desenvolvimento ativo no Codeberg com ciclos maiores entre releases (`3.0.0` -> `3.1.0`), documentação extensa no ReadTheDocs e uso consolidado no ecossistema Python (ex.: integrações Home Assistant).
- **Mantenedores / contribuidores:** Mantenedor principal **Yoshikage Kira (`@isFakeAccount`)**, com ~8+ contribuidores listados em `AUTHORS.md` (`@kerdion`, `@andshrew`, `@omz1990`, `@Dev-R`, `@jackjpowell`, `@tr4nt0r`, `@misiektoja`, `@NiccoloGranieri`).
- **Licença:** **MIT**.
- **Requisitos e dependências:** **Python `>= 3.10`**; utiliza `pyrate_limiter` (desde a v3.0.0, substituindo `requests-ratelimiter` e removendo `attrs`).
- **Breaking changes recentes (`v2.x` -> `v3.0.0` / `v3.1.0`):**
  - Renomeação de todas as exceções para o padrão PEP 8 terminado em `Error` (ex.: `PSNAWPNotFound` -> `PSNAWPNotFoundError`).
  - Rate limiter padrão mais restritivo (`Rate(1, Duration.SECOND * 3)`, equivalente a ~300 requisições por janela de 15 minutos).
  - Alteração na assinatura de `gametitle` (tipo de plataforma passado na inicialização).
  - Refatoração de paginação e `title_stats` (mudança na localização de campos como `total_item_count`).
- **Issues e limitações relevantes:**
  - **Rate limit / `429`:** mesmo com `pyrate_limiter` embutido, varreduras rápidas de listas de jogos e troféus por título disparam múltiplas chamadas sequenciais e podem acionar bloqueios temporários/permanentes de IP ou conta; documentação recomenda conta dedicada/alternativa.
  - **Ciclo de vida do NPSSO:** refresh token dura ~2 meses; gerar um novo `npsso` na mesma conta invalida imediatamente tokens anteriores.
  - **Fricção com a stack:** não roda nativamente em Node.js/TypeScript; exigiria manter um microserviço HTTP Python separado ou bridge via subprocesso/IPC, aumentando latência, deploy, observabilidade e superfície operacional no MVP.

---

## 3. Tabela Comparativa Objetiva

| Critério                         | `psn-api` (npm)                                                        | `PSNAWP` (PyPI / Codeberg)                                                    |
| -------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **Linguagem / Runtime**          | TypeScript / JavaScript (`node >= 20`)                                 | Python (`>= 3.10`)                                                            |
| **Última Release Verificada**    | `v2.18.1` (~15/08/2026)                                                | `v3.1.0` (24/10/2026)                                                         |
| **Atividade Recente**            | Moderada / contínua (`2.16` -> `2.17` -> `2.18.1`)                     | Ativa no Codeberg (ciclos maiores: `3.0.0` -> `3.1.0`)                        |
| **Mantenedores / Comunidade**    | 1 mantenedor principal + contribuidores (GitHub ~438 stars)            | 1 mantenedor principal + ~8 contribuidores documentados (`AUTHORS.md`)        |
| **Licença**                      | MIT                                                                    | MIT                                                                           |
| **Dependências de Produção**     | **0** (usa `fetch` nativo)                                             | Múltiplas (`requests`, `pyrate_limiter`, etc.)                                |
| **Suporte TypeScript**           | **Nativo** (tipos embutidos)                                           | N/A (exige contratos HTTP ou geração de tipos à parte)                        |
| **Breaking Changes Recentes**    | Nenhum recente (linha `2.x` estável; `3.x` em discussão)               | Sim na `v3.0.0` (exceções, paginação, assinaturas, rate limiter)              |
| **Rate Limit / Tratamento 429**  | **Não embutido** (deve ser implementado no `psn-adapter`)              | **Embutido** via `pyrate_limiter` (~300 req / 15 min)                         |
| **Risco Auth / NPSSO / WAF**     | Alto (dependência de cookies NPSSO; WAF retorna HTML `<` em bloqueios) | Alto (mesmos endpoints da Sony; token invalidado se regerado)                 |
| **Aderência à Stack BePlatinum** | **Máxima** (mesmo runtime Node/TS/pnpm do `apps/api`)                  | **Baixa** (exige serviço Python extra ou IPC/bridge)                          |
| **Custo Operacional no MVP**     | Baixo (biblioteca importada direto em `packages/psn-adapter`)          | Alto (novo container/processo, healthcheck, CI/CD Python, serialização extra) |

---

## 4. Decisão e Recomendação

**Decisão:** Adotar **`psn-api` (npm, linha `v2.18.x`)** como biblioteca subjacente para o _spike_ técnico (Etapa B) e para a implementação inicial atrás da interface **`PsnProvider`** em `packages/psn-adapter`.

### Justificativa

1. **Aderência total à stack do monorepo:** `apps/api` e `packages/psn-adapter` são escritos em **Node.js (>= 20) + TypeScript estrito + `pnpm`**. O uso de `psn-api` elimina a necessidade de operar um serviço Python paralelo ou _bridges_ de processo no MVP, reduzindo latência, pontos de falha e complexidade de deploy.
2. **Zero dependências de produção e tipagem nativa:** facilita auditoria de segurança (Passos 5–6), evita conflitos de dependências no monorepo e acelera o mapeamento para DTOs normalizados e schemas Zod em `packages/shared`.
3. **Estabilidade da linha `2.x`:** ao contrário do `PSNAWP`, que passou por breaking changes estruturais recentes na `v3.0.0`, a linha `2.18.x` do `psn-api` mantém interface funcional estável.
4. **Mitigação de lacunas pelo `ADR-002`:** a principal vantagem técnica do `PSNAWP` — o rate limiter embutido — já está prevista para ser implementada de forma centralizada e distribuída no BePlatinum via Redis + camada de resiliência do `packages/psn-adapter` (backoff exponencial, `Retry-After`, controle de concorrência e _circuit breaker_), o que inclusive supera um limiter apenas em memória de processo.
5. **Reversibilidade garantida pelo `PsnProvider`:** caso o `psn-api` sofra uma quebra crítica prolongada que o `PSNAWP` resolva antes, a abstração `PsnProvider` permite plugar um _sidecar_ Python com `PSNAWP` futuramente sem alterar `apps/api` ou `apps/mobile`.

---

## 5. Consequências e Requisitos para Próximas Etapas

### Positivas

- Onboarding e _spike_ imediatos em TypeScript no mesmo workspace `pnpm`.
- Menor superfície operacional e de rede no MVP (sem salto HTTP interno Node -> Python).

### Negativas / Riscos e Mitigações Obrigatórias (Etapas B e C)

1. **Ausência de rate limit embutido no `psn-api`:** `packages/psn-adapter` **deve** implementar fila/limiter conservador (referência inicial: teto <= 300 reqs / 15 min e espaçamento mínimo entre chamadas em rajada) + respeito estrito ao header `Retry-After` em HTTP `429`.
2. **Respostas HTML de WAF em vez de JSON (Issue #212):** o adaptador **deve** validar o `Content-Type` / tratar erros de parse (`SyntaxError: Unexpected token '<'`) convertendo-os em erro tipado de indisponibilidade/bloqueio upstream (`PsnUpstreamBlockedError` / `PsnRateLimitError`), acionando fallback de cache (_stale-while-error_).
3. **Conta Secundária Dedicada, Expiração e Plano de Renovação do NPSSO:**
   - **Isolamento obrigatório de conta:** o `PSN_NPSSO` do spike e do backend de serviço **deve pertencer exclusivamente a uma conta secundária dedicada de serviço**, nunca à conta pessoal principal de desenvolvedores ou usuários finais (mitigando risco de suspensão/banimento por ToS e protegendo histórico pessoal).
   - **Ciclo de vida e expiração (atualizado com dado real do spike):** o token `npsso` (64 caracteres) é trocado por um `accessCode` e este por um par `accessToken` (`expiresIn = 3599s`, **~1 hora**) + `refreshToken` (`refreshTokenExpiresIn = 863999s`, **~10 dias** medidos ao vivo na conta secundária — menor que os ~60 dias citados em documentação antiga da comunidade). Gerar um novo `npsso` na mesma conta invalida imediatamente sessões anteriores.
   - **Plano de renovação:** (a) o adaptador deve renovar o `accessToken` automaticamente antes da expiração usando o `refreshToken` armazenado em memória/Redis cifrado; (b) monitorar a expiração do `refreshToken` (~10 dias) com alerta preventivo aos **7–8 dias** (`onAuthWarning` quando faltar < 48h) para reemissão controlada de `npsso` da conta secundária em variável de ambiente/secrets manager; (c) nunca logar, imprimir ou commitar `PSN_NPSSO`, `accessCode`, `accessToken` ou `refreshToken`.
4. **Endpoints para busca pública no MVP:** validar no _spike_ (Etapa B) exatamente o fluxo mínimo por PSN ID público (`makeUniversalSearch` -> `accountId` -> `getProfileFromAccountId` / `getUserTitles` / `getTitleTrophies` / `getUserTrophiesEarnedForTitle`) e mapear os campos que podem vir restritos por privacidade do perfil consultado.
