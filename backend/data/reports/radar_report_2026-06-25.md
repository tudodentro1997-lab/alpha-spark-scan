# Relatório de Desempenho do Radar — 2026-06-25

*Gerado em: 25/06/2026, 17:35:43*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 39 | 39 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.85R | NEUTRO |
| **Ultimas 4h** | 213 | 213 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 64.89R | NEUTRO |
| **Ultimas 24h** | 357 | 332 | 25 | 1 | 18 | 0 | 22 | 28% | -2.9743R | 168.3044R | PREJUIZO |
| **Hoje** | 357 | 332 | 25 | 1 | 18 | 0 | 22 | 28% | -2.9743R | 168.3044R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 357 |
| **Sinais Pendentes** | 332 |
| **Sinais Fechados** | 25 |
| **Vitórias (Wins)** | 7 |
| **Derrotas (Losses)** | 18 |
| **Vitórias Parciais (TPx + SL)** | 4 |
| **TP1 + SL** | 1 |
| **Acertos com TP1** | 1 |
| **Acertos com TP2** | 6 |
| **Acertos com TP3** | 3 |
| **Loss final** | 18 |
| **Tocaram Stop (inclui parcial TP + SL)** | 22 |
| **Win Rate** | 28% |
| **Total PnL Realizado (R)** | -2.9743R |
| **MFE Potencial Total (R)** | 168.3044R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.4714R |
| **Média MAE (R)** | 0.0551R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 45 |
| **Bloqueios Corretos (-1R)** | 23 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 315 | 24 | 29.17% | -1.9743R | 146.4665R |
| **Analise manual** | 25 | 0 | 0% | 0R | 0.61R |
| **Descoberta rapida** | 1 | 1 | 0% | -1R | 0R |
| **Spot publico** | 5 | 0 | 0% | 0R | 6.6879R |
| **Scheduler operacional** | 11 | 0 | 0% | 0R | 14.54R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 30 | 3 | 0% | -3R | 42.7558R | 12 | 4 |
| **Score 75 a 85** | 4 | 0 | 0% | 0R | 0.53R | 0 | 0 |
| **Sem faixa definida** | 323 | 22 | 31.82% | 0.0257R | 125.0186R | 33 | 19 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 330 | 25 | 28% | -2.9743R | 162.7281R | 42 | 23 |
| **Continuacao de tendencia** | 4 | 0 | 0% | 0R | 4.0063R | 2 | 0 |
| **Reversao** | 3 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 11 | 0 | 0% | 0R | 1.57R | 1 | 0 |
| **Lateralizacao** | 9 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 163 | 7 | 14.29% | -5.7452R | 37.284R | 9 | 8 |
| **Tese formada** | 29 | 2 | 0% | -2R | 42.6258R | 12 | 2 |
| **Bloqueado** | 28 | 10 | 40% | 6.6354R | 46.2639R | 10 | 6 |
| **Sem etapa definida** | 137 | 6 | 33.33% | -1.8645R | 42.1307R | 14 | 7 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 333 | 24 | 29.17% | -1.9743R | 155.2959R | 40 | 21 |
| **Rompimento** | 3 | 0 | 0% | 0R | 5.3402R | 1 | 0 |
| **Reversao** | 6 | 0 | 0% | 0R | 1.51R | 1 | 0 |
| **Compressao** | 15 | 1 | 0% | -1R | 6.1583R | 3 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 36 | 1 | 6 | 14.3% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 21 min` | 1 | 0 | 1 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 272 | 15 | 32 | 31.9% |
| `TRADE_QUALITY_POOR` | 276 | 16 | 23 | 41.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 13 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 12 min` | 2 | 1 | 0 | 100.0% |
| `HTF_DATA_INSUFFICIENT` | 24 | 4 | 6 | 40.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 7 | 0 | 1 | 0.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 39 | 3 | 3 | 50.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 11 min` | 2 | 0 | 2 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 10 min` | 3 | 0 | 2 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 9 min` | 2 | 0 | 1 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 15 | 2 | 3 | 40.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 134 | 2 | 3 | 40.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 8 min` | 3 | 1 | 1 | 50.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 7 min` | 2 | 2 | 0 | 100.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 6 min` | 4 | 0 | 3 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 3 | 0 | 1 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 3 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 4 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 4 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 12 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 4 | 0 | 0 | 0.0% |
| `DIRECTIONAL_SCORE_TOO_LOW` | 2 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 4 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **FIO/USDT** | 14 | 0 | 0% | 0R | 2.73R | 0.195R | 0R |
| **BTC/USDT** | 12 | 0 | 0% | 0R | 0R | 0R | 0R |
| **BEL/USDT** | 10 | 2 | 0% | -2R | 2.2731R | 0.2273R | 0.0766R |
| **LUMIA/USDT** | 10 | 0 | 0% | 0R | 7.5456R | 0.7546R | 0.0976R |
| **PETR4/USDT** | 10 | 0 | 0% | 0R | 0.19R | 0.019R | -0.008R |
| **PUMP/USDT** | 8 | 0 | 0% | 0R | 16.9158R | 2.1145R | -0.1515R |
| **RE/USDT** | 7 | 3 | 33.33% | 1.7404R | 7.3002R | 1.0429R | 0.7912R |
| **PHA/USDT** | 7 | 0 | 0% | 0R | 3.8392R | 0.5485R | 0.0204R |
| **HEI/USDT** | 7 | 0 | 0% | 0R | 10.3191R | 1.4742R | -0.2196R |
| **AWE/USDT** | 7 | 0 | 0% | 0R | 5.262R | 0.7517R | -0.059R |
| **SPK/USDT** | 7 | 0 | 0% | 0R | 1.1496R | 0.1642R | 0.0377R |
| **POPCAT/USDT** | 6 | 1 | 100% | 0.2548R | 1.5353R | 0.2559R | 0.0575R |
| **AAVE/USDT** | 6 | 2 | 0% | -2R | 1.95R | 0.325R | 0.3386R |
| **MSTR/USDT** | 5 | 1 | 100% | 6R | 9.3668R | 1.8734R | -0.886R |
| **G/USDT** | 5 | 1 | 100% | 0.5464R | 5.2168R | 1.0434R | -0.0483R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 223 | 22 | 22.73% | -2.5338R | 142.5776R |
| **1h** | 114 | 2 | 100% | 0.5595R | 19.0168R |
| **5m** | 10 | 1 | 0% | -1R | 6.52R |
| **4h** | 5 | 0 | 0% | 0R | 0.19R |
| **1d** | 5 | 0 | 0% | 0R | 0R |

