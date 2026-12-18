# Roadmap de Upgrades (Fases 2 e 3) — BePlatinum

- **Responsável:** `arquiteto-orquestrador`
- **Referências:** [fase-1-relatorio.md](file:///d:/Projetos/BePlatinum/docs/fase-1-relatorio.md), [consolidado.md](file:///d:/Projetos/BePlatinum/docs/security/consolidado.md), [vulnerabilidades.md](file:///d:/Projetos/BePlatinum/docs/security/vulnerabilidades.md)
- **Regra de Acionamento:** acionar cada agente somente quando a área dele mudar ([CLAUDE.md](file:///d:/Projetos/BePlatinum/CLAUDE.md)).

---

## Fase 2 — Infraestrutura, Hardening e Produto

> **Portão de Entrada Obrigatório:** o item **2.1** precisa estar 100% aprovado antes de qualquer deploy de homologação ou avanço para produção.

| ID | Entrega / Épico | Dono (Agente) | Dependências | Critério de Pronto (DoD) | Risco Principal |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **2.1** | **Portão de Entrada da Fase 2 (Postgres + Redis reais + Perfil Privado real)** | `devops-infra` *(apoio `qa-testes`, `integracao-psn`)* | Docker/WSL2 ou instâncias gerenciadas de PostgreSQL 16 e Redis 7 | Migrations aplicadas (`migrate deploy`), `PrivacyOptOut` + `deleteExpiredSnapshots` + `Redis.scan` + `INCREMENT_LUA` + `@fastify/rate-limit` + `EncryptedRedisSessionStore` testados em runtime; 1 teste controlado com `PSN_TEST_PRIVATE_ID` real validando `200 privacy="private"` / `403`. | Indisponibilidade de Docker local ou expiração do `PSN_NPSSO` durante setup. |
| **2.2** | **CI/CD, Segredos e Deploy de Homologação** | `devops-infra` | `2.1` | Pipeline rodando `typecheck`, `lint`, `test`, `audit:all`, `gitleaks` e build; API `/v1` publicada em HTTPS com `TRUST_PROXY` por CIDRs, `ENABLE_SWAGGER=false`, `PSN_SESSION_SECRET`, backups e alerta Discord/e-mail para rotação do NPSSO (`< 48h`). | Vazamento de variáveis ou misconfiguração de `TRUST_PROXY` atrás de proxy reverso. |
| **2.3** | **QA Automatizado & E2E (Maestro ou Detox)** | `qa-testes` | `2.1`, `2.2` | Cobertura unitária/integração consolidada, massa de dados determinística, suíte E2E cobrindo busca por PSN ID, filtros, `/game/[id]` e cenários de erro sem flakiness no CI. | *Flakiness* de emuladores Android/iOS em CI. |
| **2.4** | **Observabilidade e Rotina Operacional do NPSSO + Opt-Out** | `devops-infra` + `backend-api` | `2.1`, `2.2` | Métricas de cache hit/miss, orçamento global PSN, saúde via `x-health-token`, CLI/endpoint administrativo protegido para `optOut(psnId)` e procedimento documentado de rotação a cada 7–8 dias. | Esquecimento da rotação semanal do `NPSSO` da conta secundária. |
| **2.5** | **Hardening Pré-Release da API e Cliente (`Device Attestation`, `SPKI Pinning`, `Universal/App Links`, `OTA Code Signing`)** | `seguranca-mobile` + `seguranca-api-backend` *(impl. `backend-api`, `frontend-mobile`)* | `2.2` (domínio HTTPS) | Play Integrity / App Attest validado nas rotas `/v1/profiles/*`; pinning SPKI configurado; `apple-app-site-association` e `assetlinks.json` ativos; `eas.json` e `expo-updates` com `codeSigningCertificate`. | Quebra de clientes por rotação de certificado sem pin backup. |
| **2.6** | **Compliance, Supply Chain e Jurídico (`SBOM`, `SEC-30`, LGPD)** | `seguranca-privacidade-dependencias` + `frontend-mobile` | `2.2` | SBOM CycloneDX/SPDX + `THIRD-PARTY-NOTICES.md` gerados no CI; `android.blockedPermissions` e `ios.privacyManifests` no `app.json`; revisão jurídica final de `docs/privacidade.md` com dados de Controlador e DPO preenchidos. | Reprovação nas lojas por divergência entre manifesto nativo e política LGPD. |
| **2.7** | **Evolução Funcional: Roadmap/Backlog, Amigos/Comparar e Perfil Real** | `frontend-mobile` + `backend-api` | `2.1`, `2.3` | Persistência local segura (`expo-secure-store` / SQLite) para checklists/notas de platina; comparação real entre 2 PSN IDs públicos via BFF; estatísticas e paginação completa de jogos/troféus na aba Perfil e Troféus (substituindo mocks restantes). | Aumento de consumo da cota PSN ao comparar perfis em lote. |
| **2.8** | **Identidade Gamer Autoral e Animações 60 fps** | `diretor-arte-gamer` + `animacoes-motion` *(alinhados com `designer-ui-ux`)* | `2.7` | Conjunto completo de ícones SVG originais, ícone do app, splash e selos sem marcas Sony; `PlatinumUnlockAnimation`, barras e brilhos validados a 60 fps em aparelho modesto com suporte estrito a `Reduced Motion`. | Queda de frames em Android de entrada com efeitos de glow/blur. |

---

## Fase 3 — Lançamento Público e Evolução

| ID | Entrega / Épico | Dono (Agente) | Dependências | Critério de Pronto (DoD) | Risco Principal |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **3.1** | **Conformidade e Preparação de Lojas *(ativar perto do lançamento)*** | `release-lojas` | `2.5`, `2.6`, `2.8` | Metadados Apple App Store e Google Play revisados, aviso de não afiliação visível, classificação etária e formulários `App Privacy` / `Data Safety` consistentes com `docs/privacidade.md`. | Rejeição na App Review por menção indevida a marcas PlayStation/Sony. |
| **3.2** | **Beta Fechado (TestFlight / Google Play Internal Testing)** | `release-lojas` + `qa-testes` + `devops-infra` | `2.3`, `2.5`, `2.6`, `3.1` | Build `production`/`preview` EAS distribuído para testadores; telemetria de crash e consumo da conta de serviço monitorados por 7–14 dias sem regressões P0/P1. | Saturação de cota da conta única de serviço durante pico de testes. |
| **3.3** | **Release Público nas Lojas & Monitoramento Contínuo** | `release-lojas` + `devops-infra` | `3.2` | Aprovação nas lojas Android/iOS, SLA de rotação `NPSSO` operando, alertas ativos e política de resposta a incidentes validada. | Mudança unilateral da API interna ou WAF da Sony (`psn-api` quebra -> acionar Plano B `PSNAWP`). |
| **3.4** | **Login do Usuário (NPSSO / Alternativa Segura)** | `seguranca-auth-segredos` + `cacador-vulnerabilidades` + `backend-api` | `3.3` + **Novo Modelo de Ameaças obrigatório** | Novo ADR e auditoria Red Team aprovando arquitetura (isolamento de token em `expo-secure-store`, consentimento explícito, revogação instantânea e zero persistência indevida no backend). | Risco elevado de Phishing/ToS ou vazamento de sessão PSN de usuários finais. |
| **3.5** | **Notificações Push e Evolução de Produto** | `backend-api` + `frontend-mobile` + `animacoes-motion` | `3.3` | Alertas de novos jogos/metas, guias comunitários de platina e sincronização opcional entre dispositivos sob novas feature flags e migrations. | Custo de polling contínuo na PSN para notificações em background. |
