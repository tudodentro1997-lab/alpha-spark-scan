# Nexus Execucao

Nota de execucao do Nexus.

## Estado Atual Importante

- TEST automatico foi corrigido para usar pipeline real paper.
- Admin pode Futures.
- Publico deve ser Spot.
- Execucao Spot publica real ainda nao deve ser liberada sem executor isolado.

## Funil Esperado

Sinal aprovado -> Risk Guard -> sizing -> ordem -> protecao -> trade no banco -> monitoramento -> fechamento -> journal.

## Regras

- Toda entrada precisa estar auditavel.
- Toda nao entrada precisa explicar motivo.
- TEST nao envia ordem real.
- REAL nao usa paper.
- Stop e alvo precisam ser coerentes com o regime.

Links:
- [[regras_nexus]]
- [[backtest]]
- [[bugs_abertos]]
- [[bugs_resolvidos]]
