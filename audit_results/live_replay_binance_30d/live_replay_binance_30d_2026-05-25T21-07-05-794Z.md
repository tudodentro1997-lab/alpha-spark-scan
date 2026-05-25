# Live Replay Binance 30d - Alpha Spark / Nexus

Janela testada: 2026-04-25T19:25:00.000Z ate 2026-05-25T19:25:00.000Z
Regra anti-lookahead: PASS (0 falhas)
Historico visivel por decisao: mesma janela da varredura real (5m=49, 15m=49, 1h=149, 4h=149, 1d=199 candles fechados).

## Comparacao de modos

| Modo | Trades | Win Rate | Profit Factor | Capital Final | Max DD | Observacao |
| ---- | -----: | -------: | ------------: | ------------: | -----: | ---------- |
| Conservador | 61 | 37.70% | 0.40 | 94.85 USDT | 6.58% | Parametros atuais/rigorosos do Nexus. |

## Resultado geral - Conservador

- Capital inicial: 100.00 USDT
- Capital final: 94.85 USDT
- Lucro/prejuizo liquido: -5.15 USDT (-5.15%)
- Total de trades: 61
- Wins/Losses/BE: 23/38/0
- Win rate: 37.70%
- Profit factor: 0.40
- Expectancy: -0.08 USDT por trade
- Max drawdown: 6.58%
- RR medio: -0.31R
- Taxas pagas: 1.23 USDT
- Slippage estimado: 0.62 USDT

### Resultado por moeda

| Moeda | Trades | Wins | Losses | Win Rate | Profit Factor | PnL Liquido | Melhor Setup | Pior Setup |
| ----- | -----: | ---: | -----: | -------: | ------------: | ----------: | ------------ | ---------- |
| SOL/USDT | 7 | 5 | 2 | 71.43% | 1.71 | 0.31 USDT | BULLISH_CONTINUATION | PULLBACK_SHORT |
| BTC/USDT | 19 | 7 | 12 | 36.84% | 1.00 | -0.01 USDT | BEARISH_CONTINUATION | PULLBACK_SHORT |
| PEPE/USDT | 12 | 7 | 5 | 58.33% | 0.11 | -0.62 USDT | BEARISH_CONTINUATION | PULLBACK_LONG |
| SHIB/USDT | 8 | 2 | 6 | 25.00% | 0.03 | -1.08 USDT | BREAKOUT | PULLBACK_LONG |
| ETH/USDT | 6 | 1 | 5 | 16.67% | 0.02 | -1.10 USDT | BULLISH_CONTINUATION | PULLBACK_SHORT |
| AVAX/USDT | 9 | 1 | 8 | 11.11% | 0.00 | -2.65 USDT | PULLBACK_SHORT | PULLBACK_LONG |

### Resultado por setup

| Setup | Trades | Win Rate | Profit Factor | PnL | Observacao |
| ----- | -----: | -------: | ------------: | --: | ---------- |
| BEARISH_CONTINUATION | 9 | 33.33% | 1.09 | 0.10 USDT | Neutro/misto. |
| BREAKOUT | 2 | 50.00% | 0.12 | -0.20 USDT | Amostra pequena. |
| BREAKDOWN | 4 | 50.00% | 0.01 | -0.43 USDT | Destruiu edge. |
| BULLISH_CONTINUATION | 9 | 33.33% | 0.71 | -0.50 USDT | Destruiu edge. |
| PULLBACK_SHORT | 10 | 40.00% | 0.09 | -1.20 USDT | Destruiu edge. |
| PULLBACK_LONG | 27 | 37.04% | 0.22 | -2.93 USDT | Destruiu edge. |

### Rejeicoes

Rejeicoes registradas: 22369. Bloqueios corretos: 19343. Sinais bloqueados que depois tocaram +1R: 3026 (contagem por candle). Episodios perdidos aproximados: 351 (mesmo ativo/direcao agrupado em ate 1h). Sem candles suficientes para avaliar: 0.

## Veredito

Nao provou edge no periodo. Melhor modo: Conservador, mas o sistema ainda precisa melhorar antes de operar automatico real.
