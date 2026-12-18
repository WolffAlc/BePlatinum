# Auditoria de Segurança Mobile (OWASP MASVS / MASTG) — BePlatinum

- **Escopo:** `apps/mobile` (React Native `0.88.2` + Expo `~58.1.4` + Expo Router `~58.1.1` + TypeScript estrito)
- **Referência:** OWASP MASVS v2.x / MASTG
- **Status do app auditado:** Fase 1 (consulta pública por PSN ID via API `/v1` e modo mock local; sem autenticação NPSSO ou tokens de sessão ativos no cliente).
- **Resumo Executivo:**

| Severidade | Quantidade |
| --- | :---: |
| Crítica | 0 |
| Alta | 5 |
| Média | 3 |
| Baixa | 2 |
| **Total** | **10** |

---

## Controles Positivos Observados

Durante a inspeção estática dos arquivos do cliente mobile, foram confirmados os seguintes pontos positivos:

1. **Ausência de `AsyncStorage` e `console.log` com dados sensíveis:** Nenhuma referência a `@react-native-async-storage/async-storage` ou logs de depuração expondo credenciais/payloads foi encontrada em `apps/mobile/src/`.
2. **Isolamento da PSN no Backend (`ADR-002`):** O cliente não contém tokens PSN (`NPSSO`), secrets ou chamadas diretas aos domínios da PlayStation Network; toda comunicação externa configurada passa por `bePlatinumApi` (`apps/mobile/src/core/api/client.ts`).
3. **Validação de contrato na borda (`Zod`):** `fetchAndParse` (`apps/mobile/src/core/api/client.ts`, linhas 87–111) valida tanto respostas de erro (`ApiErrorResponseSchema`) quanto payloads de sucesso com schemas de `@beplatinum/shared`, além de aplicar `encodeURIComponent` nos segmentos dinâmicos de URL (linhas 116, 126, 148).
4. **Tipagem estrita:** `apps/mobile/tsconfig.json` (linhas 3–6) habilita `strict`, `noImplicitAny` e `noUncheckedIndexedAccess`.
5. **Timeout explícito de rede:** `fetchAndParse` aplica `AbortController` com timeout de `12_000 ms` (`apps/mobile/src/core/config.ts:5`, `client.ts:50-51`).

---

## Achados de Segurança

### MOB-01 — Fallback para HTTP em texto claro (`http://localhost:3333`) e ausência de bloqueio explícito de cleartext traffic
- **Severidade:** Alta
- **Referência MASVS:** `MASVS-NETWORK-1`, `MASVS-NETWORK-2`
- **Local:**
  - `apps/mobile/src/core/config.ts`, linha 2 (`apiBaseUrl: (process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:3333").replace(/\/+$/, ""),`)
  - `apps/mobile/.env.example`, linha 2 (`EXPO_PUBLIC_API_BASE_URL=http://localhost:3333`)
  - `apps/mobile/src/core/api/client.ts`, linha 55 (`fetch(\`${APP_CONFIG.apiBaseUrl}${path}\`, ...)`)
  - `apps/mobile/app.json`, linhas 11–23 (ausência de política explícita de `usesCleartextTraffic: false` / `NSAppTransportSecurity`)
- **Risco:** Caso `EXPO_PUBLIC_API_BASE_URL` não seja injetada no build de release ou seja configurada com `http://`, o app executará requisições em texto claro (cleartext HTTP) ou tentará conectar a `http://localhost:3333` em dispositivos finais. Além disso, sem configuração nativa restringindo cleartext no Android (`usesCleartextTraffic="false"` / `network_security_config.xml`) e ATS restritivo no iOS, o binário não impõe TLS em nível de sistema operacional para tráfego acidental em `http://`, abrindo brecha para interceptação e manipulação (MitM).
- **Correção recomendada:**
  1. Validar `APP_CONFIG.apiBaseUrl` na inicialização: quando `!__DEV__`, exigir protocolo `https://` estrito (lançando erro de configuração no boot ou bloqueando requisições não-HTTPS em `fetchAndParse`).
  2. Remover o fallback `http://localhost:3333` fora de `__DEV__`.
  3. Adicionar `expo-build-properties` em `apps/mobile/app.json` (ou `app.config.ts`) configurando `android.usesCleartextTraffic: false` e garantindo que iOS ATS não habilite `NSAllowsArbitraryLoads`.

---

