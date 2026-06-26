# Relatório de Desempenho do Radar — 2026-06-26

*Gerado em: 26/06/2026, 09:06:19*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 54 | 54 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.01R | NEUTRO |
| **Ultimas 4h** | 54 | 54 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.01R | NEUTRO |
| **Ultimas 24h** | 54 | 54 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.01R | NEUTRO |
| **Hoje** | 54 | 54 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.01R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 54 |
| **Sinais Pendentes** | 54 |
| **Sinais Fechados** | 0 |
| **Vitórias (Wins)** | 0 |
| **Derrotas (Losses)** | 0 |
| **Vitórias Parciais (TPx + SL)** | 0 |
| **TP1 + SL** | 0 |
| **Acertos com TP1** | 0 |
| **Acertos com TP2** | 0 |
| **Acertos com TP3** | 0 |
| **Loss final** | 0 |
| **Tocaram Stop (inclui parcial TP + SL)** | 0 |
| **Win Rate** | 0% |
| **Total PnL Realizado (R)** | 0R |
| **MFE Potencial Total (R)** | 2.01R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.0372R |
| **Média MAE (R)** | -0.1161R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 1 |
| **Bloqueios Corretos (-1R)** | 1 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 43 | 0 | 0% | 0R | 0.41R |
| **Analise manual** | 10 | 0 | 0% | 0R | 1.6R |
| **Scheduler operacional** | 1 | 0 | 0% | 0R | 0R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 2 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Sem faixa definida** | 52 | 0 | 0% | 0R | 2.01R | 1 | 1 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 30 | 0 | 0% | 0R | 2.01R | 1 | 1 |
| **Continuacao de tendencia** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Reversao** | 8 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 9 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 6 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 30 | 0 | 0% | 0R | 0.08R | 0 | 0 |
| **Tese formada** | 2 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Bloqueado** | 2 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Sem etapa definida** | 20 | 0 | 0% | 0R | 1.93R | 1 | 1 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 42 | 0 | 0% | 0R | 2.01R | 1 | 1 |
| **Reversao** | 7 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 5 | 0 | 0% | 0R | 0R | 0 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 17 | 0 | 0 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 25 | 1 | 1 | 50.0% |
| `TRADE_QUALITY_POOR` | 30 | 1 | 1 | 50.0% |
| `AGAINST_ASSET_4H_TREND` | 7 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 12 | 0 | 0 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 5 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 4 | 0 | 0 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 2 | 1 | 0 | 100.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 5 | 0 | 1 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 2 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **SNDK/USDT** | 10 | 0 | 0% | 0R | 1.6R | 0.16R | -0.323R |
| **ZRO/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | -0.22R |
| **COLLECT/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | 0R |
| **LAB/USDT** | 2 | 0 | 0% | 0R | 0.09R | 0.045R | -0.01R |
| **MAGMA/USDT** | 1 | 0 | 0% | 0R | 0.08R | 0.08R | -0.22R |
| **AIN/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **ICNT/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **BEAT/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **SLX/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **IDOL/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **G/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **O/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **UB/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **HMSTR/USDT** | 1 | 0 | 0% | 0R | 0.02R | 0.02R | -0.03R |
| **BULLA/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 33 | 0 | 0% | 0R | 0.41R |
| **1h** | 14 | 0 | 0% | 0R | 0R |
| **5m** | 3 | 0 | 0% | 0R | 0R |
| **4h** | 2 | 0 | 0% | 0R | 0R |
| **1d** | 2 | 0 | 0% | 0R | 1.6R |

