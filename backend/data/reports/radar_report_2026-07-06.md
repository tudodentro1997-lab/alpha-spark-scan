# Relatório de Desempenho do Radar — 2026-07-06

*Gerado em: 06/07/2026, 14:04:28*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0R | NEUTRO |
| **Ultimas 4h** | 52 | 52 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 5.6587R | NEUTRO |
| **Ultimas 24h** | 65 | 65 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 9.4381R | NEUTRO |
| **Hoje** | 65 | 65 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 9.4381R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 65 |
| **Sinais Pendentes** | 65 |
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
| **MFE Potencial Total (R)** | 9.4381R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.1452R |
| **Média MAE (R)** | 0.1882R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 1 |
| **Bloqueios Corretos (-1R)** | 3 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Analise manual** | 10 | 0 | 0% | 0R | 0.8232R |
| **Spot publico** | 4 | 0 | 0% | 0R | 4.2296R |
| **Scheduler operacional** | 51 | 0 | 0% | 0R | 4.3853R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 26 | 0 | 0% | 0R | 8.3949R | 1 | 3 |
| **Sem faixa definida** | 39 | 0 | 0% | 0R | 1.0432R | 0 | 0 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 9 | 0 | 0% | 0R | 5.7599R | 1 | 3 |
| **Continuacao de tendencia** | 48 | 0 | 0% | 0R | 3.6782R | 0 | 0 |
| **Lateralizacao** | 8 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Tese formada** | 55 | 0 | 0% | 0R | 8.6149R | 1 | 3 |
| **Sem etapa definida** | 10 | 0 | 0% | 0R | 0.8232R | 0 | 0 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 65 | 0 | 0% | 0R | 9.4381R | 1 | 3 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `RANGING_STRUCTURE` | 2 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 5 | 0 | 0 | 0.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 1 | 0 | 0 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |
| `TRADE_QUALITY_POOR` | 1 | 0 | 0 | 0.0% |
| `DIRECTIONAL_SCORE_TOO_LOW` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **EURJPY=X/USDT** | 14 | 0 | 0% | 0R | 0.02R | 0.0014R | -0.0186R |
| **TSLA/USDT** | 11 | 0 | 0% | 0R | 0.36R | 0.0327R | -0.0082R |
| **NVDA/USDT** | 9 | 0 | 0% | 0R | 0.2R | 0.0222R | -0.03R |
| **AMZN/USDT** | 8 | 0 | 0% | 0R | 0.09R | 0.0113R | -0.0063R |
| **LAB/USDT** | 6 | 0 | 0% | 0R | 0R | 0R | 0.5066R |
| **LINK/USDT** | 5 | 0 | 0% | 0R | 0.8232R | 0.1646R | 0.0162R |
| **GOOG/USDT** | 4 | 0 | 0% | 0R | 0.04R | 0.01R | 0R |
| **CATI/USDT** | 2 | 0 | 0% | 0R | 1.4666R | 0.7333R | 1.4506R |
| **币安人生/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 2.1005R |
| **FET/USDT** | 1 | 0 | 0% | 0R | 0.7413R | 0.7413R | 1.0108R |
| **FIL/USDT** | 1 | 0 | 0% | 0R | 2.2087R | 2.2087R | 1.4199R |
| **ZEC/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 2.2171R |
| **ORDI/USDT** | 1 | 0 | 0% | 0R | 1.2614R | 1.2614R | 0R |
| **PYTH/USDT** | 1 | 0 | 0% | 0R | 2.2269R | 2.2269R | 0.1299R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 51 | 0 | 0% | 0R | 2.9369R |
| **1h** | 8 | 0 | 0% | 0R | 5.678R |
| **5m** | 2 | 0 | 0% | 0R | 0R |
| **4h** | 2 | 0 | 0% | 0R | 0R |
| **1d** | 2 | 0 | 0% | 0R | 0.8232R |

