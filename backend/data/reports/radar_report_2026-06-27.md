# Relatório de Desempenho do Radar — 2026-06-27

*Gerado em: 27/06/2026, 17:00:59*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 38 | 38 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 1.19R | NEUTRO |
| **Ultimas 4h** | 93 | 93 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 27.77R | NEUTRO |
| **Ultimas 24h** | 259 | 225 | 34 | 3 | 30 | 0 | 34 | 11.76% | -22.4189R | 106.7647R | PREJUIZO |
| **Hoje** | 259 | 225 | 34 | 3 | 30 | 0 | 34 | 11.76% | -22.4189R | 106.7647R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 259 |
| **Sinais Pendentes** | 225 |
| **Sinais Fechados** | 34 |
| **Vitórias (Wins)** | 4 |
| **Derrotas (Losses)** | 30 |
| **Vitórias Parciais (TPx + SL)** | 4 |
| **TP1 + SL** | 3 |
| **Acertos com TP1** | 3 |
| **Acertos com TP2** | 1 |
| **Acertos com TP3** | 0 |
| **Loss final** | 30 |
| **Tocaram Stop (inclui parcial TP + SL)** | 34 |
| **Win Rate** | 11.76% |
| **Total PnL Realizado (R)** | -22.4189R |
| **MFE Potencial Total (R)** | 106.7647R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.4122R |
| **Média MAE (R)** | 0.1902R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 25 |
| **Bloqueios Corretos (-1R)** | 23 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 245 | 32 | 9.38% | -24.264R | 86.9462R |
| **Descoberta rapida** | 4 | 1 | 100% | 2.8451R | 6.7236R |
| **Spot publico** | 6 | 0 | 0% | 0R | 7.88R |
| **Scheduler operacional** | 4 | 1 | 0% | -1R | 5.2149R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 29 | 6 | 16.67% | -2.1549R | 30.2626R | 9 | 5 |
| **Sem faixa definida** | 230 | 28 | 10.71% | -20.264R | 76.5021R | 16 | 18 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 228 | 31 | 9.68% | -21.9438R | 83.2225R | 15 | 22 |
| **Continuacao de tendencia** | 13 | 2 | 0% | -2R | 10.5032R | 5 | 0 |
| **Reversao** | 5 | 0 | 0% | 0R | 3.7328R | 1 | 0 |
| **Rompimento** | 6 | 1 | 100% | 1.5249R | 9.3062R | 4 | 1 |
| **Compressao** | 3 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 4 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 147 | 13 | 15.38% | -7.7932R | 46.2867R | 12 | 15 |
| **Tese formada** | 21 | 4 | 25% | -0.1549R | 27.0401R | 8 | 1 |
| **Bloqueado** | 6 | 1 | 0% | -1R | 1.3976R | 0 | 2 |
| **Sem etapa definida** | 85 | 16 | 6.25% | -13.4708R | 32.0403R | 5 | 5 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 178 | 24 | 8.33% | -17.6257R | 77.1294R | 17 | 14 |
| **Rompimento** | 3 | 0 | 0% | 0R | 0.7792R | 0 | 0 |
| **Reversao** | 7 | 1 | 0% | -1R | 4.0844R | 1 | 1 |
| **Compressao** | 71 | 9 | 22.22% | -3.7932R | 24.7717R | 7 | 8 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 102 | 3 | 0 | 100.0% |
| `HTF_DATA_INSUFFICIENT` | 17 | 2 | 1 | 66.7% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 185 | 13 | 6 | 68.4% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 68 | 7 | 7 | 50.0% |
| `TRADE_QUALITY_POOR` | 184 | 12 | 11 | 52.2% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 3 | 0 | 1 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 3 | 0 | 1 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 3 | 0 | 1 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 3 | 0 | 0 | 0.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 46 | 2 | 4 | 33.3% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 4 | 0 | 1 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 3 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 7 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 4 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 2 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **GUA/USDT** | 7 | 0 | 0% | 0R | 2.2316R | 0.3188R | 0.0472R |
| **BROCCOLIF3B/USDT** | 6 | 3 | 0% | -3R | 4.1007R | 0.6834R | 0.5702R |
| **CELO/USDT** | 6 | 2 | 100% | 4.3743R | 7.6478R | 1.2746R | 0.2558R |
| **KGEN/USDT** | 6 | 0 | 0% | 0R | 3.0987R | 0.5164R | -0.0973R |
| **VELVET/USDT** | 6 | 1 | 0% | -1R | 2.6878R | 0.448R | -0.0484R |
| **IN/USDT** | 5 | 1 | 0% | -1R | 1.0609R | 0.2122R | 0.9018R |
| **AAVE/USDT** | 5 | 0 | 0% | 0R | 0.6404R | 0.1281R | 0.0635R |
| **HOME/USDT** | 5 | 0 | 0% | 0R | 1.1194R | 0.2239R | 0.0047R |
| **ALLO/USDT** | 4 | 0 | 0% | 0R | 1.8271R | 0.4568R | -1.881R |
| **KAITO/USDT** | 4 | 0 | 0% | 0R | 0.245R | 0.0612R | 0.0366R |
| **FOGO/USDT** | 4 | 0 | 0% | 0R | 0.8628R | 0.2157R | 0.0833R |
| **1000000BOB/USDT** | 4 | 1 | 0% | -1R | 1.3527R | 0.3382R | 0.519R |
| **AWE/USDT** | 4 | 2 | 0% | -2R | 0.4589R | 0.1147R | 1.1559R |
| **NFP/USDT** | 4 | 0 | 0% | 0R | 12.44R | 3.11R | -0.34R |
| **BEAT/USDT** | 3 | 0 | 0% | 0R | 0.4119R | 0.1373R | 0.1046R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **1h** | 109 | 11 | 9.09% | -8.3181R | 35.4438R |
| **15m** | 145 | 22 | 13.64% | -13.1008R | 68.6592R |
| **5m** | 5 | 1 | 0% | -1R | 2.6617R |

