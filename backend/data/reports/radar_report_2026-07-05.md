# Relatório de Desempenho do Radar — 2026-07-05

*Gerado em: 05/07/2026, 20:58:25*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 0R | NEUTRO |
| **Ultimas 4h** | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 3.6374R | NEUTRO |
| **Ultimas 24h** | 48 | 48 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 12.0141R | NEUTRO |
| **Hoje** | 48 | 48 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 12.0141R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 48 |
| **Sinais Pendentes** | 48 |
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
| **MFE Potencial Total (R)** | 12.0141R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.2503R |
| **Média MAE (R)** | 0.2882R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 1 |
| **Bloqueios Corretos (-1R)** | 3 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 10 | 0 | 0% | 0R | 6.6919R |
| **Analise manual** | 30 | 0 | 0% | 0R | 0.1962R |
| **Descoberta rapida** | 2 | 0 | 0% | 0R | 0.2289R |
| **Spot publico** | 1 | 0 | 0% | 0R | 2.5495R |
| **Scheduler operacional** | 5 | 0 | 0% | 0R | 2.3476R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 6 | 0 | 0% | 0R | 4.9887R | 0 | 1 |
| **Score 75 a 85** | 2 | 0 | 0% | 0R | 0.1373R | 0 | 1 |
| **Sem faixa definida** | 40 | 0 | 0% | 0R | 6.8881R | 1 | 1 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 27 | 0 | 0% | 0R | 11.6554R | 1 | 2 |
| **Continuacao de tendencia** | 2 | 0 | 0% | 0R | 0.3587R | 0 | 1 |
| **Reversao** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 15 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 2 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 3 | 0 | 0% | 0R | 0.4929R | 0 | 0 |
| **Tese formada** | 8 | 0 | 0% | 0R | 5.126R | 0 | 2 |
| **Sem etapa definida** | 37 | 0 | 0% | 0R | 6.3952R | 1 | 1 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 45 | 0 | 0% | 0R | 11.9728R | 1 | 3 |
| **Rompimento** | 2 | 0 | 0% | 0R | 0.0413R | 0 | 0 |
| **Reversao** | 1 | 0 | 0% | 0R | 0R | 0 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `AGAINST_ASSET_4H_TREND` | 4 | 0 | 0 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 9 | 1 | 1 | 50.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 6 | 0 | 0 | 0.0% |
| `TRADE_QUALITY_POOR` | 10 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 6 | 0 | 0 | 0.0% |
| `DEAD_RANGE_NO_EDGE` | 16 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 11 | 0 | 0 | 0.0% |
| `PRE_EXPLOSION_WAIT_TRIGGER` | 7 | 1 | 0 | 100.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 1 | 0 | 0 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 1 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_CONFIRMATION` | 5 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 15 | 0 | 0% | 0R | 0.1078R | 0.0072R | 0.0524R |
| **HOT/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **LINK/USDT** | 5 | 0 | 0% | 0R | 0.0884R | 0.0177R | 0.0902R |
| **SHIB/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **EWY/USDT** | 2 | 0 | 0% | 0R | 1.7542R | 0.8771R | 0.2847R |
| **BIRB/USDT** | 2 | 0 | 0% | 0R | 0.2289R | 0.1144R | 1.092R |
| **HYPER/USDT** | 1 | 0 | 0% | 0R | 0R | 0R | 0R |
| **TRUTH/USDT** | 1 | 0 | 0% | 0R | 3.5394R | 3.5394R | 1.3453R |
| **AT/USDT** | 1 | 0 | 0% | 0R | 0.9437R | 0.9437R | 2.2021R |
| **币安人生/USDT** | 1 | 0 | 0% | 0R | 0.1958R | 0.1958R | 0.1904R |
| **1000PEPE/USDT** | 1 | 0 | 0% | 0R | 0.0681R | 0.0681R | 0.9738R |
| **ORDI/USDT** | 1 | 0 | 0% | 0R | 0.5493R | 0.5493R | 1.1248R |
| **EDEN/USDT** | 1 | 0 | 0% | 0R | 0.0437R | 0.0437R | 0.2838R |
| **JCT/USDT** | 1 | 0 | 0% | 0R | 0.4929R | 0.4929R | 0.3103R |
| **VVV/USDT** | 1 | 0 | 0% | 0R | 0.1373R | 0.1373R | 1.0475R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 17 | 0 | 0% | 0R | 8.5432R |
| **1h** | 13 | 0 | 0% | 0R | 3.3412R |
| **5m** | 6 | 0 | 0% | 0R | 0R |
| **4h** | 6 | 0 | 0% | 0R | 0.0413R |
| **1d** | 6 | 0 | 0% | 0R | 0.0884R |

