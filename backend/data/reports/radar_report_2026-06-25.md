# Relatório de Desempenho do Radar — 2026-06-25

*Gerado em: 25/06/2026, 19:55:01*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 150 | 150 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.93R | NEUTRO |
| **Ultimas 4h** | 313 | 313 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 24.88R | NEUTRO |
| **Ultimas 24h** | 459 | 443 | 16 | 0 | 16 | 0 | 16 | 0% | -16R | 105.5417R | PREJUIZO |
| **Hoje** | 459 | 443 | 16 | 0 | 16 | 0 | 16 | 0% | -16R | 105.5417R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 459 |
| **Sinais Pendentes** | 443 |
| **Sinais Fechados** | 16 |
| **Vitórias (Wins)** | 0 |
| **Derrotas (Losses)** | 16 |
| **Vitórias Parciais (TPx + SL)** | 0 |
| **TP1 + SL** | 0 |
| **Acertos com TP1** | 0 |
| **Acertos com TP2** | 0 |
| **Acertos com TP3** | 0 |
| **Loss final** | 16 |
| **Tocaram Stop (inclui parcial TP + SL)** | 16 |
| **Win Rate** | 0% |
| **Total PnL Realizado (R)** | -16R |
| **MFE Potencial Total (R)** | 105.5417R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.2299R |
| **Média MAE (R)** | 0.0072R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 31 |
| **Bloqueios Corretos (-1R)** | 13 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 268 | 15 | 0% | -15R | 78.989R |
| **Analise manual** | 175 | 0 | 0% | 0R | 3.576R |
| **Spot publico** | 3 | 0 | 0% | 0R | 1.8827R |
| **Scheduler operacional** | 13 | 1 | 0% | -1R | 21.094R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 28 | 3 | 0% | -3R | 44.8634R | 13 | 0 |
| **Score 75 a 85** | 4 | 0 | 0% | 0R | 1.29R | 0 | 1 |
| **Sem faixa definida** | 427 | 13 | 0% | -13R | 59.3883R | 18 | 12 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 292 | 15 | 0% | -15R | 97.4225R | 27 | 11 |
| **Continuacao de tendencia** | 8 | 1 | 0% | -1R | 6.3092R | 3 | 2 |
| **Reversao** | 4 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 87 | 0 | 0% | 0R | 1.81R | 1 | 0 |
| **Lateralizacao** | 68 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 138 | 2 | 0% | -2R | 25.7377R | 10 | 2 |
| **Tese formada** | 27 | 2 | 0% | -2R | 44.9007R | 12 | 1 |
| **Bloqueado** | 18 | 2 | 0% | -2R | 7.1636R | 3 | 2 |
| **Sem etapa definida** | 276 | 10 | 0% | -10R | 27.7397R | 6 | 8 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 409 | 16 | 0% | -16R | 95.7984R | 25 | 12 |
| **Rompimento** | 2 | 0 | 0% | 0R | 0.03R | 0 | 0 |
| **Reversao** | 6 | 0 | 0% | 0R | 1.6715R | 1 | 0 |
| **Compressao** | 42 | 0 | 0% | 0R | 8.0418R | 5 | 1 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 240 | 9 | 15 | 37.5% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 16 | 1 | 2 | 33.3% |
| `HTF_DATA_INSUFFICIENT` | 24 | 2 | 3 | 40.0% |
| `TRADE_QUALITY_POOR` | 222 | 7 | 11 | 38.9% |
| `STRUCTURAL_STOP_TOO_WIDE` | 28 | 0 | 1 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 3 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 4 | 0 | 0 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 41 | 1 | 5 | 16.7% |
| `TARGET_ZONE_RR_TOO_LOW` | 124 | 1 | 0 | 100.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 6 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 5 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 108 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 21 | 0 | 0 | 0.0% |
| `DIRECTIONAL_SCORE_TOO_LOW` | 19 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 6 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 1 | 0 | 0 | 0.0% |
| `BOS_IN_LOW_ADX_FAKEOUT_RISK` | 7 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 152 | 0 | 0% | 0R | 2.34R | 0.0154R | -0.0095R |
| **AWE/USDT** | 10 | 0 | 0% | 0R | 4.7231R | 0.4723R | -0.2221R |
| **PETR4/USDT** | 10 | 0 | 0% | 0R | 0.19R | 0.019R | -0.008R |
| **LUMIA/USDT** | 9 | 0 | 0% | 0R | 2.4449R | 0.2717R | 0.0279R |
| **AGLD/USDT** | 7 | 0 | 0% | 0R | 0.5904R | 0.0843R | -0.1482R |
| **MEGA/USDT** | 7 | 0 | 0% | 0R | 0.6961R | 0.0994R | 0.0526R |
| **SAHARA/USDT** | 7 | 0 | 0% | 0R | 0.3436R | 0.0491R | 0.0975R |
| **SKHYNIX/USDT** | 6 | 1 | 0% | -1R | 1.0269R | 0.1711R | 0.0354R |
| **HUMA/USDT** | 5 | 0 | 0% | 0R | 2.7018R | 0.5404R | -0.1201R |
| **BEL/USDT** | 5 | 1 | 0% | -1R | 1.9912R | 0.3982R | 0.5004R |
| **LAB/USDT** | 5 | 2 | 0% | -2R | 24.3204R | 4.8641R | 1.0716R |
| **PHA/USDT** | 5 | 0 | 0% | 0R | 4.2148R | 0.843R | -0.1799R |
| **MSTR/USDT** | 5 | 1 | 0% | -1R | 5.3706R | 1.0741R | -0.346R |
| **SPK/USDT** | 4 | 0 | 0% | 0R | 0.7044R | 0.1761R | -0.0467R |
| **RESOLV/USDT** | 4 | 0 | 0% | 0R | 1.6871R | 0.4218R | -0.0849R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 203 | 12 | 0% | -12R | 80.0026R |
| **1h** | 147 | 4 | 0% | -4R | 16.0631R |
| **5m** | 39 | 0 | 0% | 0R | 8.686R |
| **4h** | 35 | 0 | 0% | 0R | 0.19R |
| **1d** | 35 | 0 | 0% | 0R | 0.6R |

