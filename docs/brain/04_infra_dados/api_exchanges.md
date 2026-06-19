# API Exchanges

Nota de APIs de exchanges.

## Regras

- Nao expor API keys.
- Separar dados publicos de endpoints privados.
- TEST deve usar adapter paper.
- REAL nunca pode usar adapter paper.
- Publico Spot precisa executor isolado por usuario.
- Futures automatico somente admin.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[seguranca]]
# 2026-06-19 - Prioridade para análise manual

- O batch de OHLCV do scanner global usa concorrência 4 em vez de 10 para reduzir rajadas, `Too many visits` e abertura do circuit breaker.
- Antes de iniciar cada novo lote, o scanner aguarda análises manuais ativas terminarem, com espera cooperativa limitada a 120 segundos.
- Chamadas já enviadas não são canceladas; a prioridade atua entre lotes para preservar consistência do ciclo.
- Esta mudança não altera candles, indicadores, score ou critérios de publicação.
