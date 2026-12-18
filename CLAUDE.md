# CLAUDE.md — Guia do Projeto BePlatinum

Aplicativo mobile para caçadores de troféus (platinadores) de PlayStation — **não afiliado à Sony Interactive Entertainment**.

---

## 1. Stack e Estrutura do Monorepo (Inviolável sem ADR aprovado)

- **Monorepo (`pnpm@10` workspaces):**
  - `apps/mobile`: React Native + Expo SDK 58 (Expo Router) + TypeScript estrito + TanStack Query
  - `apps/api`: Node.js (`>= 22`) + TypeScript estrito + Fastify 5 + Prisma (PostgreSQL 16) + Redis 7 (`ioredis`)
  - `packages/shared`: tipos de domínio, normalização de raridade, feature flags e contratos `/v1` em `Zod` (`v4`)
  - `packages/psn-adapter`: interface agnóstica `PsnProvider`, `PsnApiProvider` (`psn-api@2.18.1`), `MockPsnProvider` + fixtures anonimizadas
  - `packages/design-tokens`: tokens W3C (`tokens.json`), tema tipado (`tokens.ts`), `useTheme()` e testes WCAG AA
- **Atualizações:** EAS Update (OTA) + versionamento semântico (`apps/mobile/eas.json`).

---

## 2. Regras Arquiteturais e de Segurança

1. **Feature-based:** módulos isolados (`trophies`, `library`, `roadmap`, `friends`, `profile`) no frontend; componentes visuais sem lógica de negócio nem chamadas diretas de API.
2. **Isolamento da PSN:** integração externa **sempre** atrás de `PsnProvider` (`packages/psn-adapter`). O app mobile **nunca** chama a PSN diretamente; todo tráfego passa pelo BFF `/v1` (`apps/api`) com cache, rate limiting, cota por IP e orçamento global.
3. **API versionada e contratos únicos:** rotas sob `/v1`, validação de entrada/saída via `packages/shared` (Zod), feature flags e migrations PostgreSQL desde o dia 1.
4. **MVP sem login PSN:** Fase 1 consulta apenas perfis públicos por PSN ID. Login via NPSSO de usuários finais fica exclusivamente para fase futura após novo modelo de ameaças.
5. **Conformidade de marca:** **nunca** usar logos, símbolos de botões, fontes ou arte da PlayStation/Sony. Exibir sempre `"Aplicativo não afiliado à Sony Interactive Entertainment"`.
6. **Identidade visual:** Dark mode first (`#0B0F1A`, superfícies azul-marinho, azul elétrico `#2E6BFF`, ciano neon `#00E5FF`, platina `#A8C7E6`, ouro `#FFC83D`, prata `#C0C7D1`, bronze `#CD7F32`, fontes `Rajdhani` e `Inter`, contraste WCAG AA).
7. **Zero segredos no código:** nunca commitar `.env`, `PSN_NPSSO`, tokens, chaves ou dados pessoais reais; usar `.env.example` sem valores e `scripts/psn-spike/.env` sempre ignorado pelo Git.
8. **Portão de entrada da Fase 2:** nada vai a produção sem verificação real em PostgreSQL e Redis ativos (migrations, `PrivacyOptOut`, Lua rate limit, `EncryptedRedisSessionStore`), além do teste com perfil privado real (`PSN_TEST_PRIVATE_ID`) e demais bloqueadores listados em `docs/fase-1-relatorio.md`.
9. **Idioma e registro:** responder e documentar em português (código e identificadores técnicos em inglês); registrar ADRs em `docs/adrs/` antes de decisões arquiteturais relevantes; resumir entregas em até 10 linhas.

---

## 3. Regra de Acionamento e Catálogo de Agentes (`.claude/agents/`)

> **Regra obrigatória:** **acionar cada agente só quando a área dele mudar** (evitar invocar especialistas sem alteração pertinente ao domínio deles).

### 3.1 Núcleo, Implementação e Design
- `arquiteto-orquestrador`: coordena entregas, arquitetura, ADRs, roadmap e resolução de conflitos.
- `frontend-mobile`: implementação de telas, navegação Expo Router, TanStack Query, acessibilidade e performance em `apps/mobile`.
- `backend-api`: Fastify `/v1`, Prisma, PostgreSQL, Redis, rate limit, OpenAPI e jobs em `apps/api`.
- `integracao-psn`: `packages/psn-adapter`, `PsnProvider`, resiliência, rotação `NPSSO`, riscos ToS e Plano B.
- `designer-ui-ux`: design system, tokens, componentes, fluxos, ergonomia e wireframes sem violar marcas Sony.
- `diretor-arte-gamer`: identidade visual, ícones/ilustrações SVG originais, ícone do app, splash e arte de loja em conjunto com `designer-ui-ux` *(proibido usar logos/arte Sony/PlayStation)*.
- `animacoes-motion`: linguagem de movimento, Reanimated/Lottie/Skia, haptics, orçamento de 60 fps e `Reduced Motion`.

### 3.2 Segurança, Privacidade e Auditoria
- `seguranca-auth-segredos`: NPSSO, refresh tokens, gestão de segredos, sessões e `expo-secure-store`.
- `seguranca-api-backend`: OWASP API Top 10, Zod, rate limit, anti-proxy, headers/CSP/CORS e logs seguros.
- `seguranca-mobile`: OWASP MASVS, `app.json`/`eas.json`, HTTPS, deep links, proteção do bundle e OTA Code Signing.
- `seguranca-privacidade-dependencias`: LGPD (`PrivacyOptOut`, retenção, `docs/privacidade.md`), `pnpm audit`, SBOM e licenças.
- `cacador-vulnerabilidades`: Red Team somente leitura; audita código e arquitetura buscando bypasses e regressões.

### 3.3 Qualidade, Infraestrutura e Lançamento
- `qa-testes`: estratégia de testes (unitários, integração, E2E Maestro/Detox), regressão, CI, cobertura e flakiness *(não altera código de produção sem o dono)*.
- `devops-infra`: Docker/WSL2 ou serviços externos, CI/CD, deploy da API, segredos em prod, observabilidade, alerta de rotação NPSSO e backups *(responsável pelo portão de entrada da Fase 2)*.
- `release-lojas` *(ativar perto do lançamento)*: conformidade Apple App Store / Google Play, aviso de não afiliação, metadados, classificação etária e privacidade declarada.
