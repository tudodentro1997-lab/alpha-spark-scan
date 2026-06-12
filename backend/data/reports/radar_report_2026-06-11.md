# Relatório de Desempenho do Radar — 2026-06-11

*Gerado em: 11/06/2026, 20:54:58*

*Win Rate considera TP1 + SL como acerto parcial. PnL (R) e veredito usam somente PnL realizado/conservador; MFE fica separado como potencial, nao como lucro.*

## Resumo Operacional por Janela

| Janela | Sinais gerados | Pendentes | Fechados | Tocaram TP | Loss final | Expirou sem alvo | Tocaram Stop | Win Rate | PnL realizado (R) | MFE potencial (R) | Veredito |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **Ultima 1h** | 16 | 16 | 0 | 0 | 0 | 0 | 0 | 0% | 0R | 3.07R | NEUTRO |
| **Ultimas 4h** | 137 | 134 | 3 | 2 | 1 | 0 | 3 | 66.67% | 1.0773R | 55.2998R | LUCRO |
| **Ultimas 24h** | 229 | 191 | 38 | 4 | 31 | 0 | 36 | 18.42% | -19.5134R | 123.8648R | PREJUIZO |
| **Hoje** | 229 | 191 | 38 | 4 | 31 | 0 | 36 | 18.42% | -19.5134R | 123.8648R | PREJUIZO |

## Resumo Geral

| Métrica | Valor |
| --- | --- |
| **Total de Sinais** | 229 |
| **Sinais Pendentes** | 191 |
| **Sinais Fechados** | 38 |
| **Vitórias (Wins)** | 7 |
| **Derrotas (Losses)** | 31 |
| **Vitórias Parciais (TPx + SL)** | 5 |
| **TP1 + SL** | 4 |
| **Acertos com TP1** | 4 |
| **Acertos com TP2** | 3 |
| **Acertos com TP3** | 2 |
| **Loss final** | 31 |
| **Tocaram Stop (inclui parcial TP + SL)** | 36 |
| **Win Rate** | 18.42% |
| **Total PnL Realizado (R)** | -19.5134R |
| **MFE Potencial Total (R)** | 123.8648R |
| **Veredito** | PREJUIZO |
| **Média MFE (R)** | 0.5409R |
| **Média MAE (R)** | 0.2822R |
| **Expirou sem alvo** | 0 |
| **Oportunidades Perdidas (+1R)** | 40 |
| **Bloqueios Corretos (-1R)** | 21 |

## Por Origem do Sinal

| Origem | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **Radar Nexus** | 210 | 29 | 24.14% | -10.5134R | 109.2548R |
| **Descoberta rapida** | 15 | 8 | 0% | -8R | 12.1176R |
| **Scheduler operacional** | 4 | 1 | 0% | -1R | 2.4924R |

## Por Score

| Faixa | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Score 65 a 75** | 33 | 16 | 0% | -16R | 20.2492R | 9 | 11 |
| **Score 75 a 85** | 1 | 1 | 0% | -1R | 0.728R | 1 | 0 |
| **Sem faixa definida** | 195 | 21 | 33.33% | -2.5134R | 102.8876R | 30 | 10 |

## Por Tipo de Trade

| Tipo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Pullback** | 220 | 36 | 19.44% | -17.5134R | 119.0697R | 39 | 19 |
| **Continuacao de tendencia** | 6 | 2 | 0% | -2R | 3.5779R | 1 | 2 |
| **Reversao** | 1 | 0 | 0% | 0R | 0.8472R | 0 | 0 |
| **Rompimento** | 2 | 0 | 0% | 0R | 0.37R | 0 | 0 |

## Por Estágio

| Estágio | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Em observacao** | 76 | 8 | 25% | -1.2973R | 40.9076R | 13 | 7 |
| **Tese formada** | 28 | 16 | 0% | -16R | 16.9278R | 9 | 9 |
| **Bloqueado** | 27 | 4 | 25% | -1.0463R | 17.1669R | 4 | 4 |
| **Sem etapa definida** | 98 | 10 | 40% | -1.1698R | 48.8625R | 14 | 1 |

## Por Rota

| Rota | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Oportunidades Perdidas | Bloqueios Corretos |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Continuacao de tendencia** | 202 | 38 | 18.42% | -19.5134R | 109.4905R | 36 | 20 |
| **Reversao** | 6 | 0 | 0% | 0R | 1.8762R | 0 | 0 |
| **Compressao** | 21 | 0 | 0% | 0R | 12.4981R | 4 | 1 |