### MOB-02 — Rota de desenvolvimento `/dev/components` e links de navegação expostos em produção
- **Severidade:** Alta
- **Referência MASVS:** `MASVS-CODE-2`, `MASVS-RESILIENCE-3`
- **Local:**
  - `apps/mobile/src/app/_layout.tsx`, linha 69 (`<Stack.Screen name="dev/components" />`)
  - `apps/mobile/src/app/dev/components.tsx`, linhas 1–6 (rota registrada sem guarda de ambiente)
  - `apps/mobile/src/features/home/home-screen.tsx`, linhas 43–49 (`Button` `"Componentes"` navegando para `/dev/components`)
  - `apps/mobile/src/features/profile/profile-screen.tsx`, linhas 216–221 (`Button` `"Abrir Galeria do Design System (/dev/components)"` navegando para `/dev/components`)
- **Risco:** A rota `/dev/components` permanece compilada, acessível na interface de usuário (Home e Perfil) e alcançável diretamente por deep link (`beplatinum://dev/components`) em builds de produção. Isso expõe telas internas de diagnóstico/Design System e dados mockados aos usuários finais, aumentando a superfície de ataque e violando o princípio de remoção de funcionalidades de debug em release.
- **Correção recomendada:**
  1. Condicionar os botões em `HomeScreen` e `ProfileScreen` com `{__DEV__ ? <Button ... /> : null}`.
  2. Proteger `apps/mobile/src/app/dev/components.tsx` (e/ou registrar a `<Stack.Screen name="dev/components" />` apenas em `__DEV__`) retornando `<Redirect href="/" />` ou `null` quando `!__DEV__`.
  3. Idealmente, excluir rotas e features `dev/` do bundle de produção via configuração de bundler/Metro ou build-time route filtering.

---

### MOB-03 — `USE_MOCKS` e alternância manual (`Mocks` vs `API`) acessíveis em runtime fora de desenvolvimento
- **Severidade:** Alta
- **Referência MASVS:** `MASVS-CODE-2`, `MASVS-AUTH-2`
- **Local:**
  - `apps/mobile/src/core/config.ts`, linha 3 (`defaultUseMocks: process.env.EXPO_PUBLIC_USE_MOCKS === "true",`)
  - `apps/mobile/src/core/api/psn-queries.ts`, linhas 16–40 (`DataSourceProvider` expondo `setUseMocks`) e linhas 179, 195, 215 (desvio para `mockProfileResponse`, `mockTitlesResponse`, `mockTrophiesResponse`)
  - `apps/mobile/src/features/trophies/trophies-screen.tsx`, linhas 144–150 (`FilterChip` `"Mocks"` / `"API"` alternando `setUseMocks(!useMocks)`) e linhas 262–269 (`Button` `"Usar dados mockados (USE_MOCKS)"`)
- **Risco:** Em builds de produção, qualquer usuário pode alternar a fonte de dados do aplicativo para mocks locais em runtime (`setUseMocks(true)`), substituindo respostas autênticas da API `/v1` por dados sintéticos embutidos no bundle (`src/mocks/data.ts`), além de manter código morto/dados fictícios no binário de release.
- **Correção recomendada:**
  1. Trancar `useMocks` para `false` quando `!__DEV__` (ignorando `EXPO_PUBLIC_USE_MOCKS` e transformando `setUseMocks` em no-op em produção).
  2. Ocultar o `FilterChip` `"Mocks" / "API"` e o botão `"Usar dados mockados (USE_MOCKS)"` em `TrophiesScreen` quando `!__DEV__`.
  3. Avaliar remoção ou lazy-isolation dos arquivos em `src/mocks/` para builds de produção.

---

### MOB-04 — Ausência de `eas.json`, política de Code Signing para OTA (EAS Update) e configuração explícita de Hermes/R8/sourcemaps
- **Severidade:** Alta
- **Referência MASVS:** `MASVS-RESILIENCE-1`, `MASVS-CODE-1`, `MASVS-CODE-4`
- **Local:**
  - `apps/mobile/` (ausência do arquivo `eas.json`)
  - `apps/mobile/app.json`, linhas 1–45 (sem seção `updates`, `runtimeVersion`, `codeSigningCertificate`, `codeSigningMetadata`, `jsEngine` ou plugin `expo-build-properties`)
  - `apps/mobile/package.json`, linhas 5–37 (ausência de `expo-build-properties` e `expo-updates`)
- **Risco:**
  - **Perfis de build e segredos de ambiente:** Sem `eas.json`, não existem perfis isolados (`development`, `preview`, `production`) garantindo variáveis `EXPO_PUBLIC_*` seguras, separação de bundle IDs/signing e flags de release.
  - **Integridade de OTA (EAS Update):** Caso `expo-updates` seja habilitado sem **Code Signing** assimétrico (`codeSigningCertificate` + `codeSigningMetadata`), um comprometimento no pipeline ou CDN permitiria entrega de bundles JavaScript não assinados e arbitrários aos dispositivos.
  - **Proteção do bundle e binário:** Embora Hermes seja o padrão no Expo moderno, não há declaração explícita auditável (`jsEngine: "hermes"`), nem configuração de **R8/ProGuard** (`enableProguardInReleaseBuilds: true` e `enableShrinkResourcesInReleaseBuilds: true` no Android), nem política documentada impedindo exposição de sourcemaps públicos em produção.
