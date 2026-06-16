# Relatório de Desempenho do Radar — 2026-06-16

*Gerado em: 16/06/2026, 16:52:30*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 50 | 50 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 5.48R | NEUTRO |
| **Ultimas 4h** | 184 | 182 | 2 | 0 | 2 | 0 | 2 | 0% | -2R | 54.7907R | PREJUIZO |
| **Ultimas 24h** | 302 | 266 | 36 | 6 | 29 | 0 | 35 | 19.44% | -21.8398R | 136.0653R | PREJUIZO |
| **Hoje** | 302 | 266 | 36 | 6 | 29 | 0 | 35 | 19.44% | -21.8398R | 136.0653R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 302 |
| **Sinais Pendentes** | 266 |
| **Sinais Fechados** | 36 |
| **Vitórias (Wins)** | 7 |
| **Derrotas (Losses)** | 29 |
| **Vitórias Parciais (TPx + SL)** | 6 |
| **TP1 + SL** | 6 |
| **Acertos com TP1** | 6 |
| **Acertos com TP2** | 1 |
| **Acertos com TP3** | 1 |
| **Loss final** | 29 |
| **Tocaram Stop (inclui parcial TP + SL)** | 35 |
| **Win Rate** | 19.44% |
| **Total PnL Realizado (R)** | -21.8398R |
| **MFE Potencial Total (R)** | 136.0653R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.4505R |
| **Média MAE (R)** | 0.204R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 39 |
| **Bloqueios Corretos (-1R)** | 24 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 286 | 28 | 25% | -13.8398R | 120.8967R |
| **Descoberta rapida** | 12 | 7 | 0% | -7R | 14.9986R |
| **Scheduler operacional** | 4 | 1 | 0% | -1R | 0.17R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 22 | 12 | 16.67% | -8.1R | 23.6622R | 10 | 5 |
| **Sem faixa definida** | 280 | 24 | 20.83% | -13.7398R | 112.4031R | 29 | 19 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 292 | 34 | 20.59% | -19.8398R | 131.9144R | 38 | 22 |
| **Continuacao de tendencia** | 6 | 2 | 0% | -2R | 4.0209R | 1 | 2 |
| **Rompimento** | 3 | 0 | 0% | 0R | 0.13R | 0 | 0 |
| **Compressao** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 143 | 7 | 85.71% | 4.8229R | 50.1846R | 14 | 7 |
| **Tese formada** | 20 | 10 | 0% | -10R | 20.4622R | 8 | 3 |
| **Bloqueado** | 26 | 6 | 16.67% | -3.6627R | 14.3753R | 5 | 7 |
| **Sem etapa definida** | 113 | 13 | 0% | -13R | 51.0432R | 12 | 7 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 256 | 33 | 12.12% | -25.1425R | 125.9496R | 37 | 21 |
| **Rompimento** | 5 | 1 | 100% | 0.2224R | 0.8122R | 0 | 1 |
| **Reversao** | 2 | 1 | 100% | 0.95R | 1.7178R | 1 | 1 |
| **Compressao** | 39 | 1 | 100% | 2.1303R | 7.5857R | 1 | 1 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 243 | 16 | 22 | 42.1% |
| `TRADE_QUALITY_POOR` | 241 | 12 | 19 | 38.7% |
| `STRUCTURAL_STOP_TOO_WIDE` | 85 | 2 | 8 | 20.0% |
| `BTC Risk-On: Estrutura BTC 4H=bullish | 1H=bullish. Shorts em Altcoins bloqueados — não vende contra a maré do BTC.` | 3 | 1 | 0 | 100.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 39 | 1 | 1 | 50.0% |
| `HTF_DATA_INSUFFICIENT` | 24 | 7 | 2 | 77.8% |
| `TARGET_ZONE_RR_TOO_LOW` | 92 | 2 | 2 | 50.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 7 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 10 | 3 | 1 | 75.0% |
| `Possivel janela de evento CPI (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 30 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento CPI (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 29 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento CPI (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 28 min` | 2 | 1 | 1 | 50.0% |
| `Possivel janela de evento CPI (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 23 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento CPI (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 22 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento CPI (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 20 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento CPI (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 17 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento CPI (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 12 min` | 1 | 0 | 1 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 5 | 1 | 0 | 100.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 1 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 1 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 1 | 0 | 0 | 0.0% |
| `EQL_STOPHUNT_RISK` | 2 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 28 min` | 3 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 27 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 26 min` | 1 | 0 | 1 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 24 min` | 4 | 1 | 0 | 100.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 23 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 20 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 19 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 18 min` | 1 | 0 | 1 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 14 min` | 3 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 13 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 12 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 11 min` | 2 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 10 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 9 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 7 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 4 min` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **H/USDT** | 10 | 0 | 0% | 0R | 1.2353R | 0.1235R | 0.0567R |
| **SKYAI/USDT** | 10 | 2 | 0% | -2R | 9.2753R | 0.9275R | 0.6089R |
| **LAB/USDT** | 10 | 0 | 0% | 0R | 2.8631R | 0.2863R | 0.1117R |
| **BTW/USDT** | 10 | 0 | 0% | 0R | 3.5177R | 0.3518R | 0.1429R |
| **EPIC/USDT** | 9 | 0 | 0% | 0R | 2.083R | 0.2314R | -0.0536R |
| **AERO/USDT** | 9 | 1 | 100% | 1.243R | 3.2635R | 0.3626R | 0.1418R |
| **CLO/USDT** | 8 | 0 | 0% | 0R | 0.6221R | 0.0778R | 0.0819R |
| **Q/USDT** | 8 | 1 | 0% | -1R | 2.7311R | 0.3414R | 0.6159R |
| **PUFFER/USDT** | 8 | 0 | 0% | 0R | 15.7459R | 1.9682R | -0.0068R |
| **TRIA/USDT** | 8 | 0 | 0% | 0R | 4.58R | 0.5725R | -0.2913R |
| **ICNT/USDT** | 8 | 0 | 0% | 0R | 0.97R | 0.1213R | -0.4075R |
| **SIREN/USDT** | 7 | 0 | 0% | 0R | 0.01R | 0.0014R | -0.01R |
| **HYPE/USDT** | 6 | 2 | 0% | -2R | 2.3785R | 0.3964R | 0.3523R |
| **EVAA/USDT** | 6 | 0 | 0% | 0R | 0.6075R | 0.1013R | -0.1825R |
| **FOLKS/USDT** | 5 | 2 | 0% | -2R | 0.7212R | 0.1442R | 0.6231R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 216 | 23 | 21.74% | -12.7398R | 112.0279R |
| **1h** | 83 | 10 | 0% | -10R | 20.1612R |
| **5m** | 3 | 3 | 66.67% | 0.9R | 3.8762R |

