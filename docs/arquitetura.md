# Arquitetura do Projeto BePlatinum

> **Aviso Legal:** O **BePlatinum** é um aplicativo independente para caçadores de troféus de PlayStation e **não é afiliado à Sony** nem à Sony Interactive Entertainment. Não utiliza logotipos, ícones oficiais ou marcas registradas da PlayStation.

## 1. Visão Geral

O BePlatinum é estruturado como um **monorepo `pnpm` workspaces** que separa claramente cliente mobile, backend BFF/API, contratos compartilhados e adaptador de integração externa:

- **Cliente (`apps/mobile`):** React Native + Expo + Expo Router + TypeScript estrito, organizado de forma **feature-based** (`trophies`, `library`, `roadmap`, `friends`, `profile`).
- **Backend (`apps/api`):** Node.js + TypeScript estrito + Fastify, com PostgreSQL (Prisma ORM e migrations desde o dia 1) e Redis (cache distribuído, rate limiting e filas futuras).
- **Contratos (`packages/shared`):** schemas Zod para API `/v1`, tipos inferidos, constantes de feature flags, tokens compartilháveis e códigos de erro padronizados.
- **Adaptador PSN (`packages/psn-adapter`):** encapsula toda comunicação com a PSN atrás da interface `PsnProvider`, isolando `apps/api` de detalhes de bibliotecas não oficiais (`psn-api` ou `PSNAWP`, a definir no Passo 3).

### Princípios Invioláveis
1. **Backend-only PSN:** o app mobile **nunca** faz chamadas diretas à PSN; todo tráfego passa por `apps/api` (`/v1`).
2. **MVP sem login PSN:** consulta apenas por **PSN ID público**; login NPSSO é exclusivo de fases futuras após revisão completa de segurança.
3. **API `/v1` + Zod:** contratos versionados e validados nas bordas (entrada e saída).
4. **Feature flags e migrations desde o dia 1:** evolução controlada e auditável.
5. **Dark mode first & identidade autoral:** fundo `#0B0F1A`, azul elétrico `#2E6BFF`, ciano neon de destaque, tokens de troféus (`#A8C7E6` platina, `#FFC83D` ouro, `#C0C7D1` prata, `#CD7F32` bronze), fontes `Rajdhani` e `Inter`.

---

## 2. Estrutura de Pastas do Monorepo

```text
BePlatinum/
├── .claude/
│   └── agents/                     # Definições dos 10 agentes do projeto
├── docs/
│   ├── adrs/                       # Architecture Decision Records
│   ├── design-system/              # (Passo 2) Design system, tokens e wireframes
│   ├── psn/                        # (Passo 3) Pesquisa psn-api vs PSNAWP, limites e ToS
│   ├── security/                   # (Passos 5-7) Requisitos de segurança e relatório Red Team
│   ├── arquitetura.md
│   ├── fase-1-plano.md
│   └── plano-upgrades.md
├── apps/
│   ├── mobile/                     # React Native + Expo (Expo Router) + TS estrito
│   │   ├── app/                    # Rotas Expo Router (tabs + stacks)
│   │   │   ├── (tabs)/
│   │   │   │   ├── index.tsx       # Início (resumo / próximas platinas)
│   │   │   │   ├── trophies.tsx    # Troféus (jogos, %, raridade, filtros)
│   │   │   │   ├── roadmap.tsx     # Roadmap/Backlog (foco em platina + checklist)
│   │   │   │   ├── friends.tsx     # Amigos/Comparar
│   │   │   │   └── profile.tsx     # Perfil/Estatísticas + aviso "não afiliado à Sony"
│   │   │   └── _layout.tsx
│   │   ├── src/
│   │   │   ├── core/               # Cliente HTTP /v1, config, feature flags, design tokens, i18n/legal
│   │   │   └── features/           # Organização feature-based
│   │   │       ├── trophies/
│   │   │       ├── library/
│   │       │       ├── roadmap/
│   │       │       ├── friends/
│   │       │       └── profile/
│   │   ├── app.config.ts
│   │   ├── eas.json                # Perfis EAS (development, preview, production)
│   │   └── package.json
│   └── api/                        # Node.js + Fastify + Prisma + Redis + TS estrito
│       ├── prisma/
│       │   ├── schema.prisma
│       │   └── migrations/         # Migrations versionadas desde o dia 1
│       ├── src/
│       │   ├── core/               # Env Zod, Fastify plugins, Helmet, CORS, rate limit, logger, OpenAPI
│       │   ├── infra/              # Clientes Prisma, Redis e wiring do PsnProvider
│       │   ├── flags/              # Serviço e rotas de feature flags
│       │   └── modules/            # Organização feature-based alinhada ao mobile
│       │       ├── trophies/
│       │       ├── library/
│       │       ├── roadmap/
│       │       ├── friends/
│       │       └── profile/
│       ├── .env.example
│       └── package.json
├── packages/
│   ├── shared/                     # Sem dependências nativas ou de servidor
│   │   ├── src/
│   │   │   ├── contracts/v1/       # Schemas Zod por feature + envelopes de erro/paginação
│   │   │   ├── flags/              # Chaves e schemas de feature flags
│   │   │   └── domain/             # Enums (raridade, tipo de troféu, plataforma) e constantes
│   │   └── package.json
│   └── psn-adapter/                # Encapsulamento da integração PSN
│       ├── src/
│       │   ├── provider.ts         # Interface PsnProvider + DTOs normalizados + erros tipados
│       │   ├── resilience/         # Retry/backoff para 429, circuit breaker, timeouts
│       │   ├── providers/          # Implementação concreta (a escolher no Passo 3) + MockPsnProvider
│       │   └── index.ts
│       └── package.json
├── package.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

---

## 3. Fluxo de Dados (Ponta a Ponta)

```text
[apps/mobile]
   │  HTTPS + JSON validado por Zod (@beplatinum/shared)
   ▼
