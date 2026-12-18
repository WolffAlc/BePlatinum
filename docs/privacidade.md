# Política de Privacidade e Termos de Uso — BePlatinum (Rascunho MVP)

> **Status:** Rascunho técnico-jurídico alinhado ao **MVP (Fase 1)** — sujeito à revisão jurídica formal antes da publicação em lojas (Apple App Store e Google Play).  
> **Versão:** 0.1.0-draft  
> **Última atualização:** 2026-12-18

---

## Aviso Legal Obrigatório de Independência

> **O BePlatinum é um aplicativo independente para caçadores de troféus e NÃO é afiliado, associado, patrocinado ou endossado pela Sony Interactive Entertainment Inc., Sony Group Corporation ou qualquer de suas subsidiárias.**  
> PlayStation®, PSN e demais marcas relacionadas pertencem aos seus respectivos titulares. O BePlatinum utiliza identidade visual, iconografia e interface autorais, sem logotipos ou ativos proprietários da PlayStation.

---

## Parte I — Política de Privacidade (LGPD — Lei nº 13.709/2018)

Esta Política de Privacidade descreve como o **BePlatinum** coleta, utiliza, armazena, protege e elimina dados pessoais em conformidade com a **Lei Geral de Proteção de Dados Pessoais (LGPD — Lei nº 13.709/2018)** e com o **Marco Civil da Internet (Lei nº 12.965/2014)**.

### 1. Controlador e Encarregado pelo Tratamento de Dados (DPO)

- **Controlador:** `[PREENCHER ANTES DO RELEASE — Razão Social ou Responsável Legal pelo BePlatinum]`
- **CNPJ / Identificação:** `[PREENCHER ANTES DO RELEASE]`
- **Canal de Privacidade e Encarregado (DPO — Art. 41 da LGPD):** `[PREENCHER ANTES DO RELEASE — e-mail dedicado do projeto, ex.: privacidade@beplatinum.app]` *(revisão jurídica obrigatória antes do lançamento público nas lojas)*

### 2. Escopo do MVP (Sem Cadastro e Sem Login PSN)

Na Fase 1 (MVP), o BePlatinum **não exige criação de conta**, **não solicita e-mail, senha, CPF ou telefone** e **não solicita credenciais da PlayStation Network (nem token `npsso`)** dos usuários finais. O aplicativo realiza exclusivamente consultas sob demanda de **perfis públicos da PSN** a partir de um **PSN ID** informado pelo usuário.

### 3. Dados Tratados, Origem e Bases Legais

| Categoria de Dados | Exemplos Concretos no Sistema | Origem | Finalidade | Base Legal (LGPD) |
| :--- | :--- | :--- | :--- | :--- |
| **Identificadores públicos de perfil PSN** | `psnId` (Online ID), `country`, `languages`, `isPlus`, `isOfficiallyVerified`, `trophySummary` (nível e contagem de troféus; `accountId` mantido apenas em índice interno do backend, nunca exposto na API pública) | Informado pelo usuário na busca e obtido de perfis públicos via camada BFF (`apps/api`) | Exibir perfil público, estatísticas de troféus e comparação entre perfis públicos | Execução de procedimento preliminar / prestação do serviço solicitado pelo usuário (Art. 7º, V) e tratamento de dados tornados manifestamente públicos pelo titular (Art. 7º, §§ 3º e 4º) |
| **Histórico público de jogos e troféus** | Lista de jogos (`communicationId`, título, plataforma, progresso %) e troféus (`trophyId`, status `earned`, `earnedDateTime`, raridade) | Consulta de perfil público na PSN (quando o perfil não é privado) | Exibir progresso por jogo, raridade, próximas platinas e listas de comparação | Execução do serviço solicitado (Art. 7º, V) e dados tornados manifestamente públicos pelo titular (Art. 7º, §§ 3º e 4º) |
| **Registros técnicos de acesso e segurança** | Endereço IP (para rate limiting e logs HTTP), `x-request-id`, data/hora da requisição, rota consultada e código de status HTTP | Gerados automaticamente pelo servidor Fastify (`apps/api`) | Prevenção a abuso (rate limiting), mitigação de indisponibilidade, diagnóstico de falhas e segurança da API | Legítimo interesse para segurança da aplicação (Art. 7º, IX) e cumprimento de obrigação legal aplicável (Art. 7º, II / Marco Civil) |
| **Dados locais de uso no aplicativo** | Preferências de interface, notas e checklists da aba Roadmap/Backlog | Criados localmente pelo usuário no dispositivo | Personalizar acompanhamento de troféus e funcionamento offline parcial | Execução do serviço no dispositivo do usuário (Art. 7º, V) |