- **Correção recomendada:**
  1. Criar `apps/mobile/eas.json` com perfis `development`, `preview` e `production`, garantindo em `production`: `EXPO_PUBLIC_USE_MOCKS=false`, `EXPO_PUBLIC_API_BASE_URL=https://...` e distribuição assinada.
  2. Configurar `expo-build-properties` em `app.json`/`app.config.ts` habilitando `android.enableProguardInReleaseBuilds: true`, `android.enableShrinkResourcesInReleaseBuilds: true` e `android.usesCleartextTraffic: false`.
  3. Definir explicitamente `"jsEngine": "hermes"` em `app.json` e garantir em CI que sourcemaps não sejam empacotados como assets públicos do app (apenas enviados a serviço privado de observabilidade, se houver).
  4. Caso OTA via **EAS Update** seja ativado, exigir `runtimeVersion` (`policy: "appVersion"` ou `"fingerprint"`) e **EAS Update Code Signing** obrigatório com chave privada mantida fora do repositório (HSM/CI secret).

---

### MOB-05 — Deep link `scheme: "beplatinum"` e parâmetros da rota `/game/[id]` sem validação/sanitização
- **Severidade:** Alta
- **Referência MASVS:** `MASVS-PLATFORM-1`, `MASVS-CODE-4`
- **Local:**
  - `apps/mobile/app.json`, linha 8 (`"scheme": "beplatinum"`)
  - `apps/mobile/src/app/game/[id].tsx`, linhas 1–6 (rota dinâmica exposta ao deep linking)
  - `apps/mobile/src/features/trophies/game-detail-screen.tsx`, linhas 27–36 (`useLocalSearchParams` extraindo `id`, `psnId`, `serviceName`, `title` sem schema Zod) e linha 65 (`title={params.title ?? gameId}`)
- **Risco:** Como `app.json` registra o custom URL scheme `beplatinum://`, qualquer aplicativo ou link externo pode abrir `beplatinum://game/<id>?psnId=...&serviceName=...&title=...` com parâmetros arbitrários. Em `GameDetailScreen`, `id` e `psnId` não passam por `PsnIdSchema` nem por validação de formato de `communicationId`, permitindo:
  - Disparo forçado de requisições arbitrárias à API `/v1` via links externos (abuso de cota/rate-limit do dispositivo);
  - Spoofing visual do título exibido no `Header` via `params.title`;
  - Risco inerente a custom schemes (`beplatinum://`) de **link hijacking** por outros apps maliciosos instalados no mesmo aparelho (já que custom schemes não possuem verificação criptográfica de domínio).
- **Correção recomendada:**
  1. Validar todos os parâmetros recebidos por `useLocalSearchParams` em `GameDetailScreen` usando Zod (`PsnIdSchema` para `psnId`, padrão estrito para `gameId` como `^[A-Za-z0-9_-]{3,32}$`, e enum `TrophyServiceNameSchema` para `serviceName`), exibindo `ErrorState` seguro caso inválidos.
  2. Não confiar em `params.title` vindo da URL para renderização crítica — limitar tamanho/caracteres ou obter o título oficial a partir do cache/resposta da API `/v1`.
  3. Para deep links externos em produção, migrar para **Universal Links** (iOS `associatedDomains` + AASA) e **Android App Links** (`intentFilters` com `autoVerify: true` + `assetlinks.json`), restringindo os caminhos aceitos.

---

### MOB-06 — Ausência de Certificate Pinning (SSL/TLS Pinning) na camada HTTP do cliente
- **Severidade:** Média
- **Referência MASVS:** `MASVS-NETWORK-2`
- **Local:**
  - `apps/mobile/src/core/api/client.ts`, linhas 55–59 (`fetch` padrão sem verificação de pino)
  - `apps/mobile/package.json`, linhas 5–37 (nenhuma dependência ou plugin nativo de SSL/SPKI pinning)
- **Risco:** O aplicativo confia em toda a cadeia de Autoridades Certificadoras (CAs) instalada no sistema operacional do dispositivo. Em aparelhos com proxy corporativo/malicioso instalado no trust store do usuário ou comprometidos, um atacante em posição MitM pode interceptar ou adulterar o tráfego entre o app e a API `/v1` — risco que escala para crítico na Fase 2 caso tokens de sessão ou autenticação NPSSO transitem pela API.
- **Correção recomendada:**
  1. Implementar **SPKI / Public Key Pinning** para o domínio da API `/v1` em produção (com **pelo menos 1 pino principal + 1 pino de backup** para suportar rotação de certificado sem indisponibilidade), usando módulo nativo compatível com Expo Dev Client / CNG (`react-native-ssl-public-key-pinning` ou `NetworkSecurityConfig` no Android + `TrustKit`/pinning nativo no iOS).
  2. Manter bypass de pinning exclusivamente condicionado a `__DEV__` para inspeção local em desenvolvimento.

