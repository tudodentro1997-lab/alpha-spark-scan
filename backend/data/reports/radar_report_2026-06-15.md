# Relatório de Desempenho do Radar — 2026-06-15

*Gerado em: 15/06/2026, 20:58:39*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 26 | 26 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 1.85R | NEUTRO |
| **Ultimas 4h** | 70 | 70 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 10.63R | NEUTRO |
| **Ultimas 24h** | 229 | 172 | 57 | 2 | 54 | 0 | 56 | 5.26% | -51.1169R | 97.8865R | PREJUIZO |
| **Hoje** | 229 | 172 | 57 | 2 | 54 | 0 | 56 | 5.26% | -51.1169R | 97.8865R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 229 |
| **Sinais Pendentes** | 172 |
| **Sinais Fechados** | 57 |
| **Vitórias (Wins)** | 3 |
| **Derrotas (Losses)** | 54 |
| **Vitórias Parciais (TPx + SL)** | 2 |
| **TP1 + SL** | 2 |
| **Acertos com TP1** | 2 |
| **Acertos com TP2** | 1 |
| **Acertos com TP3** | 1 |
| **Loss final** | 54 |
| **Tocaram Stop (inclui parcial TP + SL)** | 56 |
| **Win Rate** | 5.26% |
| **Total PnL Realizado (R)** | -51.1169R |
| **MFE Potencial Total (R)** | 97.8865R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.4275R |
| **Média MAE (R)** | 0.3658R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 30 |
| **Bloqueios Corretos (-1R)** | 21 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 203 | 50 | 6% | -44.1169R | 89.935R |
| **Analise manual** | 18 | 1 | 0% | -1R | 0.3507R |
| **Descoberta rapida** | 6 | 5 | 0% | -5R | 5.895R |
| **Scheduler operacional** | 2 | 1 | 0% | -1R | 1.7058R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 14 | 11 | 0% | -11R | 10.3371R | 5 | 5 |
| **Sem faixa definida** | 215 | 46 | 6.52% | -40.1169R | 87.5494R | 25 | 16 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 209 | 55 | 5.45% | -49.1169R | 97.0741R | 30 | 18 |
| **Continuacao de tendencia** | 5 | 2 | 0% | -2R | 0.8124R | 0 | 2 |
| **Reversao** | 4 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 1 | 0 | 0% | 0R | 0R | 0 | 1 |
| **Compressao** | 6 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 4 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 80 | 10 | 20% | -5.4206R | 22.7124R | 8 | 9 |
| **Tese formada** | 12 | 10 | 0% | -10R | 9.9589R | 5 | 4 |
| **Bloqueado** | 8 | 1 | 0% | -1R | 1.5627R | 0 | 1 |
| **Sem etapa definida** | 129 | 36 | 2.78% | -34.6963R | 63.6525R | 17 | 7 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 195 | 55 | 5.45% | -49.1169R | 85.7489R | 26 | 19 |
| **Reversao** | 9 | 1 | 0% | -1R | 1.6773R | 0 | 0 |
| **Compressao** | 25 | 1 | 0% | -1R | 10.4603R | 4 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 169 | 14 | 17 | 45.2% |
| `TARGET_ZONE_RR_TOO_LOW` | 75 | 1 | 1 | 50.0% |
| `TRADE_QUALITY_POOR` | 158 | 10 | 15 | 40.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 31 | 3 | 2 | 60.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 25 | 2 | 4 | 33.3% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 11 | 3 | 2 | 60.0% |
| `BTC Risk-On: Estrutura BTC 4H=bullish | 1H=bullish. Shorts em Altcoins bloqueados — não vende contra a maré do BTC.` | 6 | 0 | 0 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 4 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 7 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 10 | 0 | 0 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 13 | 1 | 0 | 100.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 3 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 2 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 4 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 6 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 13 | 0 | 0% | 0R | 0.3507R | 0.027R | 0.0019R |
| **AERO/USDT** | 10 | 1 | 0% | -1R | 10.5765R | 1.0577R | 0.3273R |
| **NEAR/USDT** | 9 | 9 | 0% | -9R | 4.678R | 0.5198R | 1.097R |
| **BEAT/USDT** | 8 | 1 | 100% | 1.7429R | 3.3309R | 0.4164R | 0.2753R |
| **HEI/USDT** | 7 | 1 | 0% | -1R | 4.5156R | 0.6451R | 0.3278R |
| **XLM/USDT** | 7 | 6 | 0% | -6R | 3.6043R | 0.5149R | 1.1538R |
| **PUMPBTC/USDT** | 6 | 6 | 0% | -6R | 7.7646R | 1.2941R | 1.1232R |
| **ZRO/USDT** | 6 | 1 | 0% | -1R | 2.7596R | 0.4599R | 0.231R |
| **FARTCOIN/USDT** | 5 | 2 | 0% | -2R | 3.1913R | 0.6383R | 0.8019R |
| **H/USDT** | 5 | 0 | 0% | 0R | 4.2013R | 0.8403R | -0.0858R |
| **WDC/USDT** | 5 | 0 | 0% | 0R | 1.7122R | 0.3424R | 0.1148R |
| **BANANAS31/USDT** | 5 | 1 | 0% | -1R | 0R | 0R | 0.2895R |
| **MERL/USDT** | 4 | 0 | 0% | 0R | 0.947R | 0.2367R | 0.363R |
| **1000BONK/USDT** | 4 | 1 | 0% | -1R | 0.3232R | 0.0808R | 0.5785R |
| **MAGMA/USDT** | 4 | 1 | 0% | -1R | 2.0684R | 0.5171R | 0.5466R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 148 | 47 | 6.38% | -41.1169R | 85.0506R |
| **1h** | 67 | 7 | 0% | -7R | 11.2525R |
| **5m** | 6 | 3 | 0% | -3R | 1.2327R |
| **4h** | 4 | 0 | 0% | 0R | 0R |
| **1d** | 4 | 0 | 0% | 0R | 0.3507R |