#### 3.1 Minimização de Dados Aplicada

Por decisão arquitetural (*Privacy by Design*), o backend do BePlatinum **descarta e não persiste** campos desnecessários retornados pela API externa, tais como `npId`, texto de biografia (`aboutMe`), dados nominais (`personalDetail` — nome e sobrenome), status de presença online (`presences`) e URLs de avatar pessoal no modelo persistido (`ProfileSchema` / `ProfileSnapshot`).

Perfis configurados como **privados** na PlayStation Network não têm seus jogos ou troféus exibidos, recebendo resposta padronizada de acesso negado (`PSN_PROFILE_PRIVATE` / HTTP `403`).

#### 3.2 Dados Não Coletados no MVP

O BePlatinum **não** coleta nem processa no MVP:
- Credenciais de acesso da Sony/PSN ou cookies `npsso` de usuários finais;
- Dados sensíveis (Art. 5º, II da LGPD);
- Localização GPS precisa, agenda de contatos, microfone ou câmera;
- SDKs de publicidade comportamental ou rastreadores de terceiros para venda de dados.

### 4. Armazenamento, Retenção e Eliminação (Arts. 15 e 16 da LGPD)

Para proteger cotas externas, reduzir latência e evitar consultas repetitivas, o BePlatinum utiliza duas camadas de armazenamento temporário no backend:

| Camada | Tipo de Dado | Prazo de Retenção / Expiração | Destinação após Vencimento |
| :--- | :--- | :--- | :--- |
| **Cache em Memória (Redis)** | Perfis públicos | **5 minutos** (`300s`) | Expiração automática por TTL |
| **Cache em Memória (Redis)** | Lista de jogos (`titles`) | **10 minutos** (`600s`) | Expiração automática por TTL |
| **Cache em Memória (Redis)** | Troféus por título (`trophies`) | **15 minutos** (`900s`) | Expiração automática por TTL |
| **Cache em Memória (Redis)** | Feature flags globais | **1 minuto** (`60s`) | Expiração automática por TTL |
| **Snapshots de Contingência (PostgreSQL)** | Perfis (`ProfileSnapshot`) e lista de jogos (`TitlesSnapshot`) | **Até 7 dias** (`expiresAt`) | Expurgo automático via `deleteExpiredSnapshots()` (`CLEANUP_INTERVAL_MS`), incluindo órfãos |
| **Snapshots de Contingência (PostgreSQL)** | Troféus por título (`TitleTrophiesSnapshot`) | **Até 30 dias** (`expiresAt`; removido antes se o `ProfileSnapshot` associado expirar ou houver opt-out) | Expurgo automático via `deleteExpiredSnapshots()` e purga por `accountId` no `optOut()` |
| **Logs Técnicos da API** | IP e metadados de requisição | **Até 90 dias** *(política recomendada para produção com anonimização de IP)* | Anonimização ou eliminação automática |
| **Armazenamento no Dispositivo (Backlog / Notas)** | Itens do Roadmap/Backlog, dificuldade, tempo estimado, status, checklists e anotações pessoais em SQLite local (`beplatinum_backlog.db`) + cache em memória (React Query) | **Nunca enviados ao servidor.** Permanecem exclusivamente no aparelho enquanto o app estiver instalado ou até limpeza/exclusão pelo usuário | Apagado via botão *"Apagar tudo"* no Backlog, limpeza de dados ou desinstalação (`android.allowBackup=false`) |

