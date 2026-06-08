# Nexus Execucao

Nota de execucao do Nexus.

## Estado Atual Importante

- TEST automatico foi corrigido para usar pipeline real paper.
- Admin pode Futures.
- Publico deve ser Spot.
- Execucao Spot publica real ainda nao deve ser liberada sem executor isolado.
- Desde 2026-06-05, o Nexus separa `directionBias` de `tradeQuality`: acertar direcao nao significa liberar execucao se entrada, stop e alvo forem fracos.

## Funil Esperado

Sinal aprovado -> Risk Guard -> sizing -> ordem -> protecao -> trade no banco -> monitoramento -> fechamento -> journal.

## Regras

- Toda entrada precisa estar auditavel.
- Toda nao entrada precisa explicar motivo.
- TEST nao envia ordem real.
- REAL nao usa paper.
- Stop e alvo precisam ser coerentes com o regime.
- Score alto sem `riskPlanQuality` aceitavel nao deve virar trade executavel.
- `TRADE_QUALITY_POOR` deve bloquear execucao e manter a oportunidade apenas como observacao/watch.
- O Quality Gate deve avaliar o modo de execucao:
  - `FULL` exige `SINAL_FORTE` e `executionAllowed`.
  - `SCOUT` confirmado pode passar com `SETUP_BOM+`, zero hard blockers, entrada/stop/alvo validos e RR minimo de `1.0`.
- O Quality Gate nao pode apagar `scoutReady` antes do Hybrid Trigger quando os requisitos de scout seguro forem atendidos.
- O Trigger Engine Futures admin tem prioridade operacional:
  - Futures: ciclo de 60 segundos, ate 10 ativos prioritarios.
  - Spot publico sem execucao real: ciclo de 5 minutos, ate 3 ativos.
  - Spot nao deve consumir o lock compartilhado com frequencia suficiente para sufocar Futures.

Links:
- [[regras_nexus]]
- [[backtest]]
- [[bugs_abertos]]
- [[bugs_resolvidos]]
