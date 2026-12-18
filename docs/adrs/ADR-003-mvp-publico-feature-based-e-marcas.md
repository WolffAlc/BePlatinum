# ADR-003: MVP por PSN ID Público, Arquitetura Feature-Based e Conformidade de Marca

- **Status:** Aceito
- **Data:** 2026-12-18
- **Responsável:** `arquiteto-orquestrador`

## Contexto

Autenticação de usuários finais via token NPSSO exige fluxos sensíveis de segurança, armazenamento seguro, política de privacidade ampliada e revisão detalhada de riscos de conta. Paralelamente, o app é inspirado na experiência do PlayStation App, mas não possui vínculo comercial ou autorização de marca com a Sony Interactive Entertainment.

## Decisão

1. **MVP sem login PSN:** na Fase 1/MVP, o usuário consulta perfis e troféus apenas informando um **PSN ID público** (perfis configurados como públicos na PSN). O login via NPSSO fica postergado para a Fase 2+, condicionado a revisão formal de segurança.
2. **Escopo funcional de 5 telas no MVP:**
   - **Início** (resumo e próximas platinas)
   - **Troféus** (jogos, percentual de progresso, raridade, filtros)
   - **Roadmap/Backlog** (jogo mais próximo/fácil de platinar, notas e checklist por troféu)
   - **Amigos/Comparar** (comparação entre PSN IDs públicos)
   - **Perfil/Estatísticas** (métricas consolidadas do jogador)
3. **Organização Feature-Based:** tanto `apps/mobile` quanto módulos de domínio em `apps/api` e `packages/shared` seguem os domínios `trophies`, `library`, `roadmap`, `friends` e `profile`.
4. **Conformidade de marca e identidade visual:** proibido utilizar logos, ícones oficiais ou marcas registradas da Sony/PlayStation. Exibir de forma clara o aviso **"não afiliado à Sony"**. Identidade visual própria em dark mode first (`#0B0F1A`, `#2E6BFF`, ciano neon, tokens platina/ouro/prata/bronze, fontes `Rajdhani` e `Inter`).

## Alternativas Consideradas

1. **Incluir login NPSSO já no MVP:** rejeitado pelo alto risco de segurança, atrito de onboarding e escopo excessivo para a fundação.
2. **Organização técnica por camadas globais (`components/`, `screens/`, `services/`):** rejeitado por dificultar escalabilidade e isolamento por domínio funcional.

## Consequências

- **Positivas:** menor risco jurídico/LGPD no lançamento, entregas coesas por feature e identidade visual autoral forte sem violação de propriedade intelectual.
- **Negativas / Trade-offs:** perfis privados na PSN não terão dados acessíveis no MVP; recursos personalizados na nuvem (como sincronização multi-dispositivo autenticada) ficam para upgrades planejados.
