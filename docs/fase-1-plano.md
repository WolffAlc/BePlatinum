# Plano Detalhado da Fase 1 — Fundação do BePlatinum

A **Fase 1 (Fundação)** tem como objetivo estabelecer arquitetura, design system, decisão técnica da integração PSN, scaffold completo do monorepo e validação de segurança/Red Team **antes** da implementação completa das regras de negócio do MVP.

> **Regra de Execução:** os Passos 1 a 7 devem ser executados em ordem estrita, respeitando os critérios de aceite (*gates*) entre cada etapa.

---

## Visão Geral do Fluxo (Passos 1 a 7)

| Passo | Objetivo Principal | Agente(s) Responsável(is) | Gate de Saída (Aceite) |
| :--- | :--- | :--- | :--- |
| **1** | Arquitetura, ADRs iniciais, plano Fase 1 e roadmap de upgrades | `arquiteto-orquestrador` | Documentos `/docs` criados e consistentes com as regras invioláveis |
| **2** | Design System, tokens e wireframes das 5 telas em Markdown | `designer-ui-ux` | Tokens `#0B0F1A`, `#2E6BFF`, ciano neon, troféus, `Rajdhani`/`Inter` e aviso "não afiliado à Sony" validados |
| **3** | Pesquisa `psn-api` vs `PSNAWP`, ADR da escolha, contrato `PsnProvider`, análise 429/ToS | `integracao-psn` | ADR publicado e interface `PsnProvider` + estratégia 429/cache definidas |
| **4** | Scaffold do monorepo (`shared`, `psn-adapter`, `api`, `mobile`) com migrations e flags | `arquiteto-orquestrador`, `backend-api`, `frontend-mobile`, `integracao-psn` | `pnpm install`, typecheck, lint, migrations iniciais e testes base rodando |
| **5** | Requisitos obrigatórios e revisão de segurança em 4 frentes | `seguranca-api-backend`, `seguranca-auth-segredos`, `seguranca-mobile`, `seguranca-privacidade-dependencias` | Checklists e requisitos registrados em `docs/security/` |
| **6** | Auditoria adversarial (Red Team) tentando quebrar código, contratos e configs | `cacador-vulnerabilidades` | Relatório completo com severidades, PoCs conceituais e recomendações |
| **7** | Remediação dos achados, revalidação técnica e aprovação final da Fase 1 | `arquiteto-orquestrador` + especialistas afetados | Zero achados Críticos/Altos abertos; build/typecheck/testes verdes |

---

## Detalhamento por Passo

### Passo 1 — Arquitetura, ADRs e Planejamento (Atual)
- **Responsável:** `arquiteto-orquestrador`
- **Entregáveis:**
  - `docs/adrs/ADR-001-monorepo-pnpm-e-stack.md`
  - `docs/adrs/ADR-002-proxy-backend-e-psn-provider.md`
  - `docs/adrs/ADR-003-mvp-publico-feature-based-e-marcas.md`
  - `docs/adrs/ADR-004-contratos-zod-feature-flags-e-migrations.md`
  - `docs/arquitetura.md`
  - `docs/fase-1-plano.md`
  - `docs/plano-upgrades.md`
- **Critério de aceite (Gate 1 -> 2):** estrutura de pastas, fluxo App -> API `/v1` -> Redis/Postgres -> `PsnProvider`, feature flags e migrations claramente especificados; zero segredos nos arquivos.

### Passo 2 — Design System e UX do MVP
- **Responsável:** `designer-ui-ux`
- **Entregáveis esperados:**
  - `docs/design-system/tokens.md` (e especificação estruturada de tokens para `apps/mobile`: cores, tipografia `Rajdhani`/`Inter`, espaçamentos, elevações, raios, animações sutis e gamificação)
  - `docs/design-system/componentes.md` (cards de jogo, barra de progresso de platina, badges platina/ouro/prata/bronze, selos de raridade, estados loading/empty/error)
  - `docs/design-system/wireframes-mvp.md` (fluxos e wireframes em Markdown das 5 telas: Início, Troféus, Roadmap/Backlog, Amigos/Comparar, Perfil/Estatísticas)
- **Critério de aceite (Gate 2 -> 3/4):** conformidade total com dark mode `#0B0F1A`, `#2E6BFF`, ciano neon, acessibilidade (≥ 44pt/48dp e contraste WCAG), zero logos Sony/PlayStation e presença explícita do aviso **"não afiliado à Sony"**.

