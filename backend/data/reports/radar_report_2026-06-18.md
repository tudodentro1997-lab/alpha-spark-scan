# Relatório de Desempenho do Radar — 2026-06-18

*Gerado em: 18/06/2026, 13:12:26*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 28 | 28 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 11.76R | NEUTRO |
| **Ultimas 4h** | 128 | 126 | 2 | 1 | 1 | 0 | 2 | 50% | -0.0054R | 64.5998R | PREJUIZO |
| **Ultimas 24h** | 258 | 212 | 46 | 3 | 32 | 0 | 35 | 30.43% | -17.5978R | 179.3519R | PREJUIZO |
| **Hoje** | 258 | 212 | 46 | 3 | 32 | 0 | 35 | 30.43% | -17.5978R | 179.3519R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 258 |
| **Sinais Pendentes** | 212 |
| **Sinais Fechados** | 46 |
| **Vitórias (Wins)** | 14 |
| **Derrotas (Losses)** | 32 |
| **Vitórias Parciais (TPx + SL)** | 3 |
| **TP1 + SL** | 3 |
| **Acertos com TP1** | 3 |
| **Acertos com TP2** | 11 |
| **Acertos com TP3** | 11 |
| **Loss final** | 32 |
| **Tocaram Stop (inclui parcial TP + SL)** | 35 |
| **Win Rate** | 30.43% |
| **Total PnL Realizado (R)** | -17.5978R |
| **MFE Potencial Total (R)** | 179.3519R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.6952R |
| **Média MAE (R)** | 0.1064R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 53 |
| **Bloqueios Corretos (-1R)** | 27 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 237 | 40 | 35% | -11.5978R | 175.6053R |
| **Analise manual** | 10 | 0 | 0% | 0R | 0R |
| **Varredura automatica** | 1 | 1 | 0% | -1R | 0.6231R |
| **Descoberta rapida** | 6 | 2 | 0% | -2R | 2.0632R |
| **Scheduler operacional** | 4 | 3 | 0% | -3R | 1.0603R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 16 | 8 | 0% | -8R | 5.223R | 0 | 5 |
| **Sem faixa definida** | 242 | 38 | 36.84% | -9.5978R | 174.1289R | 53 | 22 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 244 | 43 | 32.56% | -14.5978R | 178.5256R | 53 | 27 |
| **Continuacao de tendencia** | 5 | 3 | 0% | -3R | 0.5996R | 0 | 0 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0.2267R | 0 | 0 |
| **Lateralizacao** | 8 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 110 | 13 | 53.85% | 2.5565R | 51.8733R | 15 | 12 |
| **Tese formada** | 14 | 8 | 0% | -8R | 5.003R | 0 | 5 |
| **Bloqueado** | 27 | 8 | 25% | -5.3602R | 26.0103R | 11 | 6 |
| **Sem etapa definida** | 107 | 17 | 29.41% | -6.7941R | 96.4653R | 27 | 4 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 227 | 39 | 23.08% | -22.9768R | 158.4184R | 45 | 23 |
| **Rompimento** | 4 | 1 | 0% | -1R | 0.7525R | 0 | 2 |
| **Reversao** | 5 | 0 | 0% | 0R | 3.669R | 1 | 0 |
| **Compressao** | 22 | 6 | 83.33% | 6.379R | 16.512R | 7 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 88 | 5 | 8 | 38.5% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 211 | 21 | 45 | 31.8% |
| `TRADE_QUALITY_POOR` | 181 | 17 | 34 | 33.3% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 22 | 2 | 7 | 22.2% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 5 | 0 | 1 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 5 | 0 | 1 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 21 | 4 | 5 | 44.4% |
| `STRUCTURAL_STOP_TOO_WIDE` | 50 | 5 | 11 | 31.3% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 15 | 2 | 4 | 33.3% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 8 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (em 15 min; libera em 30 min)` | 1 | 1 | 0 | 100.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (em 12 min; libera em 27 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (em 11 min; libera em 26 min)` | 4 | 0 | 2 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (em 10 min; libera em 25 min)` | 1 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (em 9 min; libera em 24 min)` | 3 | 0 | 2 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (em 8 min; libera em 23 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (em 7 min; libera em 22 min)` | 2 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (em 5 min; libera em 20 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (em 3 min; libera em 18 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (ha 0 min; libera em 15 min)` | 2 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (ha 3 min; libera em 12 min)` | 3 | 2 | 1 | 66.7% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (ha 4 min; libera em 11 min)` | 1 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 4 | 2 | 0 | 100.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (ha 5 min; libera em 10 min)` | 1 | 0 | 0 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (ha 7 min; libera em 8 min)` | 1 | 1 | 0 | 100.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (ha 8 min; libera em 7 min)` | 1 | 0 | 1 | 0.0% |
| `Evento de alto impacto: "Monetary Policy Summary" - janela ativa de 15 min antes ate 15 min depois (ha 12 min; libera em 3 min)` | 1 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 1 | 0 | 0 | 0.0% |
| `EQH_STOPHUNT_RISK` | 1 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 5 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 3 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 28 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 27 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 13 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 11 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 10 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 3 min` | 1 | 0 | 1 | 0.0% |
| `BTC Risk-Off: Estrutura BTC 4H=bearish | 1H=bearish. Longs em Altcoins bloqueados.` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **SYN/USDT** | 10 | 0 | 0% | 0R | 27.3645R | 2.7365R | -0.0648R |
| **PORTAL/USDT** | 9 | 0 | 0% | 0R | 2.1201R | 0.2356R | 0.1217R |
| **LAB/USDT** | 9 | 3 | 0% | -3R | 5.1396R | 0.5711R | 0.2445R |
| **MYX/USDT** | 7 | 0 | 0% | 0R | 9.4117R | 1.3445R | -0.1189R |
| **VIRTUAL/USDT** | 6 | 0 | 0% | 0R | 9.1797R | 1.53R | -0.0096R |
| **BTC/USDT** | 6 | 0 | 0% | 0R | 0.7096R | 0.1183R | 0.0243R |
| **AERGO/USDT** | 6 | 0 | 0% | 0R | 0.51R | 0.085R | -0.0783R |
| **BLUR/USDT** | 5 | 3 | 0% | -3R | 1.4003R | 0.2801R | 0.8733R |
| **SIREN/USDT** | 5 | 1 | 0% | -1R | 1.0517R | 0.2103R | 0.7702R |
| **FOLKS/USDT** | 5 | 4 | 25% | -2.0054R | 2.2988R | 0.4598R | 1.2313R |
| **CLO/USDT** | 5 | 1 | 0% | -1R | 0.9198R | 0.184R | 0.4503R |
| **MBOX/USDT** | 5 | 0 | 0% | 0R | 4.0757R | 0.8151R | -2.7632R |
| **US/USDT** | 5 | 1 | 0% | -1R | 0.485R | 0.097R | 0.2651R |
| **ENJ/USDT** | 4 | 4 | 0% | -4R | 1.1775R | 0.2944R | 1.0438R |
| **LIT/USDT** | 4 | 0 | 0% | 0R | 1.3325R | 0.3331R | -0.3471R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 160 | 32 | 9.38% | -25.6886R | 116.71R |
| **1h** | 92 | 14 | 78.57% | 8.0908R | 62.6419R |
| **5m** | 2 | 0 | 0% | 0R | 0R |
| **4h** | 2 | 0 | 0% | 0R | 0R |
| **1d** | 2 | 0 | 0% | 0R | 0R |