### 5. Compartilhamento e Transferência Internacional de Dados

- **Não comercializamos nem alugamos dados pessoais.**
- Os dados podem transitar por provedores de infraestrutura em nuvem (hospedagem da API, banco PostgreSQL, Redis e serviço de distribuição de builds/atualizações OTA via Expo/EAS), contratados sob obrigações contratuais de confidencialidade e segurança compatíveis com a LGPD (Art. 33).
- As consultas públicas à PlayStation Network são realizadas exclusivamente pelo backend (`apps/api`) utilizando uma **conta técnica de serviço dedicada**, sem expor dados do dispositivo solicitante diretamente nos endpoints de consulta de perfil. *(Caso fases futuras carreguem imagens de capas/troféus diretamente da CDN da Sony no aplicativo, esta política será atualizada para informar a requisição direta à CDN.)*

### 6. Direitos do Titular e Opt-Out (Art. 18 da LGPD)

Qualquer titular de dados (incluindo proprietários de `psnId` consultados por terceiros ou por si próprios) pode exercer, a qualquer momento, os direitos previstos no Art. 18 da LGPD:

1. **Confirmação e Acesso:** saber se há snapshots associados ao seu `psnId` armazenados no BePlatinum.
2. **Atualização / Correção:** solicitar atualização ou invalidação do cache quando o perfil tiver sido alterado ou tornado privado na PSN.
3. **Eliminação e Opt-Out (Bloqueio de Indexação):** solicitar a **exclusão imediata** de todos os snapshots (`ProfileSnapshot`, `TitlesSnapshot`, `TitleTrophiesSnapshot`) e chaves de cache Redis associadas ao seu `psnId`/`accountId`, bem como a inclusão em **lista de opt-out** para impedir novas consultas pelo BePlatinum.
4. **Controle direto na origem:** ao definir suas configurações de privacidade de troféus como **privadas** na PlayStation Network, o titular impede o acesso a novos dados pelo BePlatinum.

**Como solicitar:** envie uma solicitação para `[PREENCHER ANTES DO RELEASE — canal dedicado do projeto]` informando o `psnId` e a comprovação básica de titularidade da conta PSN (para evitar pedidos maliciosos de terceiros). No backend, `CachedPsnService.optOut()` grava o bloqueio em `PrivacyOptOut` (incluindo `accountId`, protegendo contra troca posterior de Online ID), purga imediatamente os snapshots relacionados (`ProfileSnapshot`, `TitlesSnapshot` e `TitleTrophiesSnapshot`, inclusive órfãos) e remove todas as chaves quentes correspondentes no Redis via `SCAN`/`DEL`. O prazo de atendimento é de até **15 dias corridos** (Art. 19 da LGPD).

### 7. Segurança da Informação

O BePlatinum adota medidas técnicas e administrativas proporcionais aos riscos, incluindo:
- Comunicação exclusiva entre aplicativo e API sobre HTTPS/TLS em produção;
- Validação estrita de entradas e saídas por schemas Zod (incluindo arquivos JSON importados no backup local do Backlog, tratados como dado não confiável com limite de 512 KB e versão de schema `v1`);
- **Armazenamento local do Roadmap/Backlog:** salvo exclusivamente no dispositivo em banco SQLite local **sem criptografia adicional em repouso** (protegido por sandbox do sistema operacional e `android.allowBackup=false`), adequado exclusivamente para metas de jogos, checklists e notas pessoais — nunca para senhas ou segredos. Ao exportar backup em arquivo `.json`, o app alerta o usuário de que o arquivo contém suas anotações em texto legível;
- Cabeçalhos de segurança HTTP (`Helmet`), política restrita de CORS e limitação de taxa (`Rate Limit`);
- Redação de segredos operacionais e tokens de serviço nos logs da aplicação;
- Isolamento da integração externa atrás de camada adaptadora exclusiva no backend.

