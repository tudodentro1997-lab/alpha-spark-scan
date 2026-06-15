# Relatório de Desempenho do Radar — 2026-06-15

*Gerado em: 15/06/2026, 15:36:45*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 25 | 25 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.19R | NEUTRO |
| **Ultimas 4h** | 114 | 114 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 35.01R | NEUTRO |
| **Ultimas 24h** | 275 | 228 | 47 | 1 | 40 | 0 | 41 | 14.89% | -19.4248R | 183.3456R | PREJUIZO |
| **Hoje** | 275 | 228 | 47 | 1 | 40 | 0 | 41 | 14.89% | -19.4248R | 183.3456R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 275 |
| **Sinais Pendentes** | 228 |
| **Sinais Fechados** | 47 |
| **Vitórias (Wins)** | 7 |
| **Derrotas (Losses)** | 40 |
| **Vitórias Parciais (TPx + SL)** | 1 |
| **TP1 + SL** | 1 |
| **Acertos com TP1** | 1 |
| **Acertos com TP2** | 6 |
| **Acertos com TP3** | 6 |
| **Loss final** | 40 |
| **Tocaram Stop (inclui parcial TP + SL)** | 41 |
| **Win Rate** | 14.89% |
| **Total PnL Realizado (R)** | -19.4248R |
| **MFE Potencial Total (R)** | 183.3456R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.6667R |
| **Média MAE (R)** | 0.1706R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 42 |
| **Bloqueios Corretos (-1R)** | 33 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 253 | 41 | 14.63% | -17.1893R | 151.8889R |
| **Descoberta rapida** | 14 | 5 | 20% | -1.2355R | 24.6666R |
| **Scheduler operacional** | 8 | 1 | 0% | -1R | 6.7901R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 48 | 24 | 12.5% | -8.17R | 69.2788R | 16 | 19 |
| **Score 75 a 85** | 2 | 0 | 0% | 0R | 0.0968R | 0 | 0 |
| **Sem faixa definida** | 225 | 23 | 17.39% | -11.2548R | 113.97R | 26 | 14 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 263 | 45 | 11.11% | -22.9393R | 168.7887R | 38 | 32 |
| **Continuacao de tendencia** | 6 | 1 | 100% | 2.7645R | 8.408R | 2 | 0 |
| **Reversao** | 4 | 0 | 0% | 0R | 0.9408R | 0 | 0 |
| **Rompimento** | 2 | 1 | 100% | 0.75R | 5.2081R | 2 | 1 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 87 | 3 | 66.67% | 0.8379R | 37.0881R | 11 | 3 |
| **Tese formada** | 47 | 23 | 13.04% | -7.17R | 66.0255R | 15 | 18 |
| **Bloqueado** | 12 | 4 | 0% | -4R | 9.3676R | 4 | 4 |
| **Sem etapa definida** | 129 | 17 | 11.76% | -9.0927R | 70.8644R | 12 | 8 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 252 | 46 | 13.04% | -20.1748R | 172.5855R | 38 | 31 |
| **Rompimento** | 2 | 1 | 100% | 0.75R | 2.0273R | 1 | 1 |
| **Reversao** | 8 | 0 | 0% | 0R | 2.2809R | 0 | 0 |
| **Compressao** | 13 | 0 | 0% | 0R | 6.4519R | 3 | 1 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 195 | 9 | 21 | 30.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 13 | 1 | 3 | 25.0% |
| `TRADE_QUALITY_POOR` | 182 | 12 | 18 | 40.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 89 | 4 | 5 | 44.4% |
| `HTF_DATA_INSUFFICIENT` | 10 | 1 | 3 | 25.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 43 | 4 | 1 | 80.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 14 | 0 | 2 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 6 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 7 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 6 | 0 | 0 | 0.0% |
| `BTC Risk-On: Estrutura BTC 4H=bullish | 1H=bullish. Shorts em Altcoins bloqueados — não vende contra a maré do BTC.` | 13 | 4 | 3 | 57.1% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 1 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 2 | 1 | 1 | 50.0% |
| `NO_STRUCTURAL_LIQUIDITY_TARGET` | 1 | 1 | 1 | 50.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **HYPE/USDT** | 16 | 16 | 0% | -16R | 7.3149R | 0.4572R | 1.1832R |
| **AERO/USDT** | 12 | 0 | 0% | 0R | 22.3621R | 1.8635R | -0.1961R |
| **NEAR/USDT** | 12 | 0 | 0% | 0R | 9.4541R | 0.7878R | -0.1056R |
| **BEAT/USDT** | 9 | 2 | 0% | -2R | 3.0259R | 0.3362R | 0.1997R |
| **PUMPBTC/USDT** | 9 | 0 | 0% | 0R | 8.1428R | 0.9048R | -0.4528R |
| **CLO/USDT** | 7 | 2 | 0% | -2R | 0.0809R | 0.0116R | 0.6163R |
| **EVAA/USDT** | 7 | 7 | 0% | -7R | 9.7066R | 1.3867R | 2.1357R |
| **AAVE/USDT** | 7 | 0 | 0% | 0R | 5.0664R | 0.7238R | -0.0467R |
| **FARTCOIN/USDT** | 6 | 0 | 0% | 0R | 0.67R | 0.1117R | -0.0233R |
| **JTO/USDT** | 6 | 4 | 100% | 16.6058R | 30.2393R | 5.0399R | -0.0674R |
| **XVG/USDT** | 6 | 0 | 0% | 0R | 3.3683R | 0.5614R | -0.0572R |
| **UAI/USDT** | 6 | 0 | 0% | 0R | 1.6357R | 0.2726R | 0.203R |
| **MAGMA/USDT** | 6 | 0 | 0% | 0R | 0.9759R | 0.1626R | 0.0257R |
| **HEI/USDT** | 6 | 0 | 0% | 0R | 3.35R | 0.5583R | -0.1767R |
| **GRASS/USDT** | 5 | 1 | 0% | -1R | 4.3072R | 0.8614R | 0.7059R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 204 | 28 | 17.86% | -12.4903R | 140.745R |
| **1h** | 52 | 3 | 0% | -3R | 16.0271R |
| **5m** | 19 | 16 | 12.5% | -3.9345R | 26.5735R |

