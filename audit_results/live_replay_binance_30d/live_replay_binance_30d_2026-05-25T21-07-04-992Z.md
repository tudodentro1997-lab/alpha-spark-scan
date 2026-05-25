# Live Replay Binance 30d - Alpha Spark / Nexus

Janela testada: 2026-04-25T19:25:00.000Z ate 2026-05-25T19:25:00.000Z
Regra anti-lookahead: PASS (0 falhas)
Historico visivel por decisao: mesma janela da varredura real (5m=49, 15m=49, 1h=149, 4h=149, 1d=199 candles fechados).

## Comparacao de modos

| Modo | Trades | Win Rate | Profit Factor | Capital Final | Max DD | Observacao |
| ---- | -----: | -------: | ------------: | ------------: | -----: | ---------- |
| Cacador Standard | 62 | 38.71% | 0.40 | 94.70 USDT | 6.79% | Mais flexivel para scout/micro scout, mantendo stop e bloqueios fortes. |

## Resultado geral - Cacador Standard

- Capital inicial: 100.00 USDT
- Capital final: 94.70 USDT
- Lucro/prejuizo liquido: -5.30 USDT (-5.30%)
- Total de trades: 62
- Wins/Losses/BE: 24/38/0
- Win rate: 38.71%
- Profit factor: 0.40
- Expectancy: -0.09 USDT por trade
- Max drawdown: 6.79%
- RR medio: -0.30R
- Taxas pagas: 1.28 USDT
- Slippage estimado: 0.65 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| SOL/USDT | 7 | 5 | 2 | 71.43% | 1.71 | 0.31 USDT | BULLISH_CONTINUATION | PULLBACK_SHORT |
| BTC/USDT | 20 | 7 | 13 | 35.00% | 0.89 | -0.32 USDT | BEARISH_CONTINUATION | BULLISH_CONTINUATION |
| PEPE/USDT | 12 | 7 | 5 | 58.33% | 0.11 | -0.62 USDT | BEARISH_CONTINUATION | PULLBACK_LONG |
| SHIB/USDT | 8 | 3 | 5 | 37.50% | 0.10 | -0.86 USDT | PULLBACK_SHORT | PULLBACK_LONG |
| ETH/USDT | 6 | 1 | 5 | 16.67% | 0.02 | -1.10 USDT | BULLISH_CONTINUATION | PULLBACK_SHORT |
| AVAX/USDT | 9 | 1 | 8 | 11.11% | 0.00 | -2.70 USDT | PULLBACK_SHORT | PULLBACK_LONG |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| BEARISH_CONTINUATION | 9 | 33.33% | 1.04 | 0.04 USDT | Neutro/misto. |
| BREAKOUT | 2 | 50.00% | 0.12 | -0.20 USDT | Amostra pequena. |
| BREAKDOWN | 4 | 50.00% | 0.01 | -0.43 USDT | Destruiu edge. |
| BULLISH_CONTINUATION | 10 | 30.00% | 0.61 | -0.77 USDT | Destruiu edge. |
| PULLBACK_SHORT | 10 | 50.00% | 0.18 | -0.91 USDT | Destruiu edge. |
| PULLBACK_LONG | 27 | 37.04% | 0.21 | -3.03 USDT | Destruiu edge. |

### Rejeicoes

Rejeicoes registradas: 22368. Bloqueios corretos: 19342. Sinais bloqueados que depois tocaram +1R: 3026 (contagem por candle). Episodios perdidos aproximados: 351 (mesmo ativo/direcao agrupado em ate 1h). Sem candles suficientes para avaliar: 0.

## Veredito

Nao provou edge no periodo. Melhor modo: Cacador Standard, mas o sistema ainda precisa melhorar antes de operar automatico real.
