# Relatório de Desempenho do Radar — 2026-06-08

*Gerado em: 08/06/2026, 16:12:30*

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 297 |
| **Sinais Pendentes** | 253 |
| **Sinais Fechados** | 44 |
| **Vitórias (Wins)** | 14 |
| **Derrotas (Losses)** | 30 |
| **Win Rate** | 31.82% |
| **Total PnL (R)** | 25.9565R |
| **Média MFE (R)** | 0.6369R |
| **Média MAE (R)** | 0.0671R |
| **Oportunidades Perdidas (+1R)** | 54 |
| **Bloqueios Corretos (-1R)** | 35 |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **65-75** | 52 | 20 | 20% | 11.4178R | 24 | 16 |
| **others** | 245 | 24 | 41.67% | 14.5387R | 30 | 19 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **WATCHING** | 124 | 16 | 43.75% | 19.7525R | 29 | 17 |
| **SETUP** | 36 | 13 | 7.69% | -3.643R | 11 | 10 |
| **others** | 137 | 15 | 40% | 9.847R | 14 | 8 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **trend** | 252 | 41 | 34.15% | 28.9565R | 46 | 31 |
| **breakout** | 3 | 0 | 0% | 0R | 3 | 0 |
| **reversal** | 15 | 2 | 0% | -2R | 4 | 2 |
| **squeeze** | 27 | 1 | 0% | -1R | 1 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 79 | 1 | 6 | 14.3% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 201 | 15 | 22 | 40.5% |
| `TRADE_QUALITY_POOR` | 198 | 14 | 18 | 43.8% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 12 | 2 | 4 | 33.3% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 3 | 0 | 3 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 22 | 5 | 5 | 50.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 55 | 3 | 2 | 60.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 26 | 2 | 1 | 66.7% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 5 | 2 | 1 | 66.7% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 10 | 2 | 1 | 66.7% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 4 | 1 | 0 | 100.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 3 | 0 | 0 | 0.0% |
| `BOS_IN_LOW_ADX_FAKEOUT_RISK` | 1 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **DEXE/USDT** | 20 | 5 | 20% | 4.357R | 1.2591R | 0.7668R |
| **BEAT/USDT** | 11 | 3 | 0% | -3R | 0.197R | 0.3696R |
| **MOVE/USDT** | 11 | 2 | 100% | 15.2798R | 1.3929R | -0.4155R |
| **SAHARA/USDT** | 10 | 5 | 0% | -5R | 0.6049R | 0.3883R |
| **GPS/USDT** | 8 | 1 | 0% | -1R | 0.0786R | 0.1216R |
| **币安人生/USDT** | 8 | 0 | 0% | 0R | 1.7375R | -0.185R |
| **VELVET/USDT** | 7 | 3 | 100% | 10.9376R | 3.7025R | -0.6558R |
| **EPIC/USDT** | 7 | 0 | 0% | 0R | 0.8687R | -0.2802R |
| **ALLO/USDT** | 6 | 2 | 100% | 3.6917R | 0.782R | 0.3578R |
| **YB/USDT** | 6 | 0 | 0% | 0R | 0.5176R | -0.1618R |
| **BLESS/USDT** | 6 | 1 | 0% | -1R | 0.2733R | 0.194R |
| **ZBT/USDT** | 6 | 0 | 0% | 0R | 0.2567R | -0.3617R |
| **AGT/USDT** | 6 | 0 | 0% | 0R | 0.235R | -0.055R |
| **ARIA/USDT** | 5 | 1 | 0% | -1R | 0.1479R | -0.4437R |
| **BLUAI/USDT** | 5 | 1 | 0% | -1R | 0.2783R | 0.6252R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL (R) |
| --- | --- | --- | --- | --- |
| **15m** | 200 | 35 | 37.14% | 30.9565R |
| **1h** | 87 | 7 | 14.29% | -3R |
| **5m** | 8 | 2 | 0% | -2R |
| **4h** | 1 | 0 | 0% | 0R |
| **1d** | 1 | 0 | 0% | 0R |

