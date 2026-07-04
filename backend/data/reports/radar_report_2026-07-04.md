# Relatório de Desempenho do Radar — 2026-07-04

*Gerado em: 04/07/2026, 13:35:17*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 17 | 17 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0.74R | NEUTRO |
| **Ultimas 4h** | 72 | 72 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 17.18R | NEUTRO |
| **Ultimas 24h** | 210 | 209 | 1 | 0 | 1 | 0 | 1 | 0% | -1R | 74.4859R | PREJUIZO |
| **Hoje** | 210 | 209 | 1 | 0 | 1 | 0 | 1 | 0% | -1R | 74.4859R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 210 |
| **Sinais Pendentes** | 209 |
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
| **Total PnL Realizado (R)** | -1R |
| **MFE Potencial Total (R)** | 74.4859R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.3547R |
| **Média MAE (R)** | 0.1003R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 17 |
| **Bloqueios Corretos (-1R)** | 19 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 191 | 1 | 0% | -1R | 71.6836R |
| **Analise manual** | 15 | 0 | 0% | 0R | 0R |
| **Spot publico** | 3 | 0 | 0% | 0R | 2.8023R |
| **Scheduler operacional** | 1 | 0 | 0% | 0R | 0R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 8 | 1 | 0% | -1R | 5.985R | 2 | 1 |
| **Score 75 a 85** | 1 | 0 | 0% | 0R | 1.6515R | 0 | 0 |
| **Sem faixa definida** | 201 | 0 | 0% | 0R | 66.8494R | 15 | 18 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 192 | 1 | 0% | -1R | 66.7059R | 15 | 19 |
| **Continuacao de tendencia** | 1 | 0 | 0% | 0R | 1.6515R | 0 | 0 |
| **Reversao** | 3 | 0 | 0% | 0R | 0.0704R | 0 | 0 |
| **Rompimento** | 2 | 0 | 0% | 0R | 5.4118R | 2 | 0 |
| **Compressao** | 12 | 0 | 0% | 0R | 0.6463R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 73 | 1 | 0% | -1R | 23.7225R | 7 | 7 |
| **Tese formada** | 8 | 0 | 0% | 0R | 6.8523R | 2 | 0 |
| **Bloqueado** | 6 | 0 | 0% | 0R | 1.88R | 0 | 3 |
| **Sem etapa definida** | 123 | 0 | 0% | 0R | 42.0311R | 8 | 9 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 172 | 1 | 0% | -1R | 59.4323R | 13 | 17 |
| **Reversao** | 7 | 0 | 0% | 0R | 2.0963R | 0 | 0 |
| **Compressao** | 31 | 0 | 0% | 0R | 12.9573R | 4 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 73 | 4 | 1 | 80.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 159 | 16 | 12 | 57.1% |
| `TRADE_QUALITY_POOR` | 153 | 15 | 8 | 65.2% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 30 | 2 | 3 | 40.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 32 | 2 | 1 | 66.7% |
| `REVERSAL_FORMING_WAIT_CONFIRMATION` | 11 | 0 | 2 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 6 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 6 | 0 | 0 | 0.0% |
| `PRE_EXPLOSION_WAIT_TRIGGER` | 17 | 2 | 0 | 100.0% |
| `HTF_DATA_INSUFFICIENT` | 9 | 3 | 0 | 100.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 6 | 0 | 0 | 0.0% |
| `DEAD_RANGE_NO_EDGE` | 8 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 6 | 0 | 0 | 0.0% |
| `IGNITION_LATE_RISK_WAIT_PULLBACK` | 2 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 1 | 1 | 0 | 100.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 1 | 0 | 1 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **VELVET/USDT** | 6 | 0 | 0% | 0R | 0.9085R | 0.1514R | -0.2812R |
| **BTC/USDT** | 6 | 0 | 0% | 0R | 0R | 0R | 0R |
| **TRIA/USDT** | 5 | 0 | 0% | 0R | 5.0839R | 1.0168R | -0.2941R |
| **AT/USDT** | 5 | 0 | 0% | 0R | 1.8703R | 0.3741R | 0.1998R |
| **HMSTR/USDT** | 5 | 0 | 0% | 0R | 10.7501R | 2.15R | 0.0541R |
| **EPIC/USDT** | 5 | 0 | 0% | 0R | 3.2545R | 0.6509R | 0.8067R |
| **LINK/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **XAU/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **MIRA/USDT** | 4 | 0 | 0% | 0R | 0.477R | 0.1193R | 1.3407R |
| **B/USDT** | 4 | 0 | 0% | 0R | 1.4093R | 0.3523R | 0.1171R |
| **SYN/USDT** | 4 | 0 | 0% | 0R | 1.3988R | 0.3497R | 0.0344R |
| **JCT/USDT** | 4 | 0 | 0% | 0R | 1.94R | 0.485R | -0.07R |
| **DOGS/USDT** | 4 | 0 | 0% | 0R | 1.9689R | 0.4922R | 0.4939R |
| **RIF/USDT** | 3 | 0 | 0% | 0R | 1.6025R | 0.5342R | 0.6699R |
| **BULLA/USDT** | 3 | 0 | 0% | 0R | 2.1361R | 0.712R | -0.2141R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 124 | 1 | 0% | -1R | 45.8165R |
| **1h** | 74 | 0 | 0% | 0R | 24.6194R |
| **5m** | 6 | 0 | 0% | 0R | 4.05R |
| **4h** | 3 | 0 | 0% | 0R | 0R |
| **1d** | 3 | 0 | 0% | 0R | 0R |

