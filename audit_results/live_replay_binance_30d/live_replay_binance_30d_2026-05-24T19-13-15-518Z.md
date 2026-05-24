# Live Replay Binance 30d - Alpha Spark / Nexus

Janela testada: 2026-04-24T19:00:00.000Z ate 2026-05-24T19:00:00.000Z
Regra anti-lookahead: PASS (0 falhas)

## Comparacao de modos

| Modo | Trades | Win Rate | Profit Factor | Capital Final | Max DD | Observacao |
| ---- | -----: | -------: | ------------: | ------------: | -----: | ---------- |
| Conservador | 10 | 80.00% | 1.37 | 100.16 USDT | 0.40% | Parametros atuais/rigorosos do Nexus. |
| Cacador Standard | 37 | 89.19% | 0.28 | 99.33 USDT | 0.89% | Mais flexivel para scout/micro scout, mantendo stop e bloqueios fortes. |

## Resultado geral - Conservador

- Capital inicial: 100.00 USDT
- Capital final: 100.16 USDT
- Lucro/prejuizo liquido: 0.16 USDT (0.16%)
- Total de trades: 10
- Wins/Losses/BE: 8/2/0
- Win rate: 80.00%
- Profit factor: 1.37
- Expectancy: 0.02 USDT por trade
- Max drawdown: 0.40%
- RR medio: 0.03R
- Taxas pagas: 0.16 USDT
- Slippage estimado: 0.10 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| SHIB/USDT | 2 | 2 | 0 | 100.00% | INF | 0.53 USDT | PULLBACK_SHORT | PULLBACK_LONG |
| PEPE/USDT | 1 | 1 | 0 | 100.00% | INF | 0.03 USDT | BEARISH_CONTINUATION | BEARISH_CONTINUATION |
| ETH/USDT | 1 | 1 | 0 | 100.00% | INF | 0.00 USDT | PULLBACK_SHORT | PULLBACK_SHORT |
| BTC/USDT | 4 | 3 | 1 | 75.00% | 0.18 | -0.18 USDT | PULLBACK_SHORT | PULLBACK_LONG |
| SOL/USDT | 2 | 1 | 1 | 50.00% | 0.05 | -0.22 USDT | PULLBACK_SHORT | BEARISH_CONTINUATION |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| PULLBACK_SHORT | 4 | 100.00% | INF | 0.55 USDT | Edge promissor. |
| PULLBACK_LONG | 4 | 75.00% | 0.15 | -0.18 USDT | Destruiu edge. |
| BEARISH_CONTINUATION | 2 | 50.00% | 0.11 | -0.20 USDT | Amostra pequena. |

### Rejeicoes

Rejeicoes auditadas: 1693. Bloqueios corretos: 658. Possiveis oportunidades perdidas: 0.

## Resultado geral - Cacador Standard

- Capital inicial: 100.00 USDT
- Capital final: 99.33 USDT
- Lucro/prejuizo liquido: -0.67 USDT (-0.67%)
- Total de trades: 37
- Wins/Losses/BE: 33/4/0
- Win rate: 89.19%
- Profit factor: 0.28
- Expectancy: -0.02 USDT por trade
- Max drawdown: 0.89%
- RR medio: -0.08R
- Taxas pagas: 0.19 USDT
- Slippage estimado: 0.08 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| ETH/USDT | 8 | 8 | 0 | 100.00% | INF | 0.06 USDT | PULLBACK_SHORT | BREAKOUT |
| AVAX/USDT | 8 | 8 | 0 | 100.00% | INF | 0.03 USDT | BULLISH_CONTINUATION | PULLBACK_LONG |
| SHIB/USDT | 4 | 4 | 0 | 100.00% | INF | 0.03 USDT | PULLBACK_LONG | BREAKDOWN |
| BTC/USDT | 9 | 8 | 1 | 88.89% | 0.31 | -0.15 USDT | BEARISH_CONTINUATION | PULLBACK_LONG |
| PEPE/USDT | 2 | 1 | 1 | 50.00% | 0.02 | -0.21 USDT | PULLBACK_SHORT | PULLBACK_LONG |
| SOL/USDT | 6 | 4 | 2 | 66.67% | 0.14 | -0.43 USDT | BREAKDOWN | BEARISH_CONTINUATION |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| BREAKDOWN | 5 | 100.00% | INF | 0.08 USDT | Edge promissor. |
| PULLBACK_SHORT | 4 | 100.00% | INF | 0.05 USDT | Edge promissor. |
| BREAKOUT | 3 | 100.00% | INF | 0.01 USDT | Edge promissor. |
| BULLISH_CONTINUATION | 11 | 90.91% | 0.19 | -0.18 USDT | Destruiu edge. |
| BEARISH_CONTINUATION | 8 | 87.50% | 0.22 | -0.22 USDT | Destruiu edge. |
| PULLBACK_LONG | 6 | 66.67% | 0.06 | -0.40 USDT | Destruiu edge. |

### Rejeicoes

Rejeicoes auditadas: 1664. Bloqueios corretos: 658. Possiveis oportunidades perdidas: 0.

## Veredito

Resultado promissor sem lookahead. Melhor modo: Conservador. Ainda exige forward test real antes de dinheiro maior.
