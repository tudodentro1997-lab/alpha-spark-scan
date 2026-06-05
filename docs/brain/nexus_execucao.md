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

Links:
- [[regras_nexus]]
- [[backtest]]
- [[bugs_abertos]]
- [[bugs_resolvidos]]
