# Relatório de Desempenho do Radar — 2026-06-29

*Gerado em: 29/06/2026, 16:44:47*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 74 | 71 | 3 | 0 | 3 | 0 | 3 | 0% | -3R | 6.5239R | PREJUIZO |
| **Ultimas 4h** | 118 | 113 | 5 | 0 | 5 | 0 | 5 | 0% | -5R | 13.5413R | PREJUIZO |
| **Ultimas 24h** | 118 | 113 | 5 | 0 | 5 | 0 | 5 | 0% | -5R | 13.5413R | PREJUIZO |
| **Hoje** | 118 | 113 | 5 | 0 | 5 | 0 | 5 | 0% | -5R | 13.5413R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 118 |
| **Sinais Pendentes** | 113 |
| **Sinais Fechados** | 5 |
| **Vitórias (Wins)** | 0 |
| **Derrotas (Losses)** | 5 |
| **Vitórias Parciais (TPx + SL)** | 0 |
| **TP1 + SL** | 0 |
| **Acertos com TP1** | 0 |
| **Acertos com TP2** | 0 |
| **Acertos com TP3** | 0 |
| **Loss final** | 5 |
| **Tocaram Stop (inclui parcial TP + SL)** | 5 |
| **Win Rate** | 0% |
| **Total PnL Realizado (R)** | -5R |
| **MFE Potencial Total (R)** | 13.5413R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.1148R |
| **Média MAE (R)** | 0.1659R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 1 |
| **Bloqueios Corretos (-1R)** | 4 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 94 | 5 | 0% | -5R | 12.7118R |
| **Analise manual** | 10 | 0 | 0% | 0R | 0R |
| **Spot publico** | 1 | 0 | 0% | 0R | 0.4795R |
| **Scheduler operacional** | 13 | 0 | 0% | 0R | 0.35R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 9 | 3 | 0% | -3R | 1.7085R | 0 | 3 |
| **Sem faixa definida** | 109 | 2 | 0% | -2R | 11.8328R | 1 | 1 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 83 | 5 | 0% | -5R | 12.8726R | 1 | 4 |
| **Continuacao de tendencia** | 16 | 0 | 0% | 0R | 0.35R | 0 | 0 |
| **Reversao** | 7 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 2 | 0 | 0% | 0R | 0.3187R | 0 | 0 |
| **Compressao** | 7 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 3 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 58 | 4 | 0% | -4R | 6.0835R | 0 | 4 |
| **Tese formada** | 14 | 0 | 0% | 0R | 0.8295R | 0 | 0 |
| **Bloqueado** | 7 | 0 | 0% | 0R | 2.5145R | 1 | 0 |
| **Sem etapa definida** | 39 | 1 | 0% | -1R | 4.1138R | 0 | 0 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 87 | 5 | 0% | -5R | 11.2972R | 1 | 4 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Reversao** | 9 | 0 | 0% | 0R | 1.24R | 0 | 0 |
| **Compressao** | 21 | 0 | 0% | 0R | 1.0041R | 0 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `STRUCTURAL_STOP_TOO_WIDE` | 16 | 0 | 0 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 69 | 0 | 1 | 0.0% |
| `TRADE_QUALITY_POOR` | 76 | 1 | 1 | 50.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 42 | 0 | 0 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 4 | 0 | 0 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 11 | 0 | 1 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 5 | 0 | 0 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 17 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 4 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 1 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 3 | 0 | 1 | 0.0% |
| `EQH_STOPHUNT_RISK` | 2 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 8 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 2 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 2 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 5 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **APT/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **SYN/USDT** | 4 | 0 | 0% | 0R | 0.9952R | 0.2488R | 0.0527R |
| **LAB/USDT** | 4 | 0 | 0% | 0R | 0.2374R | 0.0593R | 0.1359R |
| **EURJPY=X/USDT** | 4 | 0 | 0% | 0R | 0.02R | 0.005R | -0.03R |
| **NVDA/USDT** | 4 | 0 | 0% | 0R | 0R | 0R | -0.045R |
| **ORDI/USDT** | 4 | 2 | 0% | -2R | 0.899R | 0.2248R | 0.7173R |
| **RE/USDT** | 3 | 0 | 0% | 0R | 0R | 0R | 0.5316R |
| **SOXL/USDT** | 3 | 0 | 0% | 0R | 0.3054R | 0.1018R | 0.0262R |
| **ZEREBRO/USDT** | 3 | 0 | 0% | 0R | 0.2622R | 0.0874R | 0.1082R |
| **TSLA/USDT** | 3 | 0 | 0% | 0R | 0.24R | 0.08R | -0.0267R |
| **TAG/USDT** | 2 | 0 | 0% | 0R | 0.3424R | 0.1712R | 0.0228R |
| **ENA/USDT** | 2 | 0 | 0% | 0R | 1.1343R | 0.5672R | 0.1064R |
| **BBDC4.SA/USDT** | 2 | 0 | 0% | 0R | 0.09R | 0.045R | 0R |
| **ANIME/USDT** | 2 | 1 | 0% | -1R | 0.2605R | 0.1303R | 0.7599R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 75 | 3 | 0% | -3R | 9.563R |
| **1h** | 35 | 0 | 0% | 0R | 3.0793R |
| **5m** | 4 | 2 | 0% | -2R | 0.899R |
| **4h** | 2 | 0 | 0% | 0R | 0R |
| **1d** | 2 | 0 | 0% | 0R | 0R |