---

### MOB-07 — Ausência de `expo-secure-store`, proteção contra `AsyncStorage` e `android.allowBackup: false`
- **Severidade:** Média
- **Referência MASVS:** `MASVS-STORAGE-1`, `MASVS-STORAGE-2`
- **Local:**
  - `apps/mobile/package.json`, linhas 5–37 (sem `expo-secure-store`)
  - `apps/mobile/app.json`, linhas 15–23 (sem configuração desabilitando backup automático do Android)
  - `apps/mobile/eslint.config.js`, linhas 1–10 (sem regra bloqueando importação de `AsyncStorage`)
  - `apps/mobile/src/app/_layout.tsx`, linhas 22–32 (`QueryClient` com `gcTime: 1000 * 60 * 30` em memória)
  - `apps/mobile/src/features/roadmap/roadmap-screen.tsx`, linhas 16, 37–39 (`notes` atualmente só em `useState`, mas planejado para persistência local no roadmap da Fase 1)
- **Risco:** Embora no estado atual não haja uso de `AsyncStorage`, não existe controle preventivo (ESLint / wrapper aprovado) impedindo que futuras implementações de persistência do `Roadmap` ou de tokens da Fase 2 gravem dados sensíveis ou identificadores em `AsyncStorage` / SQLite sem criptografia. Além disso, no Android, `allowBackup` padrão (`true`) permite extração de arquivos locais via ADB/cloud backup caso persistência local seja adicionada.
- **Correção recomendada:**
  1. Adicionar regra `no-restricted-imports` em `apps/mobile/eslint.config.js` proibindo `@react-native-async-storage/async-storage` para armazenamento de credenciais, sessões ou PII.
  2. Quando houver qualquer token/segredo/identificador sensível local, utilizar exclusivamente `expo-secure-store` (Keychain no iOS com `WHEN_UNLOCKED_THIS_DEVICE_ONLY` ou `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`; Keystore/EncryptedSharedPreferences no Android).
  3. Configurar `allowBackup: false` no `AndroidManifest.xml` (via plugin de build/CNG) antes de persistir dados do usuário em disco.

---

### MOB-08 — Risco de exposição via variáveis `EXPO_PUBLIC_*`, ausência de `.env.example` na raiz e disparo automático com `defaultPsnId`
- **Severidade:** Média
- **Referência MASVS:** `MASVS-STORAGE-1`, `MASVS-CODE-1`
- **Local:**
  - `apps/mobile/src/core/config.ts`, linhas 1–6 (`EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_USE_MOCKS`, `EXPO_PUBLIC_DEFAULT_PSN_ID`)
  - `apps/mobile/.env.example`, linhas 1–8 (inexistente na raiz do monorepo; presente apenas em `apps/mobile/.env.example`)
  - `apps/mobile/src/features/trophies/trophies-screen.tsx`, linhas 81–82 (`useState(APP_CONFIG.defaultPsnId)` iniciando consulta automática à API ao montar a tela)
- **Risco:** Qualquer variável `EXPO_PUBLIC_*` é embutida em texto claro no bundle JS distribuído nas lojas e facilmente extraível por engenharia reversa. Apesar de as variáveis atuais serem públicas, não há validação nem alerta de governança impedindo inserção acidental de chaves privadas com prefixo `EXPO_PUBLIC_`. Adicionalmente, definir um `defaultPsnId` (`player_public_01`) em produção gera chamadas automáticas e desnecessárias contra a API `/v1` sempre que qualquer usuário abre a aba Troféus.
- **Correção recomendada:**
  1. Documentar em `apps/mobile/.env.example` e em check de CI que variáveis `EXPO_PUBLIC_*` são públicas e **jamais** podem armazenar segredos, API keys privadas ou tokens PSN.
  2. Validar `APP_CONFIG` com schema Zod na inicialização.
  3. Em produção, inicializar `activePsnId` vazio (`""`) caso nenhum perfil tenha sido buscado pelo usuário, evitando tráfego automático com `player_public_01`.

---

### MOB-09 — Endurecimento de `TextInput` (`maxLength`/`spellCheck`) e sanitização de mensagens de erro em `GameDetailScreen`
- **Severidade:** Baixa
- **Referência MASVS:** `MASVS-CODE-4`, `MASVS-PLATFORM-1`
- **Local:**
  - `apps/mobile/src/components/search-input.tsx`, linhas 40–60 (`TextInput` sem `maxLength` e sem `spellCheck={false}`)
  - `apps/mobile/src/features/roadmap/roadmap-screen.tsx`, linhas 240–258 (`TextInput` multiline de anotações sem `maxLength`)
  - `apps/mobile/src/features/trophies/game-detail-screen.tsx`, linhas 91–96 (`trophiesQuery.error instanceof Error ? trophiesQuery.error.message : ...` exibido diretamente na UI)
