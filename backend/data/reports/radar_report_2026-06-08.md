# Relatório de Desempenho do Radar — 2026-06-08

*Gerado em: 08/06/2026, 19:57:20*

*Win Rate considera TP1 + SL como acerto parcial.*

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 304 |
| **Sinais Pendentes** | 241 |
| **Sinais Fechados** | 63 |
| **Vitórias (Wins)** | 15 |
| **Derrotas (Losses)** | 48 |
| **Vitórias Parciais (TPx + SL)** | 5 |
| **TP1 + SL** | 3 |
| **Acertos com TP1** | 3 |
| **Win Rate** | 23.81% |
| **Total PnL (R)** | 9.8418R |
| **Média MFE (R)** | 0.6942R |
| **Média MAE (R)** | 0.2451R |
| **Oportunidades Perdidas (+1R)** | 47 |
| **Bloqueios Corretos (-1R)** | 44 |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **65-75** | 43 | 22 | 18.18% | 9.4178R | 19 | 18 |
| **others** | 261 | 41 | 26.83% | 0.424R | 28 | 26 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **WATCHING** | 130 | 24 | 41.67% | 26.0608R | 22 | 21 |
| **SETUP** | 27 | 16 | 6.25% | -6.643R | 9 | 13 |
| **others** | 147 | 23 | 17.39% | -9.576R | 16 | 10 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **trend** | 259 | 54 | 25.93% | 14.8418R | 45 | 35 |
| **reversal** | 13 | 4 | 0% | -4R | 0 | 4 |
| **squeeze** | 32 | 5 | 20% | -1R | 2 | 5 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 16 | 6 | 1 | 85.7% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 198 | 18 | 26 | 40.9% |
| `TRADE_QUALITY_POOR` | 200 | 19 | 19 | 50.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 29 | 5 | 1 | 83.3% |
| `TARGET_ZONE_RR_TOO_LOW` | 78 | 1 | 5 | 16.7% |
| `STRUCTURAL_STOP_TOO_WIDE` | 61 | 5 | 6 | 45.5% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 5 | 3 | 0 | 100.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 9 | 3 | 0 | 100.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 13 | 3 | 0 | 100.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 6 | 0 | 2 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 10 | 0 | 0 | 0.0% |
| `BOS_IN_LOW_ADX_FAKEOUT_RISK` | 1 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 6 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 4 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 8 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **SIREN/USDT** | 17 | 0 | 0% | 0R | 0.1654R | 0.0909R |
| **DEXE/USDT** | 15 | 6 | 16.67% | 3.357R | 1.4351R | 0.8448R |
| **BTC/USDT** | 15 | 0 | 0% | 0R | 0.0158R | 0.0224R |
| **MOVE/USDT** | 12 | 2 | 100% | 15.2798R | 1.282R | 0.0038R |
| **BEAT/USDT** | 9 | 4 | 0% | -4R | 0.2771R | 0.6326R |
| **GPS/USDT** | 8 | 1 | 0% | -1R | 0.4784R | 0.14R |
| **币安人生/USDT** | 8 | 0 | 0% | 0R | 2.1425R | 0.2444R |
| **EPIC/USDT** | 7 | 1 | 100% | 3R | 1.1656R | 0.2354R |
| **ZBT/USDT** | 7 | 0 | 0% | 0R | 0.255R | 0.6116R |
| **NEAR/USDT** | 7 | 5 | 0% | -5R | 0.033R | 1.1945R |
| **BLESS/USDT** | 6 | 1 | 0% | -1R | 0.489R | 0.2422R |
| **SAHARA/USDT** | 6 | 4 | 0% | -4R | 0.1599R | 1.1842R |
| **AGT/USDT** | 6 | 3 | 0% | -3R | 0.4129R | 1.2195R |
| **GWEI/USDT** | 6 | 1 | 0% | -1R | 1.4545R | -0.1955R |
| **BIO/USDT** | 6 | 2 | 100% | 6R | 1.1135R | -0.0833R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL (R) |
| --- | --- | --- | --- | --- |
| **15m** | 193 | 52 | 26.92% | 16.8418R |
| **1h** | 88 | 8 | 12.5% | -4R |
| **5m** | 11 | 3 | 0% | -3R |
| **4h** | 6 | 0 | 0% | 0R |
| **1d** | 6 | 0 | 0% | 0R |

