# ADR-002: Proxy Exclusivo via Backend e Abstração `PsnProvider`

- **Status:** Aceito
- **Data:** 2026-12-18
- **Responsável:** `arquiteto-orquestrador`

## Contexto

A integração com dados de troféus da PlayStation Network depende de bibliotecas não oficiais (como `psn-api` no npm ou `PSNAWP`), sujeitas a mudanças de endpoints, limites de requisição (HTTP `429`), instabilidades e restrições de Termos de Serviço (ToS). Além disso, expor credenciais de serviço ou chamadas diretas no aplicativo mobile comprometeria segurança, cota e observabilidade.

## Decisão

1. **Backend-only PSN:** o `apps/mobile` **nunca** se comunica diretamente com a PSN. Toda requisição passa pela API `/v1` em `apps/api`.
2. **Interface `PsnProvider`:** toda integração PSN fica encapsulada em `packages/psn-adapter` atrás de uma interface agnóstica (`PsnProvider`), retornando modelos normalizados para a API.
3. **Resiliência obrigatória:** `apps/api` + `packages/psn-adapter` implementam cache em Redis/PostgreSQL, controle de concorrência, tratamento explícito de HTTP `429` (backoff exponencial e `Retry-After`) e rate limiting por cliente.
4. **Avaliação formal no Passo 3:** a escolha da biblioteca subjacente (`psn-api` vs `PSNAWP`) será decidida pelo agente `integracao-psn` em ADR específico após análise de manutenção, issues abertas, suporte TypeScript e risco de ToS.

## Alternativas Consideradas

1. **Chamadas PSN diretas do app mobile:** rejeitado por risco de vazamento de tokens, impossibilidade de cache compartilhado e exposição a bloqueios por IP/dispositivo.
2. **Acoplar `apps/api` diretamente a uma biblioteca específica:** rejeitado para evitar retrabalho caso a biblioteca escolhida sofra breaking changes ou seja descontinuada.

## Consequências

- **Positivas:** troca transparente do adaptador PSN, proteção contra abuso/429, cache compartilhado entre usuários e menor superfície de ataque no mobile.
- **Negativas / Trade-offs:** adiciona latência de salto pelo backend (mitigada com cache Redis) e exige manutenção de infraestrutura de API/cache.
