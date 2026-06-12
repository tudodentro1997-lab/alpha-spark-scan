# Relatório de Desempenho do Radar — 2026-06-12

*Gerado em: 12/06/2026, 16:03:18*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 20 | 20 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0.38R | NEUTRO |
| **Ultimas 4h** | 82 | 82 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 42.17R | NEUTRO |
| **Ultimas 24h** | 259 | 193 | 66 | 3 | 52 | 0 | 60 | 21.21% | -6.7419R | 206.885R | PREJUIZO |
| **Hoje** | 259 | 193 | 66 | 3 | 52 | 0 | 60 | 21.21% | -6.7419R | 206.885R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 259 |
| **Sinais Pendentes** | 193 |
| **Sinais Fechados** | 66 |
| **Vitórias (Wins)** | 14 |
| **Derrotas (Losses)** | 52 |
| **Vitórias Parciais (TPx + SL)** | 8 |
| **TP1 + SL** | 3 |
| **Acertos com TP1** | 3 |
| **Acertos com TP2** | 11 |
| **Acertos com TP3** | 6 |
| **Loss final** | 52 |
| **Tocaram Stop (inclui parcial TP + SL)** | 60 |
| **Win Rate** | 21.21% |
| **Total PnL Realizado (R)** | -6.7419R |
| **MFE Potencial Total (R)** | 206.885R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.7988R |
| **Média MAE (R)** | 0.3532R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 56 |
| **Bloqueios Corretos (-1R)** | 38 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 242 | 56 | 19.64% | -17.1436R | 164.5641R |
| **Descoberta rapida** | 12 | 5 | 40% | 7.5692R | 31.6058R |
| **Scheduler operacional** | 5 | 5 | 20% | 2.8325R | 10.7151R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 51 | 21 | 14.29% | -0.2753R | 69.4003R | 13 | 13 |
| **Score 75 a 85** | 3 | 3 | 0% | -3R | 0R | 3 | 0 |
| **Sem faixa definida** | 205 | 42 | 26.19% | -3.4666R | 137.4847R | 40 | 25 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 246 | 58 | 24.14% | 1.2581R | 204.8918R | 52 | 33 |
| **Continuacao de tendencia** | 9 | 8 | 0% | -8R | 0.8532R | 3 | 5 |
| **Reversao** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 2 | 0 | 0% | 0R | 1.14R | 1 | 0 |
| **Compressao** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 100 | 21 | 28.57% | 5.6817R | 90.1782R | 24 | 15 |
| **Tese formada** | 41 | 21 | 14.29% | -0.2753R | 33.0628R | 8 | 10 |
| **Bloqueado** | 26 | 7 | 28.57% | -0.939R | 29.0008R | 10 | 6 |
| **Sem etapa definida** | 92 | 17 | 17.65% | -11.2093R | 54.6432R | 14 | 7 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 231 | 60 | 21.67% | -2.9272R | 197.4751R | 53 | 33 |
| **Reversao** | 2 | 0 | 0% | 0R | 0.47R | 0 | 0 |
| **Compressao** | 26 | 6 | 16.67% | -3.8147R | 8.9399R | 3 | 5 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 159 | 21 | 28 | 42.9% |
| `TRADE_QUALITY_POOR` | 165 | 18 | 25 | 41.9% |
| `HTF_DATA_INSUFFICIENT` | 25 | 4 | 13 | 23.5% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 6 | 0 | 1 | 0.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 59 | 1 | 4 | 20.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 55 | 2 | 7 | 22.2% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 25 | 5 | 3 | 62.5% |
| `BTC Risk-On: Estrutura BTC 4H=bullish | 1H=bullish. Shorts em Altcoins bloqueados — não vende contra a maré do BTC.` | 14 | 1 | 3 | 25.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 3 | 1 | 1 | 50.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 27 min` | 3 | 1 | 0 | 100.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 26 min` | 1 | 0 | 1 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 17 min` | 1 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 3 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |
| `EXECUTION_TF_DATA_INSUFFICIENT` | 1 | 0 | 0 | 0.0% |
| `INSUFFICIENT_CLOSED_CANDLES` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **ZBT/USDT** | 24 | 10 | 0% | -10R | 28.1002R | 1.1708R | 0.6915R |
| **AT/USDT** | 16 | 0 | 0% | 0R | 3.31R | 0.2069R | -0.6388R |
| **NAORIS/USDT** | 13 | 2 | 0% | -2R | 9.1963R | 0.7074R | 0.2728R |
| **AIN/USDT** | 8 | 0 | 0% | 0R | 14.3959R | 1.7995R | -0.4417R |
| **SKYAI/USDT** | 8 | 5 | 0% | -5R | 0.7526R | 0.0941R | 0.6978R |
| **FOLKS/USDT** | 8 | 2 | 0% | -2R | 4.246R | 0.5308R | 0.191R |
| **CLO/USDT** | 7 | 5 | 20% | -3.9454R | 0.73R | 0.1043R | 0.8876R |
| **FIGHT/USDT** | 6 | 0 | 0% | 0R | 2.3775R | 0.3962R | 0.0995R |
| **STG/USDT** | 5 | 5 | 100% | 26.5845R | 27.7971R | 5.5594R | 1.3587R |
| **SIREN/USDT** | 5 | 1 | 0% | -1R | 0.1946R | 0.0389R | 0.3832R |
| **SOL/USDT** | 5 | 5 | 20% | -3.8046R | 2.5232R | 0.5046R | 1.1187R |
| **FIDA/USDT** | 5 | 0 | 0% | 0R | 0.6499R | 0.13R | 0.7584R |
| **COAI/USDT** | 5 | 2 | 0% | -2R | 2.6273R | 0.5255R | 0.6908R |
| **BANANAS31/USDT** | 5 | 0 | 0% | 0R | 7.1452R | 1.429R | 0.0984R |
| **ARM/USDT** | 5 | 0 | 0% | 0R | 23.426R | 4.6852R | -0.098R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **5m** | 29 | 8 | 0% | -8R | 12.2211R |
| **1h** | 83 | 21 | 23.81% | -4.8179R | 42.6625R |
| **15m** | 147 | 37 | 24.32% | 6.076R | 152.0014R |

