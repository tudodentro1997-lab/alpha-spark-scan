# Relatório de Desempenho do Radar — 2026-06-08

*Gerado em: 08/06/2026, 18:57:22*

*Win Rate considera TP1 + SL como acerto parcial.*

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 310 |
| **Sinais Pendentes** | 253 |
| **Sinais Fechados** | 57 |
| **Vitórias (Wins)** | 15 |
| **Derrotas (Losses)** | 42 |
| **Vitórias Parciais (TPx + SL)** | 5 |
| **TP1 + SL** | 3 |
| **Acertos com TP1** | 3 |
| **Win Rate** | 26.32% |
| **Total PnL (R)** | 15.3486R |
| **Média MFE (R)** | 0.6961R |
| **Média MAE (R)** | 0.1848R |
| **Oportunidades Perdidas (+1R)** | 56 |
| **Bloqueios Corretos (-1R)** | 41 |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **65-75** | 45 | 22 | 18.18% | 9.4178R | 23 | 17 |
| **others** | 265 | 35 | 31.43% | 5.9308R | 33 | 24 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **WATCHING** | 131 | 25 | 40% | 25.0608R | 27 | 21 |
| **SETUP** | 28 | 15 | 6.67% | -5.643R | 11 | 12 |
| **others** | 151 | 17 | 23.53% | -4.0692R | 18 | 8 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **trend** | 264 | 48 | 29.17% | 20.3486R | 51 | 32 |
| **breakout** | 1 | 0 | 0% | 0R | 1 | 0 |
| **reversal** | 15 | 4 | 0% | -4R | 2 | 4 |
| **squeeze** | 30 | 5 | 20% | -1R | 2 | 5 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 78 | 1 | 5 | 16.7% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 200 | 16 | 28 | 36.4% |
| `TRADE_QUALITY_POOR` | 202 | 17 | 21 | 44.7% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 6 | 3 | 1 | 75.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 11 | 3 | 2 | 60.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 14 | 3 | 1 | 75.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 61 | 5 | 6 | 45.5% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 1 | 0 | 1 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 16 | 5 | 2 | 71.4% |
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
| **DEXE/USDT** | 16 | 6 | 16.67% | 3.357R | 1.4266R | 0.8275R |
| **BTC/USDT** | 15 | 0 | 0% | 0R | 0.0158R | 0.0224R |
| **BEAT/USDT** | 11 | 4 | 0% | -4R | 0.2106R | 0.4744R |
| **MOVE/USDT** | 11 | 2 | 100% | 15.2798R | 1.3931R | 0.0029R |
| **GPS/USDT** | 8 | 1 | 0% | -1R | 0.4148R | 0.1216R |
| **币安人生/USDT** | 8 | 0 | 0% | 0R | 2.1425R | 0.2444R |
| **EPIC/USDT** | 7 | 1 | 100% | 3R | 1.2213R | -0.0461R |
| **ZBT/USDT** | 7 | 0 | 0% | 0R | 0.2538R | 0.1601R |
| **NEAR/USDT** | 7 | 5 | 0% | -5R | 0.033R | 1.1945R |
| **BLESS/USDT** | 6 | 1 | 0% | -1R | 0.489R | 0.2422R |
| **SAHARA/USDT** | 6 | 4 | 0% | -4R | 0.1599R | 1.1678R |
| **AGT/USDT** | 6 | 1 | 0% | -1R | 0.3347R | 0.6538R |
| **GWEI/USDT** | 6 | 1 | 0% | -1R | 1.3667R | -0.3864R |
| **BIO/USDT** | 6 | 2 | 100% | 6R | 0.8902R | -0.0833R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL (R) |
| --- | --- | --- | --- | --- |
| **1h** | 91 | 8 | 12.5% | -4R |
| **15m** | 196 | 46 | 30.43% | 22.3486R |
| **5m** | 11 | 3 | 0% | -3R |
| **4h** | 6 | 0 | 0% | 0R |
| **1d** | 6 | 0 | 0% | 0R |

