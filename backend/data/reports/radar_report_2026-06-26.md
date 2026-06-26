# Relatório de Desempenho do Radar — 2026-06-26

*Gerado em: 26/06/2026, 18:14:40*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 32 | 32 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 3R | NEUTRO |
| **Ultimas 4h** | 179 | 179 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 41.0213R | NEUTRO |
| **Ultimas 24h** | 296 | 268 | 28 | 2 | 20 | 0 | 23 | 28.57% | -16.9979R | 107.8448R | PREJUIZO |
| **Hoje** | 296 | 268 | 28 | 2 | 20 | 0 | 23 | 28.57% | -16.9979R | 107.8448R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 296 |
| **Sinais Pendentes** | 268 |
| **Sinais Fechados** | 28 |
| **Vitórias (Wins)** | 8 |
| **Derrotas (Losses)** | 20 |
| **Vitórias Parciais (TPx + SL)** | 3 |
| **TP1 + SL** | 2 |
| **Acertos com TP1** | 2 |
| **Acertos com TP2** | 5 |
| **Acertos com TP3** | 4 |
| **Loss final** | 20 |
| **Tocaram Stop (inclui parcial TP + SL)** | 23 |
| **Win Rate** | 28.57% |
| **Total PnL Realizado (R)** | -16.9979R |
| **MFE Potencial Total (R)** | 107.8448R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.3643R |
| **Média MAE (R)** | 0.1544R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 34 |
| **Bloqueios Corretos (-1R)** | 20 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 246 | 25 | 28% | -15.0705R | 94.2282R |
| **Analise manual** | 40 | 1 | 100% | 0.0726R | 0.3809R |
| **Descoberta rapida** | 3 | 1 | 0% | -1R | 3.4463R |
| **Spot publico** | 4 | 1 | 0% | -1R | 4.9294R |
| **Scheduler operacional** | 3 | 0 | 0% | 0R | 4.86R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 23 | 3 | 0% | -3R | 20.6297R | 7 | 0 |
| **Sem faixa definida** | 273 | 25 | 32% | -13.9979R | 87.2151R | 27 | 20 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 254 | 26 | 30.77% | -14.9979R | 107.33R | 34 | 19 |
| **Continuacao de tendencia** | 8 | 2 | 0% | -2R | 0.2748R | 0 | 1 |
| **Reversao** | 5 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0.24R | 0 | 0 |
| **Compressao** | 21 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 7 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 109 | 7 | 57.14% | -1.668R | 31.981R | 10 | 3 |
| **Tese formada** | 16 | 2 | 0% | -2R | 17.6157R | 6 | 0 |
| **Bloqueado** | 14 | 6 | 0% | -6R | 6.6045R | 2 | 7 |
| **Sem etapa definida** | 157 | 13 | 30.77% | -7.3299R | 51.6436R | 16 | 10 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 260 | 28 | 28.57% | -16.9979R | 101.339R | 32 | 20 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0.1009R | 0 | 0 |
| **Reversao** | 9 | 0 | 0% | 0R | 1.0023R | 0 | 0 |
| **Compressao** | 26 | 0 | 0% | 0R | 5.4026R | 2 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 22 | 0 | 0 | 0.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 38 | 0 | 4 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 190 | 12 | 24 | 33.3% |
| `TRADE_QUALITY_POOR` | 201 | 18 | 15 | 54.5% |
| `TARGET_ZONE_RR_TOO_LOW` | 111 | 7 | 3 | 70.0% |
| `HTF_DATA_INSUFFICIENT` | 21 | 8 | 2 | 80.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 5 | 3 | 0 | 100.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 26 | 0 | 2 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 5 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 8 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 1 | 0 | 0 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 2 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 4 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 10 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 1 | 0 | 0 | 0.0% |
| `EQL_STOPHUNT_RISK` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **COLLECT/USDT** | 13 | 2 | 0% | -2R | 2.9673R | 0.2283R | 0.2293R |
| **BTC/USDT** | 10 | 0 | 0% | 0R | 0R | 0R | 0R |
| **SKYAI/USDT** | 9 | 0 | 0% | 0R | 5.1925R | 0.5769R | -0.0066R |
| **VELVET/USDT** | 7 | 0 | 0% | 0R | 9.3404R | 1.3343R | -0.0212R |
| **O/USDT** | 7 | 4 | 0% | -4R | 2.8846R | 0.4121R | 0.9146R |
| **NEAR/USDT** | 6 | 0 | 0% | 0R | 0.0893R | 0.0149R | 0.1483R |
| **FOGO/USDT** | 6 | 4 | 75% | -0.1429R | 2.6699R | 0.445R | 0.8599R |
| **AIO/USDT** | 6 | 0 | 0% | 0R | 0.1094R | 0.0182R | 0.0049R |
| **KAIA/USDT** | 6 | 1 | 0% | -1R | 0R | 0R | 0.1923R |
| **B/USDT** | 5 | 0 | 0% | 0R | 2.9715R | 0.5943R | 0.1052R |
| **GRIFFAIN/USDT** | 5 | 0 | 0% | 0R | 3.4238R | 0.6848R | 0.2196R |
| **SEI/USDT** | 5 | 1 | 0% | -1R | 2.2872R | 0.4574R | 0.3693R |
| **AIN/USDT** | 5 | 1 | 100% | 0.0726R | 0R | 0R | 0R |
| **CHR/USDT** | 5 | 0 | 0% | 0R | 2.5692R | 0.5138R | -0.034R |
| **GOLD/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **5m** | 13 | 0 | 0% | 0R | 2.12R |
| **15m** | 189 | 26 | 26.92% | -16.0705R | 89.0258R |
| **1h** | 78 | 1 | 0% | -1R | 16.6265R |
| **4h** | 8 | 1 | 100% | 0.0726R | 0.0725R |
| **1d** | 8 | 0 | 0% | 0R | 0R |

