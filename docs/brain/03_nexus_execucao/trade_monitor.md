# Trade Monitor

Nota especifica para monitoramento de trades TEST/REAL/simulados.

## Objetivo

Evitar fechamento cedo demais por ruido e evitar segurar trade morto.

## Deve monitorar

- PnL.
- MFE.
- MAE.
- Tempo em trade.
- Health score.
- Momentum contra.
- CHOCH contra.
- VWAP perdida/recuperada.
- Volume contrario.
- Falha de continuacao.
- Necessidade de break-even/trailing/reducao.

## Regras por tipo de trade

- Continuacao/pullback: nao fechar so por candle contrario de 1m.
- Reversao: exigir resposta mais rapida e stop mais curto.
- Breakout: se perder aceite/reteste, reduzir ou sair.
- Squeeze: cuidado com fakeout e volatilidade inicial.

## Links

- [[entrada_stop_tp]]
- [[risk_guard]]
- [[auditoria_simulada]]
- [[nexus_execucao]]
- [[backtest]]
