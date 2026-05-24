# A/B de Saida com Entradas Fixas - Nexus

Baseline de entradas: audit_results/live_replay_binance_30d/live_replay_binance_30d_2026-05-24T19-27-24-817Z.json

Regra: as entradas, lados, stops e TPs iniciais sao exatamente os do replay sem lookahead anterior. So muda a gestao apos a entrada.

| Modo original | Gestao | Trades identicos | Win Rate | PF | PnL liquido | Capital final |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Conservador | Antiga | 8 | 75.00% | 0.45 | -0.2421 | 99.7579 |
| Conservador | Runner novo | 8 | 50.00% | 0.26 | -0.3404 | 99.6596 |
| Cacador Standard | Antiga | 36 | 88.89% | 0.25 | -0.6963 | 99.3037 |
| Cacador Standard | Runner novo | 36 | 52.78% | 0.23 | -0.7325 | 99.2675 |

## Conservador

Diferenca do runner sobre a gestao antiga: -0.0983 USDT.

| Ativo | Setup | Lado | Delta PnL | Saida antiga | Saida runner |
| --- | --- | --- | ---: | --- | --- |
| SOL/USDT | BEARISH_CONTINUATION | SHORT | 0.0002 | STOP_LOSS | STOP_LOSS |
| BTC/USDT | PULLBACK_LONG | LONG | 0.0001 | STOP_LOSS | STOP_LOSS |
| BTC/USDT | PULLBACK_LONG | LONG | -0.0002 | STOP_LOSS | STOP_LOSS |
| SOL/USDT | PULLBACK_SHORT | SHORT | -0.0024 | BREAKEVEN | BREAKEVEN |
| BTC/USDT | PULLBACK_LONG | LONG | -0.0200 | BREAKEVEN | BREAKEVEN |
| PEPE/USDT | BEARISH_CONTINUATION | SHORT | -0.0213 | BREAKEVEN | BREAKEVEN |
| SHIB/USDT | PULLBACK_LONG | LONG | -0.0267 | STOP_LOSS | STOP_LOSS |
| BTC/USDT | PULLBACK_SHORT | SHORT | -0.0281 | BREAKEVEN | BREAKEVEN |

## Cacador Standard

Diferenca do runner sobre a gestao antiga: -0.0362 USDT.

| Ativo | Setup | Lado | Delta PnL | Saida antiga | Saida runner |
| --- | --- | --- | ---: | --- | --- |
| SOL/USDT | BREAKDOWN | SHORT | 0.0369 | TP3 | TRAILING_RUNNER |
| BTC/USDT | BEARISH_CONTINUATION | SHORT | 0.0031 | TP3 | TRAILING_RUNNER |
| BTC/USDT | BEARISH_CONTINUATION | SHORT | 0.0021 | TP3 | TRAILING_RUNNER |
| SHIB/USDT | PULLBACK_LONG | LONG | 0.0019 | TP3 | TRAILING_RUNNER |
| SHIB/USDT | BREAKDOWN | SHORT | 0.0014 | TP3 | TRAILING_RUNNER |
| AVAX/USDT | BULLISH_CONTINUATION | LONG | 0.0007 | TP3 | TRAILING_RUNNER |
| BTC/USDT | BULLISH_CONTINUATION | LONG | 0.0006 | TP3 | TRAILING_RUNNER |
| SOL/USDT | BEARISH_CONTINUATION | SHORT | 0.0002 | STOP_LOSS | STOP_LOSS |