### 8. Crianças e Adolescentes

O BePlatinum não é direcionado a menores de 13 anos e não coleta cadastro pessoal intencional de crianças ou adolescentes. Caso um responsável identifique o tratamento indevido de dados públicos de menor, poderá solicitar a eliminação imediata e bloqueio pelo canal `[privacidade@beplatinum.app]`.

### 9. Alterações desta Política

Esta Política poderá ser atualizada para refletir melhorias no aplicativo ou exigências legais. Alterações relevantes serão comunicadas dentro do aplicativo na seção **Perfil > Sobre / Privacidade**.

---

## Parte II — Termos de Uso

### 1. Aceitação dos Termos

Ao baixar, acessar ou utilizar o aplicativo **BePlatinum**, você concorda com estes Termos de Uso e com a Política de Privacidade acima. Caso não concorde com qualquer condição, não utilize o aplicativo.

### 2. Descrição do Serviço e Não Afiliação

- O **BePlatinum** oferece ferramentas de visualização de perfis públicos da PlayStation Network, cálculo de progresso de troféus, organização pessoal de roadmaps/checklists e comparação entre perfis públicos.
- O **BePlatinum é um projeto independente e não possui afiliação, licença ou vínculo com a Sony Interactive Entertainment**.
- Todas as estatísticas, textos explicativos de interface, ícones e elementos visuais do aplicativo são independentes ou baseados em dados públicos consultados sob demanda.

### 3. Regras de Uso Aceitável

O usuário compromete-se a:
- Consultar apenas perfis públicos e utilizar o recurso de comparação de amigos de forma legítima e respeitosa;
- **Não** utilizar scripts automatizados, bots, varreduras em massa (*scraping*), ataques de negação de serviço ou tentativas de contornar os limites de requisição (`rate limit`) da API;
- **Não** tentar extrair segredos operacionais, realizar engenharia reversa abusiva da infraestrutura ou explorar vulnerabilidades sem reporte responsável;
- **Não** utilizar o aplicativo para assédio, perseguição (*stalking*) ou exposição maliciosa de terceiros.

### 4. Disponibilidade, Dados em Cache e Limitações

- O funcionamento da sincronização ao vivo depende de infraestrutura própria e da disponibilidade de serviços externos da PlayStation Network, que não são controlados pelo BePlatinum.
- Quando serviços externos apresentarem instabilidade ou limitação temporária, o BePlatinum poderá exibir snapshots recentes previamente armazenados, sinalizando claramente ao usuário que **"dados podem estar desatualizados"** (`stale`).
- O serviço é fornecido *"como está"* (*as is*) e *"conforme disponibilidade"* (*as available*), sem garantia de disponibilidade ininterrupta ou exatidão em tempo real.

### 5. Propriedade Intelectual

O código-fonte proprietário, layout, design system, tokens visuais, textos autorais e iconografia do BePlatinum pertencem aos seus respectivos autores e licenciantes. Componentes de código aberto utilizados no projeto permanecem regidos por suas respectivas licenças, listadas nos avisos de software de terceiros.

### 6. Suspensão e Encerramento

O BePlatinum reserva-se o direito de bloquear acessos abusivos, ajustar limites de requisição, desativar funcionalidades por meio de *feature flags* operacionais ou descontinuar o serviço a qualquer momento, mediante aviso razoável sempre que possível.

### 7. Legislação Aplicável e Foro

Estes Termos são regidos pelas leis da **República Federativa do Brasil**. Fica eleito o foro do domicílio do usuário consumidor no Brasil, quando aplicável nos termos do Código de Defesa do Consumidor, ou o foro de `[CIDADE/UF DO CONTROLADOR]` nos demais casos.
