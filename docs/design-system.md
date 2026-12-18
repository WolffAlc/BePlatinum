# Design System — BePlatinum

> **Aviso Legal:** Aplicativo não afiliado à Sony Interactive Entertainment. Todos os ícones de troféus, monogramas de capa, avatares e elementos visuais são autorais.

Este documento especifica os tokens, componentes, padrões de acessibilidade, animações e mapa de navegação do **BePlatinum**, definidos em [`packages/design-tokens`](../packages/design-tokens/) e implementados em [`apps/mobile`](../apps/mobile/).

---

## 1. Princípios de Produto e Design

1. **Dark Mode First:** O aplicativo nasce otimizado para uso noturno/OLED em sessões de jogo, partindo do fundo `#0B0F1A` e 3 níveis de elevação em azul-marinho escuro.
2. **Identidade Autoral Inspirada no PS App:** Adota a clareza de navegação por abas, cartões de progresso e hierarquia de troféus, mas com geometria hexagonal/cristal própria — **proibido** usar logotipos, ícones de botões ou marcas registradas da Sony/PlayStation.
3. **Sensação Gamer Controlada:** Destaques com azul elétrico `#2E6BFF`, ciano neon `#00E5FF`, bordas luminosas sutis e selos progressivos de raridade sem poluir a leitura.
4. **Acessibilidade Inegociável:** Contraste mínimo **WCAG AA** (`>= 4.5:1` para texto normal, `>= 3.0:1` para textos grandes/ícones) e alvos de toque de pelo menos **44px** (`44x44` ou `minHeight: 48`).
5. **Tokens como Fonte Única de Verdade:** Nenhum componente ou tela deve duplicar valores hex, tamanhos de fonte ou espaçamentos fora de `@beplatinum/design-tokens`.

---

## 2. Paleta de Cores e Validação de Contraste (WCAG AA)

### Fundo e Superfícies (3 Níveis de Elevação)

| Token                | Hex       | Uso                                                    |
| :------------------- | :-------- | :----------------------------------------------------- |
| `background.primary` | `#0B0F1A` | Fundo raiz das telas                                   |
| `surface.level1`     | `#11182A` | Cards padrão, TabBar, containers base                  |
| `surface.level2`     | `#17213B` | Inputs, chips, botões secundários, cards interativos   |
| `surface.level3`     | `#1F2D4F` | Modais, trilhos de barra de progresso, badges elevados |
| `border.subtle`      | `#27375E` | Divisores e bordas discretas                           |
| `border.luminous`    | `#3B5998` | Borda luminosa em cards de destaque                    |
| `border.focus`       | `#00E5FF` | Foco de input e seleção ativa                          |

### Marca, Troféus, Raridade e Semânticas

- **Marca:** `brand.primary` (`#2E6BFF`), `brand.accent` (`#00E5FF` — ciano neon).
- **Troféus:** `platinum` (`#A8C7E6`), `gold` (`#FFC83D`), `silver` (`#C0C7D1`), `bronze` (`#CD7F32`).
- **Raridade:** `common` (`#94A3B8`), `uncommon` (`#4ADE80`), `rare` (`#38BDF8`), `veryRare` (`#A855F7`), `ultraRare` (`#00E5FF`).
- **Semânticas:** `success` (`#22C55E` / texto `#4ADE80`), `warning` (`#F59E0B` / texto `#FBBF24`), `error` (`#EF4444` / texto `#FCA5A5`), `info` (`#38BDF8` / texto `#7DD3FC`).

### Contraste Verificado (Script `contrast.test.ts`)

| Combinação                                | Razão (sobre `#0B0F1A` → `#1F2D4F`) | Status        |
| :---------------------------------------- | :---------------------------------- | :------------ |
| `text.primary` (`#F3F6FC`)                | `17.68:1` → `12.54:1`               | WCAG AAA      |
| `text.secondary` (`#B3C1DE`)              | `10.57:1` → `7.50:1`                | WCAG AAA / AA |
| `text.muted` (`#8E9EC2`)                  | `7.13:1` → `5.06:1`                 | WCAG AA       |
| `brand.accent` (`#00E5FF`)                | `12.44:1` → `8.83:1`                | WCAG AAA      |
| `text.onPrimary` (`#FFFFFF`) em `#2E6BFF` | `4.50:1`                            | WCAG AA       |
| `text.onAccent` (`#06101D`) em `#00E5FF`  | `12.42:1`                           | WCAG AAA      |

---

## 3. Tipografia e Escala de Espaçamento

- **Títulos e Métricas (`Rajdhani`):** `Rajdhani_700Bold` e `Rajdhani_600SemiBold` com `tabular-nums` para porcentagens e contadores.
- **Corpo e Controles (`Inter`):** `Inter_400Regular`, `Inter_500Medium`, `Inter_600SemiBold`, `Inter_700Bold`.

