# Relatório de Desempenho do Radar — 2026-06-23

*Gerado em: 23/06/2026, 20:58:40*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 102 | 102 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 12.5R | NEUTRO |
| **Ultimas 4h** | 296 | 296 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 48.24R | NEUTRO |
| **Ultimas 24h** | 436 | 414 | 22 | 1 | 20 | 0 | 21 | 9.09% | -14.3103R | 79.2737R | PREJUIZO |
| **Hoje** | 436 | 414 | 22 | 1 | 20 | 0 | 21 | 9.09% | -14.3103R | 79.2737R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 436 |
| **Sinais Pendentes** | 414 |
| **Sinais Fechados** | 22 |
| **Vitórias (Wins)** | 2 |
| **Derrotas (Losses)** | 20 |
| **Vitórias Parciais (TPx + SL)** | 1 |
| **TP1 + SL** | 1 |
| **Acertos com TP1** | 1 |
| **Acertos com TP2** | 1 |
| **Acertos com TP3** | 1 |
| **Loss final** | 20 |
| **Tocaram Stop (inclui parcial TP + SL)** | 21 |
| **Win Rate** | 9.09% |
| **Total PnL Realizado (R)** | -14.3103R |
| **MFE Potencial Total (R)** | 79.2737R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.1818R |
| **Média MAE (R)** | 0.0512R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 20 |
| **Bloqueios Corretos (-1R)** | 23 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 375 | 22 | 9.09% | -14.3103R | 73.0713R |
| **Analise manual** | 48 | 0 | 0% | 0R | 2.5124R |
| **Spot publico** | 1 | 0 | 0% | 0R | 0R |
| **Scheduler operacional** | 12 | 0 | 0% | 0R | 3.69R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 20 | 0 | 0% | 0R | 12.43R | 7 | 5 |
| **Score 75 a 85** | 2 | 0 | 0% | 0R | 0.36R | 0 | 0 |
| **Sem faixa definida** | 414 | 22 | 9.09% | -14.3103R | 66.4837R | 13 | 18 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 389 | 20 | 10% | -12.3103R | 77.456R | 20 | 19 |
| **Continuacao de tendencia** | 1 | 1 | 0% | -1R | 0R | 0 | 1 |
| **Reversao** | 4 | 0 | 0% | 0R | 0.65R | 0 | 0 |
| **Rompimento** | 9 | 1 | 0% | -1R | 1.1677R | 0 | 3 |
| **Compressao** | 27 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 6 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 170 | 7 | 14.29% | -4.9663R | 25.3616R | 6 | 12 |
| **Tese formada** | 20 | 0 | 0% | 0R | 10.53R | 5 | 5 |
| **Bloqueado** | 16 | 1 | 0% | -1R | 3.2103R | 1 | 1 |
| **Sem etapa definida** | 230 | 14 | 7.14% | -8.344R | 40.1718R | 8 | 5 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 361 | 18 | 11.11% | -10.3103R | 67.7103R | 19 | 15 |
| **Rompimento** | 3 | 0 | 0% | 0R | 0.6774R | 0 | 1 |
| **Reversao** | 7 | 0 | 0% | 0R | 1.9277R | 0 | 0 |
| **Compressao** | 65 | 4 | 0% | -4R | 8.9583R | 1 | 7 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 340 | 13 | 12 | 52.0% |
| `TRADE_QUALITY_POOR` | 318 | 7 | 10 | 41.2% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 68 | 7 | 1 | 87.5% |
| `STRUCTURAL_STOP_TOO_WIDE` | 53 | 1 | 0 | 100.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 180 | 1 | 3 | 25.0% |
| `HTF_DATA_INSUFFICIENT` | 30 | 1 | 1 | 50.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 25 | 1 | 2 | 33.3% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 19 | 0 | 0 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 3 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 7 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 6 | 0 | 0 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 8 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 30 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 27 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 16 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 15 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 12 min` | 4 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 2 min` | 1 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 14 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 7 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 1 | 1 | 0 | 100.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 27 | 0 | 0% | 0R | 0.5339R | 0.0198R | 0.0165R |
| **OPG/USDT** | 9 | 1 | 0% | -1R | 1.4598R | 0.1622R | 0.163R |
| **LTC/USDT** | 9 | 0 | 0% | 0R | 0.2578R | 0.0286R | 0.0428R |
| **DYDX/USDT** | 9 | 1 | 100% | 4.656R | 6.8855R | 0.7651R | -0.4289R |
| **FIO/USDT** | 8 | 0 | 0% | 0R | 1.68R | 0.21R | 0R |
| **ZBT/USDT** | 8 | 0 | 0% | 0R | 0.943R | 0.1179R | 0.1R |
| **MORPHO/USDT** | 7 | 0 | 0% | 0R | 1.2022R | 0.1717R | -0.0466R |
| **G/USDT** | 7 | 0 | 0% | 0R | 2.5591R | 0.3656R | -0.6789R |
| **BEAT/USDT** | 7 | 0 | 0% | 0R | 1.79R | 0.2557R | -0.0471R |
| **NEAR/USDT** | 6 | 0 | 0% | 0R | 0.3131R | 0.0522R | 0.0542R |
| **BR/USDT** | 6 | 0 | 0% | 0R | 1.8877R | 0.3146R | 0.2002R |
| **W/USDT** | 6 | 0 | 0% | 0R | 1.2073R | 0.2012R | 0.0883R |
| **TNSR/USDT** | 6 | 0 | 0% | 0R | 0.5363R | 0.0894R | 0.0397R |
| **ZEC/USDT** | 5 | 0 | 0% | 0R | 0.4436R | 0.0887R | 0.029R |
| **STG/USDT** | 5 | 0 | 0% | 0R | 0.0513R | 0.0103R | 0R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **1h** | 196 | 2 | 0% | -2R | 23.1708R |
| **15m** | 211 | 20 | 10% | -12.3103R | 50.7871R |
| **5m** | 11 | 0 | 0% | 0R | 3.3125R |
| **4h** | 10 | 0 | 0% | 0R | 1.7859R |
| **1d** | 8 | 0 | 0% | 0R | 0.2174R |

