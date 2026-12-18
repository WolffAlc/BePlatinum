# ADR-0002: Estratégia de Cache (Redis + PostgreSQL) e Fallback `stale=true`

- **Status:** Aceito
- **Data:** 2026-12-18
- **Responsáveis:** `arquiteto-orquestrador`, `backend-api`, `integracao-psn`

## Contexto

Todas as chamadas à PSN saem de uma única conta secundária de serviço, sujeita a limites de requisição (~240 req/15 min conservadores) e expiração do `refreshToken` (~10 dias).

## Decisão

Adotar cache em duas camadas (**Redis** para leitura rápida + **PostgreSQL** como snapshot persistente) com _stale-while-revalidate_ e degradação graciosa:

| Tipo de Dado                        | Fresh TTL (Redis) | Janela Stale (Snapshot DB) | Motivo                                                                    |
| ----------------------------------- | ----------------- | -------------------------- | ------------------------------------------------------------------------- |
| **Perfil público** (`profile`)      | `300s` (5 min)    | `7 dias`                   | Nível e totais mudam com frequência moderada                              |
| **Lista de jogos** (`titles`)       | `600s` (10 min)   | `7 dias`                   | Lista de títulos muda apenas quando novos jogos são iniciados/atualizados |
| **Troféus de um jogo** (`trophies`) | `900s` (15 min)   | `30 dias`                  | Metadados de troféus são quase estáticos; conquistas atualizam por jogo   |
| **Feature flags** (`flags`)         | `60s` (1 min)     | Banco permanente           | Alternância rápida sem reiniciar o servidor                               |

Quando o TTL expira e a PSN retorna erro (`429`, bloqueio WAF, timeout ou token expirado), o backend serve o snapshot existente marcando `meta.stale = true` e `meta.source = "stale-cache"`.

## Consequências

- O app nunca fica fora do ar por instabilidade pontual ou expiração de token quando já há snapshot.
- A UI exibe o aviso discreto `"dados podem estar desatualizados"` sempre que `meta.stale === true`.
