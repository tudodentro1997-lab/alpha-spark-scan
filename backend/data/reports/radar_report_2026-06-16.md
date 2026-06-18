# Relatório de Desempenho do Radar — 2026-06-16

*Gerado em: 16/06/2026, 20:54:02*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 13 | 13 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0.43R | NEUTRO |
| **Ultimas 4h** | 298 | 298 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 48.18R | NEUTRO |
| **Ultimas 24h** | 451 | 439 | 12 | 0 | 12 | 0 | 12 | 0% | -12R | 115.3841R | PREJUIZO |
| **Hoje** | 451 | 439 | 12 | 0 | 12 | 0 | 12 | 0% | -12R | 115.3841R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 451 |
| **Sinais Pendentes** | 439 |
| **Sinais Fechados** | 12 |
| **Vitórias (Wins)** | 0 |
| **Derrotas (Losses)** | 12 |
| **Vitórias Parciais (TPx + SL)** | 0 |
| **TP1 + SL** | 0 |
| **Acertos com TP1** | 0 |
| **Acertos com TP2** | 0 |
| **Acertos com TP3** | 0 |
| **Loss final** | 12 |
| **Tocaram Stop (inclui parcial TP + SL)** | 12 |
| **Win Rate** | 0% |
| **Total PnL Realizado (R)** | -12R |
| **MFE Potencial Total (R)** | 115.3841R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.2558R |
| **Média MAE (R)** | -0.0135R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 33 |
| **Bloqueios Corretos (-1R)** | 25 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 279 | 11 | 0% | -11R | 104.2563R |
| **Analise manual** | 162 | 0 | 0% | 0R | 0.02R |
| **Descoberta rapida** | 2 | 1 | 0% | -1R | 0.09R |
| **Scheduler operacional** | 8 | 0 | 0% | 0R | 11.0178R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 17 | 1 | 0% | -1R | 12.3467R | 1 | 3 |
| **Sem faixa definida** | 434 | 11 | 0% | -11R | 103.0374R | 32 | 22 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 279 | 10 | 0% | -10R | 104.4272R | 29 | 23 |
| **Continuacao de tendencia** | 4 | 1 | 0% | -1R | 4.2344R | 1 | 1 |
| **Reversao** | 1 | 0 | 0% | 0R | 0.11R | 0 | 0 |
| **Rompimento** | 5 | 1 | 0% | -1R | 6.6125R | 3 | 1 |
| **Compressao** | 151 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 11 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 159 | 4 | 0% | -4R | 42.2286R | 18 | 15 |
| **Tese formada** | 15 | 1 | 0% | -1R | 12.2167R | 1 | 3 |
| **Bloqueado** | 18 | 3 | 0% | -3R | 10.18R | 3 | 4 |
| **Sem etapa definida** | 259 | 4 | 0% | -4R | 50.7588R | 11 | 3 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 382 | 11 | 0% | -11R | 96.2952R | 29 | 18 |
| **Rompimento** | 5 | 0 | 0% | 0R | 0.167R | 0 | 0 |
| **Reversao** | 2 | 0 | 0% | 0R | 0.11R | 0 | 0 |
| **Compressao** | 62 | 1 | 0% | -1R | 18.8119R | 4 | 7 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 239 | 21 | 25 | 45.7% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 63 | 7 | 4 | 63.6% |
| `TRADE_QUALITY_POOR` | 235 | 19 | 26 | 42.2% |
| `STRUCTURAL_STOP_TOO_WIDE` | 79 | 8 | 11 | 42.1% |
| `TARGET_ZONE_RR_TOO_LOW` | 98 | 1 | 2 | 33.3% |
| `HTF_DATA_INSUFFICIENT` | 20 | 3 | 3 | 50.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 11 | 0 | 1 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 2 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 3 | 0 | 2 | 0.0% |
| `EQL_STOPHUNT_RISK` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 28 min` | 3 | 2 | 0 | 100.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 27 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 26 min` | 1 | 1 | 1 | 50.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 24 min` | 4 | 3 | 0 | 100.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 23 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 20 min` | 1 | 1 | 0 | 100.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 19 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 18 min` | 1 | 1 | 1 | 50.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 14 min` | 3 | 0 | 1 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 13 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 12 min` | 1 | 1 | 0 | 100.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 11 min` | 2 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 10 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 9 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 7 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento FOMC (19:00 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 4 min` | 1 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 124 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 1 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 70 | 0 | 0 | 0.0% |
| `ENTRY_AWAY_FROM_OPERATIONAL_ZONE` | 1 | 0 | 0 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 2 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 157 | 0 | 0% | 0R | 0.01R | 0.0001R | -0.0002R |
| **SIREN/USDT** | 13 | 0 | 0% | 0R | 1.1809R | 0.0908R | 0.0124R |
| **LAB/USDT** | 12 | 0 | 0% | 0R | 3.1466R | 0.2622R | -0.0642R |
| **SKYAI/USDT** | 10 | 0 | 0% | 0R | 5.7941R | 0.5794R | 0.0445R |
| **CLO/USDT** | 10 | 0 | 0% | 0R | 0.5944R | 0.0594R | 0.0159R |
| **PUFFER/USDT** | 9 | 0 | 0% | 0R | 16.1372R | 1.793R | -0.5174R |
| **TRIA/USDT** | 9 | 1 | 0% | -1R | 4.6755R | 0.5195R | 0.1518R |
| **VELVET/USDT** | 8 | 0 | 0% | 0R | 4.3518R | 0.544R | -0.8875R |
| **ICNT/USDT** | 8 | 3 | 0% | -3R | 3.0065R | 0.3758R | 0.7865R |
| **PORTAL/USDT** | 7 | 0 | 0% | 0R | 3.4556R | 0.4937R | -0.8496R |
| **AERO/USDT** | 7 | 0 | 0% | 0R | 1.9065R | 0.2724R | 0.4416R |
| **H/USDT** | 7 | 0 | 0% | 0R | 0.4591R | 0.0656R | 0.0001R |
| **VELODROME/USDT** | 7 | 1 | 0% | -1R | 3.1417R | 0.4488R | 0.1416R |
| **BR/USDT** | 7 | 0 | 0% | 0R | 0.9687R | 0.1384R | 0.0541R |
| **EVAA/USDT** | 7 | 0 | 0% | 0R | 1.14R | 0.1629R | -0.7157R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 234 | 12 | 0% | -12R | 98.9341R |
| **1h** | 120 | 0 | 0% | 0R | 16.44R |
| **5m** | 33 | 0 | 0% | 0R | 0.01R |
| **4h** | 32 | 0 | 0% | 0R | 0R |
| **1d** | 32 | 0 | 0% | 0R | 0R |

