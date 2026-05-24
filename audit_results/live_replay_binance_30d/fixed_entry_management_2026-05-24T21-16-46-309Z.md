# A/B de Saida com Entradas Fixas - Nexus

Baseline de entradas: audit_results/live_replay_binance_30d/live_replay_binance_30d_2026-05-24T19-27-24-817Z.json

Regra: as entradas, lados, stops e TPs iniciais sao exatamente os do replay sem lookahead anterior. So muda a gestao apos a entrada.

| Modo original | Gestao | Trades identicos | Win Rate | PF | PnL liquido | Capital final |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Conservador | Anterior em producao | 8 | 62.50% | 0.32 | -0.3032 | 99.6968 |
| Conservador | Proposta nova | 8 | 50.00% | 0.26 | -0.3404 | 99.6596 |
| Cacador Standard | Anterior em producao | 36 | 63.89% | 0.23 | -0.7212 | 99.2788 |
| Cacador Standard | Proposta nova | 36 | 52.78% | 0.23 | -0.7325 | 99.2675 |

## Conservador

Diferenca do runner sobre a gestao antiga: -0.0372 USDT.

| Ativo | Setup | Lado | Delta PnL | Saida antiga | Saida runner |
| --- | --- | --- | ---: | --- | --- |
| SOL/USDT | BEARISH_CONTINUATION | SHORT | 0.0001 | STOP_LOSS | STOP_LOSS |
| BTC/USDT | PULLBACK_LONG | LONG | 0.0000 | STOP_LOSS | STOP_LOSS |
| BTC/USDT | PULLBACK_LONG | LONG | -0.0001 | STOP_LOSS | STOP_LOSS |
| SOL/USDT | PULLBACK_SHORT | SHORT | -0.0008 | BREAKEVEN | BREAKEVEN |
| BTC/USDT | PULLBACK_LONG | LONG | -0.0067 | BREAKEVEN | BREAKEVEN |
| PEPE/USDT | BEARISH_CONTINUATION | SHORT | -0.0071 | BREAKEVEN | BREAKEVEN |
| BTC/USDT | PULLBACK_SHORT | SHORT | -0.0094 | BREAKEVEN | BREAKEVEN |
| SHIB/USDT | PULLBACK_LONG | LONG | -0.0133 | STOP_LOSS | STOP_LOSS |

## Cacador Standard

Diferenca do runner sobre a gestao antiga: -0.0113 USDT.

| Ativo | Setup | Lado | Delta PnL | Saida antiga | Saida runner |
| --- | --- | --- | ---: | --- | --- |
| SOL/USDT | BREAKDOWN | SHORT | 0.0136 | TRAILING_RUNNER | TRAILING_RUNNER |
| BTC/USDT | BEARISH_CONTINUATION | SHORT | 0.0010 | TRAILING_RUNNER | TRAILING_RUNNER |
| BTC/USDT | BEARISH_CONTINUATION | SHORT | 0.0007 | TRAILING_RUNNER | TRAILING_RUNNER |
| SHIB/USDT | PULLBACK_LONG | LONG | 0.0006 | TRAILING_RUNNER | TRAILING_RUNNER |
| SHIB/USDT | BREAKDOWN | SHORT | 0.0005 | TRAILING_RUNNER | TRAILING_RUNNER |
| AVAX/USDT | BULLISH_CONTINUATION | LONG | 0.0002 | TRAILING_RUNNER | TRAILING_RUNNER |
| BTC/USDT | BULLISH_CONTINUATION | LONG | 0.0002 | TRAILING_RUNNER | TRAILING_RUNNER |
| SOL/USDT | BEARISH_CONTINUATION | SHORT | 0.0001 | STOP_LOSS | STOP_LOSS |

