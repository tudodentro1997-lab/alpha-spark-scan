# Relatório de Desempenho do Radar — 2026-07-07

*Gerado em: 07/07/2026, 14:59:46*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 13 | 13 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0.9697R | NEUTRO |
| **Ultimas 4h** | 45 | 45 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 10.8013R | NEUTRO |
| **Ultimas 24h** | 61 | 61 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 14.8892R | NEUTRO |
| **Hoje** | 61 | 61 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 14.8892R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 61 |
| **Sinais Pendentes** | 61 |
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
| **MFE Potencial Total (R)** | 14.8892R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.2441R |
| **Média MAE (R)** | 0.1202R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 6 |
| **Bloqueios Corretos (-1R)** | 1 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Analise manual** | 10 | 0 | 0% | 0R | 1.3528R |
| **Descoberta rapida** | 4 | 0 | 0% | 0R | 5.8038R |
| **Spot publico** | 2 | 0 | 0% | 0R | 1.9426R |
| **Scheduler operacional** | 45 | 0 | 0% | 0R | 5.79R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 34 | 0 | 0% | 0R | 12.8714R | 6 | 0 |
| **Score 75 a 85** | 1 | 0 | 0% | 0R | 0.545R | 0 | 1 |
| **Sem faixa definida** | 26 | 0 | 0% | 0R | 1.4728R | 0 | 0 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 14 | 0 | 0% | 0R | 9.6492R | 5 | 1 |
| **Continuacao de tendencia** | 40 | 0 | 0% | 0R | 5.24R | 1 | 0 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 2 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 4 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Tese formada** | 51 | 0 | 0% | 0R | 13.5364R | 6 | 1 |
| **Sem etapa definida** | 10 | 0 | 0% | 0R | 1.3528R | 0 | 0 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 61 | 0 | 0% | 0R | 14.8892R | 6 | 1 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 7 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 2 | 0 | 0 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 1 | 0 | 0 | 0.0% |
| `TRADE_QUALITY_POOR` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_CONFIRMATION` | 2 | 0 | 0 | 0.0% |
| `DEAD_RANGE_NO_EDGE` | 2 | 0 | 0 | 0.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **NVDA/USDT** | 9 | 0 | 0% | 0R | 0.01R | 0.0011R | -0.2667R |
| **META/USDT** | 9 | 0 | 0% | 0R | 0.14R | 0.0156R | -0.0867R |
| **EURJPY=X/USDT** | 7 | 0 | 0% | 0R | 0.11R | 0.0157R | -0.0171R |
| **VANRY/USDT** | 6 | 0 | 0% | 0R | 1.8299R | 0.305R | 0R |
| **AAVE/USDT** | 5 | 0 | 0% | 0R | 0.7144R | 0.1429R | 0.0196R |
| **AMZN/USDT** | 5 | 0 | 0% | 0R | 0.08R | 0.016R | -0.066R |
| **TSLA/USDT** | 4 | 0 | 0% | 0R | 0.1R | 0.025R | -0.0675R |
| **BBAS3.SA/USDT** | 3 | 0 | 0% | 0R | 0R | 0R | 0R |
| **NEAR/USDT** | 3 | 0 | 0% | 0R | 0.4706R | 0.1569R | 0.2689R |
| **MON/USDT** | 2 | 0 | 0% | 0R | 1.5436R | 0.7718R | 1.0291R |
| **HUMA/USDT** | 2 | 0 | 0% | 0R | 2.4198R | 1.2099R | 1.3176R |
| **CLO/USDT** | 2 | 0 | 0% | 0R | 1.3915R | 0.6957R | 1.1242R |
| **MU/USDT** | 1 | 0 | 0% | 0R | 4.0489R | 4.0489R | 1.3903R |
| **APE/USDT** | 1 | 0 | 0% | 0R | 0.7511R | 0.7511R | 0.676R |
| **AERO/USDT** | 1 | 0 | 0% | 0R | 0.545R | 0.545R | 1.1938R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 48 | 0 | 0% | 0R | 11.3293R |
| **5m** | 2 | 0 | 0% | 0R | 0R |
| **1h** | 7 | 0 | 0% | 0R | 2.8455R |
| **1d** | 2 | 0 | 0% | 0R | 0R |
| **4h** | 2 | 0 | 0% | 0R | 0.7144R |

