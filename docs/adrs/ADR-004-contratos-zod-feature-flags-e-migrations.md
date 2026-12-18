# ADR-004: Versionamento `/v1`, Contratos Zod, Feature Flags e Migrations desde o Dia 1

- **Status:** Aceito
- **Data:** 2026-12-18
- **Responsável:** `arquiteto-orquestrador`

## Contexto

O aplicativo mobile depende de releases de loja e atualizações OTA (EAS Update), o que significa que versões antigas do cliente podem conviver com novas versões do backend. Além disso, funcionalidades futuras (como login NPSSO e guias colaborativos) precisam ser habilitadas ou desativadas com segurança sem novos deploys completos.

## Decisão

1. **API versionada sob `/v1`:** todas as rotas públicas da API ficam sob o prefixo `/v1` (exceto health checks operacionais documentados), com geração de especificação OpenAPI.
2. **Contratos Zod compartilhados:** entradas e saídas da API `/v1` usam schemas definidos em `packages/shared`, validados no backend e reutilizados no cliente mobile.
3. **Feature flags desde o dia 1:** tabela/configuração e contrato tipado em `packages/shared` com flags iniciais conservadoras (ex.: `psnNpssoLoginEnabled: false`, `roadmapChecklistEnabled: true`, `friendsCompareEnabled: true`).
4. **Migrations desde o dia 1:** toda alteração de schema no PostgreSQL é versionada via Prisma Migrate (`apps/api/prisma/migrations`), proibindo alterações manuais diretas em banco.

## Alternativas Consideradas

1. **Rotas sem prefixo de versão (`/api/...`):** rejeitado por impedir evolução incompatível controlada em clientes mobile já distribuídos.
2. **`prisma db push` contínuo sem histórico de migrations:** rejeitado por perda de rastreabilidade e risco de inconsistência entre ambientes.

## Consequências

- **Positivas:** compatibilidade previsível entre app e servidor, rollback funcional rápido via flags e histórico auditável de banco de dados.
- **Negativas / Trade-offs:** pequena sobrecarga inicial de setup no Passo 4, amplamente compensada pela estabilidade operacional.
