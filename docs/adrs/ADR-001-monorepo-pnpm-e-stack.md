# ADR-001: Monorepo pnpm Workspaces e Stack Tecnológica Fixa

- **Status:** Aceito
- **Data:** 2026-12-18
- **Responsável:** `arquiteto-orquestrador`

## Contexto

O projeto **BePlatinum** precisa entregar um aplicativo mobile para caçadores de troféus de PlayStation (não afiliado à Sony) junto a um backend dedicado que centraliza integrações, cache, controle de taxa e persistência. Desde o início da Fase 1 é necessário compartilhar contratos e tipos entre cliente e servidor sem acoplamento de código de runtime.

## Decisão

Adotar um **monorepo gerenciado por `pnpm` workspaces** contendo:
- `apps/mobile`: React Native + Expo (Expo Router) + TypeScript estrito, com atualizações OTA via EAS Update e versionamento semântico.
- `apps/api`: Node.js + TypeScript estrito + Fastify, PostgreSQL com Prisma (migrations desde o dia 1) e Redis (cache e filas).
- `packages/shared`: tipos TypeScript, schemas Zod compartilhados, constantes de domínio e definições de feature flags.
- `packages/psn-adapter`: adaptador isolado de integração com a PSN atrás da interface `PsnProvider`.
- Testes automatizados com Vitest/Jest na Fase 1/MVP e preparação para testes E2E mobile (Maestro ou Detox) na Fase 2.

## Alternativas Consideradas

1. **Repositórios separados (mobile, api, shared):** rejeitado por dificultar a evolução atômica de contratos Zod e aumentar o atrito de versionamento no MVP.
2. **Turborepo/Nx completo desde o dia 1:** adiado; `pnpm` workspaces atende ao escopo inicial com menor complexidade e permite adicionar orquestração de cache de build depois sem refatoração estrutural.

## Consequências

- **Positivas:** fonte única de verdade para contratos `/v1` em `packages/shared`, validação ponta a ponta e onboarding simplificado.
- **Negativas / Trade-offs:** exige disciplina para manter `packages/shared` livre de dependências nativas de mobile ou de servidor (`fs`, drivers de banco, APIs Expo).