- **Risco:** Campos de texto sem `maxLength` permitem colagem de payloads muito grandes (impacto em memória/layout e armazenamento futuro), e a ausência de `spellCheck={false}` pode enviar texto digitado ao dicionário/sugestão do teclado em campos de identificador. Em `GameDetailScreen`, erros não tratados pelo mapeamento de UI exibem `error.message` bruto na tela (diferente de `TrophiesScreen`, que usa `getErrorCopy`).
- **Correção recomendada:**
  1. Adicionar `maxLength` apropriado em `SearchInput` (prop opcional configurada para `16` no input de `PSN ID` e `100` no filtro local) e em `RoadmapScreen` (ex.: `1000` caracteres), além de `spellCheck={false}` para campos de ID.
  2. Reutilizar um helper centralizado de mapeamento seguro de erros (`getErrorCopy`) em `GameDetailScreen` para nunca expor mensagens técnicas brutas ao usuário.

---

### MOB-10 — Postura explícita de permissões mínimas (`AndroidManifest`), `privacyManifests` (iOS) e proteção visual em background
- **Severidade:** Baixa
- **Referência MASVS:** `MASVS-PLATFORM-1`, `MASVS-STORAGE-2`
- **Local:**
  - `apps/mobile/app.json`, linhas 11–23 (`ios` e `android` sem `android.blockedPermissions` nem `ios.privacyManifests`)
- **Risco:** No fluxo CNG (Continuous Native Generation) do Expo, dependências nativas transitivas podem adicionar permissões no Android que não são necessárias ao app. No iOS, a App Store exige `privacyManifests` (`PrivacyInfo.xcprivacy`) caso APIs de categoria obrigatória sejam usadas por SDKs nativos. Além disso, para evoluções futuras com dados sensíveis/autenticados, não há proteção contra captura de tela ou snapshot em background.
- **Correção recomendada:**
  1. Auditar periodicamente o resultado de `npx expo prebuild` em CI e configurar `android.blockedPermissions` em `app.json` para bloquear permissões não utilizadas.
  2. Declarar `ios.privacyManifests` em `app.json` conforme auditoria das bibliotecas nativas empacotadas.
  3. Planejar ofuscação de snapshot em background / bloqueio de captura (`expo-screen-capture` ou overlay no `AppState`) caso a Fase 2 introduza telas autenticadas ou dados privados.

---

## Checklist de Requisitos Obrigatórios (OWASP MASVS — Mobile React Native + Expo)

### 1. Armazenamento Local & Segredos (`MASVS-STORAGE`)
- [ ] **Proibição de `AsyncStorage` para dados sensíveis:** Garantido via regra ESLint (`no-restricted-imports`) e code review; nenhum token, NPSSO, credencial ou PII pode ser gravado em `AsyncStorage`, `MMKV` sem criptografia ou arquivos planos.
- [ ] **`expo-secure-store` obrigatório para segredos:** Qualquer token de sessão ou credencial futura (Fase 2) deve usar `expo-secure-store` com `keychainAccessible` restrito (`WHEN_UNLOCKED_THIS_DEVICE_ONLY` ou `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`).
- [ ] **Nenhum segredo no bundle (`EXPO_PUBLIC_*`):** Proibido armazenar API keys privadas, tokens PSN ou secrets em variáveis `EXPO_PUBLIC_*` ou literais no código-fonte.
- [ ] **Sem dados sensíveis em logs:** Proibido `console.log` / `console.debug` com tokens, headers, payloads privados ou PII em código de produção (remover/desabilitar logs em release).
- [ ] **Backup desabilitado no Android:** Configurar `allowBackup: false` via plugin/configuração nativa antes de persistir dados locais do usuário.
- [ ] **Higiene de cache em memória:** Configurar `QueryClient` para limpar cache sensível no logout/troca de usuário (quando houver autenticação na Fase 2).

### 2. Rede, TLS & Certificate Pinning (`MASVS-NETWORK`)
- [ ] **HTTPS obrigatório em produção:** Bloquear qualquer requisição `http://` quando `!__DEV__`, removendo fallback para `http://localhost:3333` fora de desenvolvimento.
- [ ] **Bloqueio de cleartext no SO:** Configurar `android.usesCleartextTraffic: false` (via `expo-build-properties`) e manter iOS App Transport Security (ATS) estrito sem `NSAllowsArbitraryLoads`.
- [ ] **Certificate / SPKI Pinning:** Implementar pinning de chave pública para o domínio da API `/v1` em produção com no mínimo **2 pinos** (ativo + backup de rotação), obrigatório antes da Fase 2.
- [ ] **Backend-only PSN (`ADR-002`):** Manter zero comunicação direta do mobile com endpoints da PlayStation Network.