## Análise de Bloqueios (Blockers)

*Mostra a eficácia de cada restrição em evitar prejuízos ou deixar passar boas oportunidades.*

| Blocker | Total Bloqueado | Evitou Prejuízo (-1R) | Perdeu Oportunidade (+1R) | Taxa de Acerto do Blocker |
| --- | --- | --- | --- | --- |
| `ENTRY_TOO_LATE_WAIT_PULLBACK` | 161 | 9 | 24 | 27.3% |
| `TARGET_ZONE_RR_TOO_LOW` | 76 | 0 | 6 | 0.0% |
| `HTF_DATA_INSUFFICIENT` | 13 | 0 | 5 | 0.0% |
| `TRADE_QUALITY_POOR` | 158 | 8 | 22 | 26.7% |
| `RANGE_OR_LOW_EDGE_NO_TRADE` | 8 | 2 | 2 | 50.0% |
| `STRUCTURAL_STOP_TOO_WIDE` | 32 | 1 | 5 | 16.7% |
| `TP1_MATHEMATICAL_NOT_EXECUTABLE` | 12 | 1 | 4 | 20.0% |
| `BTC Risk-On: Estrutura BTC 4H=bullish | 1H=bullish. Shorts em Altcoins bloqueados — não vende contra a maré do BTC.` | 28 | 4 | 1 | 80.0% |
| `SQUEEZE_IS_WATCHLIST_ONLY` | 21 | 1 | 4 | 20.0% |
| `REVERSAL_SWEEP_REQUIRED_FOR_EXECUTION` | 4 | 0 | 0 | 0.0% |
| `REVERSAL_CHOCH_REQUIRED_FOR_EXECUTION` | 6 | 0 | 0 | 0.0% |
| `REVERSAL_FORMING_WAIT_FIRST_REACTION` | 5 | 0 | 0 | 0.0% |

## Por Ativo (Top 15 por Volume de Sinais)

| Ativo | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) | Média MFE | Média MAE |
| --- | --- | --- | --- | --- | --- | --- |
| **BEAT/USDT** | 12 | 6 | 66.67% | 2.9015R | 12.6174R | 1.0515R | 0.6394R |
| **NAORIS/USDT** | 11 | 0 | 0% | 0R | 3.8252R | 0.3477R | -0.6691R |
| **CATI/USDT** | 10 | 0 | 0% | 0R | 2.53R | 0.253R | 0.0558R |
| **PYTH/USDT** | 9 | 0 | 0% | 0R | 2.4765R | 0.2752R | -0.029R |
| **BR/USDT** | 9 | 5 | 0% | -5R | 3.7137R | 0.4126R | 0.7943R |
| **GOOGL/USDT** | 7 | 7 | 0% | -7R | 2.3872R | 0.341R | 1.0659R |
| **COAI/USDT** | 6 | 2 | 50% | 0.2073R | 5.9454R | 0.9909R | 0.2659R |
| **SKYAI/USDT** | 6 | 0 | 0% | 0R | 4.4002R | 0.7334R | 0.2484R |
| **XNY/USDT** | 6 | 0 | 0% | 0R | 12.8243R | 2.1374R | 0.2057R |
| **SPACE/USDT** | 5 | 0 | 0% | 0R | 0.962R | 0.1924R | -0.215R |
| **ESPORTS/USDT** | 5 | 0 | 0% | 0R | 3.0609R | 0.6122R | 0.0191R |
| **LUMIA/USDT** | 5 | 0 | 0% | 0R | 2.83R | 0.566R | -0.092R |
| **MAGMA/USDT** | 4 | 1 | 100% | 1.9537R | 3.7783R | 0.9446R | 1.372R |
| **AIO/USDT** | 4 | 2 | 0% | -2R | 0.8777R | 0.2194R | 0.739R |
| **A/USDT** | 4 | 2 | 0% | -2R | 1.3127R | 0.3282R | 0.6283R |

## Por Timeframe

| Timeframe | Total | Fechados | Win Rate | PnL realizado (R) | MFE potencial (R) |
| --- | --- | --- | --- | --- | --- |
| **15m** | 155 | 28 | 25% | -9.5134R | 101.8525R |
| **1h** | 62 | 3 | 0% | -3R | 18.037R |
| **5m** | 12 | 7 | 0% | -7R | 3.9753R |

