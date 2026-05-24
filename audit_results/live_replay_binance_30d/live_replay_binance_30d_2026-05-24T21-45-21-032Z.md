# Live Replay Binance 30d - Alpha Spark / Nexus

Janela testada: 2026-04-24T21:00:00.000Z ate 2026-05-24T21:00:00.000Z
Regra anti-lookahead: PASS (0 falhas)

## Comparacao de modos

| Modo | Trades | Win Rate | Profit Factor | Capital Final | Max DD | Observacao |
| ---- | -----: | -------: | ------------: | ------------: | -----: | ---------- |
| Conservador | 4 | 75.00% | 98.53 | 100.03 USDT | 0.01% | Parametros atuais/rigorosos do Nexus. |
| Cacador Standard | 36 | 72.22% | 0.32 | 99.45 USDT | 0.67% | Mais flexivel para scout/micro scout, mantendo stop e bloqueios fortes. |

## Resultado geral - Conservador

- Capital inicial: 100.00 USDT
- Capital final: 100.03 USDT
- Lucro/prejuizo liquido: 0.03 USDT (0.03%)
- Total de trades: 4
- Wins/Losses/BE: 3/1/0
- Win rate: 75.00%
- Profit factor: 98.53
- Expectancy: 0.01 USDT por trade
- Max drawdown: 0.01%
- RR medio: 0.04R
- Taxas pagas: 0.04 USDT
- Slippage estimado: 0.03 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| SOL/USDT | 1 | 1 | 0 | 100.00% | INF | 0.01 USDT | PULLBACK_SHORT | PULLBACK_SHORT |
| PEPE/USDT | 1 | 1 | 0 | 100.00% | INF | 0.01 USDT | BEARISH_CONTINUATION | BEARISH_CONTINUATION |
| BTC/USDT | 1 | 1 | 0 | 100.00% | INF | 0.01 USDT | PULLBACK_LONG | PULLBACK_LONG |
| SHIB/USDT | 1 | 0 | 1 | 0.00% | 0.00 | -0.00 USDT | PULLBACK_LONG | PULLBACK_LONG |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| PULLBACK_SHORT | 1 | 100.00% | INF | 0.01 USDT | Amostra pequena. |
| BEARISH_CONTINUATION | 1 | 100.00% | INF | 0.01 USDT | Amostra pequena. |
| PULLBACK_LONG | 2 | 50.00% | 30.72 | 0.01 USDT | Amostra pequena. |

### Rejeicoes

Rejeicoes auditadas: 1697. Bloqueios corretos: 657. Possiveis oportunidades perdidas: 0.

## Resultado geral - Cacador Standard

- Capital inicial: 100.00 USDT
- Capital final: 99.45 USDT
- Lucro/prejuizo liquido: -0.55 USDT (-0.55%)
- Total de trades: 36
- Wins/Losses/BE: 26/10/0
- Win rate: 72.22%
- Profit factor: 0.32
- Expectancy: -0.02 USDT por trade
- Max drawdown: 0.67%
- RR medio: -0.07R
- Taxas pagas: 0.16 USDT
- Slippage estimado: 0.07 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| ETH/USDT | 9 | 9 | 0 | 100.00% | INF | 0.06 USDT | BEARISH_CONTINUATION | BREAKOUT |
| SHIB/USDT | 3 | 3 | 0 | 100.00% | INF | 0.02 USDT | PULLBACK_LONG | BEARISH_CONTINUATION |
| PEPE/USDT | 2 | 2 | 0 | 100.00% | INF | 0.02 USDT | BEARISH_CONTINUATION | PULLBACK_SHORT |
| AVAX/USDT | 8 | 3 | 5 | 37.50% | 0.27 | -0.04 USDT | BULLISH_CONTINUATION | BREAKOUT |
| BTC/USDT | 8 | 5 | 3 | 62.50% | 0.18 | -0.20 USDT | BEARISH_CONTINUATION | BULLISH_CONTINUATION |
| SOL/USDT | 6 | 4 | 2 | 66.67% | 0.19 | -0.40 USDT | BREAKDOWN | BEARISH_CONTINUATION |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| BREAKDOWN | 2 | 50.00% | 227.76 | 0.08 USDT | Amostra pequena. |
| PULLBACK_SHORT | 3 | 100.00% | INF | 0.03 USDT | Edge promissor. |
| PULLBACK_LONG | 4 | 75.00% | 3.28 | 0.01 USDT | Edge promissor. |
| BREAKOUT | 4 | 75.00% | 0.06 | -0.06 USDT | Destruiu edge. |
| BEARISH_CONTINUATION | 10 | 80.00% | 0.30 | -0.20 USDT | Destruiu edge. |
| BULLISH_CONTINUATION | 13 | 61.54% | 0.07 | -0.42 USDT | Destruiu edge. |

### Rejeicoes

Rejeicoes auditadas: 1665. Bloqueios corretos: 657. Possiveis oportunidades perdidas: 0.

## Veredito

Amostra pequena. Melhor modo: Conservador, capital final 100.03 USDT, mas ainda nao prova edge.
