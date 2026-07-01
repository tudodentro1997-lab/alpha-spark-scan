# Relatório de Desempenho do Radar — 2026-07-01

*Gerado em: 01/07/2026, 18:31:55*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 26 | 26 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0.06R | NEUTRO |
| **Ultimas 4h** | 142 | 142 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 9.08R | NEUTRO |
| **Ultimas 24h** | 316 | 297 | 19 | 1 | 12 | 0 | 13 | 36.84% | 0.3798R | 73.3397R | LUCRO |
| **Hoje** | 316 | 297 | 19 | 1 | 12 | 0 | 13 | 36.84% | 0.3798R | 73.3397R | LUCRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 316 |
| **Sinais Pendentes** | 297 |
| **Sinais Fechados** | 19 |
| **Vitórias (Wins)** | 7 |
| **Derrotas (Losses)** | 12 |
| **Vitórias Parciais (TPx + SL)** | 1 |
| **TP1 + SL** | 1 |
| **Acertos com TP1** | 1 |
| **Acertos com TP2** | 6 |
| **Acertos com TP3** | 6 |
| **Loss final** | 12 |
| **Tocaram Stop (inclui parcial TP + SL)** | 13 |
| **Win Rate** | 36.84% |
| **Total PnL Realizado (R)** | 0.3798R |
| **MFE Potencial Total (R)** | 73.3397R |
| **Veredito** | LUCRO |
| **Média MFE (R)** | 0.2321R |
| **Média MAE (R)** | 0.075R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 15 |
| **Bloqueios Corretos (-1R)** | 7 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 180 | 16 | 43.75% | 3.3798R | 66.5077R |
| **Analise manual** | 50 | 1 | 0% | -1R | 0R |
| **Descoberta rapida** | 1 | 0 | 0% | 0R | 0.7929R |
| **Spot publico** | 5 | 2 | 0% | -2R | 3.1791R |
| **Scheduler operacional** | 80 | 0 | 0% | 0R | 2.86R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 59 | 2 | 0% | -2R | 7.762R | 2 | 1 |
| **Sem faixa definida** | 257 | 17 | 41.18% | 2.3798R | 65.5777R | 13 | 6 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 181 | 16 | 43.75% | 3.3798R | 62.1433R | 12 | 6 |
| **Continuacao de tendencia** | 88 | 2 | 0% | -2R | 10.5764R | 2 | 1 |
| **Reversao** | 10 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 2 | 1 | 0% | -1R | 0.62R | 1 | 0 |
| **Compressao** | 20 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 15 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 87 | 3 | 66.67% | 0.7124R | 18.2405R | 4 | 2 |
| **Tese formada** | 88 | 2 | 0% | -2R | 7.672R | 1 | 1 |
| **Bloqueado** | 26 | 5 | 40% | 4.3742R | 24.3636R | 5 | 3 |
| **Sem etapa definida** | 115 | 9 | 33.33% | -2.7068R | 23.0636R | 5 | 1 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 285 | 15 | 26.67% | -2.7392R | 63.9354R | 12 | 7 |
| **Rompimento** | 7 | 4 | 75% | 3.119R | 4.8829R | 3 | 0 |
| **Reversao** | 7 | 0 | 0% | 0R | 1.1R | 0 | 0 |
| **Compressao** | 17 | 0 | 0% | 0R | 3.4214R | 0 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 78 | 1 | 3 | 25.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 152 | 6 | 9 | 40.0% |
| `TRADE_QUALITY_POOR` | 155 | 5 | 9 | 35.7% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 25 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 14 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 7 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 14 | 1 | 2 | 33.3% |
| `STRUCTURAL_STOP_TOO_WIDE` | 32 | 1 | 0 | 100.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 5 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (em 15 min; libera em 30 min)` | 1 | 0 | 1 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 21 | 3 | 3 | 50.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (em 14 min; libera em 29 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (em 13 min; libera em 28 min)` | 1 | 1 | 0 | 100.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (em 12 min; libera em 27 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (em 11 min; libera em 26 min)` | 2 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (em 10 min; libera em 25 min)` | 1 | 0 | 0 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 17 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (em 9 min; libera em 24 min)` | 2 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (em 8 min; libera em 23 min)` | 1 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (em 3 min; libera em 18 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (em 1 min; libera em 16 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (ha 1 min; libera em 14 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (ha 4 min; libera em 11 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (ha 5 min; libera em 10 min)` | 3 | 1 | 1 | 50.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (ha 6 min; libera em 9 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "ISM Manufacturing PMI" - janela ativa de 15 min antes ate 15 min depois (ha 15 min; libera em 0 min)` | 2 | 0 | 1 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 8 | 2 | 0 | 100.0% |
| `EQH_STOPHUNT_RISK` | 2 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 8 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 5 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 4 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 36 | 0 | 0% | 0R | 0R | 0R | 0.0417R |
| **EURJPY=X/USDT** | 17 | 0 | 0% | 0R | 0.25R | 0.0147R | -0.0629R |
| **NVDA/USDT** | 15 | 0 | 0% | 0R | 1.47R | 0.098R | -0.1547R |
| **META/USDT** | 14 | 0 | 0% | 0R | 0.17R | 0.0121R | -0.1207R |
| **AAPL/USDT** | 14 | 0 | 0% | 0R | 0.35R | 0.025R | -0.02R |
| **GOOG/USDT** | 11 | 0 | 0% | 0R | 0.01R | 0.0009R | -0.0109R |
| **BBDC4.SA/USDT** | 10 | 0 | 0% | 0R | 0.99R | 0.099R | -0.006R |
| **LAB/USDT** | 7 | 0 | 0% | 0R | 0.2923R | 0.0418R | 0.0046R |
| **MET/USDT** | 5 | 0 | 0% | 0R | 1.2916R | 0.2583R | 0.1379R |
| **XAU/USDT** | 5 | 1 | 0% | -1R | 0R | 0R | 0.4008R |
| **HIMS/USDT** | 5 | 0 | 0% | 0R | 6.8969R | 1.3794R | 0.3684R |
| **S/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **ZBT/USDT** | 4 | 0 | 0% | 0R | 0.4314R | 0.1079R | -0.0834R |
| **RIF/USDT** | 4 | 0 | 0% | 0R | 2.4383R | 0.6096R | 0.0314R |
| **PLTR/USDT** | 4 | 0 | 0% | 0R | 3.5196R | 0.8799R | 0.1857R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 210 | 11 | 45.45% | 4.6674R | 57.1881R |
| **1h** | 74 | 7 | 28.57% | -3.2876R | 14.0016R |
| **5m** | 12 | 0 | 0% | 0R | 2.15R |
| **4h** | 10 | 0 | 0% | 0R | 0R |
| **1d** | 10 | 1 | 0% | -1R | 0R |

