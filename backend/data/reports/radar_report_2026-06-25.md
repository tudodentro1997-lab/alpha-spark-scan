# Relatório de Desempenho do Radar — 2026-06-25

*Gerado em: 25/06/2026, 18:43:37*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 79 | 79 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 1.56R | NEUTRO |
| **Ultimas 4h** | 230 | 230 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 63.62R | NEUTRO |
| **Ultimas 24h** | 379 | 364 | 15 | 1 | 11 | 0 | 12 | 26.67% | -4.3651R | 123.0074R | PREJUIZO |
| **Hoje** | 379 | 364 | 15 | 1 | 11 | 0 | 12 | 26.67% | -4.3651R | 123.0074R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 379 |
| **Sinais Pendentes** | 364 |
| **Sinais Fechados** | 15 |
| **Vitórias (Wins)** | 4 |
| **Derrotas (Losses)** | 11 |
| **Vitórias Parciais (TPx + SL)** | 1 |
| **TP1 + SL** | 1 |
| **Acertos com TP1** | 1 |
| **Acertos com TP2** | 3 |
| **Acertos com TP3** | 3 |
| **Loss final** | 11 |
| **Tocaram Stop (inclui parcial TP + SL)** | 12 |
| **Win Rate** | 26.67% |
| **Total PnL Realizado (R)** | -4.3651R |
| **MFE Potencial Total (R)** | 123.0074R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.3246R |
| **Média MAE (R)** | -0.0142R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 38 |
| **Bloqueios Corretos (-1R)** | 10 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 312 | 15 | 26.67% | -4.3651R | 103.8774R |
| **Analise manual** | 50 | 0 | 0% | 0R | 0.88R |
| **Spot publico** | 3 | 0 | 0% | 0R | 1.64R |
| **Scheduler operacional** | 14 | 0 | 0% | 0R | 16.61R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 29 | 1 | 0% | -1R | 36.27R | 11 | 1 |
| **Score 75 a 85** | 4 | 0 | 0% | 0R | 1.29R | 0 | 0 |
| **Sem faixa definida** | 346 | 14 | 28.57% | -3.3651R | 85.4474R | 27 | 9 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 331 | 15 | 26.67% | -4.3651R | 119.2174R | 36 | 10 |
| **Continuacao de tendencia** | 5 | 0 | 0% | 0R | 1.98R | 1 | 0 |
| **Reversao** | 4 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 26 | 0 | 0% | 0R | 1.81R | 1 | 0 |
| **Lateralizacao** | 13 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 162 | 3 | 66.67% | 1.6412R | 36.799R | 11 | 2 |
| **Tese formada** | 28 | 0 | 0% | 0R | 35.91R | 10 | 0 |
| **Bloqueado** | 20 | 3 | 0% | -3R | 8.0056R | 2 | 3 |
| **Sem etapa definida** | 169 | 9 | 22.22% | -3.0063R | 42.2928R | 15 | 5 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 346 | 15 | 26.67% | -4.3651R | 115.7089R | 34 | 9 |
| **Rompimento** | 2 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Reversao** | 6 | 0 | 0% | 0R | 1.5477R | 1 | 0 |
| **Compressao** | 25 | 0 | 0% | 0R | 5.7508R | 3 | 1 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 149 | 1 | 3 | 25.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 277 | 8 | 25 | 24.2% |
| `TRADE_QUALITY_POOR` | 273 | 7 | 19 | 26.9% |
| `STRUCTURAL_STOP_TOO_WIDE` | 33 | 0 | 3 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 24 | 1 | 2 | 33.3% |
| `HTF_DATA_INSUFFICIENT` | 27 | 3 | 4 | 42.9% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 7 | 0 | 1 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 3 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 4 | 0 | 0 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 25 | 1 | 3 | 25.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 5 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 25 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 8 | 0 | 0 | 0.0% |
| `DIRECTIONAL_SCORE_TOO_LOW` | 3 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 6 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 1 | 0 | 0 | 0.0% |
| `BOS_IN_LOW_ADX_FAKEOUT_RISK` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 27 | 0 | 0% | 0R | 0R | 0R | 0R |
| **MEGA/USDT** | 10 | 0 | 0% | 0R | 0.699R | 0.0699R | 0.0588R |
| **PETR4/USDT** | 10 | 0 | 0% | 0R | 0.19R | 0.019R | -0.008R |
| **AWE/USDT** | 9 | 0 | 0% | 0R | 5.6024R | 0.6225R | -0.1138R |
| **FIO/USDT** | 9 | 0 | 0% | 0R | 1.68R | 0.1867R | 0R |
| **BEL/USDT** | 8 | 0 | 0% | 0R | 2.4173R | 0.3022R | -0.2101R |
| **LUMIA/USDT** | 8 | 0 | 0% | 0R | 1.36R | 0.17R | -0.0887R |
| **PHA/USDT** | 7 | 0 | 0% | 0R | 5.0888R | 0.727R | 0.0006R |
| **SPK/USDT** | 7 | 0 | 0% | 0R | 1.2716R | 0.1817R | 0.2178R |
| **SAHARA/USDT** | 7 | 0 | 0% | 0R | 0.2R | 0.0286R | -0.0814R |
| **HUMA/USDT** | 6 | 0 | 0% | 0R | 2.1958R | 0.366R | -0.064R |
| **RE/USDT** | 6 | 3 | 0% | -3R | 1.1284R | 0.1881R | 0.8071R |
| **HEI/USDT** | 6 | 0 | 0% | 0R | 8.8166R | 1.4694R | -1.1469R |
| **SKHYNIX/USDT** | 6 | 0 | 0% | 0R | 1.755R | 0.2925R | -0.0586R |
| **POPCAT/USDT** | 5 | 0 | 0% | 0R | 1.2044R | 0.2409R | 0.24R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 216 | 15 | 26.67% | -4.3651R | 91.1457R |
| **1h** | 129 | 0 | 0% | 0R | 24.8817R |
| **5m** | 14 | 0 | 0% | 0R | 6.79R |
| **4h** | 10 | 0 | 0% | 0R | 0.19R |
| **1d** | 10 | 0 | 0% | 0R | 0R |

