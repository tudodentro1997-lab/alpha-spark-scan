# Relatório de Desempenho do Radar — 2026-06-08

*Gerado em: 08/06/2026, 16:04:46*

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 5000 |
| **Sinais Pendentes** | 4980 |
| **Sinais Fechados** | 20 |
| **Vitórias (Wins)** | 8 |
| **Derrotas (Losses)** | 12 |
| **Win Rate** | 40% |
| **Total PnL (R)** | 14.1299R |
| **Média MFE (R)** | 0.1681R |
| **Média MAE (R)** | -0.115R |
| **Oportunidades Perdidas (+1R)** | 235 |
| **Bloqueios Corretos (-1R)** | 118 |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **65-75** | 56 | 0 | 0% | 0R | 26 | 11 |
| **others** | 4944 | 20 | 40% | 14.1299R | 209 | 107 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **WATCHING** | 131 | 0 | 0% | 0R | 29 | 7 |
| **SETUP** | 36 | 0 | 0% | 0R | 11 | 10 |
| **BLOCKED** | 4696 | 15 | 40% | 9.2201R | 181 | 93 |
| **others** | 137 | 5 | 40% | 4.9098R | 14 | 8 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **trend** | 4955 | 20 | 40% | 14.1299R | 228 | 117 |
| **breakout** | 3 | 0 | 0% | 0R | 3 | 0 |
| **reversal** | 15 | 0 | 0% | 0R | 3 | 0 |
| **squeeze** | 27 | 0 | 0% | 0R | 1 | 1 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 1400 | 96 | 177 | 35.2% |
| `TRADE_QUALITY_POOR` | 1496 | 86 | 137 | 38.6% |
| `AGAINST_ASSET_4H_TREND` | 924 | 0 | 0 | 0.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 613 | 18 | 31 | 36.7% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 1499 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 285 | 0 | 0 | 0.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 369 | 15 | 24 | 38.5% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 38 | 2 | 3 | 40.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 226 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 446 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 12 | 4 | 9 | 30.8% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 37 | 0 | 7 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 109 | 18 | 36 | 33.3% |
| `EQL_STOPHUNT_RISK` | 2 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 6 | 0 | 0 | 0.0% |
| `BOS_IN_LOW_ADX_FAKEOUT_RISK` | 24 | 0 | 0 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 134 | 7 | 12 | 36.8% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 14 | 0 | 0 | 0.0% |
| `DIRECTIONAL_SCORE_TOO_LOW` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **DEXE/USDT** | 116 | 0 | 0% | 0R | 0.7331R | -0.1212R |
| **ALLO/USDT** | 112 | 0 | 0% | 0R | 0.3029R | -0.2851R |
| **BEAT/USDT** | 111 | 1 | 0% | -1R | 0.5324R | -0.7038R |
| **BANK/USDT** | 110 | 0 | 0% | 0R | 0.0186R | -0.0649R |
| **VELVET/USDT** | 108 | 4 | 100% | 15.8196R | 1.8864R | -0.2774R |
| **NXPC/USDT** | 106 | 0 | 0% | 0R | 0.0927R | -0.0198R |
| **GPS/USDT** | 104 | 0 | 0% | 0R | 0.0285R | -0.053R |
| **ARIA/USDT** | 102 | 0 | 0% | 0R | 0.0219R | -0.2345R |
| **BLESS/USDT** | 102 | 1 | 100% | 3.1046R | 0.1582R | -0.1103R |
| **STG/USDT** | 97 | 1 | 0% | -1R | 0.0618R | -0.0237R |
| **OPN/USDT** | 95 | 0 | 0% | 0R | 0.0168R | -0.0971R |
| **MOVE/USDT** | 93 | 0 | 0% | 0R | 0.2883R | -0.3634R |
| **MEGA/USDT** | 90 | 0 | 0% | 0R | 0.0696R | -0.0601R |
| **AGT/USDT** | 89 | 0 | 0% | 0R | 0.0711R | -0.1008R |
| **BROCCOLIF3B/USDT** | 87 | 0 | 0% | 0R | 0.7033R | -0.0756R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL (R) |
| --- | --- | --- | --- | --- |
| **15m** | 3610 | 20 | 40% | 14.1299R |
| **1h** | 1380 | 0 | 0% | 0R |
| **5m** | 8 | 0 | 0% | 0R |
| **4h** | 1 | 0 | 0% | 0R |
| **1d** | 1 | 0 | 0% | 0R |

