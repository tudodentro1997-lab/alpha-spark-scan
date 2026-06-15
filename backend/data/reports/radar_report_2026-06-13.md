# Relatório de Desempenho do Radar — 2026-06-13

*Gerado em: 13/06/2026, 20:56:31*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 19 | 19 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0.65R | NEUTRO |
| **Ultimas 4h** | 107 | 104 | 3 | 0 | 2 | 0 | 2 | 33.33% | 1.9188R | 46.0984R | LUCRO |
| **Ultimas 24h** | 219 | 194 | 25 | 3 | 16 | 0 | 21 | 36% | 0.3413R | 111.6451R | LUCRO |
| **Hoje** | 219 | 194 | 25 | 3 | 16 | 0 | 21 | 36% | 0.3413R | 111.6451R | LUCRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 219 |
| **Sinais Pendentes** | 194 |
| **Sinais Fechados** | 25 |
| **Vitórias (Wins)** | 9 |
| **Derrotas (Losses)** | 16 |
| **Vitórias Parciais (TPx + SL)** | 5 |
| **TP1 + SL** | 3 |
| **Acertos com TP1** | 3 |
| **Acertos com TP2** | 5 |
| **Acertos com TP3** | 3 |
| **Loss final** | 16 |
| **Tocaram Stop (inclui parcial TP + SL)** | 21 |
| **Win Rate** | 36% |
| **Total PnL Realizado (R)** | 0.3413R |
| **MFE Potencial Total (R)** | 111.6451R |
| **Veredito** | LUCRO |
| **Média MFE (R)** | 0.5098R |
| **Média MAE (R)** | 0.0772R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 34 |
| **Bloqueios Corretos (-1R)** | 15 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 190 | 17 | 47.06% | 5.798R | 86.3467R |
| **Descoberta rapida** | 28 | 8 | 12.5% | -5.4567R | 23.7797R |
| **Scheduler operacional** | 1 | 0 | 0% | 0R | 1.5187R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 48 | 12 | 16.67% | -4.5379R | 38.816R | 12 | 13 |
| **Sem faixa definida** | 171 | 13 | 53.85% | 4.8792R | 72.8291R | 22 | 2 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 207 | 21 | 38.1% | 2.5454R | 107.2581R | 31 | 13 |
| **Continuacao de tendencia** | 6 | 4 | 25% | -2.2041R | 3.6233R | 3 | 2 |
| **Reversao** | 1 | 0 | 0% | 0R | 0.0737R | 0 | 0 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0.1R | 0 | 0 |
| **Compressao** | 2 | 0 | 0% | 0R | 0.59R | 0 | 0 |
| **Lateralizacao** | 2 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 84 | 5 | 60% | 7.927R | 46.2012R | 15 | 3 |
| **Tese formada** | 36 | 9 | 11.11% | -6.4567R | 26.3043R | 8 | 10 |
| **Bloqueado** | 1 | 0 | 0% | 0R | 0.2014R | 0 | 0 |
| **Sem etapa definida** | 98 | 11 | 45.45% | -1.129R | 38.9382R | 11 | 2 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 186 | 25 | 36% | 0.3413R | 104.7811R | 33 | 15 |
| **Rompimento** | 3 | 0 | 0% | 0R | 0.7039R | 0 | 0 |
| **Reversao** | 4 | 0 | 0% | 0R | 1.2378R | 0 | 0 |
| **Compressao** | 26 | 0 | 0% | 0R | 4.9223R | 1 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 60 | 1 | 3 | 25.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 141 | 2 | 12 | 14.3% |
| `TRADE_QUALITY_POOR` | 122 | 1 | 10 | 9.1% |
| `STRUCTURAL_STOP_TOO_WIDE` | 32 | 0 | 3 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 24 | 0 | 1 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 5 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 3 | 0 | 0 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 2 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 2 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 1 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 4 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 4 | 0 | 0 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 2 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **KAITO/USDT** | 11 | 1 | 100% | 3.9188R | 12.4299R | 1.13R | -1.2645R |
| **SPORTFUN/USDT** | 10 | 0 | 0% | 0R | 20.8071R | 2.0807R | 0.3343R |
| **DEXE/USDT** | 6 | 0 | 0% | 0R | 0.8014R | 0.1336R | 0.1359R |
| **AKT/USDT** | 6 | 1 | 0% | -1R | 2.05R | 0.3417R | -0.2745R |
| **AIOT/USDT** | 5 | 4 | 25% | -1.4567R | 2.0004R | 0.4001R | 1.9088R |
| **PHA/USDT** | 5 | 2 | 0% | -2R | 6.3829R | 1.2766R | 0.752R |
| **BAS/USDT** | 5 | 0 | 0% | 0R | 4.68R | 0.936R | -0.62R |
| **ARIA/USDT** | 4 | 1 | 0% | -1R | 0.9514R | 0.2379R | 0.3959R |
| **BRETT/USDT** | 4 | 0 | 0% | 0R | 6.4779R | 1.6195R | 0.1683R |
| **METIS/USDT** | 4 | 0 | 0% | 0R | 2.1154R | 0.5289R | 0.79R |
| **SOL/USDT** | 4 | 0 | 0% | 0R | 0.3952R | 0.0988R | 0.0002R |
| **COAI/USDT** | 4 | 2 | 100% | 1.5918R | 5.4568R | 1.3642R | -1.4822R |
| **ICP/USDT** | 4 | 1 | 0% | -1R | 1.5991R | 0.3998R | 0.1432R |
| **SYN/USDT** | 4 | 0 | 0% | 0R | 0.69R | 0.1725R | -0.5975R |
| **NAORIS/USDT** | 4 | 0 | 0% | 0R | 0.77R | 0.1925R | -0.0025R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 112 | 18 | 38.89% | 0.5859R | 66.4415R |
| **1h** | 88 | 3 | 33.33% | -1.1634R | 30.7483R |
| **5m** | 19 | 4 | 25% | 0.9188R | 14.4553R |

