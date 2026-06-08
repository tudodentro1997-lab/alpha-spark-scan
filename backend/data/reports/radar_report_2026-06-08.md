# Relatório de Desempenho do Radar — 2026-06-08

*Gerado em: 08/06/2026, 19:16:45*

*Win Rate considera TP1 + SL como acerto parcial.*

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 304 |
| **Sinais Pendentes** | 245 |
| **Sinais Fechados** | 59 |
| **Vitórias (Wins)** | 15 |
| **Derrotas (Losses)** | 44 |
| **Vitórias Parciais (TPx + SL)** | 5 |
| **TP1 + SL** | 3 |
| **Acertos com TP1** | 3 |
| **Win Rate** | 25.42% |
| **Total PnL (R)** | 13.3486R |
| **Média MFE (R)** | 0.6906R |
| **Média MAE (R)** | 0.1791R |
| **Oportunidades Perdidas (+1R)** | 50 |
| **Bloqueios Corretos (-1R)** | 43 |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 43 | 21 | 19.05% | 10.4178R | 20 | 17 |
| **Sem faixa definida** | 261 | 38 | 28.95% | 2.9308R | 30 | 26 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 265 | 54 | 27.78% | 18.3486R | 46 | 38 |
| **Continuacao de tendencia** | 14 | 5 | 0% | -5R | 4 | 5 |
| **Reversao** | 9 | 0 | 0% | 0R | 0 | 0 |
| **Rompimento** | 3 | 0 | 0% | 0R | 0 | 0 |
| **Compressao** | 6 | 0 | 0% | 0R | 0 | 0 |
| **Lateralizacao** | 7 | 0 | 0% | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 128 | 24 | 41.67% | 26.0608R | 23 | 21 |
| **Tese formada** | 27 | 15 | 6.67% | -5.643R | 10 | 12 |
| **Sem etapa definida** | 149 | 20 | 20% | -7.0692R | 17 | 10 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 260 | 50 | 28% | 18.3486R | 47 | 34 |
| **Reversao** | 14 | 4 | 0% | -4R | 1 | 4 |
| **Compressao** | 30 | 5 | 20% | -1R | 2 | 5 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 198 | 18 | 27 | 40.0% |
| `TRADE_QUALITY_POOR` | 200 | 19 | 20 | 48.7% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 10 | 3 | 1 | 75.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 16 | 6 | 1 | 85.7% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 28 | 5 | 1 | 83.3% |
| `TARGET_ZONE_RR_TOO_LOW` | 76 | 1 | 5 | 16.7% |
| `STRUCTURAL_STOP_TOO_WIDE` | 61 | 5 | 6 | 45.5% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 5 | 3 | 0 | 100.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 13 | 3 | 0 | 100.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 6 | 0 | 2 | 0.0% |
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
| **MOVE/USDT** | 11 | 2 | 100% | 15.2798R | 1.3931R | 0.0029R |
| **BEAT/USDT** | 9 | 3 | 0% | -3R | 0.2643R | 0.0137R |
| **GPS/USDT** | 8 | 1 | 0% | -1R | 0.4148R | 0.1216R |
| **币安人生/USDT** | 8 | 0 | 0% | 0R | 2.1425R | 0.2444R |
| **EPIC/USDT** | 7 | 1 | 100% | 3R | 1.2213R | -0.0461R |
| **ZBT/USDT** | 7 | 0 | 0% | 0R | 0.2542R | 0.3106R |
| **NEAR/USDT** | 7 | 5 | 0% | -5R | 0.033R | 1.1945R |
| **BLESS/USDT** | 6 | 1 | 0% | -1R | 0.489R | 0.2422R |
| **SAHARA/USDT** | 6 | 4 | 0% | -4R | 0.1599R | 1.1678R |
| **AGT/USDT** | 6 | 2 | 0% | -2R | 0.3738R | 0.9366R |
| **GWEI/USDT** | 6 | 1 | 0% | -1R | 1.4106R | -0.3551R |
| **BIO/USDT** | 6 | 2 | 100% | 6R | 1.0752R | -0.0833R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL (R) |
| --- | --- | --- | --- | --- |
| **15m** | 191 | 48 | 29.17% | 20.3486R |
| **1h** | 90 | 8 | 12.5% | -4R |
| **5m** | 11 | 3 | 0% | -3R |
| **4h** | 6 | 0 | 0% | 0R |
| **1d** | 6 | 0 | 0% | 0R |