[apps/api - Fastify /v1]
   ├─► Middleware de Segurança: Helmet, CORS restrito, Rate Limit por IP/dispositivo, validação Zod
   ├─► Feature Flags Service (Redis / PostgreSQL)
   ├─► Cache Layer (Redis) ──(HIT dentro do TTL)──► Resposta imediata com metadado `cachedAt`
   │       │
   │     (MISS / Stale)
   ▼
[PostgreSQL (Prisma)] ◄──► [packages/psn-adapter (PsnProvider)]
                                 │  Backoff exponencial + Retry-After (HTTP 429)
                                 │  Controle de concorrência e timeout
                                 ▼
                           [PSN Pública]
```

### Comportamento Esperado em Cenários Críticos
- **Cache Hit (Redis):** retorna imediatamente sem acionar a PSN, reduzindo latência e protegendo cotas.
- **Stale-While-Error / HTTP `429`:** caso a PSN retorne `429` ou timeout, `PsnProvider` aplica backoff respeitando `Retry-After` (até limite configurado). Se houver snapshot válido recente no PostgreSQL, a API responde em modo de degradação graciosa indicando que os dados estão em cache.
- **Persistência local do usuário (MVP):** notas e checklists do domínio `roadmap` são associados ao conjunto `(psnId consultado + dispositivo/perfil local ou registro anônimo)` conforme desenho da Fase 1, evitando coleta desnecessária de dados pessoais (LGPD).

---

## 4. Versionamento, Feature Flags e Migrations

### 4.1 Estratégia de Versionamento
- **API HTTP:** prefixo obrigatório `/v1/...` para todos os endpoints de negócio. Mudanças incompatíveis futuras exigirão `/v2` mantendo janela de depreciação para `/v1`. Especificação OpenAPI exposta em ambiente controlado a partir dos schemas Zod.
- **App Mobile e Pacotes:** versionamento semântico (`MAJOR.MINOR.PATCH`) coordenado entre `package.json`, `app.config.ts` e tags Git.
- **OTA (EAS Update):** apenas alterações compatíveis com a camada nativa atual (`runtimeVersion` alinhado) são publicadas via canais `development`, `preview` e `production`, respeitando compatibilidade com `/v1`.

### 4.2 Feature Flags desde o Dia 1
- Definidas de forma tipada em `packages/shared/src/flags/`.
- Avaliadas no backend (`apps/api`) com override por ambiente e persistência em banco/cache, expostas ao mobile via endpoint `GET /v1/config/flags`.
- Flags iniciais planejadas para o dia 1:
  - `psnNpssoLoginEnabled`: `false` (bloqueado no MVP; reservado para Fase 2+ após revisão de segurança)
  - `roadmapChecklistEnabled`: `true`
  - `friendsCompareEnabled`: `true`
  - `psnLiveSyncEnabled`: `true` (permite desligar chamadas externas de emergência e operar somente em cache se houver incidente na PSN)

### 4.3 Migrations desde o Dia 1
- Gerenciadas com **Prisma Migrate** (`apps/api/prisma/migrations`).
- Schema inicial da Fase 1 contemplará entidades para cache de perfis públicos (`PsnProfileSnapshot`), catálogo/jogos de troféus (`GameTitle`, `TrophyDefinition`), progresso público consultado (`UserTrophyProgress`), checklists/notas de roadmap (`RoadmapPlan`, `RoadmapItem`) e configurações de flags (`FeatureFlag`).
- Nenhuma alteração manual direta em bancos compartilhados; toda mudança gera migration SQL revisável e idempotente em CI.

---

## 5. Segurança, Privacidade e Conformidade (Base Arquitetural)

Os requisitos detalhados serão consolidados pelos 4 agentes de segurança no **Passo 5** e auditados no **Passo 6**, mas a arquitetura já estabelece como premissas:
- **Zero segredos versionados:** todas as variáveis sensíveis ficam fora do Git, documentadas em `.env.example` e validadas no startup da API via Zod.
- **Minimização de dados (LGPD):** no MVP, consulta sob demanda por PSN ID público com TTL definido para cache em Redis/PostgreSQL.
- **Segurança Mobile (OWASP MASVS):** proibido guardar tokens/credenciais em `AsyncStorage`; validação de deep links no Expo Router; Hermes e configuração segura de transporte.
- **Conformidade de Marca:** aviso explícito **"não afiliado à Sony"** visível no onboarding/rodapé de perfil e uso exclusivo de iconografia autoral inspirada em estética gamer/troféus.
