# Relatório de Desempenho do Radar — 2026-07-02

*Gerado em: 02/07/2026, 16:22:31*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 51 | 51 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.22R | NEUTRO |
| **Ultimas 4h** | 174 | 173 | 1 | 0 | 1 | 0 | 1 | 0% | -5.803R | 37.95R | PREJUIZO |
| **Ultimas 24h** | 370 | 368 | 2 | 0 | 2 | 0 | 2 | 0% | -6.803R | 131.6559R | PREJUIZO |
| **Hoje** | 370 | 368 | 2 | 0 | 2 | 0 | 2 | 0% | -6.803R | 131.6559R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 370 |
| **Sinais Pendentes** | 368 |
| **Sinais Fechados** | 2 |
| **Vitórias (Wins)** | 0 |
| **Derrotas (Losses)** | 2 |
| **Vitórias Parciais (TPx + SL)** | 0 |
| **TP1 + SL** | 0 |
| **Acertos com TP1** | 0 |
| **Acertos com TP2** | 0 |
| **Acertos com TP3** | 0 |
| **Loss final** | 2 |
| **Tocaram Stop (inclui parcial TP + SL)** | 2 |
| **Win Rate** | 0% |
| **Total PnL Realizado (R)** | -6.803R |
| **MFE Potencial Total (R)** | 131.6559R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.3558R |
| **Média MAE (R)** | -0.0895R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 35 |
| **Bloqueios Corretos (-1R)** | 33 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 227 | 1 | 0% | -1R | 105.56R |
| **Analise manual** | 65 | 1 | 0% | -5.803R | 8.52R |
| **Descoberta rapida** | 1 | 0 | 0% | 0R | 4.2459R |
| **Spot publico** | 2 | 0 | 0% | 0R | 0R |
| **Scheduler operacional** | 75 | 0 | 0% | 0R | 13.33R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 38 | 1 | 0% | -1R | 17.1818R | 2 | 2 |
| **Sem faixa definida** | 332 | 1 | 0% | -5.803R | 114.4741R | 33 | 31 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 243 | 2 | 0% | -6.803R | 114.7197R | 33 | 32 |
| **Continuacao de tendencia** | 73 | 0 | 0% | 0R | 12.0325R | 0 | 1 |
| **Reversao** | 19 | 0 | 0% | 0R | 2.0137R | 1 | 0 |
| **Rompimento** | 4 | 0 | 0% | 0R | 2.89R | 1 | 0 |
| **Compressao** | 26 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 5 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 90 | 0 | 0% | 0R | 41.3882R | 11 | 8 |
| **Tese formada** | 86 | 1 | 0% | -1R | 24.2118R | 2 | 2 |
| **Bloqueado** | 42 | 0 | 0% | 0R | 29.9589R | 11 | 13 |
| **Sem etapa definida** | 152 | 1 | 0% | -5.803R | 36.097R | 11 | 10 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 328 | 2 | 0% | -6.803R | 107.1727R | 30 | 30 |
| **Rompimento** | 11 | 0 | 0% | 0R | 7.34R | 2 | 0 |
| **Reversao** | 6 | 0 | 0% | 0R | 2.2145R | 1 | 0 |
| **Compressao** | 25 | 0 | 0% | 0R | 14.9287R | 2 | 3 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 107 | 10 | 5 | 66.7% |
| `TRADE_QUALITY_POOR` | 209 | 21 | 24 | 46.7% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 14 | 0 | 3 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 190 | 25 | 26 | 49.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 3 | 0 | 1 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 6 | 0 | 1 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 14 | 0 | 1 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 28 | 3 | 2 | 60.0% |
| `HTF_DATA_INSUFFICIENT` | 17 | 4 | 7 | 36.4% |
| `STRUCTURAL_STOP_TOO_WIDE` | 25 | 2 | 2 | 50.0% |
| `BTC Risk-On: Estrutura BTC 4H=bullish | 1H=bullish. Shorts em Altcoins bloqueados — não vende contra a maré do BTC.` | 11 | 2 | 3 | 40.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 15 min; libera em 30 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 14 min; libera em 29 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 13 min; libera em 28 min)` | 2 | 2 | 2 | 50.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 12 min; libera em 27 min)` | 1 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 11 min; libera em 26 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 10 min; libera em 25 min)` | 5 | 2 | 1 | 66.7% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 9 min; libera em 24 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 6 min; libera em 21 min)` | 2 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 3 min; libera em 18 min)` | 2 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 2 min; libera em 17 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (em 1 min; libera em 16 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (ha 13 min; libera em 2 min)` | 2 | 1 | 1 | 50.0% |
| `Evento de alto impacto: "Average Hourly Earnings m/m" - janela ativa de 15 min antes ate 15 min depois (ha 14 min; libera em 1 min)` | 1 | 0 | 1 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 8 | 0 | 2 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 29 min` | 2 | 2 | 0 | 100.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 25 min` | 1 | 1 | 1 | 50.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 24 min` | 2 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 23 min` | 1 | 1 | 0 | 100.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 22 min` | 2 | 1 | 0 | 100.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 7 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 6 min` | 2 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 5 min` | 2 | 2 | 1 | 66.7% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 3 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 2 min` | 3 | 0 | 1 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 0 min` | 2 | 0 | 0 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 5 | 0 | 1 | 0.0% |
| `EQH_STOPHUNT_RISK` | 3 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 24 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 7 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 16 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 6 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 35 | 0 | 0% | 0R | 0.02R | 0.0006R | 0R |
| **NVDA/USDT** | 19 | 0 | 0% | 0R | 5.74R | 0.3021R | -0.0511R |
| **EURJPY=X/USDT** | 15 | 0 | 0% | 0R | 0.61R | 0.0407R | -0.0287R |
| **BIRB/USDT** | 13 | 1 | 0% | -5.803R | 10.26R | 0.7892R | -3.6R |
| **TSLA/USDT** | 10 | 0 | 0% | 0R | 0.55R | 0.055R | -0.272R |
| **ETH/USDT** | 10 | 0 | 0% | 0R | 0R | 0R | 0R |
| **LAB/USDT** | 9 | 0 | 0% | 0R | 1.7435R | 0.1937R | 0.1799R |
| **GOOG/USDT** | 9 | 0 | 0% | 0R | 0.66R | 0.0733R | -0.0078R |
| **GPS/USDT** | 8 | 0 | 0% | 0R | 16.1723R | 2.0215R | 0.13R |
| **US/USDT** | 8 | 1 | 0% | -1R | 15.3696R | 1.9212R | 0.841R |
| **USDJPY=X/USDT** | 8 | 0 | 0% | 0R | 0.13R | 0.0163R | -0.0125R |
| **TRUTH/USDT** | 5 | 0 | 0% | 0R | 0.7178R | 0.1436R | 0.021R |
| **XAU/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **AAPL/USDT** | 4 | 0 | 0% | 0R | 3.4R | 0.85R | 0R |
| **GOOGL/USDT** | 4 | 0 | 0% | 0R | 0.8717R | 0.2179R | -0.0685R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **1h** | 102 | 0 | 0% | 0R | 22.0512R |
| **15m** | 226 | 1 | 0% | -1R | 100.5847R |
| **5m** | 16 | 0 | 0% | 0R | 0.52R |
| **4h** | 13 | 0 | 0% | 0R | 0R |
| **1d** | 13 | 1 | 0% | -5.803R | 8.5R |

