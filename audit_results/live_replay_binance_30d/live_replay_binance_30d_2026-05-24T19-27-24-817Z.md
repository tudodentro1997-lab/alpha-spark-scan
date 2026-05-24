# Live Replay Binance 30d - Alpha Spark / Nexus

Janela testada: 2026-04-24T19:00:00.000Z ate 2026-05-24T19:00:00.000Z
Regra anti-lookahead: PASS (0 falhas)

## Comparacao de modos

| Modo | Trades | Win Rate | Profit Factor | Capital Final | Max DD | Observacao |
| ---- | -----: | -------: | ------------: | ------------: | -----: | ---------- |
| Conservador | 8 | 75.00% | 0.20 | 99.65 USDT | 0.40% | Parametros atuais/rigorosos do Nexus. |
| Cacador Standard | 36 | 88.89% | 0.27 | 99.32 USDT | 0.86% | Mais flexivel para scout/micro scout, mantendo stop e bloqueios fortes. |

## Resultado geral - Conservador

- Capital inicial: 100.00 USDT
- Capital final: 99.65 USDT
- Lucro/prejuizo liquido: -0.35 USDT (-0.35%)
- Total de trades: 8
- Wins/Losses/BE: 6/2/0
- Win rate: 75.00%
- Profit factor: 0.20
- Expectancy: -0.04 USDT por trade
- Max drawdown: 0.40%
- RR medio: -0.22R
- Taxas pagas: 0.13 USDT
- Slippage estimado: 0.07 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| PEPE/USDT | 1 | 1 | 0 | 100.00% | INF | 0.03 USDT | BEARISH_CONTINUATION | BEARISH_CONTINUATION |
| SHIB/USDT | 1 | 1 | 0 | 100.00% | INF | 0.02 USDT | PULLBACK_LONG | PULLBACK_LONG |
| BTC/USDT | 4 | 3 | 1 | 75.00% | 0.18 | -0.18 USDT | PULLBACK_SHORT | PULLBACK_LONG |
| SOL/USDT | 2 | 1 | 1 | 50.00% | 0.05 | -0.21 USDT | PULLBACK_SHORT | BEARISH_CONTINUATION |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| PULLBACK_SHORT | 2 | 100.00% | INF | 0.03 USDT | Amostra pequena. |
| PULLBACK_LONG | 4 | 75.00% | 0.15 | -0.18 USDT | Destruiu edge. |
| BEARISH_CONTINUATION | 2 | 50.00% | 0.11 | -0.20 USDT | Amostra pequena. |

### Rejeicoes

Rejeicoes auditadas: 1695. Bloqueios corretos: 658. Possiveis oportunidades perdidas: 0.

## Resultado geral - Cacador Standard

- Capital inicial: 100.00 USDT
- Capital final: 99.32 USDT
- Lucro/prejuizo liquido: -0.68 USDT (-0.68%)
- Total de trades: 36
- Wins/Losses/BE: 32/4/0
- Win rate: 88.89%
- Profit factor: 0.27
- Expectancy: -0.02 USDT por trade
- Max drawdown: 0.86%
- RR medio: -0.09R
- Taxas pagas: 0.19 USDT
- Slippage estimado: 0.08 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| ETH/USDT | 8 | 8 | 0 | 100.00% | INF | 0.06 USDT | BEARISH_CONTINUATION | BREAKOUT |
| SHIB/USDT | 4 | 4 | 0 | 100.00% | INF | 0.03 USDT | PULLBACK_LONG | BREAKDOWN |
| AVAX/USDT | 7 | 7 | 0 | 100.00% | INF | 0.02 USDT | BULLISH_CONTINUATION | BREAKDOWN |
| BTC/USDT | 9 | 8 | 1 | 88.89% | 0.30 | -0.16 USDT | BEARISH_CONTINUATION | BULLISH_CONTINUATION |
| PEPE/USDT | 2 | 1 | 1 | 50.00% | 0.02 | -0.21 USDT | PULLBACK_SHORT | PULLBACK_LONG |
| SOL/USDT | 6 | 4 | 2 | 66.67% | 0.14 | -0.43 USDT | BREAKDOWN | BEARISH_CONTINUATION |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| BREAKDOWN | 4 | 100.00% | INF | 0.07 USDT | Edge promissor. |
| PULLBACK_SHORT | 4 | 100.00% | INF | 0.05 USDT | Edge promissor. |
| BREAKOUT | 3 | 100.00% | INF | 0.01 USDT | Edge promissor. |
| PULLBACK_LONG | 5 | 80.00% | 0.13 | -0.19 USDT | Destruiu edge. |
| BEARISH_CONTINUATION | 8 | 87.50% | 0.24 | -0.21 USDT | Destruiu edge. |
| BULLISH_CONTINUATION | 12 | 83.33% | 0.08 | -0.41 USDT | Destruiu edge. |

### Rejeicoes

Rejeicoes auditadas: 1665. Bloqueios corretos: 658. Possiveis oportunidades perdidas: 0.

## Veredito

Amostra pequena. Melhor modo: Conservador, capital final 99.65 USDT, mas ainda nao prova edge.
