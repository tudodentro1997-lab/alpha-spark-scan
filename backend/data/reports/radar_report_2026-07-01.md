# Relatório de Desempenho do Radar — 2026-07-01

*Gerado em: 01/07/2026, 20:50:26*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 52 | 52 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 6.22R | NEUTRO |
| **Ultimas 4h** | 114 | 114 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 10.82R | NEUTRO |
| **Ultimas 24h** | 311 | 304 | 7 | 1 | 4 | 0 | 5 | 42.86% | -0.7068R | 104.8142R | PREJUIZO |
| **Hoje** | 311 | 304 | 7 | 1 | 4 | 0 | 5 | 42.86% | -0.7068R | 104.8142R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 311 |
| **Sinais Pendentes** | 304 |
| **Sinais Fechados** | 7 |
| **Vitórias (Wins)** | 3 |
| **Derrotas (Losses)** | 4 |
| **Vitórias Parciais (TPx + SL)** | 1 |
| **TP1 + SL** | 1 |
| **Acertos com TP1** | 1 |
| **Acertos com TP2** | 2 |
| **Acertos com TP3** | 2 |
| **Loss final** | 4 |
| **Tocaram Stop (inclui parcial TP + SL)** | 5 |
| **Win Rate** | 42.86% |
| **Total PnL Realizado (R)** | -0.7068R |
| **MFE Potencial Total (R)** | 104.8142R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.337R |
| **Média MAE (R)** | 0.0258R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 11 |
| **Bloqueios Corretos (-1R)** | 8 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 169 | 6 | 50% | 0.2932R | 46.2164R |
| **Analise manual** | 47 | 0 | 0% | 0R | 0.0929R |
| **Spot publico** | 6 | 1 | 0% | -1R | 51.5333R |
| **Scheduler operacional** | 89 | 0 | 0% | 0R | 6.9716R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 69 | 1 | 0% | -1R | 61.3784R | 5 | 3 |
| **Sem faixa definida** | 242 | 6 | 50% | 0.2932R | 43.4358R | 6 | 5 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 173 | 5 | 60% | 1.2932R | 96.4798R | 10 | 7 |
| **Continuacao de tendencia** | 93 | 2 | 0% | -2R | 7.3364R | 1 | 1 |
| **Reversao** | 9 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0.998R | 0 | 0 |
| **Compressao** | 20 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 15 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 82 | 0 | 0% | 0R | 19.9654R | 5 | 3 |
| **Tese formada** | 100 | 1 | 0% | -1R | 60.3765R | 3 | 3 |
| **Bloqueado** | 12 | 0 | 0% | 0R | 3.0062R | 0 | 0 |
| **Sem etapa definida** | 117 | 6 | 50% | 0.2932R | 21.4661R | 3 | 2 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 281 | 6 | 33.33% | -3.1134R | 94.7481R | 8 | 7 |
| **Rompimento** | 3 | 1 | 100% | 2.4066R | 2.929R | 1 | 0 |
| **Reversao** | 9 | 0 | 0% | 0R | 3.1719R | 1 | 1 |
| **Compressao** | 18 | 0 | 0% | 0R | 3.9652R | 1 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 71 | 1 | 1 | 50.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 140 | 5 | 4 | 55.6% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 3 | 0 | 1 | 0.0% |
| `TRADE_QUALITY_POOR` | 144 | 5 | 4 | 55.6% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 11 | 1 | 0 | 100.0% |
| `HTF_DATA_INSUFFICIENT` | 20 | 1 | 1 | 50.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 18 | 0 | 1 | 0.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 29 | 1 | 0 | 100.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 10 | 2 | 1 | 66.7% |
| `EQH_STOPHUNT_RISK` | 2 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 23 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 8 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 5 | 0 | 1 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 6 | 0 | 1 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 15 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 4 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 1 | 0 | 0 | 0.0% |
| `TRADITIONAL_MANUAL_PLAN_NOT_OPERATIONAL` | 2 | 0 | 0 | 0.0% |
| `TRADITIONAL_PLAN_REQUIRES_DIRECTION_AND_PRICE` | 2 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 30 | 0 | 0% | 0R | 0R | 0R | 0.067R |
| **EURJPY=X/USDT** | 18 | 0 | 0% | 0R | 0.58R | 0.0322R | -0.0272R |
| **AAPL/USDT** | 18 | 0 | 0% | 0R | 0.24R | 0.0133R | -0.0156R |
| **META/USDT** | 16 | 0 | 0% | 0R | 0.27R | 0.0169R | -0.17R |
| **NVDA/USDT** | 16 | 0 | 0% | 0R | 1.47R | 0.0919R | -0.0369R |
| **GOOG/USDT** | 14 | 0 | 0% | 0R | 0.14R | 0.01R | -0.0043R |
| **LAB/USDT** | 7 | 0 | 0% | 0R | 0.5194R | 0.0742R | 0.0492R |
| **BBDC4.SA/USDT** | 6 | 0 | 0% | 0R | 0.35R | 0.0583R | -0.01R |
| **OP/USDT** | 6 | 0 | 0% | 0R | 0R | 0R | -0.05R |
| **RIF/USDT** | 5 | 0 | 0% | 0R | 1.6909R | 0.3382R | 0.0078R |
| **S/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **MORPHO/USDT** | 4 | 0 | 0% | 0R | 0.4567R | 0.1142R | 0.032R |
| **HIMS/USDT** | 4 | 0 | 0% | 0R | 1.9316R | 0.4829R | 0.4605R |
| **MET/USDT** | 4 | 0 | 0% | 0R | 0.3641R | 0.091R | 0.1848R |
| **BROCCOLIF3B/USDT** | 4 | 0 | 0% | 0R | 2.5723R | 0.6431R | 0.3459R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 216 | 7 | 42.86% | -0.7068R | 87.015R |
| **1h** | 63 | 0 | 0% | 0R | 15.5563R |
| **5m** | 14 | 0 | 0% | 0R | 2.15R |
| **4h** | 9 | 0 | 0% | 0R | 0.0929R |
| **1d** | 9 | 0 | 0% | 0R | 0R |