### 3. Plataforma, Deep Links & UI (`MASVS-PLATFORM`)
- [ ] **Validação estrita de Deep Links:** Validar todos os parâmetros de rota (`useLocalSearchParams` em `/game/[id]` e futuras rotas) com **Zod** antes de usar em queries ou UI.
- [ ] **Universal Links / App Links em produção:** Migrar links externos críticos do custom scheme `beplatinum://` para Universal Links (iOS) e App Links verificados (`autoVerify: true` no Android).
- [ ] **Endurecimento de `TextInput`:** Definir `maxLength`, `autoCorrect={false}`, `spellCheck={false}` em campos de ID e `secureTextEntry` para qualquer entrada confidencial futura.
- [ ] **Permissões mínimas & Privacy Manifest:** Auditar `AndroidManifest.xml` gerado pelo CNG (`blockedPermissions`) e manter `ios.privacyManifests` atualizado em `app.json`.

### 4. Qualidade de Código, Hardening do Bundle & EAS (`MASVS-CODE` / `MASVS-RESILIENCE`)
- [ ] **Remoção de rotas/toggles de debug em release:** Proteger `/dev/components` e desabilitar `USE_MOCKS` / UI de troca `Mocks/API` quando `!__DEV__`.
- [ ] **Configuração formal de `eas.json`:** Separar perfis `development`, `preview` e `production` com variáveis de ambiente auditadas e `EXPO_PUBLIC_USE_MOCKS=false` em `production`.
- [ ] **Proteção do bundle e binário:** Garantir `jsEngine: "hermes"` (bytecode Hermes), **R8/ProGuard** (`enableProguardInReleaseBuilds: true` e `enableShrinkResourcesInReleaseBuilds: true` no Android) e não inclusão de sourcemaps públicos no artefato final.
- [ ] **Integridade de OTA (EAS Update):** Caso OTA seja habilitado, exigir `runtimeVersion` consistente e **EAS Update Code Signing** obrigatório com chave privada protegida fora do repositório.
- [ ] **Mensagens de erro seguras:** Exibir apenas erros mapeados e amigáveis na UI (sem stack traces, códigos internos ou mensagens brutas de exceção).

---

## Revisão Focada — Item 2.4 (2026-12-18)

- **Escopo auditado:** Alterações do item 2.4 (`apps/mobile/package.json`, `apps/mobile/app.json`, `packages/shared/src/domain/backlog.ts`, `apps/mobile/src/core/storage/backlog-db.ts`, `apps/mobile/src/core/storage/backlog-backup.ts`, `apps/mobile/src/core/api/client.ts`, `apps/mobile/src/core/api/error-copy.ts`, `apps/mobile/src/core/api/psn-queries.ts`, `apps/mobile/src/core/config.ts`, `apps/mobile/src/features/roadmap/roadmap-screen.tsx`, `apps/mobile/src/features/profile/profile-screen.tsx`, `apps/mobile/src/features/friends/friends-screen.tsx`, `apps/mobile/src/app/dev/components.tsx`, `apps/mobile/src/features/dev/components-gallery-screen.tsx`, `docs/privacidade.md`).
- **Resumo da Revisão Focada (Item 2.4):**

| Severidade | Quantidade |
| --- | :---: |
| Crítica | 0 |
| Alta | 0 |
| Média | 0 |
| Baixa | 3 |
| **Total** | **3** |

### Conformidades Comprovadas

1. **SQLite local (`apps/mobile/src/core/storage/backlog-db.ts`, `apps/mobile/app.json`):**
   - **Consultas parametrizadas:** Todas as operações com entrada dinâmica (`listItems`, `createItem`, `updateItemFields`, `addStep`, `toggleStep`, `deleteItem`, `replaceAllFromBackup`) utilizam placeholders `?` com array de parâmetros vinculado (linhas 140–436), sem interpolação de entrada do usuário em SQL.
   - **Migração versionada:** `runMigrations` habilita `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`, consulta `PRAGMA user_version` (linhas 46–48), executa DDL idempotente (`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`) e grava `PRAGMA user_version = 1` (linhas 50–76).
   - **Backup Android desabilitado:** `apps/mobile/app.json` linha 17 define explicitamente `"allowBackup": false`.
   - **Ausência de tokens/segredos no SQLite:** As tabelas `backlog_items` e `backlog_steps` armazenam apenas metas de jogos, status, progresso, etapas e notas pessoais; nenhum cookie `npsso`, token de sessão ou credencial é gravado. As novas dependências (`expo-sqlite`, `expo-haptics`, `expo-file-system`, `expo-sharing`, `expo-document-picker`) estão restritas ao fluxo local do Backlog/UI.
