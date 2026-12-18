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
| **2.4** | **Telas Reais (Perfil/Stats, Comparar, Backlog Local SQLite), Arte SVG Original e Animações 60 fps** | `arquiteto-orquestrador` + `frontend-mobile` + `backend-api` + `diretor-arte-gamer` + `animacoes-motion` | `2.1`, `2.2`, `2.3` | Endpoints `/v1/profiles/:psnId/stats` (somente cache) e `/compare/:targetPsnId` (chave simétrica + cota restrita); Backlog local versionado em `expo-sqlite` com backup JSON Zod; assets SVG/PNG autorais; animações 60 fps com `useReducedMotion` + haptics; fluxos Maestro `07`–`09`. | Saturação da conta de serviço pelo `/compare` ou arquivos de backup malformados. |
| **2.5** | **Observabilidade, Rotina Operacional do NPSSO + Hardening Pré-Release (`Device Attestation`, `SPKI Pinning`, `Universal/App Links`, `OTA Code Signing`)** | `devops-infra` + `seguranca-mobile` + `seguranca-api-backend` *(impl. `backend-api`, `frontend-mobile`)* | `2.2` (domínio HTTPS e contas Apple/Google) | Métricas cache hit/miss, endpoint/CLI admin de `optOut`, procedimento de rotação NPSSO `< 48h`, Play Integrity / App Attest, pinning SPKI, AASA/assetlinks e OTA `codeSigningCertificate`. | Exige domínio próprio e contas Apple/Google Developer. |
| **2.6** | **Compliance, Supply Chain e Jurídico (`SBOM`, `SEC-30`, LGPD)** | `seguranca-privacidade-dependencias` + `frontend-mobile` | `2.2` | SBOM CycloneDX/SPDX + `THIRD-PARTY-NOTICES.md` gerados no CI; `android.blockedPermissions` e `ios.privacyManifests` no `app.json`; revisão jurídica final de `docs/privacidade.md` com dados de Controlador e DPO preenchidos. | Reprovação nas lojas por divergência entre manifesto nativo e política LGPD. |
| **2.7** | **Validação Final Ao Vivo de `PSN_TEST_PRIVATE_ID` (Bloqueador de Release Adiado do Portão 2.1)** | `integracao-psn` + `devops-infra` + `qa-testes` | `2.1`, `PSN_TEST_PRIVATE_ID` | Execução isolada (≤ 6 chamadas na conta secundária em privacidade "somente eu") confirmando `200 privacy="private"` / `403` em `/titles` e `/trophies` sem gravar erro em cache nem vazar `accountId`. | Expiração do `PSN_NPSSO` da conta secundária antes do teste. |

---

## Fase 3 — Lançamento Público e Evolução

| ID | Entrega / Épico | Dono (Agente) | Dependências | Critério de Pronto (DoD) | Risco Principal |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **3.1** | **Conformidade e Preparação de Lojas *(ativar perto do lançamento)*** | `release-lojas` | `2.5`, `2.6`, `2.8` | Metadados Apple App Store e Google Play revisados, aviso de não afiliação visível, classificação etária e formulários `App Privacy` / `Data Safety` consistentes com `docs/privacidade.md`. | Rejeição na App Review por menção indevida a marcas PlayStation/Sony. |
| **3.2** | **Beta Fechado (TestFlight / Google Play Internal Testing)** | `release-lojas` + `qa-testes` + `devops-infra` | `2.3`, `2.5`, `2.6`, `3.1` | Build `production`/`preview` EAS distribuído para testadores; telemetria de crash e consumo da conta de serviço monitorados por 7–14 dias sem regressões P0/P1. | Saturação de cota da conta única de serviço durante pico de testes. |
| **3.3** | **Release Público nas Lojas & Monitoramento Contínuo** | `release-lojas` + `devops-infra` | `3.2` | Aprovação nas lojas Android/iOS, SLA de rotação `NPSSO` operando, alertas ativos e política de resposta a incidentes validada. | Mudança unilateral da API interna ou WAF da Sony (`psn-api` quebra -> acionar Plano B `PSNAWP`). |
| **3.4** | **Login do Usuário (NPSSO / Alternativa Segura)** | `seguranca-auth-segredos` + `cacador-vulnerabilidades` + `backend-api` | `3.3` + **Novo Modelo de Ameaças obrigatório** | Novo ADR e auditoria Red Team aprovando arquitetura (isolamento de token em `expo-secure-store`, consentimento explícito, revogação instantânea e zero persistência indevida no backend). | Risco elevado de Phishing/ToS ou vazamento de sessão PSN de usuários finais. |
| **3.5** | **Notificações Push e Evolução de Produto** | `backend-api` + `frontend-mobile` + `animacoes-motion` | `3.3` | Alertas de novos jogos/metas, guias comunitários de platina e sincronização opcional entre dispositivos sob novas feature flags e migrations. | Custo de polling contínuo na PSN para notificações em background. |
