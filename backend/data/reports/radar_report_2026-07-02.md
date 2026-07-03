# Relatório de Desempenho do Radar — 2026-07-02

*Gerado em: 02/07/2026, 20:58:23*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 30 | 30 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 4.36R | NEUTRO |
| **Ultimas 4h** | 154 | 154 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 32.49R | NEUTRO |
| **Ultimas 24h** | 348 | 347 | 1 | 0 | 1 | 0 | 1 | 0% | -5.803R | 74.9923R | PREJUIZO |
| **Hoje** | 348 | 347 | 1 | 0 | 1 | 0 | 1 | 0% | -5.803R | 74.9923R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 348 |
| **Sinais Pendentes** | 347 |
| **Sinais Fechados** | 1 |
| **Vitórias (Wins)** | 0 |
| **Derrotas (Losses)** | 1 |
| **Vitórias Parciais (TPx + SL)** | 0 |
| **TP1 + SL** | 0 |
| **Acertos com TP1** | 0 |
| **Acertos com TP2** | 0 |
| **Acertos com TP3** | 0 |
| **Loss final** | 1 |
| **Tocaram Stop (inclui parcial TP + SL)** | 1 |
| **Win Rate** | 0% |
| **Total PnL Realizado (R)** | -5.803R |
| **MFE Potencial Total (R)** | 74.9923R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.2155R |
| **Média MAE (R)** | -0.0131R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 23 |
| **Bloqueios Corretos (-1R)** | 11 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 189 | 0 | 0% | 0R | 57.939R |
| **Analise manual** | 85 | 1 | 0% | -5.803R | 8.4106R |
| **Descoberta rapida** | 3 | 0 | 0% | 0R | 2.78R |
| **Spot publico** | 5 | 0 | 0% | 0R | 0.4213R |
| **Scheduler operacional** | 66 | 0 | 0% | 0R | 5.4414R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 37 | 0 | 0% | 0R | 17.9527R | 9 | 0 |
| **Sem faixa definida** | 311 | 1 | 0% | -5.803R | 57.0396R | 14 | 11 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 206 | 1 | 0% | -5.803R | 69.5123R | 22 | 11 |
| **Continuacao de tendencia** | 65 | 0 | 0% | 0R | 1.53R | 0 | 0 |
| **Reversao** | 31 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Rompimento** | 5 | 0 | 0% | 0R | 3.95R | 1 | 0 |
| **Compressao** | 32 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Lateralizacao** | 9 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 93 | 0 | 0% | 0R | 21.6146R | 6 | 4 |
| **Tese formada** | 86 | 0 | 0% | 0R | 19.1127R | 9 | 0 |
| **Bloqueado** | 9 | 0 | 0% | 0R | 2.37R | 1 | 1 |
| **Sem etapa definida** | 160 | 1 | 0% | -5.803R | 31.895R | 7 | 6 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 284 | 1 | 0% | -5.803R | 57.4734R | 20 | 9 |
| **Rompimento** | 7 | 0 | 0% | 0R | 0.6255R | 0 | 0 |
| **Reversao** | 12 | 0 | 0% | 0R | 1.1525R | 0 | 0 |
| **Compressao** | 45 | 0 | 0% | 0R | 15.7409R | 3 | 2 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `TARGET_ZONE_RR_TOO_LOW` | 78 | 3 | 2 | 60.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 146 | 8 | 10 | 44.4% |
| `TRADE_QUALITY_POOR` | 166 | 8 | 12 | 40.0% |
| `HTF_DATA_INSUFFICIENT` | 25 | 1 | 4 | 20.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 49 | 2 | 3 | 40.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 33 | 0 | 0 | 0.0% |
| `RANGING_STRUCTURE` | 11 | 0 | 0 | 0.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 29 | 1 | 1 | 50.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 5 | 0 | 0 | 0.0% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 4 | 0 | 0 | 0.0% |
| `BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED` | 2 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 5 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 21 | 0 | 0 | 0.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 2 | 0 | 0 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 20 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 8 | 0 | 0 | 0.0% |
| `EQH_STOPHUNT_RISK` | 1 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 40 | 0 | 0% | 0R | 0.23R | 0.0057R | 0R |
| **EURJPY=X/USDT** | 18 | 0 | 0% | 0R | 0.26R | 0.0144R | -0.1356R |
| **TSLA/USDT** | 18 | 0 | 0% | 0R | 0.53R | 0.0294R | -0.0679R |
| **BIRB/USDT** | 11 | 1 | 0% | -5.803R | 8.1806R | 0.7437R | 0.321R |
| **NVDA/USDT** | 11 | 0 | 0% | 0R | 0.37R | 0.0336R | -0.0927R |
| **ETH/USDT** | 10 | 0 | 0% | 0R | 0R | 0R | 0R |
| **DRAM/USDT** | 9 | 0 | 0% | 0R | 3.2249R | 0.3583R | -0.0039R |
| **BASED/USDT** | 8 | 0 | 0% | 0R | 6.6885R | 0.8361R | -0.0476R |
| **BBAS3.SA/USDT** | 8 | 0 | 0% | 0R | 0R | 0R | 0R |
| **LAB/USDT** | 7 | 0 | 0% | 0R | 0.6755R | 0.0965R | -0.1593R |
| **PIPPIN/USDT** | 7 | 0 | 0% | 0R | 2.7927R | 0.399R | -0.1558R |
| **GPS/USDT** | 6 | 0 | 0% | 0R | 6.278R | 1.0463R | -0.0306R |
| **AVNT/USDT** | 6 | 0 | 0% | 0R | 0R | 0R | 0R |
| **USDJPY=X/USDT** | 5 | 0 | 0% | 0R | 0R | 0R | 0R |
| **SOL/USDT** | 5 | 0 | 0% | 0R | 0.2185R | 0.0437R | -0.0314R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 212 | 0 | 0% | 0R | 55.3304R |
| **5m** | 24 | 0 | 0% | 0R | 4.06R |
| **1h** | 78 | 0 | 0% | 0R | 7.4213R |
| **4h** | 17 | 0 | 0% | 0R | 0R |
| **1d** | 17 | 1 | 0% | -5.803R | 8.1806R |