2. **Importação e aviso de backup (`packages/shared/src/domain/backlog.ts`, `apps/mobile/src/core/storage/backlog-backup.ts`, `apps/mobile/src/features/roadmap/roadmap-screen.tsx`):**
   - **Limite de tamanho:** `BACKLOG_BACKUP_MAX_BYTES = 512 * 1024` (512 KB) é verificado em `importBacklogBackup` quando `asset.size` está presente (`backlog-backup.ts:95`) e de forma autoritativa em bytes UTF-8 por `parseBacklogBackupJson` (`backlog.ts:75-84`).
   - **Proteção contra prototype pollution:** `hasForbiddenKeys` (`backlog.ts:50-65, 93-95`) rejeita chaves `"__proto__"`, `"constructor"` e `"prototype"` antes do parse Zod.
   - **Versão de schema e validação Zod:** `BacklogBackupV1Schema` exige `schemaVersion: z.literal(1)`, `app: z.literal("beplatinum")`, `exportedAt: z.string().datetime()`, limites de coleção (`max(200)` itens, `max(100)` passos/item, `notes.max(2000)`) e padrão estrito de `titleId` (`^NPWR\d{5}_\d{2}$`).
   - **Aviso na UI sobre notas em texto claro:** Exibido no card informativo da tela (`roadmap-screen.tsx:263-274`), no rótulo do campo de notas (`roadmap-screen.tsx:731`), no banner pós-exportação (`roadmap-screen.tsx:187`), no título do diálogo de compartilhamento (`backlog-backup.ts:69`) e na seção de privacidade do Perfil (`profile-screen.tsx:450-451`).
3. **Documentação de privacidade (`docs/privacidade.md`):**
   - Declara explicitamente nas linhas 66 e 89–90 que o banco SQLite local (`beplatinum_backlog.db`) **não possui criptografia adicional em repouso** (protegido por sandbox do SO e `android.allowBackup=false`), que os dados do Backlog **nunca são enviados ao servidor** e que o arquivo `.json` exportado contém anotações em texto legível.
4. **URLs `http://` e controles `MOCK_*` / dev-only:**
   - **Zero `http://` fora de dev:** `apps/mobile/src/core/config.ts` (linhas 4–21) restringe o fallback `http://localhost:3333` a `IS_DEV`, exige `https://` em `ApiBaseUrlSchema` quando `!IS_DEV`, `client.ts:54-59` bloqueia requisições sem `apiBaseUrl` válido e `app.json:46` define `android.usesCleartextTraffic: false`. Nenhuma outra string `http://` foi encontrada em `apps/mobile/src/`.
   - **Trava de runtime em `USE_MOCKS` e `/dev/components`:** `psn-queries.ts:36-40` trava `useMocks` em `false` e transforma `setUseMocks` em no-op quando `!APP_CONFIG.isDev`; `config.ts:23, 30` zera `defaultPsnId` e `defaultUseMocks` fora de dev; `profile-screen.tsx:411-418` e `_layout.tsx:71` condicionam a rota `/dev/components` a `__DEV__`; e `dev/components.tsx:6-8` redireciona para `/` se `!__DEV__`.
   - **Tratamento padronizado de erros:** `profile-screen.tsx:128` e `friends-screen.tsx:145` utilizam `mapApiErrorToCopy` (`error-copy.ts`), evitando exposição de stack traces.

### Achados de Segurança (Item 2.4)

#### MOB-24-01 — Endurecimento de schema estrito, unicidade de IDs e tratamento de erro na importação de backup
- **Severidade:** Baixa
- **Referência MASVS:** `MASVS-CODE-4`, `MASVS-STORAGE-2`
- **Local:**
  - `packages/shared/src/domain/backlog.ts`, linhas 12–47 (`BacklogStepSchema`, `BacklogItemSchema`, `BacklogBackupV1Schema`)
  - `apps/mobile/src/core/storage/backlog-backup.ts`, linhas 95–108 (`asset.size` opcional antes de `pickedFile.text()`)
  - `apps/mobile/src/features/roadmap/roadmap-screen.tsx`, linhas 195–210 (`handleImport` chamando `backlogStorage.replaceAllFromBackup(res.items)` sem `try/catch`)
