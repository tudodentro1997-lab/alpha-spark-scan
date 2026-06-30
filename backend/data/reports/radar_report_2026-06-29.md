# Relatório de Desempenho do Radar — 2026-06-29

*Gerado em: 29/06/2026, 20:54:46*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 17 | 17 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 1.04R | NEUTRO |
| **Ultimas 4h** | 111 | 111 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 10.28R | NEUTRO |
| **Ultimas 24h** | 240 | 228 | 12 | 0 | 12 | 0 | 12 | 0% | -12R | 46.2055R | PREJUIZO |
| **Hoje** | 240 | 228 | 12 | 0 | 12 | 0 | 12 | 0% | -12R | 46.2055R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 240 |
| **Sinais Pendentes** | 228 |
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
| **MFE Potencial Total (R)** | 46.2055R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.1925R |
| **Média MAE (R)** | 0.1136R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 12 |
| **Bloqueios Corretos (-1R)** | 10 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 148 | 12 | 0% | -12R | 42.7998R |
| **Analise manual** | 40 | 0 | 0% | 0R | 0.2765R |
| **Descoberta rapida** | 2 | 0 | 0% | 0R | 0.61R |
| **Spot publico** | 3 | 0 | 0% | 0R | 1.6492R |
| **Scheduler operacional** | 47 | 0 | 0% | 0R | 0.87R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 27 | 3 | 0% | -3R | 4.1782R | 0 | 4 |
| **Sem faixa definida** | 213 | 9 | 0% | -9R | 42.0273R | 12 | 6 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 144 | 11 | 0% | -11R | 45.2077R | 12 | 9 |
| **Continuacao de tendencia** | 49 | 0 | 0% | 0R | 0.58R | 0 | 0 |
| **Reversao** | 11 | 0 | 0% | 0R | 0.0537R | 0 | 0 |
| **Rompimento** | 2 | 1 | 0% | -1R | 0.3641R | 0 | 1 |
| **Compressao** | 26 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 8 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 96 | 7 | 0% | -7R | 24.4365R | 9 | 7 |
| **Tese formada** | 53 | 0 | 0% | 0R | 3.4192R | 0 | 1 |
| **Bloqueado** | 9 | 1 | 0% | -1R | 4.6769R | 1 | 1 |
| **Sem etapa definida** | 82 | 4 | 0% | -4R | 13.6729R | 2 | 1 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 191 | 9 | 0% | -9R | 37.5619R | 7 | 7 |
| **Rompimento** | 4 | 0 | 0% | 0R | 0.0537R | 0 | 0 |
| **Reversao** | 11 | 0 | 0% | 0R | 2.3734R | 2 | 0 |
| **Compressao** | 34 | 3 | 0% | -3R | 6.2165R | 3 | 3 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `STRUCTURAL_STOP_TOO_WIDE` | 26 | 0 | 4 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 120 | 4 | 9 | 30.8% |
| `TRADE_QUALITY_POOR` | 123 | 2 | 12 | 14.3% |
| `TARGET_ZONE_RR_TOO_LOW` | 65 | 1 | 4 | 20.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 7 | 0 | 1 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 17 | 1 | 1 | 50.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 6 | 0 | 2 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 29 | 3 | 3 | 50.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 4 | 0 | 2 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 4 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 7 | 0 | 1 | 0.0% |
| `EQH_STOPHUNT_RISK` | 3 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 24 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 10 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 8 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 7 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |
| `NO_STRUCTURAL_LIQUIDITY_TARGET` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 30 | 0 | 0% | 0R | 0.18R | 0.006R | 0.0353R |
| **EURJPY=X/USDT** | 16 | 0 | 0% | 0R | 0.14R | 0.0088R | -0.1087R |
| **TSLA/USDT** | 14 | 0 | 0% | 0R | 0.34R | 0.0243R | -0.0157R |
| **NVDA/USDT** | 13 | 0 | 0% | 0R | 0R | 0R | -0.0262R |
| **ORDI/USDT** | 7 | 2 | 0% | -2R | 1.444R | 0.2063R | 0.5234R |
| **LAB/USDT** | 5 | 0 | 0% | 0R | 3.7844R | 0.7569R | 0.1021R |
| **APT/USDT** | 5 | 0 | 0% | 0R | 0.0965R | 0.0193R | 0.1037R |
| **BASED/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **SYN/USDT** | 4 | 0 | 0% | 0R | 5.2221R | 1.3055R | 0.0652R |
| **ZEREBRO/USDT** | 4 | 2 | 0% | -2R | 4.6822R | 1.1705R | 0.6635R |
| **ICNT/USDT** | 4 | 0 | 0% | 0R | 1.304R | 0.326R | 0.0007R |
| **RE/USDT** | 3 | 0 | 0% | 0R | 0.3588R | 0.1196R | 0.663R |
| **BBDC4.SA/USDT** | 3 | 0 | 0% | 0R | 0.1R | 0.0333R | 0R |
| **SOXL/USDT** | 3 | 0 | 0% | 0R | 0.5286R | 0.1762R | 0.042R |
| **TAC/USDT** | 3 | 1 | 0% | -1R | 1.6003R | 0.5334R | 0.3429R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 154 | 10 | 0% | -10R | 37.9021R |
| **1h** | 60 | 0 | 0% | 0R | 7.1279R |
| **5m** | 10 | 2 | 0% | -2R | 0.899R |
| **4h** | 8 | 0 | 0% | 0R | 0.2765R |
| **1d** | 8 | 0 | 0% | 0R | 0R |

