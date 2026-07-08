# Relatório de Desempenho do Radar — 2026-07-07

*Gerado em: 07/07/2026, 20:47:08*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0R | NEUTRO |
| **Ultimas 4h** | 53 | 53 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0.9805R | NEUTRO |
| **Ultimas 24h** | 89 | 89 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 3.4913R | NEUTRO |
| **Hoje** | 89 | 89 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 3.4913R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 89 |
| **Sinais Pendentes** | 89 |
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
| **MFE Potencial Total (R)** | 3.4913R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.0392R |
| **Média MAE (R)** | 0.1293R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 0 |
| **Bloqueios Corretos (-1R)** | 5 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Analise manual** | 15 | 0 | 0% | 0R | 0.5537R |
| **Descoberta rapida** | 2 | 0 | 0% | 0R | 0.7175R |
| **Scheduler operacional** | 72 | 0 | 0% | 0R | 2.2201R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 31 | 0 | 0% | 0R | 1.8876R | 0 | 3 |
| **Score 75 a 85** | 2 | 0 | 0% | 0R | 0R | 0 | 2 |
| **Sem faixa definida** | 56 | 0 | 0% | 0R | 1.6037R | 0 | 0 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 11 | 0 | 0% | 0R | 1.2208R | 0 | 5 |
| **Continuacao de tendencia** | 68 | 0 | 0% | 0R | 2.2705R | 0 | 0 |
| **Reversao** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 5 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 4 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Tese formada** | 74 | 0 | 0% | 0R | 2.9376R | 0 | 5 |
| **Bloqueado** | 1 | 0 | 0% | 0R | 0.4114R | 0 | 0 |
| **Sem etapa definida** | 14 | 0 | 0% | 0R | 0.1423R | 0 | 0 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 89 | 0 | 0% | 0R | 3.4913R | 0 | 5 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `AGAINST_ASSET_4H_TREND` | 3 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 5 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 2 | 0 | 0 | 0.0% |
| `TRADE_QUALITY_POOR` | 2 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 2 | 0 | 0 | 0.0% |
| `BTC Risk-On: Estrutura BTC 4H=bullish | 1H=bullish. Shorts em Altcoins bloqueados — não vende contra a maré do BTC.` | 1 | 0 | 0 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 3 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **NVDA/USDT** | 14 | 0 | 0% | 0R | 0.37R | 0.0264R | -0.0136R |
| **META/USDT** | 14 | 0 | 0% | 0R | 0.41R | 0.0293R | -0.1057R |
| **ABEV3.SA/USDT** | 14 | 0 | 0% | 0R | 0.45R | 0.0321R | -0.0064R |
| **EURJPY=X/USDT** | 13 | 0 | 0% | 0R | 0.23R | 0.0177R | -0.0592R |
| **AMZN/USDT** | 12 | 0 | 0% | 0R | 0.21R | 0.0175R | 0R |
| **BTC/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **ETH/USDT** | 5 | 0 | 0% | 0R | 0.4114R | 0.0823R | 0.0131R |
| **SOL/USDT** | 5 | 0 | 0% | 0R | 0.1423R | 0.0285R | 0.3874R |
| **MU/USDT** | 2 | 0 | 0% | 0R | 0.117R | 0.0585R | 2.56R |
| **PLTR/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | 1.8342R |
| **HUMA/USDT** | 1 | 0 | 0% | 0R | 0.5501R | 0.5501R | 1.2153R |
| **UAI/USDT** | 1 | 0 | 0% | 0R | 0.6005R | 0.6005R | 0.8138R |
| **SAFE/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 1.2195R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 73 | 0 | 0% | 0R | 2.8206R |
| **5m** | 3 | 0 | 0% | 0R | 0.03R |
| **1h** | 7 | 0 | 0% | 0R | 0.117R |
| **4h** | 3 | 0 | 0% | 0R | 0.1123R |
| **1d** | 3 | 0 | 0% | 0R | 0.4114R |

