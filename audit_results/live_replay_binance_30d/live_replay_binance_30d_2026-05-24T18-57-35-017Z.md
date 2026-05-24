# Live Replay Binance 30d - Alpha Spark / Nexus

Janela testada: 2026-05-23T18:45:00.000Z ate 2026-05-24T18:45:00.000Z
Regra anti-lookahead: PASS (0 falhas)

## Comparacao de modos

| Modo | Trades | Win Rate | Profit Factor | Capital Final | Max DD | Observacao |
| ---- | -----: | -------: | ------------: | ------------: | -----: | ---------- |
| Cacador Standard | 6 | 83.33% | 2.77 | 100.36 USDT | 0.21% | Mais flexivel para scout/micro scout, mantendo stop e bloqueios fortes. |

## Resultado geral - Cacador Standard

- Capital inicial: 100.00 USDT
- Capital final: 100.36 USDT
- Lucro/prejuizo liquido: 0.36 USDT (0.36%)
- Total de trades: 6
- Wins/Losses/BE: 5/1/0
- Win rate: 83.33%
- Profit factor: 2.77
- Expectancy: 0.06 USDT por trade
- Max drawdown: 0.21%
- RR medio: 0.22R
- Taxas pagas: 0.06 USDT
- Slippage estimado: 0.03 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| BTC/USDT | 1 | 1 | 0 | 100.00% | INF | 0.51 USDT | PULLBACK_LONG | PULLBACK_LONG |
| ETH/USDT | 2 | 2 | 0 | 100.00% | INF | 0.03 USDT | BEARISH_CONTINUATION | BULLISH_CONTINUATION |
| SOL/USDT | 2 | 2 | 0 | 100.00% | INF | 0.03 USDT | BEARISH_CONTINUATION | PULLBACK_LONG |
| PEPE/USDT | 1 | 0 | 1 | 0.00% | 0.00 | -0.21 USDT | PULLBACK_LONG | PULLBACK_LONG |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| PULLBACK_LONG | 3 | 66.67% | 2.53 | 0.31 USDT | Edge promissor. |
| BEARISH_CONTINUATION | 2 | 100.00% | INF | 0.05 USDT | Amostra pequena. |
| BULLISH_CONTINUATION | 1 | 100.00% | INF | 0.00 USDT | Amostra pequena. |

### Rejeicoes

Rejeicoes auditadas: 266. Bloqueios corretos: 82. Possiveis oportunidades perdidas: 0.

## Veredito

Amostra pequena. Melhor modo: Cacador Standard, capital final 100.36 USDT, mas ainda nao prova edge.
