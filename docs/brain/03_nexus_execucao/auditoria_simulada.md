# Auditoria Simulada

Nota especifica para medir sinais publicados como trades simulados.

## Fonte oficial

- `recordSignal()` em `backend/src/services/signalJournal.js`.
- Apenas sinais publicados com LONG/SHORT, entrada, stop e TP validos viram trade simulado.

## Regras

- Nao enviar ordem real.
- Criar trade no momento do sinal.
- Monitorar apenas candles/preco posteriores ao sinal.
- Se TP e stop tocarem no mesmo candle sem granularidade menor, contar stop de forma conservadora.
- Rejeitados, `NO_TRADE`, visual-only ou sem geometria valida nao viram trade.
- Teses em `WATCHING`, `MONITORED`, `CONTEXT_BLOCKED` ou bloqueadas pelo Quality Gate podem alimentar `missedOpportunity`/`correctlyAvoided`, mas nao podem ser fechadas como `WIN_TP*` ou `LOSS_SL` operacional.
- Resultado operacional so deve ser gravado para sinal executavel/executado, Scout liberado ou Spot confirmado mas nao executado por limitacao do produto.

## Metricas esperadas

- Total de sinais.
- Wins.
- Losses.
- PnL percentual.
- Win rate.
- Melhor/pior trade.
- Performance por ativo.
- Performance por estrategia.
- Performance por timeframe.
- Performance por score.

## Links

- [[nexus_dashboard]]
- [[modo_test]]
- [[backtest]]
- [[regras_nexus]]
