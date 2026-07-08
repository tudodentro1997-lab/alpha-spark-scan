# Relatório de Desempenho do Radar — 2026-07-08

*Gerado em: 08/07/2026, 15:12:43*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 26 | 26 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0.2759R | NEUTRO |
| **Ultimas 4h** | 51 | 51 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0.77R | NEUTRO |
| **Ultimas 24h** | 73 | 73 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.0485R | NEUTRO |
| **Hoje** | 73 | 73 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.0485R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 73 |
| **Sinais Pendentes** | 73 |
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
| **MFE Potencial Total (R)** | 2.0485R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.0281R |
| **Média MAE (R)** | -0.0197R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 0 |
| **Bloqueios Corretos (-1R)** | 1 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Analise manual** | 20 | 0 | 0% | 0R | 0.2759R |
| **Descoberta rapida** | 1 | 0 | 0% | 0R | 0.3641R |
| **Scheduler operacional** | 52 | 0 | 0% | 0R | 1.4085R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 12 | 0 | 0% | 0R | 0.9126R | 0 | 1 |
| **Sem faixa definida** | 61 | 0 | 0% | 0R | 1.1359R | 0 | 0 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 6 | 0 | 0% | 0R | 1.1885R | 0 | 1 |
| **Continuacao de tendencia** | 51 | 0 | 0% | 0R | 0.86R | 0 | 0 |
| **Reversao** | 7 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 8 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Tese formada** | 53 | 0 | 0% | 0R | 1.7726R | 0 | 1 |
| **Sem etapa definida** | 20 | 0 | 0% | 0R | 0.2759R | 0 | 0 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 73 | 0 | 0% | 0R | 2.0485R | 0 | 1 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 8 | 0 | 0 | 0.0% |
| `PRE_EXPLOSION_WAIT_TRIGGER` | 10 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 3 | 0 | 0 | 0.0% |
| `TRADE_QUALITY_POOR` | 4 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_CONFIRMATION` | 5 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 4 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **EURJPY=X/USDT** | 13 | 0 | 0% | 0R | 0.65R | 0.05R | -0.0038R |
| **NVDA/USDT** | 9 | 0 | 0% | 0R | 0R | 0R | -0.1911R |
| **ABEV3.SA/USDT** | 9 | 0 | 0% | 0R | 0R | 0R | 0R |
| **TSLA/USDT** | 9 | 0 | 0% | 0R | 0.21R | 0.0233R | -0.0111R |
| **XAU/USDT** | 5 | 0 | 0% | 0R | 0.2759R | 0.0552R | 0R |
| **BTC/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **LAB/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **SOL/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0.024R |
| **AMZN/USDT** | 4 | 0 | 0% | 0R | 0R | 0R | 0R |
| **META/USDT** | 4 | 0 | 0% | 0R | 0R | 0R | -0.32R |
| **GOOG/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | 0R |
| **ENSO/USDT** | 1 | 0 | 0% | 0R | 0.5485R | 0.5485R | 0.448R |
| **UAI/USDT** | 1 | 0 | 0% | 0R | 0.3641R | 0.3641R | 1.1451R |
| **GBPUSD=X/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 57 | 0 | 0% | 0R | 1.7726R |
| **5m** | 4 | 0 | 0% | 0R | 0R |
| **4h** | 4 | 0 | 0% | 0R | 0R |
| **1h** | 4 | 0 | 0% | 0R | 0R |
| **1d** | 4 | 0 | 0% | 0R | 0.2759R |

