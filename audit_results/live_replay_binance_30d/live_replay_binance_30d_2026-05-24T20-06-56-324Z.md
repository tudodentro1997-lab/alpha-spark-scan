# Live Replay Binance 30d - Alpha Spark / Nexus

Janela testada: 2026-04-24T19:00:00.000Z ate 2026-05-24T19:00:00.000Z
Regra anti-lookahead: PASS (0 falhas)

## Comparacao de modos

| Modo | Trades | Win Rate | Profit Factor | Capital Final | Max DD | Observacao |
| ---- | -----: | -------: | ------------: | ------------: | -----: | ---------- |
| Conservador | 4 | 75.00% | 3.35 | 100.02 USDT | 0.01% | Parametros atuais/rigorosos do Nexus. |
| Cacador Standard | 35 | 62.86% | 0.28 | 99.42 USDT | 0.68% | Mais flexivel para scout/micro scout, mantendo stop e bloqueios fortes. |

## Resultado geral - Conservador

- Capital inicial: 100.00 USDT
- Capital final: 100.02 USDT
- Lucro/prejuizo liquido: 0.02 USDT (0.02%)
- Total de trades: 4
- Wins/Losses/BE: 3/1/0
- Win rate: 75.00%
- Profit factor: 3.35
- Expectancy: 0.00 USDT por trade
- Max drawdown: 0.01%
- RR medio: 0.02R
- Taxas pagas: 0.04 USDT
- Slippage estimado: 0.03 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| SOL/USDT | 1 | 1 | 0 | 100.00% | INF | 0.01 USDT | PULLBACK_SHORT | PULLBACK_SHORT |
| BTC/USDT | 1 | 1 | 0 | 100.00% | INF | 0.01 USDT | PULLBACK_LONG | PULLBACK_LONG |
| PEPE/USDT | 1 | 1 | 0 | 100.00% | INF | 0.00 USDT | BEARISH_CONTINUATION | BEARISH_CONTINUATION |
| SHIB/USDT | 1 | 0 | 1 | 0.00% | 0.00 | -0.01 USDT | PULLBACK_LONG | PULLBACK_LONG |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| PULLBACK_SHORT | 1 | 100.00% | INF | 0.01 USDT | Amostra pequena. |
| BEARISH_CONTINUATION | 1 | 100.00% | INF | 0.00 USDT | Amostra pequena. |
| PULLBACK_LONG | 2 | 50.00% | 1.31 | 0.00 USDT | Amostra pequena. |

### Rejeicoes

Rejeicoes auditadas: 1699. Bloqueios corretos: 658. Possiveis oportunidades perdidas: 0.

## Resultado geral - Cacador Standard

- Capital inicial: 100.00 USDT
- Capital final: 99.42 USDT
- Lucro/prejuizo liquido: -0.58 USDT (-0.58%)
- Total de trades: 35
- Wins/Losses/BE: 22/13/0
- Win rate: 62.86%
- Profit factor: 0.28
- Expectancy: -0.02 USDT por trade
- Max drawdown: 0.68%
- RR medio: -0.08R
- Taxas pagas: 0.16 USDT
- Slippage estimado: 0.07 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| ETH/USDT | 8 | 7 | 1 | 87.50% | 459.74 | 0.06 USDT | PULLBACK_SHORT | BREAKOUT |
| SHIB/USDT | 3 | 3 | 0 | 100.00% | INF | 0.02 USDT | PULLBACK_LONG | BEARISH_CONTINUATION |
| PEPE/USDT | 2 | 2 | 0 | 100.00% | INF | 0.01 USDT | PULLBACK_SHORT | BEARISH_CONTINUATION |
| AVAX/USDT | 8 | 2 | 6 | 25.00% | 0.25 | -0.04 USDT | BULLISH_CONTINUATION | BREAKOUT |
| BTC/USDT | 8 | 4 | 4 | 50.00% | 0.18 | -0.20 USDT | BEARISH_CONTINUATION | BULLISH_CONTINUATION |
| SOL/USDT | 6 | 4 | 2 | 66.67% | 0.15 | -0.42 USDT | BREAKDOWN | BEARISH_CONTINUATION |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| BREAKDOWN | 2 | 50.00% | 95.48 | 0.07 USDT | Amostra pequena. |
| PULLBACK_SHORT | 3 | 100.00% | INF | 0.03 USDT | Edge promissor. |
| PULLBACK_LONG | 4 | 50.00% | 1.41 | 0.00 USDT | Edge promissor. |
| BREAKOUT | 3 | 33.33% | 0.01 | -0.06 USDT | Destruiu edge. |
| BEARISH_CONTINUATION | 10 | 80.00% | 0.26 | -0.21 USDT | Destruiu edge. |
| BULLISH_CONTINUATION | 13 | 53.85% | 0.07 | -0.42 USDT | Destruiu edge. |

### Rejeicoes

Rejeicoes auditadas: 1668. Bloqueios corretos: 658. Possiveis oportunidades perdidas: 0.

## Veredito

Amostra pequena. Melhor modo: Conservador, capital final 100.02 USDT, mas ainda nao prova edge.
