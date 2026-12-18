# Testes E2E Mobile com Maestro (Item 2.3)

- **Responsável:** `qa-testes` (com apoio de `frontend-mobile` e `devops-infra`)
- **Referência:** [ADR-005](file:///d:/Projetos/BePlatinum/docs/adrs/ADR-005-ci-github-actions-e-e2e-maestro.md), [roadmap.md](file:///d:/Projetos/BePlatinum/docs/roadmap.md), [apps/mobile/.maestro/README.md](file:///d:/Projetos/BePlatinum/apps/mobile/.maestro/README.md)
- **Status:** Fluxos YAML implementados em `apps/mobile/.maestro/` + workflow manual em `.github/workflows/e2e-maestro.yml` (desativado por padrão). A execução local no emulador Android exige apenas subir `apps/api` (`PSN_PROVIDER=mock`) + emulador Android + `maestro test`.

---

## 1. Fluxos Criados (`apps/mobile/.maestro/`)

1. **`01-busca-psn-id-e-jogos.yaml`:** abre a aba `Troféus`, busca `player_public_01`, valida lista de jogos (`Grand Theft Auto VI` / `NPWR21085_00`), filtro por plataforma (`PS5`) e filtro de texto.
2. **`02-detalhe-jogo-e-trofeus.yaml`:** abre `/game/NPWR21085_00`, valida troféu `"Vice Got a Price!"`, testa filtros de tipo e raridade e valida retorno pelo botão `Voltar`.
3. **`03-perfil-privado.yaml`:** busca `priv_player_01` e valida `EmptyState` `"Perfil privado"` (`trophies-private-state`).
4. **`04-estado-erro.yaml`:** valida erro de validação de entrada (`"ab"`) e resposta `404` (`not_found_user` -> `"Perfil não encontrado"` + `"Tentar novamente"`).
5. **`05-aviso-dados-desatualizados.yaml`:** busca `stale_player_01` (pré-semeado no backend em `NODE_ENV !== "production"` + `MockPsnProvider`) e valida banner `"Dados podem estar desatualizados (exibindo cache salvo)."` na lista de jogos e no detalhe do jogo.
6. **`06-estado-offline.yaml` (opcional com API parada):** valida `trophies-offline-banner` e `ErrorState` `"API indisponível ou offline"`.
7. **`07-perfil-estatisticas.yaml`:** abre a aba `Perfil`, busca `player_public_01`, valida KPIs reais + distribuição de troféus + aviso de não afiliação, e valida `priv_player_01` (`Perfil privado`).
8. **`08-comparar-perfis.yaml`:** abre a aba `Comparar`, compara `player_public_01` x `player_public_02` (validando `Jogos em comum`) e valida erro padronizado quando um perfil é privado.
9. **`09-roadmap-backlog-local.yaml`:** abre `Backlog`, cria `Astro Bot` no SQLite local, marca etapa do checklist e valida limpeza completa via modal de confirmação.

## 2. Estratégia de CI (`e2e-maestro.yml`)

- Mantido em workflow separado [.github/workflows/e2e-maestro.yml](file:///d:/Projetos/BePlatinum/.github/workflows/e2e-maestro.yml) com disparo exclusivamente manual (`workflow_dispatch`), sem rodar em push/PR até a etapa beta com build EAS `preview`.
