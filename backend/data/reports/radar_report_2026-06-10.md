# Relatório de Desempenho do Radar — 2026-06-10

*Gerado em: 10/06/2026, 20:49:43*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 21 | 21 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 3.87R | NEUTRO |
| **Ultimas 4h** | 179 | 179 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 74.53R | NEUTRO |
| **Ultimas 24h** | 310 | 274 | 36 | 2 | 26 | 0 | 31 | 27.78% | -1.8847R | 209.399R | PREJUIZO |
| **Hoje** | 310 | 274 | 36 | 2 | 26 | 0 | 31 | 27.78% | -1.8847R | 209.399R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 310 |
| **Sinais Pendentes** | 274 |
| **Sinais Fechados** | 36 |
| **Vitórias (Wins)** | 10 |
| **Derrotas (Losses)** | 26 |
| **Vitórias Parciais (TPx + SL)** | 5 |
| **TP1 + SL** | 2 |
| **Acertos com TP1** | 2 |
| **Acertos com TP2** | 8 |
| **Acertos com TP3** | 5 |
| **Loss final** | 26 |
| **Tocaram Stop (inclui parcial TP + SL)** | 31 |
| **Win Rate** | 27.78% |
| **Total PnL Realizado (R)** | -1.8847R |
| **MFE Potencial Total (R)** | 209.399R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.6755R |
| **Média MAE (R)** | 0.0811R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 60 |
| **Bloqueios Corretos (-1R)** | 23 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 295 | 34 | 26.47% | -3.5206R | 186.6966R |
| **Analise manual** | 5 | 0 | 0% | 0R | 0R |
| **Descoberta rapida** | 2 | 2 | 50% | 1.6359R | 4.5469R |
| **Spot publico** | 1 | 0 | 0% | 0R | 0.52R |
| **Scheduler operacional** | 7 | 0 | 0% | 0R | 17.6355R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 23 | 4 | 50% | 3.2718R | 39.8041R | 18 | 2 |
| **Score 75 a 85** | 5 | 0 | 0% | 0R | 10.5876R | 0 | 0 |
| **Sem faixa definida** | 282 | 32 | 25% | -5.1565R | 159.0073R | 42 | 21 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 291 | 34 | 29.41% | 0.1153R | 198.1884R | 58 | 22 |
| **Continuacao de tendencia** | 9 | 1 | 0% | -1R | 3.9362R | 1 | 0 |
| **Reversao** | 3 | 1 | 0% | -1R | 0.6118R | 0 | 1 |
| **Rompimento** | 3 | 0 | 0% | 0R | 6.6626R | 1 | 0 |
| **Compressao** | 4 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 124 | 7 | 57.14% | 8.6565R | 75.5124R | 22 | 4 |
| **Tese formada** | 27 | 4 | 50% | 3.2718R | 49.2617R | 17 | 2 |
| **Bloqueado** | 18 | 12 | 16.67% | -5.1216R | 11.7754R | 4 | 13 |
| **Sem etapa definida** | 141 | 13 | 15.38% | -8.6914R | 72.8495R | 17 | 4 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 266 | 33 | 30.3% | 1.1153R | 192.1658R | 55 | 20 |
| **Rompimento** | 5 | 1 | 0% | -1R | 0.7312R | 0 | 1 |
| **Reversao** | 2 | 1 | 0% | -1R | 0R | 1 | 1 |
| **Compressao** | 37 | 1 | 0% | -1R | 16.502R | 4 | 1 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 74 | 2 | 8 | 20.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 230 | 13 | 29 | 31.0% |
| `TRADE_QUALITY_POOR` | 229 | 12 | 26 | 31.6% |
| `STRUCTURAL_STOP_TOO_WIDE` | 74 | 3 | 0 | 100.0% |
| `HTF_DATA_INSUFFICIENT` | 30 | 13 | 11 | 54.2% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 37 | 1 | 4 | 20.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 25 | 1 | 5 | 16.7% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 4 | 1 | 0 | 100.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 12 | 1 | 5 | 16.7% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 3 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 4 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 3 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **ICNT/USDT** | 12 | 1 | 0% | -1R | 6.2624R | 0.5219R | 0.0577R |
| **SAHARA/USDT** | 11 | 0 | 0% | 0R | 5.9588R | 0.5417R | -0.2358R |
| **HMSTR/USDT** | 11 | 2 | 100% | 5.2718R | 11.0282R | 1.0026R | -0.2675R |
| **BEAT/USDT** | 10 | 2 | 100% | 7.9267R | 21.8859R | 2.1886R | -0.0226R |
| **CTR/USDT** | 10 | 5 | 0% | -5R | 13.8017R | 1.3802R | 0.4828R |
| **AIO/USDT** | 9 | 2 | 50% | -0.6855R | 8.4235R | 0.9359R | -0.1453R |
| **LAB/USDT** | 9 | 0 | 0% | 0R | 0.8776R | 0.0975R | 0.1525R |
| **STG/USDT** | 9 | 2 | 0% | -2R | 9.1134R | 1.0126R | 0.3627R |
| **SLX/USDT** | 8 | 2 | 100% | 4.8784R | 6.3426R | 0.7928R | 0.2524R |
| **CHIP/USDT** | 8 | 0 | 0% | 0R | 6.7876R | 0.8485R | -0.0242R |
| **FIGHT/USDT** | 8 | 0 | 0% | 0R | 3.34R | 0.4175R | -0.1013R |
| **APR/USDT** | 7 | 0 | 0% | 0R | 2.0759R | 0.2966R | 0.0809R |
| **USELESS/USDT** | 6 | 0 | 0% | 0R | 0.6752R | 0.1125R | -0.0124R |
| **B/USDT** | 6 | 0 | 0% | 0R | 0.8813R | 0.1469R | -0.0178R |
| **SPORTFUN/USDT** | 6 | 0 | 0% | 0R | 0.07R | 0.0117R | -0.0183R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 213 | 27 | 37.04% | 7.1153R | 133.3301R |
| **1h** | 83 | 6 | 0% | -6R | 66.4227R |
| **5m** | 12 | 3 | 0% | -3R | 9.6462R |
| **1d** | 1 | 0 | 0% | 0R | 0R |
| **4h** | 1 | 0 | 0% | 0R | 0R |

