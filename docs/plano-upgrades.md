# Plano de Upgrades do BePlatinum (Fases 2 e 3)

Este documento estabelece o roadmap evolutivo após a conclusão da **Fase 1 (Fundação)** e da entrega do **MVP (consulta por PSN ID público nas 5 telas)**. A arquitetura da Fase 1 foi desenhada com `PsnProvider`, API `/v1`, feature flags e migrations justamente para viabilizar esses upgrades sem reescrita estrutural.

---

## Resumo das Fases

| Fase | Foco Principal | Pré-requisito / Gate |
| :--- | :--- | :--- |
| **Fase 1 (Atual)** | Fundação: arquitetura, design system, pesquisa PSN, scaffold e revisão de segurança | Aprovação do Passo 7 |
| **MVP (Pós-Fase 1)** | Implementação completa das 5 telas por PSN ID público + cache/resiliência | Fase 1 concluída |
| **Fase 2** | Login NPSSO seguro, sincronização em fila, notificações, QA E2E e DevOps/EAS | Auditoria de segurança NPSSO aprovada |
| **Fase 3** | Roadmap e guias colaborativos, inteligência de platina e escala/observabilidade | Base de usuários e moderação definidos |

---

## Fase 2 — Autenticação NPSSO Segura, Automação e Maturidade de Entrega

### 2.1 Login NPSSO (atrás de Feature Flag `psnNpssoLoginEnabled`)
- **Objetivo:** permitir que o usuário conecte sua própria conta para acessar jogos privados, lista de amigos autenticada e sincronização personalizada.
- **Pré-requisitos obrigatórios de segurança (`seguranca-auth-segredos`, `seguranca-mobile`, `seguranca-privacidade-dependencias`):**
  1. Consentimento explícito sobre riscos de uso de integração não oficial e escopo dos dados sincronizados (LGPD).
  2. Tokens sensíveis no mobile armazenados exclusivamente em **Keychain / Keystore** via `expo-secure-store` (nunca `AsyncStorage`).
  3. Criptografia em repouso no backend caso haja tokens de sessão delegada, com TTL curto, rotação e botão de revogação imediata ("Desconectar e apagar meus dados").
  4. Revisão dedicada pelo `cacador-vulnerabilidades` antes de ativar a flag `psnNpssoLoginEnabled` em produção.

### 2.2 Filas de Sincronização e Notificações
- **Filas no Redis (ex.: BullMQ):** sincronização assíncrona de bibliotecas extensas para não bloquear requisições HTTP e distribuir chamadas respeitando limites da PSN (`429`).
- **Notificações Push (Expo Notifications):**
  - Alertas de amigo que conquistou uma platina comparada.
  - Lembretes configuráveis de metas no Roadmap/Backlog.
  - Avisos de atualização de raridade ou correção de troféus marcados.

### 2.3 QA Automatizado Mobile (E2E)
- **Maestro ou Detox** integrado à esteira de CI para validar fluxos críticos das 5 telas:
  - Busca por PSN ID público e exibição de progresso.
  - Navegação fluida e verificação de estados offline/erro `429`.
  - Criação e marcação de checklist no Roadmap/Backlog.
  - Verificação visual de conformidade (aviso "não afiliado à Sony").

### 2.4 DevOps, EAS Build e EAS Update (OTA)
- Perfis completos no `eas.json` (`development`, `preview`, `production`) com assinaturas gerenciadas fora do repositório.
- Canais OTA (`preview`, `production`) com validação de `runtimeVersion` e rollback rápido de updates JS.
- Geração automática de **SBOM** (CycloneDX/SPDX) e `pnpm audit` bloqueante em CI para vulnerabilidades críticas.

---

## Fase 3 — Comunidade, Guias Colaborativos e Inteligência de Platina

### 3.1 Roadmap e Guias Colaborativos
- **Guias por jogo e por troféu:** estimativa de tempo até a platina, nota de dificuldade (1–10), quantidade mínima de jogadas e marcação explícita de **troféus perdíveis (missable)** ou **online/co-op**.
- **Contribuição da comunidade:** sugestões de dicas por troféu, sistema de votos de utilidade e fila de moderação/curadoria contra spam e spoilers.
- **Planejador Inteligente:** ordenação do backlog sugerindo a "próxima platina mais rápida/viável" com base nos troféus já obtidos pelo usuário.

### 3.2 Gamificação Avançada e Social
- Metas mensais/anuais de platinas, marcos personalizados (ex.: Platina #50) e comparação detalhada lado a lado com amigos (tempo médio, raridade média, gêneros favoritos).
- Cards compartilháveis gerados localmente sem marcas registradas da Sony.

### 3.3 Observabilidade, Escala e Migração de API
- Métricas de latência por endpoint `/v1`, taxa de cache hit no Redis e monitoramento de respostas `429` da PSN.
- Evolução controlada para `/v2` caso novos modelos de guias colaborativos exijam contratos incompatíveis com `/v1`, mantendo suporte temporário aos clientes antigos.
