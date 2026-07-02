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

## Auditoria pos-stop

Quando um trade operacional fecha em stop/perda, o sistema deve registrar uma auditoria em `StopLossAudit` sem alterar o resultado do trade.

A auditoria compara o plano original com o comportamento posterior do ativo em 5m, 15m, 30m e 1h, classifica possiveis causas como liquidez, fake breakout, stop curto, volatilidade, erro de entrada, conflito multi-timeframe ou perda normal, e salva hipoteses para estudo estatistico.

Essas conclusoes nao podem recalibrar automaticamente o motor principal. Qualquer ajuste futuro precisa de amostra suficiente, replay/walk-forward e validacao separada.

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
