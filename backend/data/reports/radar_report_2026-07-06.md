# Relatório de Desempenho do Radar — 2026-07-06

*Gerado em: 06/07/2026, 16:35:56*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 24 | 24 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 1.3577R | NEUTRO |
| **Ultimas 4h** | 50 | 50 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.4177R | NEUTRO |
| **Ultimas 24h** | 90 | 90 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 12.9864R | NEUTRO |
| **Hoje** | 90 | 90 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 12.9864R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 90 |
| **Sinais Pendentes** | 90 |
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
| **MFE Potencial Total (R)** | 12.9864R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.1443R |
| **Média MAE (R)** | 0.0763R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 2 |
| **Bloqueios Corretos (-1R)** | 2 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Analise manual** | 25 | 0 | 0% | 0R | 0.8232R |
| **Spot publico** | 3 | 0 | 0% | 0R | 3.4883R |
| **Scheduler operacional** | 62 | 0 | 0% | 0R | 8.6749R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 34 | 0 | 0% | 0R | 10.1332R | 2 | 1 |
| **Sem faixa definida** | 56 | 0 | 0% | 0R | 2.8532R | 0 | 1 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 10 | 0 | 0% | 0R | 2.7318R | 1 | 2 |
| **Continuacao de tendencia** | 61 | 0 | 0% | 0R | 10.2546R | 1 | 0 |
| **Reversao** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 7 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 11 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Tese formada** | 65 | 0 | 0% | 0R | 12.1632R | 2 | 1 |
| **Sem etapa definida** | 25 | 0 | 0% | 0R | 0.8232R | 0 | 1 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 90 | 0 | 0% | 0R | 12.9864R | 2 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `RANGING_STRUCTURE` | 3 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 10 | 0 | 0 | 0.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 2 | 1 | 0 | 100.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 3 | 1 | 0 | 100.0% |
| `TRADE_QUALITY_POOR` | 5 | 1 | 0 | 100.0% |
| `DIRECTIONAL_SCORE_TOO_LOW` | 2 | 0 | 0 | 0.0% |
| `PRE_EXPLOSION_WAIT_TRIGGER` | 6 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 3 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **EURJPY=X/USDT** | 15 | 0 | 0% | 0R | 1.1R | 0.0733R | -0.0273R |
| **NVDA/USDT** | 15 | 0 | 0% | 0R | 0.93R | 0.062R | -0.0447R |
| **AMZN/USDT** | 14 | 0 | 0% | 0R | 1.19R | 0.085R | -0.0107R |
| **TSLA/USDT** | 11 | 0 | 0% | 0R | 2.59R | 0.2355R | -0.0164R |
| **LAB/USDT** | 10 | 0 | 0% | 0R | 0R | 0R | 0.311R |
| **LINK/USDT** | 5 | 0 | 0% | 0R | 0.8232R | 0.1646R | 0.0162R |
| **XAU/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **BTC/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **GOOG/USDT** | 4 | 0 | 0% | 0R | 0.96R | 0.24R | 0R |
| **CATI/USDT** | 1 | 0 | 0% | 0R | 0.6472R | 0.6472R | 1.4321R |
| **ZEC/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 2.2171R |
| **ORDI/USDT** | 1 | 0 | 0% | 0R | 1.2614R | 1.2614R | 0R |
| **PYTH/USDT** | 1 | 0 | 0% | 0R | 2.2269R | 2.2269R | 0.4639R |
| **1000000BOB/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0.9692R |
| **BLUAI/USDT** | 1 | 0 | 0% | 0R | 1.2577R | 1.2577R | 0R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **1h** | 7 | 0 | 0% | 0R | 1.9086R |
| **15m** | 68 | 0 | 0% | 0R | 10.2546R |
| **5m** | 5 | 0 | 0% | 0R | 0R |
| **4h** | 5 | 0 | 0% | 0R | 0R |
| **1d** | 5 | 0 | 0% | 0R | 0.8232R |