| Nível     | Fonte                  | Tamanho / Altura | Uso                                        |
| :-------- | :--------------------- | :--------------- | :----------------------------------------- |
| `display` | `Rajdhani_700Bold`     | `32 / 38`        | Celebração de platina, destaques numéricos |
| `h1`      | `Rajdhani_700Bold`     | `26 / 32`        | Títulos de tela e PSN ID                   |
| `h2`      | `Rajdhani_700Bold`     | `21 / 26`        | Cabeçalhos de seção                        |
| `h3`      | `Rajdhani_600SemiBold` | `18 / 24`        | Títulos de card (jogos e troféus)          |
| `body`    | `Inter_400Regular`     | `15 / 22`        | Texto padrão e descrições                  |
| `caption` | `Inter_400Regular`     | `13 / 18`        | Subtítulos, timestamps, metadados          |
| `label`   | `Inter_600SemiBold`    | `12 / 16`        | Badges, chips e rótulos de métrica         |

- **Espaçamento (grid de 4px):** `0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64` (padding lateral padrão das telas: `16px`).
- **Raios:** `xs: 4`, `sm: 8`, `md: 12`, `lg: 16`, `xl: 24`, `full: 9999`.

---

## 4. Guia de Componentes (`apps/mobile/src/components`)

| Componente                                    | Responsabilidade e Estados                                                                                                       |
| :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                                      | Variantes `primary`, `secondary`, `ghost`; estados `loading`, `disabled`, ícone opcional; altura mínima `48px`.                  |
| `TrophyIcon` / `TrophyCount`                  | Ícone vetorial hexagonal autoral (`platinum`, `gold`, `silver`, `bronze`) com estado `locked` e badge numérico tabular.          |
| `RarityBadge`                                 | 5 níveis (`Comum`, `Incomum`, `Raro`, `Muito raro`, `Ultra raro`) com cor e brilho crescentes.                                   |
| `ProgressBar`                                 | Barra acessível com `accessibilityRole="progressbar"` e variação automática/explícita `almostPlatinum` (`>= 80%`) em ciano neon. |
| `GameCard`                                    | Memoizado com `React.memo`; exibe monograma autoral, título, badge PS4/PS5, progresso e estimativa restante.                     |
| `TrophyCard`                                  | Exibe estado conquistado (data verde), bloqueado (ícone apagado) e oculto (mascarado com botão "Revelar" anti-spoiler).          |
| `ProfileHeader`                               | Avatar autoral, PSN ID, badge de nível, barra de nível e totais por tipo de troféu.                                              |
| `TabBar` / `Header`                           | `TabBar` customizada com indicador luminoso e alvos ≥ 48px; `Header` com botão voltar `44x44px`.                                 |
| `SearchInput` / `FilterChip`                  | Busca com foco ciano neon e botão limpar `44x44px`; chips com `minHeight: 44` e estado `selected`.                               |
| `Skeleton` / `GameCardSkeleton`               | Placeholder animado em opacidade respeitando `useReducedMotion()`.                                                               |
| `EmptyState` / `ErrorState` / `OfflineBanner` | Estados globais padronizados com ação de recuperação ou aviso de cache offline.                                                  |
| `PlatinumUnlockAnimation`                     | Modal celebratório com `react-native-reanimated` (UI thread).                                                                    |

---

## 5. Do's and Don'ts

- **FAÇA:** Use `useTheme()` de `@beplatinum/design-tokens` em todos os componentes e telas.
- **FAÇA:** Use `FlatList` (ou `FlashList`) com `keyExtractor` estável por ID para listas de jogos e troféus.
- **FAÇA:** Mantenha textos em português na UI e identificadores técnicos em inglês no código.
- **NÃO FAÇA:** Inserir ícones oficiais da PlayStation, triângulo/quadrado/círculo/X da marca ou capas protegidas sem autorização.
- **NÃO FAÇA:** Animar `width`, `height`, `margin` ou `elevation` em frames contínuos — anime apenas `transform` e `opacity`.
- **NÃO FAÇA:** Colocar lógica de negócio ou chamadas HTTP dentro dos componentes de UI.

---

## 6. Guia de Acessibilidade e Animações

- **Acessibilidade:** Todos os botões, abas, chips e checkboxes declaram `accessibilityRole`, `accessibilityLabel` e `accessibilityState` (`disabled`, `selected`, `checked`, `busy`), com alvos mínimos de `44x44px`.
- **Animações:**
  - `Skeleton` e `PlatinumUnlockAnimation` usam `react-native-reanimated` exclusivamente sobre `opacity` e `transform` (execução na UI thread a 60/120fps).
  - Ambos consultam `useReducedMotion()` e desabilitam movimento contínuo quando o usuário ativa redução de movimento no iOS/Android.
  - Trocas de abas usam `animation: "none"` (navegação imediata sem deslize lateral artificial).

---

## 7. Mapa de Navegação (Expo Router)

```text
/(tabs)                         # TabBar customizada (5 abas)
  ├── /                         # Início (resumo, "Mais perto da platina", últimas conquistas)
  ├── /trophies                 # Troféus (busca, filtros PS4/PS5/progresso)
  ├── /roadmap                  # Roadmap/Backlog (ordenação fácil/rápido, notas, checklist)
  ├── /friends                  # Amigos e comparação lado a lado
  └── /profile                  # Perfil, gráfico de distribuição, "Sobre" (não afiliado à Sony)
/game/[id]                      # Detalhe do jogo + lista de troféus + filtro tipo/raridade
/dev/components                 # Galeria interativa de todos os componentes e estados
```