- **Risco:** `BacklogBackupV1Schema` utiliza `z.object(...)` padrão (que descarta chaves desconhecidas em vez de rejeitar arquivos fora do contrato estrito com `.strict()`) e não valida unicidade de `item.id` nem `step.id`. Um JSON não confiável contendo dois itens com o mesmo `id` passa por `parseBacklogBackupJson`, dispara `UNIQUE constraint failed` no `INSERT` em `backlog-db.ts:404-435` (revertido com segurança pela transação SQLite) e gera uma rejeição de promise não tratada em `handleImport` em vez de feedback amigável. Adicionalmente, caso `DocumentPicker` retorne `asset.size === undefined`, `pickedFile.text()` carrega o arquivo inteiro em memória antes da validação de 512 KB.
- **Correção sugerida:**
  1. Aplicar `.strict()` em `BacklogStepSchema`, `BacklogItemSchema` e `BacklogBackupV1Schema` e validar unicidade de `item.id` e `step.id` via `.superRefine(...)`.
  2. Verificar `pickedFile.size` (quando disponível na instância `File` de `expo-file-system`) antes de chamar `pickedFile.text()` em `importBacklogBackup`.
  3. Envolver `backlogStorage.replaceAllFromBackup(res.items)` (e demais operações de escrita em `RoadmapScreen`) em `try/catch` exibindo `setFeedbackMessage({ ok: false, ... })`.

---

#### MOB-24-02 — Arquivo temporário de backup exportado em `Paths.cache` sem remoção após compartilhamento
- **Severidade:** Baixa
- **Referência MASVS:** `MASVS-STORAGE-2`
- **Local:**
  - `apps/mobile/src/core/storage/backlog-backup.ts`, linhas 58–75 (`new File(Paths.cache, ...)` seguido de `Sharing.shareAsync(file.uri, ...)`)
- **Risco:** Ao exportar o Backlog, um arquivo `.json` contendo anotações pessoais em texto claro é gravado em `Paths.cache` com timestamp (`beplatinum-backlog-${Date.now()}.json`) e nunca é removido após o retorno de `Sharing.shareAsync` ou em falhas subsequentes. Embora protegido pelo sandbox do aplicativo e por `android.allowBackup=false`, múltiplos backups permanecem acumulados no diretório de cache do app por tempo indeterminado.
- **Correção sugerida:** Sobrescrever um nome fixo ou remover o arquivo temporário em bloco `finally` após o encerramento de `Sharing.shareAsync` (quando suportado pelo fluxo de compartilhamento da plataforma, ou limpando arquivos `beplatinum-backlog-*.json` antigos no cache antes/depois da exportação).

---

#### MOB-24-03 — Import estático de `MOCK_GAMES` e `MOCK_USER_PROFILE` na rota `/dev/components` mantém `src/mocks/data.ts` no bundle de produção
- **Severidade:** Baixa
- **Referência MASVS:** `MASVS-CODE-2`, `MASVS-RESILIENCE-3`
- **Local:**
  - `apps/mobile/src/app/dev/components.tsx`, linha 3 (`import { ComponentsGalleryScreen } from "@/features/dev/components-gallery-screen";`)
  - `apps/mobile/src/features/dev/components-gallery-screen.tsx`, linha 26 (`import { MOCK_GAMES, MOCK_USER_PROFILE } from "@/mocks/data";`)
- **Risco:** Embora a rota `/dev/components` esteja bloqueada em runtime fora de desenvolvimento (`_layout.tsx:71` e `Redirect` em `dev/components.tsx:6-8`), os imports estáticos no topo do arquivo da rota impedem que o Metro remova `ComponentsGalleryScreen` e `src/mocks/data.ts` por tree-shaking em produção, mantendo dados `MOCK_*` compilados no bytecode Hermes final.
- **Correção sugerida:** Em `apps/mobile/src/app/dev/components.tsx`, carregar `ComponentsGalleryScreen` apenas sob `if (__DEV__)` via `require(...)` (ou fazer `ComponentsGalleryScreen` consumir `loadDevMocks()` de `@/mocks/dev-only` em vez de importar `@/mocks/data` estaticamente).

### Status Pós-Remediação Imediata (Item 2.4)
- **`MOB-24-01`:** **Corrigido** — aplicadas cláusulas `.strict()` em `BacklogStepSchema`, `BacklogItemSchema` e `BacklogBackupV1Schema`, validação de unicidade de IDs em `parseBacklogBackupJson` (com teste em `backlog.test.ts`) e `try/catch` em `handleImport` (`roadmap-screen.tsx`).
- **`MOB-24-02`:** **Corrigido** — bloco `finally` remove o arquivo temporário de backup em `Paths.cache` após `Sharing.shareAsync` (`backlog-backup.ts`).
- **`MOB-24-03`:** **Adiado para 2.5** *(Baixa — aprovado)* — `components-gallery-screen.tsx` já é bloqueado em runtime fora de `__DEV__`; a troca para *dynamic import* / `require(...)` em `apps/mobile/src/app/dev/components.tsx` fica registrada como **adiado para 2.5** no endurecimento pré-release.
