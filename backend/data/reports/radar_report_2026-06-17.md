# Relatório de Desempenho do Radar — 2026-06-17

*Gerado em: 17/06/2026, 20:51:31*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 43 | 43 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 6.04R | NEUTRO |
| **Ultimas 4h** | 179 | 173 | 6 | 0 | 6 | 0 | 6 | 0% | -6R | 35.4679R | PREJUIZO |
| **Ultimas 24h** | 272 | 237 | 35 | 1 | 32 | 0 | 33 | 8.57% | -26.3385R | 81.1009R | PREJUIZO |
| **Hoje** | 272 | 237 | 35 | 1 | 32 | 0 | 33 | 8.57% | -26.3385R | 81.1009R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 272 |
| **Sinais Pendentes** | 237 |
| **Sinais Fechados** | 35 |
| **Vitórias (Wins)** | 3 |
| **Derrotas (Losses)** | 32 |
| **Vitórias Parciais (TPx + SL)** | 1 |
| **TP1 + SL** | 1 |
| **Acertos com TP1** | 1 |
| **Acertos com TP2** | 2 |
| **Acertos com TP3** | 2 |
| **Loss final** | 32 |
| **Tocaram Stop (inclui parcial TP + SL)** | 33 |
| **Win Rate** | 8.57% |
| **Total PnL Realizado (R)** | -26.3385R |
| **MFE Potencial Total (R)** | 81.1009R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.2982R |
| **Média MAE (R)** | 0.076R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 24 |
| **Bloqueios Corretos (-1R)** | 30 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 251 | 34 | 8.82% | -25.3385R | 79.4163R |
| **Analise manual** | 18 | 0 | 0% | 0R | 0.5486R |
| **Descoberta rapida** | 1 | 0 | 0% | 0R | 1.02R |
| **Spot publico** | 1 | 1 | 0% | -1R | 0R |
| **Scheduler operacional** | 1 | 0 | 0% | 0R | 0.116R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 10 | 5 | 0% | -5R | 4.1606R | 2 | 5 |
| **Sem faixa definida** | 262 | 30 | 10% | -21.3385R | 76.9403R | 22 | 25 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 241 | 32 | 9.38% | -23.3385R | 77.9744R | 24 | 27 |
| **Continuacao de tendencia** | 4 | 0 | 0% | 0R | 0.662R | 0 | 0 |
| **Reversao** | 7 | 2 | 0% | -2R | 0.04R | 0 | 2 |
| **Rompimento** | 5 | 1 | 0% | -1R | 2.4245R | 0 | 1 |
| **Compressao** | 5 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 10 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 112 | 7 | 0% | -7R | 24.1275R | 9 | 10 |
| **Tese formada** | 5 | 1 | 0% | -1R | 2.222R | 1 | 1 |
| **Bloqueado** | 49 | 17 | 5.88% | -14.5951R | 21.4385R | 8 | 13 |
| **Sem etapa definida** | 106 | 10 | 20% | -3.7434R | 33.3129R | 6 | 6 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 219 | 28 | 7.14% | -21.7434R | 67.0582R | 20 | 22 |
| **Rompimento** | 10 | 5 | 0% | -5R | 3.5121R | 1 | 5 |
| **Reversao** | 9 | 1 | 100% | 1.4049R | 2.887R | 1 | 0 |
| **Compressao** | 34 | 1 | 0% | -1R | 7.6436R | 2 | 3 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 199 | 15 | 16 | 48.4% |
| `TRADE_QUALITY_POOR` | 201 | 12 | 16 | 42.9% |
| `TARGET_ZONE_RR_TOO_LOW` | 104 | 1 | 3 | 25.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 10 | 5 | 1 | 83.3% |
| `HTF_DATA_INSUFFICIENT` | 18 | 0 | 4 | 0.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 46 | 5 | 5 | 50.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 12 | 1 | 2 | 33.3% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 34 | 3 | 2 | 60.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (em 14 min; libera em 29 min)` | 1 | 1 | 0 | 100.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (em 12 min; libera em 27 min)` | 1 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (em 10 min; libera em 25 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (ha 7 min; libera em 8 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (ha 8 min; libera em 7 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (ha 9 min; libera em 6 min)` | 3 | 2 | 0 | 100.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (ha 10 min; libera em 5 min)` | 4 | 2 | 0 | 100.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (ha 11 min; libera em 4 min)` | 3 | 1 | 1 | 50.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (ha 12 min; libera em 3 min)` | 2 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (ha 13 min; libera em 2 min)` | 2 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "Federal Funds Rate" - janela ativa de 15 min antes ate 15 min depois (ha 14 min; libera em 1 min)` | 3 | 1 | 1 | 50.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (em 14 min; libera em 29 min)` | 2 | 0 | 2 | 0.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (em 12 min; libera em 27 min)` | 1 | 1 | 0 | 100.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (em 7 min; libera em 22 min)` | 3 | 2 | 0 | 100.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (em 6 min; libera em 21 min)` | 1 | 1 | 0 | 100.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (em 5 min; libera em 20 min)` | 4 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (em 4 min; libera em 19 min)` | 1 | 1 | 0 | 100.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (em 3 min; libera em 18 min)` | 1 | 1 | 0 | 100.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 15 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (em 2 min; libera em 17 min)` | 4 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (em 1 min; libera em 16 min)` | 3 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (ha 1 min; libera em 14 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (ha 2 min; libera em 13 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "FOMC Press Conference" - janela ativa de 15 min antes ate 15 min depois (ha 3 min; libera em 12 min)` | 3 | 1 | 1 | 50.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 7 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "GDP q/q" - janela ativa de 15 min antes ate 15 min depois (em 14 min; libera em 29 min)` | 5 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "GDP q/q" - janela ativa de 15 min antes ate 15 min depois (em 13 min; libera em 28 min)` | 3 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "GDP q/q" - janela ativa de 15 min antes ate 15 min depois (em 12 min; libera em 27 min)` | 2 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "GDP q/q" - janela ativa de 15 min antes ate 15 min depois (ha 0 min; libera em 15 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "GDP q/q" - janela ativa de 15 min antes ate 15 min depois (ha 1 min; libera em 14 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "GDP q/q" - janela ativa de 15 min antes ate 15 min depois (ha 7 min; libera em 8 min)` | 2 | 1 | 0 | 100.0% |
| `Evento de alto impacto: "GDP q/q" - janela ativa de 15 min antes ate 15 min depois (ha 8 min; libera em 7 min)` | 3 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "GDP q/q" - janela ativa de 15 min antes ate 15 min depois (ha 9 min; libera em 6 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "GDP q/q" - janela ativa de 15 min antes ate 15 min depois (ha 11 min; libera em 4 min)` | 3 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "GDP q/q" - janela ativa de 15 min antes ate 15 min depois (ha 14 min; libera em 1 min)` | 1 | 0 | 0 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 3 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 3 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 14 | 0 | 0% | 0R | 0.1274R | 0.0091R | 0.0546R |
| **AGT/USDT** | 11 | 0 | 0% | 0R | 3.2012R | 0.291R | -0.0316R |
| **H/USDT** | 10 | 0 | 0% | 0R | 0.2R | 0.02R | -0.068R |
| **LAB/USDT** | 9 | 0 | 0% | 0R | 1.2526R | 0.1392R | 0.2245R |
| **AT/USDT** | 8 | 0 | 0% | 0R | 2.5889R | 0.3236R | -0.1304R |
| **BIO/USDT** | 6 | 1 | 0% | -1R | 1.7969R | 0.2995R | 0.3721R |
| **KGEN/USDT** | 6 | 1 | 0% | -1R | 1.5898R | 0.265R | 0.277R |
| **ESPORTS/USDT** | 6 | 1 | 0% | -1R | 6.5925R | 1.0988R | 0.4727R |
| **PORTAL/USDT** | 6 | 1 | 0% | -1R | 0.2713R | 0.0452R | 0.1428R |
| **XPL/USDT** | 5 | 4 | 0% | -4R | 2.9636R | 0.5927R | 0.8831R |
| **EVAA/USDT** | 5 | 0 | 0% | 0R | 1.2334R | 0.2467R | 0.1199R |
| **CHIP/USDT** | 5 | 2 | 0% | -2R | 2.055R | 0.411R | 0.4804R |
| **ZEREBRO/USDT** | 5 | 0 | 0% | 0R | 3.2358R | 0.6472R | -0.0545R |
| **GUA/USDT** | 5 | 0 | 0% | 0R | 0.4R | 0.08R | -0.284R |
| **ARC/USDT** | 5 | 0 | 0% | 0R | 0.14R | 0.028R | -0.04R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 139 | 14 | 7.14% | -8.9978R | 49.9039R |
| **1h** | 118 | 18 | 5.56% | -16.7456R | 25.5773R |
| **5m** | 9 | 3 | 33.33% | -0.5951R | 5.4923R |
| **4h** | 3 | 0 | 0% | 0R | 0.1274R |
| **1d** | 3 | 0 | 0% | 0R | 0R |

