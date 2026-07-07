# Relatório de Desempenho do Radar — 2026-07-06

*Gerado em: 06/07/2026, 20:56:25*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 4 | 4 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0.0921R | NEUTRO |
| **Ultimas 4h** | 15 | 15 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 4.8837R | NEUTRO |
| **Ultimas 24h** | 60 | 60 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 9.2081R | NEUTRO |
| **Hoje** | 60 | 60 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 9.2081R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 60 |
| **Sinais Pendentes** | 60 |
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
| **MFE Potencial Total (R)** | 9.2081R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.1535R |
| **Média MAE (R)** | 0.0962R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 3 |
| **Bloqueios Corretos (-1R)** | 2 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Analise manual** | 20 | 0 | 0% | 0R | 0.096R |
| **Descoberta rapida** | 3 | 0 | 0% | 0R | 4.4416R |
| **Scheduler operacional** | 37 | 0 | 0% | 0R | 4.6705R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 17 | 0 | 0% | 0R | 8.1921R | 3 | 1 |
| **Sem faixa definida** | 43 | 0 | 0% | 0R | 1.016R | 0 | 1 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 9 | 0 | 0% | 0R | 4.5376R | 2 | 2 |
| **Continuacao de tendencia** | 38 | 0 | 0% | 0R | 4.6705R | 1 | 0 |
| **Reversao** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 9 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 3 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Tese formada** | 40 | 0 | 0% | 0R | 9.1121R | 3 | 1 |
| **Sem etapa definida** | 20 | 0 | 0% | 0R | 0.096R | 0 | 1 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 60 | 0 | 0% | 0R | 9.2081R | 3 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `PRE_EXPLOSION_WAIT_TRIGGER` | 13 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 2 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 6 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 3 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 3 | 0 | 0 | 0.0% |
| `TRADE_QUALITY_POOR` | 4 | 1 | 0 | 100.0% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 1 | 0 | 0 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 2 | 1 | 0 | 100.0% |
| `DIRECTIONAL_SCORE_TOO_LOW` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **EURJPY=X/USDT** | 15 | 0 | 0% | 0R | 0.46R | 0.0307R | -0.0227R |
| **NVDA/USDT** | 7 | 0 | 0% | 0R | 0.46R | 0.0657R | -0.0371R |
| **AMZN/USDT** | 6 | 0 | 0% | 0R | 0.08R | 0.0133R | -0.0083R |
| **TSLA/USDT** | 5 | 0 | 0% | 0R | 0.79R | 0.158R | -0.016R |
| **XAU/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **BTC/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **LAB/USDT** | 5 | 0 | 0% | 0R | 0.096R | 0.0192R | 0.3075R |
| **SHIB/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **1000000BOB/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 1.2674R |
| **BLUAI/USDT** | 1 | 0 | 0% | 0R | 2.7884R | 2.7884R | 1.2044R |
| **USELESS/USDT** | 1 | 0 | 0% | 0R | 2.8413R | 2.8413R | 1.6526R |
| **EVAA/USDT** | 1 | 0 | 0% | 0R | 0.2495R | 0.2495R | 0.4881R |
| **IOTX/USDT** | 1 | 0 | 0% | 0R | 1.3508R | 1.3508R | 0R |
| **ME/USDT** | 1 | 0 | 0% | 0R | 0.0921R | 0.0921R | 0.3543R |
| **GBPUSD=X/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 44 | 0 | 0% | 0R | 9.1121R |
| **5m** | 4 | 0 | 0% | 0R | 0.096R |
| **1h** | 4 | 0 | 0% | 0R | 0R |
| **4h** | 4 | 0 | 0% | 0R | 0R |
| **1d** | 4 | 0 | 0% | 0R | 0R |

