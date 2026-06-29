# Relatório de Desempenho do Radar — 2026-06-28

*Gerado em: 28/06/2026, 20:55:18*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 36 | 36 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 3.16R | NEUTRO |
| **Ultimas 4h** | 154 | 154 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 27.01R | NEUTRO |
| **Ultimas 24h** | 154 | 154 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 27.01R | NEUTRO |
| **Hoje** | 154 | 154 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 27.01R | NEUTRO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 154 |
| **Sinais Pendentes** | 154 |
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
| **MFE Potencial Total (R)** | 27.01R |
| **Veredito** | NEUTRO |
| **Média MFE (R)** | 0.1754R |
| **Média MAE (R)** | -0.0974R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 8 |
| **Bloqueios Corretos (-1R)** | 1 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 104 | 0 | 0% | 0R | 21.71R |
| **Analise manual** | 45 | 0 | 0% | 0R | 3.76R |
| **Scheduler operacional** | 5 | 0 | 0% | 0R | 1.54R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 7 | 0 | 0% | 0R | 1.5R | 0 | 1 |
| **Score 75 a 85** | 2 | 0 | 0% | 0R | 0.78R | 0 | 0 |
| **Sem faixa definida** | 145 | 0 | 0% | 0R | 24.73R | 8 | 0 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 101 | 0 | 0% | 0R | 24.97R | 7 | 1 |
| **Continuacao de tendencia** | 5 | 0 | 0% | 0R | 0.78R | 0 | 0 |
| **Reversao** | 10 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 29 | 0 | 0% | 0R | 1.26R | 1 | 0 |
| **Lateralizacao** | 9 | 0 | 0% | 0R | 0R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 60 | 0 | 0% | 0R | 10.86R | 3 | 0 |
| **Tese formada** | 7 | 0 | 0% | 0R | 1.93R | 0 | 1 |
| **Bloqueado** | 4 | 0 | 0% | 0R | 1.09R | 0 | 0 |
| **Sem etapa definida** | 83 | 0 | 0% | 0R | 13.13R | 5 | 0 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 132 | 0 | 0% | 0R | 23.68R | 7 | 1 |
| **Reversao** | 5 | 0 | 0% | 0R | 0R | 0 | 0 |
| **Compressao** | 17 | 0 | 0% | 0R | 3.33R | 1 | 0 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `RANGING_STRUCTURE` | 4 | 0 | 0 | 0.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 11 | 0 | 0 | 0.0% |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 85 | 0 | 5 | 0.0% |
| `TRADE_QUALITY_POOR` | 73 | 0 | 3 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 1 | 0 | 0 | 0.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 14 | 0 | 1 | 0.0% |
| `AGAINST_ASSET_4H_TREND` | 6 | 0 | 0 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 6 | 0 | 0 | 0.0% |
| `SCORE_BELOW_DIRECTIONAL_MINIMUM` | 36 | 0 | 0 | 0.0% |
| `TARGET_ZONE_RR_TOO_LOW` | 38 | 0 | 0 | 0.0% |
| `HARD_CHOP_REGIME` | 2 | 0 | 0 | 0.0% |
| `MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK` | 2 | 0 | 0 | 0.0% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 4 | 0 | 0 | 0.0% |
| `BTC Risk-Off: Estrutura BTC 4H=bearish | 1H=bearish. Longs em Altcoins bloqueados.` | 2 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BTC/USDT** | 40 | 0 | 0% | 0R | 3.36R | 0.084R | -0.0542R |
| **DASH/USDT** | 7 | 0 | 0% | 0R | 1.18R | 0.1686R | -0.01R |
| **GWEI/USDT** | 4 | 0 | 0% | 0R | 2.51R | 0.6275R | -0.1025R |
| **0G/USDT** | 3 | 0 | 0% | 0R | 1.4R | 0.4667R | -0.0167R |
| **ZEC/USDT** | 3 | 0 | 0% | 0R | 0.91R | 0.3033R | -0.06R |
| **SNX/USDT** | 3 | 0 | 0% | 0R | 0.15R | 0.05R | -0.1067R |
| **ACT/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | 0R |
| **VELVET/USDT** | 2 | 0 | 0% | 0R | 0.5R | 0.25R | -1.03R |
| **MAGIC/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | 0R |
| **ZEREBRO/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | -0.27R |
| **BTW/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | 0R |
| **AGLD/USDT** | 2 | 0 | 0% | 0R | 0.78R | 0.39R | -0.14R |
| **SYN/USDT** | 2 | 0 | 0% | 0R | 1.26R | 0.63R | -0.4R |
| **RAVE/USDT** | 2 | 0 | 0% | 0R | 0.09R | 0.045R | -0.07R |
| **AWE/USDT** | 2 | 0 | 0% | 0R | 0R | 0R | 0R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 84 | 0 | 0% | 0R | 17.62R |
| **1h** | 43 | 0 | 0% | 0R | 5.63R |
| **5m** | 9 | 0 | 0% | 0R | 0R |
| **4h** | 9 | 0 | 0% | 0R | 0.35R |
| **1d** | 9 | 0 | 0% | 0R | 3.41R |

