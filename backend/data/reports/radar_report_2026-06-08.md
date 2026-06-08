# Relatório de Desempenho do Radar — 2026-06-08

*Gerado em: 08/06/2026, 18:45:37*

*Win Rate considera TP1 + SL como acerto parcial.*

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 313 |
| **Sinais Pendentes** | 257 |
| **Sinais Fechados** | 56 |
| **Vitórias (Wins)** | 15 |
| **Derrotas (Losses)** | 41 |
| **Vitórias Parciais (TPx + SL)** | 5 |
| **TP1 + SL** | 3 |
| **Acertos com TP1** | 3 |
| **Win Rate** | 26.79% |
| **Total PnL (R)** | 16.3486R |
| **Média MFE (R)** | 0.6936R |
| **Média MAE (R)** | 0.1743R |
| **Oportunidades Perdidas (+1R)** | 58 |
| **Bloqueios Corretos (-1R)** | 41 |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **65-75** | 46 | 23 | 17.39% | 8.4178R | 24 | 17 |
| **others** | 267 | 33 | 33.33% | 7.9308R | 34 | 24 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **WATCHING** | 133 | 26 | 38.46% | 24.0608R | 29 | 21 |
| **SETUP** | 28 | 15 | 6.67% | -5.643R | 11 | 12 |
| **others** | 152 | 15 | 26.67% | -2.0692R | 18 | 8 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **trend** | 266 | 47 | 29.79% | 21.3486R | 52 | 32 |
| **breakout** | 1 | 0 | 0% | 0R | 1 | 0 |
| **reversal** | 16 | 4 | 0% | -4R | 3 | 4 |
| **squeeze** | 30 | 5 | 20% | -1R | 2 | 5 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 17 | 5 | 2 | 71.4% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 201 | 16 | 28 | 36.4% |
| `TRADE_QUALITY_POOR` | 203 | 17 | 21 | 44.7% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 12 | 3 | 3 | 50.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 78 | 1 | 5 | 16.7% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 6 | 3 | 1 | 75.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 14 | 3 | 1 | 75.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 61 | 5 | 6 | 45.5% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 1 | 0 | 1 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 28 | 5 | 1 | 83.3% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 5 | 0 | 2 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 10 | 0 | 0 | 0.0% |
| `BOS_IN_LOW_ADX_FAKEOUT_RISK` | 1 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 5 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 4 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 8 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **SIREN/USDT** | 18 | 0 | 0% | 0R | 0.1755R | 0.0445R |
| **DEXE/USDT** | 17 | 6 | 16.67% | 3.357R | 1.419R | 0.8122R |
| **BTC/USDT** | 15 | 0 | 0% | 0R | 0.0158R | 0.0224R |
| **BEAT/USDT** | 11 | 3 | 0% | -3R | 0.197R | 0.2708R |
| **MOVE/USDT** | 11 | 2 | 100% | 15.2798R | 1.3931R | 0.0029R |
| **GPS/USDT** | 8 | 1 | 0% | -1R | 0.4148R | 0.1216R |
| **币安人生/USDT** | 8 | 0 | 0% | 0R | 2.1425R | 0.2444R |
| **EPIC/USDT** | 7 | 1 | 100% | 3R | 1.2213R | -0.0461R |
| **ZBT/USDT** | 7 | 0 | 0% | 0R | 0.2534R | 0.0096R |
| **NEAR/USDT** | 7 | 5 | 0% | -5R | 0.033R | 1.1945R |
| **BLUAI/USDT** | 6 | 1 | 0% | -1R | 0.2364R | 0.5686R |
| **BLESS/USDT** | 6 | 1 | 0% | -1R | 0.4355R | 0.2422R |
| **SAHARA/USDT** | 6 | 4 | 0% | -4R | 0.1599R | 1.1678R |
| **AGT/USDT** | 6 | 0 | 0% | 0R | 0.2956R | 0.3709R |
| **GWEI/USDT** | 6 | 1 | 0% | -1R | 1.3667R | -0.3864R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL (R) |
| --- | --- | --- | --- | --- |
| **1h** | 93 | 8 | 12.5% | -4R |
| **15m** | 197 | 45 | 31.11% | 23.3486R |
| **5m** | 11 | 3 | 0% | -3R |
| **4h** | 6 | 0 | 0% | 0R |
| **1d** | 6 | 0 | 0% | 0R |

