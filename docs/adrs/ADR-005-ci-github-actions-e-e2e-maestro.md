# ADR-005: Pipeline de CI no GitHub Actions e Padronização de E2E em Maestro

- **Data:** 2026-12-18
- **Status:** Aprovado (Fase 2 — itens 2.1 / 2.2 / 2.3)
- **Autores:** `arquiteto-orquestrador`, `devops-infra`, `qa-testes`

## Contexto

Na transição da Fase 1 para a Fase 2 precisamos de:
1. Um pipeline de Integração Contínua capaz de rodar validações TypeScript, ESLint, Vitest, migrations Prisma + testes contra PostgreSQL e Redis reais, auditoria de dependências, secret scanning (`gitleaks`) e geração de SBOM.
2. Definição da ferramenta padrão de testes End-to-End (E2E) mobile antes do item `2.3`.

## Decisão

1. **CI no GitHub Actions (`.github/workflows/ci.yml`):**
   - Adotado GitHub Actions com containers de serviço efêmeros (`postgres:16-alpine` e `redis:7-alpine`) para executar o Portão (`test:gate`) em toda PR e push, `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm --filter @beplatinum/mobile lint`, `pnpm test`, `pnpm audit`, `gitleaks` e SBOM CycloneDX (`anchore/sbom-action`).
   - Nenhum segredo real da PSN ou de banco em nuvem é salvo no repositório; execuções ao vivo opcionais usam GitHub Secrets ou `.env` local descartável.
2. **E2E Mobile em Maestro (planejado para item `2.3`):**
   - Padronizado **Maestro** para testes E2E em fluxos YAML declarativos com Expo/EAS, por menor custo de configuração e manutenção em comparação ao Detox quando não há necessidade de controle imperativo intrusivo do ciclo nativo.

## Consequências

- **Positivas:** validação automatizada completa a cada PR, inclusive do Portão em Postgres/Redis reais; SBOM e secret scan contínuos desde o início da Fase 2.
- **Trade-offs:** o workflow assume runner Linux para serviços Docker do GitHub Actions e adia a execução dos fluxos Maestro em emulador/EAS para o item `2.3`.
