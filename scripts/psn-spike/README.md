# Spike Controlado PSN (`psn-api`)

> **Uso estritamente controlado (Etapa B).** Este diretório fica **fora do código de produção** (`apps/*` e `packages/*`).

## Pré-requisitos
1. Crie uma **conta secundária dedicada de serviço** (nunca use sua conta pessoal principal).
2. Autentique essa conta secundária no navegador em `https://www.playstation.com/` e acesse `https://ca.account.sony.com/api/v1/ssocookie` para obter o valor `npsso` (64 caracteres).
3. Copie `.env.example` para `.env` dentro de `scripts/psn-spike/` e preencha:
   - `PSN_NPSSO` (somente no `.env` local; **nunca** commite ou cole em chat)
   - `PSN_TEST_PRIMARY_ID` (seu PSN ID público de teste)
   - `PSN_TEST_PUBLIC_ID` (outro PSN ID público autorizado)
   - `PSN_TEST_PRIVATE_ID` (opcional: PSN ID com perfil privado para validar o comportamento)

## Execução
```bash
cd scripts/psn-spike
npm install
npm run typecheck
npm run spike
```

O script faz poucas requisições espaçadas (`PSN_SPIKE_DELAY_MS=1500` por padrão), mede latência/erros, anonimiza identificadores pessoais e salva os resultados em `packages/psn-adapter/fixtures/`.
