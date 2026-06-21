# Relatório de Desempenho do Radar — 2026-06-21

*Gerado em: 21/06/2026, 17:03:38*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 44 | 44 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 3.55R | NEUTRO |
| **Ultimas 4h** | 188 | 187 | 1 | 0 | 1 | 0 | 1 | 0% | -6.0139R | 22.98R | PREJUIZO |
| **Ultimas 24h** | 188 | 187 | 1 | 0 | 1 | 0 | 1 | 0% | -6.0139R | 22.98R | PREJUIZO |
| **Hoje** | 188 | 187 | 1 | 0 | 1 | 0 | 1 | 0% | -6.0139R | 22.98R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 188 |
| **Sinais Pendentes** | 187 |
| **Sinais Fechados** | 1 |
| **Vitórias (Wins)** | 0 |
| **Derrotas (Losses)** | 1 |
| **Vitórias Parciais (TPx + SL)** | 0 |
| **TP1 + SL** | 0 |
| **Acertos com TP1** | 0 |
| **Acertos com TP2** | 0 |
| **Acertos com TP3** | 0 |
| **Loss final** | 1 |
| **Tocaram Stop (inclui parcial TP + SL)** | 1 |
| **Win Rate** | 0% |
| **Total PnL Realizado (R)** | -6.0139R |
| **MFE Potencial Total (R)** | 22.98R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.1222R |
| **Média MAE (R)** | -0.1498R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 5 |
| **Bloqueios Corretos (-1R)** | 8 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 173 | 0 | 0% | 0R | 19.69R |
| **Analise manual** | 10 | 1 | 0% | -6.0139R | 0.13R |
| **Varredura automatica** | 1 | 0 | 0% | 0R | 0R |
| **Spot publico** | 3 | 0 | 0% | 0R | 3R |
| **Scheduler operacional** | 1 | 0 | 0% | 0R | 0.16R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 11 | 0 | 0% | 0R | 3.75R | 1 | 5 |
| **Sem faixa definida** | 177 | 1 | 0% | -6.0139R | 19.23R | 4 | 3 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 142 | 1 | 0% | -6.0139R | 19.97R | 4 | 5 |
| **Continuacao de tendencia** | 10 | 0 | 0% | 0R | 3R | 1 | 3 |
| **Reversao** | 15 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 5 | 0 | 0% | 0R | 0.01R | 0 | 0 |
| **Compressao** | 11 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 5 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 111 | 0 | 0% | 0R | 8.37R | 2 | 1 |
| **Tese formada** | 8 | 0 | 0% | 0R | 3.32R | 1 | 4 |
| **Bloqueado** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Sem etapa definida** | 68 | 1 | 0% | -6.0139R | 11.29R | 2 | 3 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 141 | 0 | 0% | 0R | 19.94R | 4 | 8 |
| **Rompimento** | 2 | 1 | 0% | -6.0139R | 1.52R | 1 | 0 |
| **Reversao** | 11 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 34 | 0 | 0% | 0R | 1.52R | 0 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 5 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 10 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 14 | 0 | 0 | 0.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 14 | 0 | 0 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 119 | 3 | 4 | 42.9% |
| `TRADE_QUALITY_POOR` | 111 | 0 | 3 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 5 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 2 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 7 | 0 | 0 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 2 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 5 | 0 | 0 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 30 | 0 | 0 | 0.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 64 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 2 | 0 | 0 | 0.0% |
| `EQH_STOPHUNT_RISK` | 1 | 0 | 0 | 0.0% |
| `EQL_STOPHUNT_RISK` | 1 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 2 | 0 | 1 | 0.0% |
| `BOS_IN_LOW_ADX_FAKEOUT_RISK` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **DRIFT/USDT** | 8 | 1 | 0% | -6.0139R | 0.45R | 0.0563R | -0.6862R |
| **STG/USDT** | 7 | 0 | 0% | 0R | 0.01R | 0.0014R | 0R |
| **HEI/USDT** | 5 | 0 | 0% | 0R | 2.03R | 0.406R | -0.214R |
| **FIO/USDT** | 5 | 0 | 0% | 0R | 0.21R | 0.042R | 0R |
| **DEXE/USDT** | 5 | 0 | 0% | 0R | 0.2R | 0.04R | -0.032R |
| **AXS/USDT** | 5 | 0 | 0% | 0R | 1.43R | 0.286R | -0.036R |
| **DOLO/USDT** | 5 | 0 | 0% | 0R | 0.25R | 0.05R | -0.028R |
| **ID/USDT** | 4 | 0 | 0% | 0R | 0.21R | 0.0525R | -0.13R |
| **EIGEN/USDT** | 4 | 0 | 0% | 0R | 0R | 0R | -0.9125R |
| **RARE/USDT** | 4 | 0 | 0% | 0R | 0.32R | 0.08R | -0.0275R |
| **BASED/USDT** | 4 | 0 | 0% | 0R | 0.83R | 0.2075R | -0.0325R |
| **STO/USDT** | 3 | 0 | 0% | 0R | 0.25R | 0.0833R | -0.1667R |
| **2Z/USDT** | 3 | 0 | 0% | 0R | 5.21R | 1.7367R | -1.1167R |
| **SAGA/USDT** | 3 | 0 | 0% | 0R | 1.11R | 0.37R | -0.1567R |
| **FORM/USDT** | 3 | 0 | 0% | 0R | 1.18R | 0.3933R | -0.0233R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 124 | 0 | 0% | 0R | 19.5R |
| **1h** | 58 | 0 | 0% | 0R | 3.48R |
| **5m** | 2 | 0 | 0% | 0R | 0R |
| **4h** | 2 | 1 | 0% | -6.0139R | 0R |
| **1d** | 2 | 0 | 0% | 0R | 0R |

