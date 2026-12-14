# Plano de migracao do Radar

Script: `backend/scripts/migrations/migrateRadarMarketIdentity.mjs`

1. Executar `--dry-run` em copia isolada do Mongo.
2. Guardar backup logico e revisar colisoes Spot/Futures/exchange.
3. Executar `--apply` somente em janela aprovada.
4. Confirmar chave canonica e indice composto.
5. Repetir `--apply` para provar idempotencia.
6. Usar `--rollback-plan` como instrucao; rollback nao e automatico.

Estado: script e plano validados localmente; `dry-run/apply` nao executados porque nao ha Mongo isolado. Nao executar automaticamente em producao.
