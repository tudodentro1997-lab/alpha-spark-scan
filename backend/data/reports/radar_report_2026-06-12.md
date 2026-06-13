# Relatório de Desempenho do Radar — 2026-06-12

*Gerado em: 12/06/2026, 20:49:16*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 20 | 20 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.89R | NEUTRO |
| **Ultimas 4h** | 121 | 117 | 4 | 0 | 2 | 0 | 2 | 50% | -1.2822R | 39.6755R | PREJUIZO |
| **Ultimas 24h** | 241 | 197 | 44 | 0 | 37 | 0 | 38 | 15.91% | -25.6291R | 151.0797R | PREJUIZO |
| **Hoje** | 241 | 197 | 44 | 0 | 37 | 0 | 38 | 15.91% | -25.6291R | 151.0797R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 241 |
| **Sinais Pendentes** | 197 |
| **Sinais Fechados** | 44 |
| **Vitórias (Wins)** | 7 |
| **Derrotas (Losses)** | 37 |
| **Vitórias Parciais (TPx + SL)** | 1 |
| **TP1 + SL** | 0 |
| **Acertos com TP1** | 0 |
| **Acertos com TP2** | 7 |
| **Acertos com TP3** | 6 |
| **Loss final** | 37 |
| **Tocaram Stop (inclui parcial TP + SL)** | 38 |
| **Win Rate** | 15.91% |
| **Total PnL Realizado (R)** | -25.6291R |
| **MFE Potencial Total (R)** | 151.0797R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.6269R |
| **Média MAE (R)** | 0.2712R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 60 |
| **Bloqueios Corretos (-1R)** | 19 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 230 | 39 | 12.82% | -28.4844R | 136.8537R |
| **Analise manual** | 2 | 0 | 0% | 0R | 0R |
| **Descoberta rapida** | 8 | 5 | 40% | 2.8553R | 13.806R |
| **Scheduler operacional** | 1 | 0 | 0% | 0R | 0.42R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 33 | 16 | 6.25% | -12.0318R | 58.4696R | 25 | 4 |
| **Sem faixa definida** | 208 | 28 | 21.43% | -13.5973R | 92.6101R | 35 | 15 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 231 | 44 | 15.91% | -25.6291R | 149.7579R | 59 | 19 |
| **Continuacao de tendencia** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Reversao** | 4 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 2 | 0 | 0% | 0R | 1.3218R | 1 | 0 |
| **Compressao** | 3 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 106 | 17 | 11.76% | -11.9142R | 47.9495R | 18 | 11 |
| **Tese formada** | 26 | 14 | 7.14% | -10.0318R | 45.4738R | 21 | 3 |
| **Bloqueado** | 22 | 3 | 33.33% | -0.245R | 11.9798R | 5 | 2 |
| **Sem etapa definida** | 87 | 10 | 30% | -3.4381R | 45.6766R | 16 | 3 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 174 | 39 | 12.82% | -23.3469R | 124.563R | 54 | 17 |
| **Reversao** | 9 | 1 | 0% | -1R | 7.7753R | 2 | 0 |
| **Compressao** | 58 | 4 | 50% | -1.2822R | 18.7414R | 4 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `STRUCTURAL_STOP_TOO_WIDE` | 46 | 2 | 5 | 28.6% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 164 | 9 | 22 | 29.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 2 | 0 | 0 | 0.0% |
| `TRADE_QUALITY_POOR` | 153 | 11 | 22 | 33.3% |
| `HTF_DATA_INSUFFICIENT` | 25 | 0 | 4 | 0.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 63 | 3 | 5 | 37.5% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 57 | 2 | 4 | 33.3% |
| `BTC Risk-On: Estrutura BTC 4H=bullish | 1H=bullish. Shorts em Altcoins bloqueados — não vende contra a maré do BTC.` | 14 | 4 | 3 | 57.1% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 3 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 2 | 0 | 0 | 0.0% |
| `EXECUTION_TF_DATA_INSUFFICIENT` | 1 | 0 | 0 | 0.0% |
| `INSUFFICIENT_CLOSED_CANDLES` | 1 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 7 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 7 | 0 | 0 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 3 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **AT/USDT** | 19 | 9 | 0% | -9R | 44.2083R | 2.3268R | 0.8115R |
| **AIN/USDT** | 11 | 7 | 0% | -7R | 5.8952R | 0.5359R | 0.7109R |
| **FOLKS/USDT** | 10 | 1 | 0% | -1R | 6.8246R | 0.6825R | 0.1835R |
| **EPIC/USDT** | 8 | 0 | 0% | 0R | 4.6375R | 0.5797R | -0.0174R |
| **BANANAS31/USDT** | 8 | 2 | 0% | -2R | 15.7652R | 1.9706R | -0.0591R |
| **LAB/USDT** | 7 | 0 | 0% | 0R | 0.5297R | 0.0757R | 0.095R |
| **ZBT/USDT** | 6 | 0 | 0% | 0R | 5.1309R | 0.8552R | 0.0264R |
| **NAORIS/USDT** | 6 | 5 | 0% | -5R | 1.5206R | 0.2534R | 1.8942R |
| **COLLECT/USDT** | 5 | 1 | 0% | -1R | 6.2914R | 1.2583R | 0.1521R |
| **ARM/USDT** | 5 | 0 | 0% | 0R | 5.7147R | 1.1429R | 0.0419R |
| **RIF/USDT** | 5 | 4 | 0% | -4R | 3.8222R | 0.7644R | 0.9768R |
| **ARC/USDT** | 4 | 0 | 0% | 0R | 0.9742R | 0.2435R | 0.3489R |
| **SPACE/USDT** | 4 | 1 | 0% | -1R | 2.2465R | 0.5616R | 0.2503R |
| **MYX/USDT** | 4 | 2 | 100% | 1.311R | 3.4018R | 0.8505R | -0.0824R |
| **CLO/USDT** | 4 | 1 | 0% | -1R | 0.3347R | 0.0837R | 0.4085R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **1h** | 78 | 2 | 50% | 0.755R | 12.2631R |
| **15m** | 137 | 28 | 21.43% | -12.3841R | 90.8755R |
| **5m** | 26 | 14 | 0% | -14R | 47.9411R |

