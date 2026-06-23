# Relatório de Desempenho do Radar — 2026-06-22

*Gerado em: 22/06/2026, 20:53:18*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 51 | 51 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.03R | NEUTRO |
| **Ultimas 4h** | 240 | 240 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 34.01R | NEUTRO |
| **Ultimas 24h** | 359 | 334 | 25 | 1 | 20 | 0 | 21 | 20% | -10.0872R | 167.5235R | PREJUIZO |
| **Hoje** | 359 | 334 | 25 | 1 | 20 | 0 | 21 | 20% | -10.0872R | 167.5235R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 359 |
| **Sinais Pendentes** | 334 |
| **Sinais Fechados** | 25 |
| **Vitórias (Wins)** | 5 |
| **Derrotas (Losses)** | 20 |
| **Vitórias Parciais (TPx + SL)** | 1 |
| **TP1 + SL** | 1 |
| **Acertos com TP1** | 1 |
| **Acertos com TP2** | 4 |
| **Acertos com TP3** | 4 |
| **Loss final** | 20 |
| **Tocaram Stop (inclui parcial TP + SL)** | 21 |
| **Win Rate** | 20% |
| **Total PnL Realizado (R)** | -10.0872R |
| **MFE Potencial Total (R)** | 167.5235R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.4666R |
| **Média MAE (R)** | 0.0799R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 50 |
| **Bloqueios Corretos (-1R)** | 8 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 270 | 10 | 30% | 1.6055R | 106.5425R |
| **Analise manual** | 79 | 8 | 25% | -4.6927R | 36.5607R |
| **Varredura automatica** | 1 | 1 | 0% | -1R | 0.2631R |
| **Descoberta rapida** | 1 | 0 | 0% | 0R | 19.0517R |
| **Scheduler operacional** | 8 | 6 | 0% | -6R | 5.1055R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 27 | 13 | 7.69% | -9.5378R | 72.3289R | 18 | 2 |
| **Sem faixa definida** | 332 | 12 | 33.33% | -0.5494R | 95.1946R | 32 | 6 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 277 | 25 | 20% | -10.0872R | 159.8332R | 48 | 8 |
| **Continuacao de tendencia** | 7 | 0 | 0% | 0R | 0.9903R | 0 | 0 |
| **Reversao** | 15 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 7 | 0 | 0% | 0R | 6.7R | 2 | 0 |
| **Compressao** | 34 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 19 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 143 | 1 | 0% | -1R | 51.8853R | 13 | 1 |
| **Tese formada** | 24 | 13 | 7.69% | -9.5378R | 51.2232R | 16 | 2 |
| **Bloqueado** | 13 | 1 | 0% | -1R | 13.6359R | 3 | 1 |
| **Sem etapa definida** | 179 | 10 | 40% | 1.4506R | 50.7791R | 18 | 4 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 291 | 23 | 17.39% | -14.7944R | 139.9756R | 40 | 7 |
| **Rompimento** | 6 | 0 | 0% | 0R | 5.5248R | 2 | 0 |
| **Reversao** | 19 | 1 | 100% | 5.7072R | 8.8069R | 3 | 0 |
| **Compressao** | 43 | 1 | 0% | -1R | 13.2162R | 5 | 1 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `HTF_DATA_INSUFFICIENT` | 21 | 1 | 4 | 20.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 226 | 5 | 21 | 19.2% |
| `TARGET_ZONE_RR_TOO_LOW` | 126 | 2 | 3 | 40.0% |
| `TRADE_QUALITY_POOR` | 226 | 5 | 26 | 16.1% |
| `STRUCTURAL_STOP_TOO_WIDE` | 35 | 1 | 11 | 8.3% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 27 | 0 | 3 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 48 | 1 | 6 | 14.3% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 2 | 0 | 2 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 5 | 0 | 4 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 8 | 0 | 3 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 3 | 0 | 1 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 42 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 14 | 0 | 0 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 11 | 0 | 4 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 9 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 2 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 4 | 0 | 0 | 0.0% |
| `EQL_STOPHUNT_RISK` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **TRUTH/USDT** | 20 | 16 | 0% | -16R | 12.6368R | 0.6318R | 1.0017R |
| **BTC/USDT** | 15 | 0 | 0% | 0R | 0.46R | 0.0307R | 0R |
| **FOLKS/USDT** | 13 | 3 | 100% | 3.7695R | 53.212R | 4.0932R | 0.3006R |
| **FIO/USDT** | 9 | 0 | 0% | 0R | 1.05R | 0.1167R | 0R |
| **BTR/USDT** | 8 | 0 | 0% | 0R | 1.9278R | 0.241R | -0.0286R |
| **BABY/USDT** | 8 | 0 | 0% | 0R | 1.39R | 0.1738R | 0R |
| **2Z/USDT** | 7 | 0 | 0% | 0R | 2.4273R | 0.3468R | -0.0781R |
| **BLESS/USDT** | 7 | 0 | 0% | 0R | 20.4196R | 2.9171R | 0.041R |
| **DEXE/USDT** | 7 | 0 | 0% | 0R | 1.7663R | 0.2523R | 0.1062R |
| **STO/USDT** | 5 | 0 | 0% | 0R | 0.0826R | 0.0165R | 0.0012R |
| **LAB/USDT** | 5 | 0 | 0% | 0R | 2.969R | 0.5938R | 0.0276R |
| **EURUSD=X/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **XLM/USDT** | 5 | 0 | 0% | 0R | 0.84R | 0.168R | -0.066R |
| **SAGA/USDT** | 5 | 0 | 0% | 0R | 3.78R | 0.756R | -0.054R |
| **BNB/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **5m** | 24 | 1 | 100% | 2.4622R | 26.0927R |
| **15m** | 217 | 18 | 11.11% | -9.8567R | 121.1235R |
| **1h** | 87 | 4 | 50% | -0.6927R | 11.7043R |
| **4h** | 16 | 2 | 0% | -2R | 4.486R |
| **1d** | 15 | 0 | 0% | 0R | 4.117R |

