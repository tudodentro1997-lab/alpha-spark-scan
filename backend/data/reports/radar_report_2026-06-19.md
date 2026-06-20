# Relatório de Desempenho do Radar — 2026-06-19

*Gerado em: 19/06/2026, 20:51:51*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 82 | 82 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.22R | NEUTRO |
| **Ultimas 4h** | 384 | 384 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 16.07R | NEUTRO |
| **Ultimas 24h** | 678 | 664 | 14 | 0 | 12 | 0 | 12 | 14.29% | -8.668R | 192.9139R | PREJUIZO |
| **Hoje** | 678 | 664 | 14 | 0 | 12 | 0 | 12 | 14.29% | -8.668R | 192.9139R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 678 |
| **Sinais Pendentes** | 664 |
| **Sinais Fechados** | 14 |
| **Vitórias (Wins)** | 2 |
| **Derrotas (Losses)** | 12 |
| **Vitórias Parciais (TPx + SL)** | 0 |
| **TP1 + SL** | 0 |
| **Acertos com TP1** | 0 |
| **Acertos com TP2** | 2 |
| **Acertos com TP3** | 2 |
| **Loss final** | 12 |
| **Tocaram Stop (inclui parcial TP + SL)** | 12 |
| **Win Rate** | 14.29% |
| **Total PnL Realizado (R)** | -8.668R |
| **MFE Potencial Total (R)** | 192.9139R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.2845R |
| **Média MAE (R)** | -0.0747R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 52 |
| **Bloqueios Corretos (-1R)** | 13 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 331 | 11 | 18.18% | -5.668R | 113.3917R |
| **Analise manual** | 333 | 0 | 0% | 0R | 53.4304R |
| **Descoberta rapida** | 1 | 0 | 0% | 0R | 5.91R |
| **Spot publico** | 7 | 2 | 0% | -2R | 8.5444R |
| **Scheduler operacional** | 6 | 1 | 0% | -1R | 11.6374R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 26 | 4 | 0% | -4R | 57.3219R | 15 | 4 |
| **Sem faixa definida** | 652 | 10 | 20% | -4.668R | 135.592R | 37 | 9 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 402 | 13 | 15.38% | -7.668R | 166.4734R | 47 | 12 |
| **Continuacao de tendencia** | 9 | 1 | 0% | -1R | 1.07R | 1 | 1 |
| **Reversao** | 13 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 17 | 0 | 0% | 0R | 25.3705R | 4 | 0 |
| **Compressao** | 200 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 37 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 185 | 1 | 0% | -1R | 48.6919R | 11 | 3 |
| **Tese formada** | 22 | 3 | 0% | -3R | 56.4963R | 14 | 3 |
| **Bloqueado** | 17 | 0 | 0% | 0R | 1.2046R | 0 | 1 |
| **Sem etapa definida** | 454 | 10 | 20% | -4.668R | 86.5211R | 27 | 6 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 568 | 14 | 14.29% | -8.668R | 149.3921R | 42 | 12 |
| **Rompimento** | 34 | 0 | 0% | 0R | 18.63R | 8 | 0 |
| **Reversao** | 6 | 0 | 0% | 0R | 0R | 0 | 1 |
| **Compressao** | 70 | 0 | 0% | 0R | 24.8918R | 2 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 178 | 1 | 5 | 16.7% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 329 | 5 | 31 | 13.9% |
| `TRADE_QUALITY_POOR` | 298 | 7 | 30 | 18.9% |
| `STRUCTURAL_STOP_TOO_WIDE` | 63 | 0 | 14 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 6 | 0 | 2 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 6 | 0 | 2 | 0.0% |
| `BTC Risk-Off: Estrutura BTC 4H=bearish | 1H=bearish. Longs em Altcoins bloqueados.` | 31 | 2 | 0 | 100.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 87 | 0 | 3 | 0.0% |
| `RANGING_STRUCTURE` | 51 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 190 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 13 | 0 | 1 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 4 | 0 | 0 | 0.0% |
| `EQL_STOPHUNT_RISK` | 8 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 12 | 0 | 7 | 0.0% |
| `HARD_CHOP_REGIME` | 42 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 14 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 3 | 1 | 2 | 33.3% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 1 | 1 | 0 | 100.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 3 | 0 | 0 | 0.0% |
| `EQH_STOPHUNT_RISK` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 249 | 0 | 0% | 0R | 1.3048R | 0.0052R | -0.0065R |
| **LUMIA/USDT** | 44 | 1 | 0% | -1R | 93.8701R | 2.1334R | -1.2098R |
| **ETH/USDT** | 17 | 0 | 0% | 0R | 0.5656R | 0.0333R | -0.0069R |
| **DEXE/USDT** | 17 | 0 | 0% | 0R | 0.12R | 0.0071R | -0.01R |
| **ORDI/USDT** | 11 | 1 | 100% | 1.7103R | 4.9468R | 0.4497R | -0.25R |
| **KMNO/USDT** | 10 | 2 | 0% | -2R | 3.833R | 0.3833R | 0.2892R |
| **IO/USDT** | 10 | 0 | 0% | 0R | 2.7126R | 0.2713R | -0.5006R |
| **MEGA/USDT** | 9 | 0 | 0% | 0R | 0.5797R | 0.0644R | 0.0237R |
| **EIGEN/USDT** | 9 | 2 | 0% | -2R | 9.16R | 1.0178R | 0.2687R |
| **BLESS/USDT** | 8 | 0 | 0% | 0R | 0.39R | 0.0488R | -0.05R |
| **ETC/USDT** | 7 | 0 | 0% | 0R | 3.3364R | 0.4766R | -0.3528R |
| **FIO/USDT** | 7 | 0 | 0% | 0R | 2.73R | 0.39R | 0R |
| **BICO/USDT** | 7 | 0 | 0% | 0R | 0R | 0R | 0R |
| **HEI/USDT** | 7 | 0 | 0% | 0R | 4.36R | 0.6229R | 0R |
| **BANK/USDT** | 6 | 0 | 0% | 0R | 0.35R | 0.0583R | 0.0873R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 252 | 13 | 15.38% | -7.668R | 127.7679R |
| **1h** | 225 | 1 | 0% | -1R | 36.9504R |
| **5m** | 68 | 0 | 0% | 0R | 9.76R |
| **4h** | 66 | 0 | 0% | 0R | 11.97R |
| **1d** | 67 | 0 | 0% | 0R | 6.4656R |

