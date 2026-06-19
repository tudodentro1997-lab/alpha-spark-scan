# Relatório de Desempenho do Radar — 2026-06-18

*Gerado em: 18/06/2026, 20:53:08*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 34 | 34 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 2.24R | NEUTRO |
| **Ultimas 4h** | 179 | 179 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 24.77R | NEUTRO |
| **Ultimas 24h** | 367 | 331 | 36 | 3 | 26 | 0 | 30 | 27.78% | -16.9045R | 185.5513R | PREJUIZO |
| **Hoje** | 367 | 331 | 36 | 3 | 26 | 0 | 30 | 27.78% | -16.9045R | 185.5513R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 367 |
| **Sinais Pendentes** | 331 |
| **Sinais Fechados** | 36 |
| **Vitórias (Wins)** | 10 |
| **Derrotas (Losses)** | 26 |
| **Vitórias Parciais (TPx + SL)** | 4 |
| **TP1 + SL** | 3 |
| **Acertos com TP1** | 3 |
| **Acertos com TP2** | 7 |
| **Acertos com TP3** | 6 |
| **Loss final** | 26 |
| **Tocaram Stop (inclui parcial TP + SL)** | 30 |
| **Win Rate** | 27.78% |
| **Total PnL Realizado (R)** | -16.9045R |
| **MFE Potencial Total (R)** | 185.5513R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.5056R |
| **Média MAE (R)** | -0.0491R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 53 |
| **Bloqueios Corretos (-1R)** | 30 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 298 | 34 | 29.41% | -14.9045R | 165.4352R |
| **Analise manual** | 60 | 0 | 0% | 0R | 7.4R |
| **Descoberta rapida** | 4 | 1 | 0% | -1R | 9.6713R |
| **Spot publico** | 2 | 0 | 0% | 0R | 2.34R |
| **Scheduler operacional** | 3 | 1 | 0% | -1R | 0.7048R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 16 | 3 | 0% | -3R | 19.7345R | 6 | 5 |
| **Sem faixa definida** | 351 | 33 | 30.3% | -13.9045R | 165.8168R | 47 | 25 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 303 | 36 | 27.78% | -16.9045R | 185.1413R | 53 | 26 |
| **Continuacao de tendencia** | 7 | 0 | 0% | 0R | 0.12R | 0 | 2 |
| **Reversao** | 18 | 0 | 0% | 0R | 0.29R | 0 | 0 |
| **Rompimento** | 3 | 0 | 0% | 0R | 0R | 0 | 2 |
| **Compressao** | 17 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 19 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 143 | 15 | 53.33% | -1.7338R | 54.4543R | 16 | 19 |
| **Tese formada** | 13 | 2 | 0% | -2R | 17.9845R | 5 | 3 |
| **Bloqueado** | 37 | 3 | 0% | -3R | 8.2577R | 3 | 1 |
| **Sem etapa definida** | 174 | 16 | 12.5% | -10.1707R | 104.8548R | 29 | 7 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 316 | 33 | 24.24% | -18.0355R | 171.5035R | 48 | 24 |
| **Rompimento** | 5 | 0 | 0% | 0R | 0.2469R | 0 | 3 |
| **Reversao** | 19 | 1 | 0% | -1R | 1.2954R | 0 | 1 |
| **Compressao** | 27 | 2 | 100% | 2.131R | 12.5055R | 5 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 128 | 7 | 4 | 63.6% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 258 | 19 | 40 | 32.2% |
| `TRADE_QUALITY_POOR` | 237 | 21 | 25 | 45.7% |
| `EQH_STOPHUNT_RISK` | 1 | 0 | 0 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 9 | 2 | 1 | 66.7% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 26 | 2 | 5 | 28.6% |
| `STRUCTURAL_STOP_TOO_WIDE` | 45 | 7 | 14 | 33.3% |
| `HTF_DATA_INSUFFICIENT` | 41 | 2 | 2 | 50.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 9 | 1 | 0 | 100.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 17 | 1 | 0 | 100.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 29 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 12 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 25 | 4 | 3 | 57.1% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 28 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 27 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 13 min` | 1 | 1 | 0 | 100.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 11 min` | 1 | 0 | 1 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 10 min` | 1 | 0 | 0 | 0.0% |
| `Possivel janela de evento NFP (13:30 UTC) - janela ativa de 15 min antes ate 15 min depois; libera em 3 min` | 1 | 0 | 1 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 5 | 3 | 0 | 100.0% |
| `BTC Risk-Off: Estrutura BTC 4H=bearish | 1H=bearish. Longs em Altcoins bloqueados.` | 29 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 6 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 2 | 0 | 0 | 0.0% |
| `ENTRY_AWAY_FROM_OPERATIONAL_ZONE` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 3 | 0 | 0 | 0.0% |
| `BOS_IN_LOW_ADX_FAKEOUT_RISK` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 47 | 0 | 0% | 0R | 3.5196R | 0.0749R | -0.1031R |
| **LAB/USDT** | 12 | 0 | 0% | 0R | 27.0314R | 2.2526R | 0.2058R |
| **MBOX/USDT** | 9 | 0 | 0% | 0R | 10.8863R | 1.2096R | -6.5429R |
| **SYN/USDT** | 9 | 1 | 0% | -1R | 15.0604R | 1.6734R | 0.0839R |
| **SPX/USDT** | 9 | 0 | 0% | 0R | 13.6573R | 1.5175R | -0.0081R |
| **XAG/USDT** | 8 | 0 | 0% | 0R | 2.0673R | 0.2584R | 0.0241R |
| **AERGO/USDT** | 8 | 0 | 0% | 0R | 0.7784R | 0.0973R | 0.0558R |
| **BR/USDT** | 7 | 0 | 0% | 0R | 6.8454R | 0.9779R | 0.0963R |
| **VIRTUAL/USDT** | 5 | 0 | 0% | 0R | 6.2599R | 1.252R | 0.2888R |
| **XRP/USDT** | 5 | 0 | 0% | 0R | 3.8598R | 0.772R | 0.122R |
| **BTW/USDT** | 5 | 0 | 0% | 0R | 0.5815R | 0.1163R | 0.1826R |
| **PORTAL/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **MYX/USDT** | 5 | 0 | 0% | 0R | 11.0853R | 2.2171R | 0.3515R |
| **ASTER/USDT** | 5 | 2 | 100% | 1.1908R | 1.5195R | 0.3039R | 0.0039R |
| **MEGA/USDT** | 5 | 1 | 100% | 0.7661R | 1.2384R | 0.2477R | -0.0276R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **1h** | 134 | 8 | 50% | -0.4128R | 60.1841R |
| **15m** | 199 | 28 | 21.43% | -16.4917R | 121.8572R |
| **5m** | 13 | 0 | 0% | 0R | 1.3R |
| **4h** | 11 | 0 | 0% | 0R | 2.21R |
| **1d** | 10 | 0 | 0% | 0R | 0R |

