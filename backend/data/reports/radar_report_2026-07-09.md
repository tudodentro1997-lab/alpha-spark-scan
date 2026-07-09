# Relatório de Desempenho do Radar — 2026-07-09

*Gerado em: 09/07/2026, 13:57:03*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 20 | 20 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 9.2162R | NEUTRO |
| **Ultimas 4h** | 44 | 44 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 13.856R | NEUTRO |
| **Ultimas 24h** | 44 | 44 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 13.856R | NEUTRO |
| **Hoje** | 44 | 44 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 13.856R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 44 |
| **Sinais Pendentes** | 44 |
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
| **MFE Potencial Total (R)** | 13.856R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.3149R |
| **Média MAE (R)** | -0.0484R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 0 |
| **Bloqueios Corretos (-1R)** | 1 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 8 | 0 | 0% | 0R | 0R |
| **Descoberta rapida** | 2 | 0 | 0% | 0R | 0.5972R |
| **Spot publico** | 2 | 0 | 0% | 0R | 3.8626R |
| **Scheduler operacional** | 32 | 0 | 0% | 0R | 9.3962R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 21 | 0 | 0% | 0R | 13.706R | 0 | 1 |
| **Score 75 a 85** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Sem faixa definida** | 22 | 0 | 0% | 0R | 0.15R | 0 | 0 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 5 | 0 | 0% | 0R | 9.4406R | 0 | 1 |
| **Continuacao de tendencia** | 31 | 0 | 0% | 0R | 4.4154R | 0 | 0 |
| **Reversao** | 3 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 5 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 8 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Tese formada** | 36 | 0 | 0% | 0R | 13.856R | 0 | 1 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 43 | 0 | 0% | 0R | 13.856R | 0 | 1 |
| **Reversao** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 6 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_CONFIRMATION` | 2 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 2 | 0 | 0 | 0.0% |
| `PRE_EXPLOSION_WAIT_TRIGGER` | 2 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **EURJPY=X/USDT** | 9 | 0 | 0% | 0R | 0.15R | 0.0167R | -0.0333R |
| **META/USDT** | 5 | 0 | 0% | 0R | 0.22R | 0.044R | -0.262R |
| **TSLA/USDT** | 4 | 0 | 0% | 0R | 0R | 0R | -0.495R |
| **NVDA/USDT** | 4 | 0 | 0% | 0R | 0.01R | 0.0025R | -0.0575R |
| **BBDC4.SA/USDT** | 4 | 0 | 0% | 0R | 0.14R | 0.035R | 0R |
| **SENT/USDT** | 3 | 0 | 0% | 0R | 11.0178R | 3.6726R | 0.0697R |
| **BBAS3.SA/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | -0.01R |
| **AT/USDT** | 2 | 0 | 0% | 0R | 1.721R | 0.8605R | 0R |
| **Q/USDT** | 1 | 0 | 0% | 0R | 0.5644R | 0.5644R | 1.0657R |
| **SNDK/USDT** | 1 | 0 | 0% | 0R | 0.0328R | 0.0328R | 0.434R |
| **HPE/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **YFI/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **LRCX/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **EDEN/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **MOCA/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 40 | 0 | 0% | 0R | 13.856R |
| **1h** | 4 | 0 | 0% | 0R | 0R |

