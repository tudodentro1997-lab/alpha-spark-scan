# Relatório de Desempenho do Radar — 2026-06-14

*Gerado em: 14/06/2026, 20:45:44*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 79 | 79 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 6.96R | NEUTRO |
| **Ultimas 4h** | 232 | 214 | 18 | 0 | 15 | 0 | 15 | 16.67% | -11.3997R | 88.5184R | PREJUIZO |
| **Ultimas 24h** | 319 | 271 | 48 | 4 | 35 | 0 | 39 | 27.08% | -16.1749R | 156.9062R | PREJUIZO |
| **Hoje** | 319 | 271 | 48 | 4 | 35 | 0 | 39 | 27.08% | -16.1749R | 156.9062R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 319 |
| **Sinais Pendentes** | 271 |
| **Sinais Fechados** | 48 |
| **Vitórias (Wins)** | 13 |
| **Derrotas (Losses)** | 35 |
| **Vitórias Parciais (TPx + SL)** | 4 |
| **TP1 + SL** | 4 |
| **Acertos com TP1** | 4 |
| **Acertos com TP2** | 9 |
| **Acertos com TP3** | 9 |
| **Loss final** | 35 |
| **Tocaram Stop (inclui parcial TP + SL)** | 39 |
| **Win Rate** | 27.08% |
| **Total PnL Realizado (R)** | -16.1749R |
| **MFE Potencial Total (R)** | 156.9062R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.4919R |
| **Média MAE (R)** | 0.1854R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 52 |
| **Bloqueios Corretos (-1R)** | 24 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 306 | 44 | 29.55% | -12.1749R | 151.9144R |
| **Descoberta rapida** | 4 | 3 | 0% | -3R | 3.3991R |
| **Scheduler operacional** | 9 | 1 | 0% | -1R | 1.5927R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 28 | 8 | 0% | -8R | 10.285R | 5 | 2 |
| **Sem faixa definida** | 291 | 40 | 32.5% | -8.1749R | 146.6212R | 47 | 22 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 290 | 44 | 27.27% | -17.2401R | 140.4302R | 45 | 22 |
| **Continuacao de tendencia** | 13 | 1 | 0% | -1R | 3.7436R | 3 | 0 |
| **Reversao** | 5 | 0 | 0% | 0R | 1.1141R | 0 | 0 |
| **Rompimento** | 8 | 2 | 0% | -2R | 4.9861R | 3 | 2 |
| **Compressao** | 3 | 1 | 100% | 4.0652R | 6.6322R | 1 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 137 | 22 | 31.82% | -1.3385R | 63.8551R | 21 | 18 |
| **Tese formada** | 25 | 6 | 0% | -6R | 7.8659R | 3 | 0 |
| **Bloqueado** | 11 | 2 | 0% | -2R | 6.6853R | 2 | 2 |
| **Sem etapa definida** | 146 | 18 | 33.33% | -6.8364R | 78.4999R | 26 | 4 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 248 | 41 | 26.83% | -15.4788R | 130.4352R | 43 | 17 |
| **Rompimento** | 13 | 0 | 0% | 0R | 3.2551R | 2 | 0 |
| **Reversao** | 5 | 0 | 0% | 0R | 1.1141R | 0 | 0 |
| **Compressao** | 53 | 7 | 28.57% | -0.6961R | 22.1018R | 7 | 7 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 53 | 7 | 7 | 50.0% |
| `TRADE_QUALITY_POOR` | 250 | 15 | 31 | 32.6% |
| `TARGET_ZONE_RR_TOO_LOW` | 138 | 3 | 8 | 27.3% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 245 | 15 | 40 | 27.3% |
| `STRUCTURAL_STOP_TOO_WIDE` | 54 | 6 | 9 | 40.0% |
| `HTF_DATA_INSUFFICIENT` | 16 | 2 | 3 | 40.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 2 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 10 | 0 | 2 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 5 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 5 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 5 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 2 | 1 | 0 | 100.0% |
| `BTC Risk-On: Estrutura BTC 4H=bullish | 1H=bullish. Shorts em Altcoins bloqueados — não vende contra a maré do BTC.` | 6 | 0 | 0 | 0.0% |
| `EQH_STOPHUNT_RISK` | 2 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **EVAA/USDT** | 12 | 4 | 0% | -4R | 20.4189R | 1.7016R | 0.4309R |
| **ARC/USDT** | 11 | 6 | 16.67% | -3.6143R | 7.8307R | 0.7119R | 1.1859R |
| **BLUAI/USDT** | 10 | 0 | 0% | 0R | 1.2001R | 0.12R | 0.1219R |
| **COAI/USDT** | 10 | 2 | 0% | -2R | 1.9585R | 0.1959R | 0.0154R |
| **JELLYJELLY/USDT** | 9 | 2 | 50% | 3.0652R | 19.5643R | 2.1738R | -0.0334R |
| **ON/USDT** | 8 | 1 | 100% | 0.2329R | 1.2738R | 0.1592R | -0.2235R |
| **BTW/USDT** | 7 | 2 | 0% | -2R | 1.5155R | 0.2165R | 0.4113R |
| **POWER/USDT** | 7 | 2 | 0% | -2R | 1.9319R | 0.276R | 0.4946R |
| **CLO/USDT** | 7 | 0 | 0% | 0R | 0.0264R | 0.0038R | -0.0101R |
| **ROBO/USDT** | 6 | 0 | 0% | 0R | 0.7362R | 0.1227R | 0.2512R |
| **BAN/USDT** | 6 | 0 | 0% | 0R | 3.0715R | 0.5119R | 0.294R |
| **WLD/USDT** | 6 | 0 | 0% | 0R | 1.1673R | 0.1946R | 0.0915R |
| **H/USDT** | 6 | 1 | 0% | -1R | 1.13R | 0.1883R | -0.0013R |
| **XAU/USDT** | 6 | 0 | 0% | 0R | 0.44R | 0.0733R | -0.1783R |
| **STG/USDT** | 5 | 0 | 0% | 0R | 0.0944R | 0.0189R | -0.0043R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 176 | 33 | 18.18% | -20.3044R | 89.2728R |
| **1h** | 140 | 15 | 46.67% | 4.1295R | 67.6334R |
| **5m** | 3 | 0 | 0% | 0R | 0R |

