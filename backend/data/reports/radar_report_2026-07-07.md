# Relatório de Desempenho do Radar — 2026-07-07

*Gerado em: 07/07/2026, 12:12:37*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0R | NEUTRO |
| **Ultimas 4h** | 30 | 30 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 7.9125R | NEUTRO |
| **Ultimas 24h** | 35 | 35 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 13.2152R | NEUTRO |
| **Hoje** | 35 | 35 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 13.2152R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 35 |
| **Sinais Pendentes** | 35 |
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
| **MFE Potencial Total (R)** | 13.2152R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.3776R |
| **Média MAE (R)** | 0.1592R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 1 |
| **Bloqueios Corretos (-1R)** | 2 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Analise manual** | 10 | 0 | 0% | 0R | 0.9696R |
| **Descoberta rapida** | 2 | 0 | 0% | 0R | 4.9044R |
| **Spot publico** | 1 | 0 | 0% | 0R | 0.4949R |
| **Scheduler operacional** | 22 | 0 | 0% | 0R | 6.8463R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 18 | 0 | 0% | 0R | 12.2256R | 1 | 2 |
| **Sem faixa definida** | 17 | 0 | 0% | 0R | 0.9896R | 0 | 0 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 8 | 0 | 0% | 0R | 8.2908R | 0 | 1 |
| **Continuacao de tendencia** | 20 | 0 | 0% | 0R | 4.9244R | 1 | 1 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 2 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 4 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Tese formada** | 25 | 0 | 0% | 0R | 12.2456R | 1 | 2 |
| **Sem etapa definida** | 10 | 0 | 0% | 0R | 0.9696R | 0 | 0 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 35 | 0 | 0% | 0R | 13.2152R | 1 | 2 |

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
| **VANRY/USDT** | 6 | 0 | 0% | 0R | 0.7501R | 0.125R | 0R |
| **AAVE/USDT** | 5 | 0 | 0% | 0R | 0.7144R | 0.1429R | 0.0196R |
| **META/USDT** | 4 | 0 | 0% | 0R | 1.3222R | 0.3306R | 0.3552R |
| **NVDA/USDT** | 4 | 0 | 0% | 0R | 0R | 0R | 0R |
| **EURJPY=X/USDT** | 3 | 0 | 0% | 0R | 0.02R | 0.0067R | 0R |
| **BBAS3.SA/USDT** | 3 | 0 | 0% | 0R | 0R | 0R | 0R |
| **MON/USDT** | 2 | 0 | 0% | 0R | 1.5436R | 0.7718R | 1.0291R |
| **AMZN/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | 0R |
| **TSLA/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | 0R |
| **INTC/USDT** | 1 | 0 | 0% | 0R | 2.7897R | 2.7897R | 0.5619R |
| **FET/USDT** | 1 | 0 | 0% | 0R | 1.1708R | 1.1708R | 0.3309R |
| **ENJ/USDT** | 1 | 0 | 0% | 0R | 0.8555R | 0.8555R | 1.0506R |
| **MU/USDT** | 1 | 0 | 0% | 0R | 4.0489R | 4.0489R | 0.0534R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 24 | 0 | 0% | 0R | 9.2577R |
| **1h** | 5 | 0 | 0% | 0R | 3.2431R |
| **5m** | 2 | 0 | 0% | 0R | 0R |
| **1d** | 2 | 0 | 0% | 0R | 0R |
| **4h** | 2 | 0 | 0% | 0R | 0.7144R |

