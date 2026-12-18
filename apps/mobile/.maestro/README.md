# Testes E2E Mobile com Maestro (Item 2.3 — Emulador Android Local)

Estes fluxos testam o aplicativo `apps/mobile` contra a API local (`apps/api`) rodando com **`PSN_PROVIDER=mock`** (`MockPsnProvider`), mantendo determinismo total sem consumir cota da conta de serviço PSN.

## Pré-requisitos Locais (Windows)

1. **Android Studio + Emulador Android (AVD)** em execução (`adb devices` listando `emulator-5554`).
2. **Maestro CLI** instalado no sistema (`maestro --version`).
3. **API local rodando em modo `mock`:**
   - Em `apps/api/.env`: `PSN_PROVIDER=mock`, `NODE_ENV=development` (pré-semeia automaticamente o usuário `stale_player_01` para o fluxo `05`).
   - Iniciar na raiz: `npx pnpm@10 --filter @beplatinum/api dev`
4. **App mobile conectado à API local no emulador Android:**
   - Em `apps/mobile/.env`:
     ```env
     EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:3333
     EXPO_PUBLIC_USE_MOCKS=false
     EXPO_PUBLIC_DEFAULT_PSN_ID=player_public_01
     ```
   - Iniciar Expo no Android: `cd apps/mobile; .\node_modules\.bin\expo.cmd start --android`

## Execução dos Fluxos

- **Suíte padrão (com API local ativa em `http://localhost:3333` / `10.0.2.2:3333`):**
  ```powershell
  cd apps/mobile
  maestro test .maestro/01-busca-psn-id-e-jogos.yaml .maestro/02-detalhe-jogo-e-trofeus.yaml .maestro/03-perfil-privado.yaml .maestro/04-estado-erro.yaml .maestro/05-aviso-dados-desatualizados.yaml .maestro/07-perfil-estatisticas.yaml .maestro/08-comparar-perfis.yaml .maestro/09-roadmap-backlog-local.yaml
  ```
- **Novos fluxos do Item 2.4:**
  - `07-perfil-estatisticas.yaml` — consulta estatísticas reais (`player_public_01`) e estado privado (`priv_player_01`) na aba Perfil.
  - `08-comparar-perfis.yaml` — compara `player_public_01` x `player_public_02` (jogos em comum) e erro de perfil privado.
  - `09-roadmap-backlog-local.yaml` — cria jogo no backlog SQLite local, marca etapa e testa limpeza completa.
- **Fluxo offline (`06-estado-offline.yaml`) — pare a API local antes de rodar:**
  ```powershell
  maestro test .maestro/06-estado-offline.yaml
  ```
- **App ID:** por padrão usa `host.exp.exponent` (Expo Go). Em development build futuro, passe `-e MAESTRO_APP_ID=<package_id>`.
