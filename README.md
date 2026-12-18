# BePlatinum

> **Aviso Legal:** Aplicativo independente para caçadores de troféus de PlayStation — **não afiliado à Sony Interactive Entertainment**.

Monorepo `pnpm` (Fase 1 — Fundação):

- `apps/mobile`: App React Native + Expo Router + TypeScript estrito + TanStack Query
- `apps/api`: API Fastify `/v1` + Prisma (PostgreSQL) + Redis + OpenAPI (`/docs`) + monitor de rotação NPSSO
- `packages/design-tokens`: Tokens W3C (`tokens.json`), temas tipados e validação WCAG AA
- `packages/shared`: Schemas Zod de domínio, contratos `/v1` e feature flags
- `packages/psn-adapter`: Interface `PsnProvider`, `PsnApiProvider` (`psn-api`), `MockPsnProvider` e fixtures anonimizadas
- `docs/`: Arquitetura, ADRs, Design System e relatório da integração PSN

---

## Pré-requisitos Locais

- **Node.js >= 22** e **pnpm 10** (`npx pnpm@10`)
- **PostgreSQL 16 + Redis 7**:
  - **Opção A (Recomendada na Fase 2 — Nuvem gratuita de dev):** banco descartável no **Neon/Supabase** (`DATABASE_URL` com `?sslmode=require`) e **Upstash Redis** (`REDIS_URL` com `rediss://`, TLS habilitado automaticamente).
  - **Opção B (Secundária / Opcional):** **Docker Desktop / WSL2** (`docker compose up -d`).

---

## Subindo o Ambiente Local

### 1. Instalar dependências do monorepo

```bash
npx pnpm@10 install
```

### 2. Configurar banco e cache (Nuvem Dev ou Docker opcional)

- **Via Nuvem (Neon + Upstash):** crie instâncias gratuitas/descartáveis sem dados reais e cole `DATABASE_URL` (`postgresql://...?sslmode=require`) e `REDIS_URL` (`rediss://...`) em `apps/api/.env`.
- **Via Docker local (opcional):**

```bash
docker compose up -d
```

### 3. Configurar variáveis de ambiente da API (`apps/api/.env`)

```bash
cp apps/api/.env.example apps/api/.env
```

- Para rodar offline/determinístico sem conta PSN: mantenha `PSN_PROVIDER=mock`.
- Para testar com a PSN real: defina `PSN_PROVIDER=psn-api`, `PSN_NPSSO=<token_da_conta_secundaria>` e `PSN_TEST_PRIVATE_ID=<conta_privada_de_teste>` (nunca commitar `.env`).
- Opcional: configure `ALERT_WEBHOOK_URL` (ex.: Discord Webhook `https://`) e `PSN_SESSION_SECRET` (`>= 16` caracteres) para persistência cifrada em Redis.

### 4. Gerar Prisma Client, aplicar migrations, rodar seed e validar Portão Fase 2

```bash
npx pnpm@10 --filter @beplatinum/api prisma:generate
npx pnpm@10 --filter @beplatinum/api prisma:migrate:deploy
npx pnpm@10 --filter @beplatinum/api prisma:seed
npx pnpm@10 --filter @beplatinum/api test:gate
```

### 5. Subir a API `/v1`

```bash
npx pnpm@10 --filter @beplatinum/api dev
```

- Healthcheck: `http://localhost:3333/v1/health`
- OpenAPI / Swagger UI (fora de produção): `http://localhost:3333/docs`

### 6. Configurar e iniciar o app mobile (`apps/mobile`)

```bash
cp apps/mobile/.env.example apps/mobile/.env
npx pnpm@10 --filter @beplatinum/mobile start
```

- Emulador Android usa `EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:3333`.
- Para alternar para mocks sem servidor rodando: `EXPO_PUBLIC_USE_MOCKS=true` ou toque no chip `API / Mocks` na aba **Troféus**.

---

## Verificações de Qualidade

```bash
npx pnpm@10 typecheck
npx pnpm@10 test
npx pnpm@10 --filter @beplatinum/mobile lint
```
