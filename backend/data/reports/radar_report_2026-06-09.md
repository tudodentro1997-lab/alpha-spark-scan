# Relatório de Desempenho do Radar — 2026-06-09

*Gerado em: 09/06/2026, 19:08:11*

*Win Rate considera TP1 + SL como acerto parcial.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Tocaram Stop | Win Rate | PnL (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 47 | 47 | 0 | 0 | 0 | 0 | 0% | 0R | NEUTRO |
| **Ultimas 4h** | 140 | 140 | 0 | 0 | 0 | 0 | 0% | 0R | NEUTRO |
| **Ultimas 24h** | 266 | 239 | 27 | 3 | 21 | 24 | 22.22% | -5.3649R | PREJUIZO |
| **Hoje** | 266 | 239 | 27 | 3 | 21 | 24 | 22.22% | -5.3649R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 266 |
| **Sinais Pendentes** | 239 |
| **Sinais Fechados** | 27 |
| **Vitórias (Wins)** | 6 |
| **Derrotas (Losses)** | 21 |
| **Vitórias Parciais (TPx + SL)** | 3 |
| **TP1 + SL** | 3 |
| **Acertos com TP1** | 3 |
| **Acertos com TP2** | 3 |
| **Acertos com TP3** | 3 |
| **Loss final** | 21 |
| **Tocaram Stop (inclui parcial TP + SL)** | 24 |
| **Win Rate** | 22.22% |
| **Total PnL (R)** | -5.3649R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.57R |
| **Média MAE (R)** | 0.1209R |
| **Oportunidades Perdidas (+1R)** | 37 |
| **Bloqueios Corretos (-1R)** | 25 |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 39 | 6 | 50% | 3.5577R | 10 | 9 |
| **Sem faixa definida** | 227 | 21 | 14.29% | -8.9226R | 27 | 16 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 252 | 26 | 19.23% | -8.3649R | 36 | 23 |
| **Continuacao de tendencia** | 6 | 0 | 0% | 0R | 0 | 2 |
| **Reversao** | 2 | 0 | 0% | 0R | 0 | 0 |
| **Rompimento** | 2 | 1 | 100% | 3R | 1 | 0 |
| **Compressao** | 1 | 0 | 0% | 0R | 0 | 0 |
| **Lateralizacao** | 3 | 0 | 0% | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 77 | 5 | 40% | 3.0774R | 13 | 5 |
| **Tese formada** | 37 | 6 | 50% | 3.5577R | 9 | 9 |
| **Bloqueado** | 26 | 2 | 0% | -2R | 3 | 2 |
| **Sem etapa definida** | 126 | 14 | 7.14% | -10R | 12 | 9 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 222 | 23 | 21.74% | -5.3649R | 31 | 22 |
| **Rompimento** | 7 | 2 | 50% | 2R | 1 | 1 |
| **Reversao** | 11 | 0 | 0% | 0R | 2 | 0 |
| **Compressao** | 26 | 2 | 0% | -2R | 3 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 73 | 0 | 4 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 186 | 15 | 22 | 40.5% |
| `TRADE_QUALITY_POOR` | 182 | 11 | 16 | 40.7% |
| `STRUCTURAL_STOP_TOO_WIDE` | 41 | 3 | 1 | 75.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 12 | 2 | 1 | 66.7% |
| `BTC Risk-Off: Estrutura BTC 4H=bearish | 1H=bearish. Longs em Altcoins bloqueados.` | 10 | 2 | 3 | 40.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 26 | 2 | 3 | 40.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 11 | 0 | 2 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 5 | 0 | 2 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 6 | 1 | 1 | 50.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 4 | 0 | 2 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 1 | 0 | 1 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 10 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 28 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 27 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 24 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 21 min` | 1 | 0 | 1 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 15 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 13 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 12 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 11 min` | 2 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 9 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 8 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 7 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 5 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 1 min` | 2 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 0 min` | 2 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 2 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 3 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **SIREN/USDT** | 10 | 0 | 0% | 0R | 0.048R | -0.081R |
| **SLX/USDT** | 9 | 4 | 0% | -4R | 0.164R | 0.5004R |
| **CLO/USDT** | 8 | 0 | 0% | 0R | 0.172R | 0.1566R |
| **PLAY/USDT** | 7 | 0 | 0% | 0R | 0.4317R | 0.1904R |
| **LAB/USDT** | 7 | 0 | 0% | 0R | 0.4357R | 0.0077R |
| **MAGMA/USDT** | 6 | 0 | 0% | 0R | 2.8172R | 0.1791R |
| **ETH/USDT** | 6 | 3 | 100% | 6.5577R | 1.093R | 0.4698R |
| **CHZ/USDT** | 6 | 0 | 0% | 0R | 4.6052R | -0.035R |
| **BLUAI/USDT** | 6 | 0 | 0% | 0R | 0.0986R | 0.0196R |
| **AIGENSYN/USDT** | 6 | 0 | 0% | 0R | 0.0967R | -0.1133R |
| **NEAR/USDT** | 5 | 0 | 0% | 0R | 0.0816R | -0.3488R |
| **XAU/USDT** | 5 | 0 | 0% | 0R | 0.1464R | 0.0064R |
| **我踏马来了/USDT** | 5 | 0 | 0% | 0R | 0.4279R | 0.0824R |
| **BLESS/USDT** | 4 | 0 | 0% | 0R | 0.3241R | 0.3655R |
| **MYX/USDT** | 4 | 0 | 0% | 0R | 0.0906R | 0.1895R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL (R) |
| --- | --- | --- | --- | --- |
| **15m** | 170 | 19 | 5.26% | -14.9226R |
| **1h** | 92 | 8 | 62.5% | 9.5577R |
| **5m** | 2 | 0 | 0% | 0R |
| **4h** | 1 | 0 | 0% | 0R |
| **1d** | 1 | 0 | 0% | 0R |