### Passo 3 — Pesquisa e Desenho da Integração PSN
- **Responsável:** `integracao-psn`
- **Entregáveis esperados:**
  - Pesquisa comparativa atualizada entre `psn-api` (npm) e `PSNAWP` (manutenção, issues recentes, suporte TypeScript, endpoints públicos, riscos de breaking changes e ToS).
  - `docs/adrs/ADR-005-escolha-biblioteca-psn.md` registrando a escolha técnica.
  - `docs/psn/limites-e-tos.md` detalhando limites da API não oficial, estratégia contra HTTP `429` (backoff exponencial + `Retry-After`), TTLs de cache e riscos de ToS.
- **Critério de aceite (Gate 3 -> 4):** decisão justificada por evidências e contrato `PsnProvider` suficientemente fechado para orientar o scaffold de `packages/psn-adapter` e `packages/shared`.

### Passo 4 — Scaffold do Monorepo, Banco, API `/v1` e App Base
- **Responsáveis:**
  - `arquiteto-orquestrador`: configuração raiz do monorepo (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, scripts globais) e `packages/shared`.
  - `integracao-psn`: scaffold de `packages/psn-adapter` com `PsnProvider`, `MockPsnProvider` (para dev/testes determinísticos) e camada de resiliência.
  - `backend-api`: scaffold de `apps/api` (Fastify, Prisma + primeira migration, Redis, feature flags, `/v1` + OpenAPI, health checks, `.env.example`, testes Vitest iniciais).
  - `frontend-mobile`: scaffold de `apps/mobile` (Expo + Expo Router, estrutura feature-based, tokens do Design System, 5 abas/telas esqueleto, aviso "não afiliado à Sony", configuração `eas.json` e OTA).
- **Critério de aceite (Gate 4 -> 5):** workspace instala sem erros via `pnpm`, typecheck e testes unitários iniciais passam, Prisma migration inicial validada e nenhuma chamada direta à PSN no app mobile.

### Passo 5 — Requisitos e Revisão de Segurança (4 Frentes)
- **Responsáveis (em paralelo ou sequência coordenada):**
  - `seguranca-api-backend`: OWASP API Top 10, validação Zod estrita (PSN ID/paginação), rate limit, Helmet, CORS, logs mascarados.
  - `seguranca-auth-segredos`: auditoria de `.env.example`, política de segredos, requisitos para `expo-secure-store` e blueprint obrigatório para futuro login NPSSO.
  - `seguranca-mobile`: controles OWASP MASVS/MASTG, armazenamento local, deep links, proteção do bundle/Hermes, integridade de updates OTA.
  - `seguranca-privacidade-dependencias`: conformidade LGPD, TTL/retenção de dados públicos, validação de marcas/aviso legal, auditoria de supply chain (`pnpm audit`, licenças, plano de SBOM).
- **Entregáveis esperados:** documentos em `docs/security/` consolidando requisitos obrigatórios e ajustes solicitados antes do Red Team.
- **Critério de aceite (Gate 5 -> 6):** todos os 4 pareceres publicados e requisitos mapeados aos componentes do scaffold.

### Passo 6 — Auditoria Red Team (Caçador de Vulnerabilidades)
- **Responsável:** `cacador-vulnerabilidades` (somente leitura e reporte; **proibido** alterar arquivos do projeto).
- **Entregáveis esperados:**
  - `docs/security/red-team-fase-1.md` com achados classificados por severidade (`Crítica`, `Alta`, `Média`, `Baixa`, `Informativa`), componente afetado, PoC conceitual, impacto e correção sugerida.
- **Critério de aceite (Gate 6 -> 7):** auditoria cobrindo ADRs, schemas Zod, `apps/api`, `apps/mobile`, `packages/psn-adapter`, Prisma/Redis e `.env.example`.

### Passo 7 — Remediação, Verificação Final e Aprovação da Fase 1
- **Responsáveis:** `arquiteto-orquestrador` coordena correções executadas por `backend-api`, `frontend-mobile` e `integracao-psn`.
- **Entregáveis esperados:**
  - Correções aplicadas para todos os achados **Críticos** e **Altos** (e Médios viáveis na fundação; pendências menores registradas em backlog priorizado).
  - Relatório de fechamento da Fase 1 (`docs/fase-1-conclusao.md` ou atualização de status) confirmando typecheck, lint, testes e aderência arquitetural.
- **Critério de aceite Final da Fase 1:** aprovação formal do `arquiteto-orquestrador` liberando o início da implementação completa do MVP (Fase 1.5 / Entrega MVP).
