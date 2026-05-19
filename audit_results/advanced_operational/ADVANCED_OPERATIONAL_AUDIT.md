# Auditoria Operacional Avancada - Alpha Spark Scan

Gerado em: 2026-05-19T20:55:00.362Z

## Veredito direto

1. Motor Manual pronto para dinheiro real? **Nao. Amostra/frequencia insuficiente.**
2. Motor Automatico pronto para dinheiro real? **Nao. Amostra/frequencia insuficiente.**
3. Nexus pronto para dinheiro real? **Nao. Edge liquido insuficiente no custo realista.**
4. Melhor desempenho: **nexus**
5. Pior desempenho: **automatic**
6. Melhor leitura de mercado: **nexus**
7. Melhor controle de risco: **manual**
8. Mais falsos positivos: **nexus**
9. Mais oportunidades perdidas: **padrão não reconhecido**
10. Nexus parece: **scanner comum com leitura contextual incompleta**

## Nota brutal

O conjunto real nao demonstrou edge liquido suficiente em R no custo realista. Lucro percentual isolado seria maquiagem aqui. A taxa de oportunidade perdida ficou controlada para uma auditoria diagnostica. A performance depende demais de poucos trades grandes; isso e fragilidade, nao robustez. O desempenho sintetico ficou melhor que o real, sinal de que os motores leem regimes limpos melhor do que microestrutura real suja.

## Performance geral - mercado real

| Nome |Trades |Win % |PF |Exp R |Net R |FP |
| --- |--- |--- |--- |--- |--- |--- |
| Real |1816 |40.8 |0.67 |-0.19 |-345.86 |1075 |

## Performance geral - sintetico por regime

| Nome |Trades |Win % |PF |Exp R |Net R |FP |
| --- |--- |--- |--- |--- |--- |--- |
| Sintetico |712 |72.89 |2.34 |0.375 |267.15 |193 |

## Ranking dos motores

| Motor |Trades |Win % |PF |Exp R |Net R |Score |
| --- |--- |--- |--- |--- |--- |--- |
| nexus |1756 |41.17 |0.68 |-0.189 |-332.43 |0.35 |
| manual |35 |31.43 |0.44 |-0.208 |-7.29 |-0.24 |
| automatic |25 |28 |0.37 |-0.245 |-6.14 |-0.52 |

## Notas 0 a 10

| Motor |Precisao |Lucro |Robustez |Contexto |Padroes |Candles |Volume |Break/Retest |Risco |Frequencia |Humano |
| --- |--- |--- |--- |--- |--- |--- |--- |--- |--- |--- |--- |
| nexus |2.4 |3.1 |1 |3.3 |4.6 |6.1 |5.3 |6.3 |7.4 |8 |4.8 |
| manual |0.5 |2.7 |0 |2.7 |4.3 |6.3 |5.1 |6.7 |7.6 |3 |2.8 |
| automatic |0 |2.6 |0 |2.6 |4.1 |6.3 |5.1 |6.6 |7.6 |3 |2.7 |

## Por motor - real

| Nome |Trades |Win % |PF |Exp R |Net R |FP |
| --- |--- |--- |--- |--- |--- |--- |
| automatic |25 |28 |0.37 |-0.245 |-6.14 |18 |
| manual |35 |31.43 |0.44 |-0.208 |-7.29 |24 |
| nexus |1756 |41.17 |0.68 |-0.189 |-332.43 |1033 |

## Por ativo - real

| Nome |Trades |Win % |PF |Exp R |Net R |FP |
| --- |--- |--- |--- |--- |--- |--- |
| DOGE/USDT |199 |46.23 |0.87 |-0.066 |-13.13 |107 |
| LINK/USDT |205 |43.9 |0.75 |-0.136 |-27.98 |115 |
| XRP/USDT |206 |40.78 |0.71 |-0.165 |-33.9 |122 |
| SOL/USDT |210 |42.38 |0.71 |-0.166 |-34.92 |121 |
| AVAX/USDT |206 |40.78 |0.69 |-0.178 |-36.71 |122 |
| ETH/USDT |202 |41.58 |0.68 |-0.185 |-37.39 |118 |
| PEPE/USDT |203 |37.44 |0.61 |-0.227 |-45.99 |127 |
| BNB/USDT |193 |38.86 |0.57 |-0.267 |-51.5 |118 |
| BTC/USDT |192 |34.9 |0.49 |-0.335 |-64.35 |125 |

## Por timeframe - real

| Nome |Trades |Win % |PF |Exp R |Net R |FP |
| --- |--- |--- |--- |--- |--- |--- |
| 4h |439 |42.37 |0.78 |-0.121 |-53.26 |253 |
| 1h |453 |41.28 |0.77 |-0.127 |-57.33 |266 |
| 5m |460 |41.96 |0.6 |-0.247 |-113.58 |267 |
| 15m |464 |37.72 |0.57 |-0.262 |-121.69 |289 |

## Por padrao grafico - real

| Nome |Trades |Win % |PF |Exp R |Net R |FP |
| --- |--- |--- |--- |--- |--- |--- |
| Rising Wedge (Cunha Ascendente) |5 |80 |3.56 |0.541 |2.71 |1 |
| Diamond Bottom |5 |60 |1.31 |0.134 |0.67 |2 |
| Bullish Rectangle |100 |49 |1 |-0.002 |-0.19 |51 |
| Descending Triangle |2 |50 |0.82 |-0.099 |-0.2 |1 |
| Symmetrical Triangle |4 |50 |0.88 |-0.062 |-0.25 |2 |
| Ascending Triangle |5 |40 |0.81 |-0.095 |-0.47 |3 |
| Breakout Up |15 |53.33 |0.76 |-0.111 |-1.66 |7 |
| Diamond Top |15 |46.67 |0.76 |-0.126 |-1.89 |8 |
| Head & Shoulders (OCO) |47 |44.68 |0.9 |-0.052 |-2.44 |26 |
| Cup and Handle (Xicara e Alca) |16 |43.75 |0.67 |-0.198 |-3.17 |9 |
| Bull Flag |17 |35.29 |0.51 |-0.339 |-5.77 |11 |
| Rectangle Breakout Up |16 |37.5 |0.45 |-0.379 |-6.06 |10 |
| Falling Wedge (Cunha Descendente) |10 |20 |0.18 |-0.627 |-6.27 |8 |
| Bear Flag |42 |42.86 |0.72 |-0.159 |-6.68 |24 |
| Breakout Down |11 |18.18 |0.17 |-0.64 |-7.04 |9 |
| Inverse Head & Shoulders (OCOI) |50 |44 |0.68 |-0.18 |-9.02 |28 |
| Rectangle Breakout Down |32 |37.5 |0.56 |-0.287 |-9.17 |20 |
| Double Bottom |118 |44.07 |0.73 |-0.157 |-18.49 |66 |
| Rounded Bottom |146 |43.15 |0.73 |-0.152 |-22.24 |83 |
| Bearish Rectangle |164 |38.41 |0.67 |-0.189 |-30.95 |101 |
| Double Top |190 |38.95 |0.62 |-0.236 |-44.85 |116 |
| N/A |396 |40.91 |0.7 |-0.171 |-67.9 |234 |
| Rectangle Range |410 |37.8 |0.59 |-0.255 |-104.53 |255 |

## Por candlestick - real

| Nome |Trades |Win % |PF |Exp R |Net R |FP |
| --- |--- |--- |--- |--- |--- |--- |
| Evening Star (Estrela da Tarde) |26 |57.69 |1.75 |0.222 |5.76 |11 |
| Bearish Harami Cross (Harami de Baixa em Cruz) |4 |100 |Infinity |1.137 |4.55 |0 |
| Bullish Engulfing (Engolfo de Alta) |24 |58.33 |1.39 |0.162 |3.89 |10 |
| Morning Star (Estrela da Manha) |17 |52.94 |1.57 |0.198 |3.36 |8 |
| Hook Reversal Bullish (Reversao de Gancho) |27 |51.85 |1.11 |0.055 |1.48 |13 |
| Hammer (Martelo) |98 |47.96 |0.91 |-0.047 |-4.56 |51 |
| Doji Indecision |90 |47.78 |0.89 |-0.059 |-5.35 |47 |
| Bearish Engulfing (Engolfo de Baixa) |38 |36.84 |0.58 |-0.239 |-9.08 |24 |
| Hook Reversal Bearish (Reversao de Gancho) |27 |37.04 |0.44 |-0.382 |-10.31 |17 |
| Bullish Harami (Harami de Alta) |80 |42.5 |0.77 |-0.132 |-10.57 |46 |
| Shooting Star (Estrela Cadente) |81 |38.27 |0.66 |-0.189 |-15.3 |50 |
| Inverted Hammer (Martelo Invertido) |60 |35 |0.54 |-0.296 |-17.79 |39 |
| N/A |1244 |38.99 |0.61 |-0.235 |-291.94 |759 |

## Por regime - sintetico

| Nome |Trades |Win % |PF |Exp R |Net R |FP |
| --- |--- |--- |--- |--- |--- |--- |
| strong_downtrend |45 |100 |Infinity |0.914 |41.13 |0 |
| strong_uptrend |45 |100 |Infinity |0.907 |40.82 |0 |
| weak_move_low_volume |45 |100 |Infinity |0.867 |39.02 |0 |
| strong_move_high_volume |45 |93.33 |11.57 |0.777 |34.95 |3 |
| squeeze_before_expansion |44 |88.64 |14.06 |0.665 |29.27 |5 |
| trend_exhaustion |45 |75.56 |3.11 |0.476 |21.4 |11 |
| true_breakout |35 |82.86 |3.82 |0.547 |19.13 |6 |
| top_reversal |25 |80 |3.41 |0.52 |13.01 |5 |
| institutional_absorption |28 |75 |2.7 |0.419 |11.74 |7 |
| perfect_retest |37 |70.27 |2.01 |0.315 |11.64 |11 |
| trend_continuation |43 |67.44 |1.68 |0.248 |10.67 |14 |
| liquidity_sweep_reversal |22 |72.73 |2.54 |0.413 |9.09 |6 |
| bear_trap |31 |61.29 |1.57 |0.207 |6.43 |12 |
| clean_range |28 |67.86 |1.62 |0.224 |6.28 |9 |
| pump |29 |58.62 |1.21 |0.091 |2.64 |12 |
| bottom_reversal |38 |55.26 |1.04 |0.021 |0.79 |17 |
| bull_trap |22 |50 |0.9 |-0.049 |-1.08 |11 |
| dirty_chop |23 |43.48 |0.7 |-0.17 |-3.91 |13 |
| failed_retest |42 |45.24 |0.71 |-0.166 |-6.98 |23 |
| dump |40 |30 |0.37 |-0.472 |-18.88 |28 |

## Erros por categoria - real

| Nome |Trades |Win % |PF |Exp R |Net R |FP |
| --- |--- |--- |--- |--- |--- |--- |
| erro multi-timeframe |8 |0 |0 |-1.099 |-8.8 |8 |
| erro de timing |65 |0 |0 |-0.54 |-35.13 |65 |
| entrada antecipada |47 |0 |0 |-1.011 |-47.51 |47 |
| trade evitável |91 |0 |0 |-0.921 |-83.82 |91 |
| padrão visual sem valor |348 |0 |0 |-0.989 |-344.32 |348 |
| erro de contexto |516 |0 |0 |-1.038 |-535.45 |516 |

## 20 melhores trades

| Motor |Ativo |TF |Tipo |Setup |Padrao |Candle |Regime |R |Camadas R |
| --- |--- |--- |--- |--- |--- |--- |--- |--- |--- |
| nexus |XRP/USDT |4h |SHORT |PULLBACK |N/A |N/A |TREND |1.875 |1.875 |
| nexus |AVAX/USDT |4h |LONG |RANGE |Rounded Bottom |Hook Reversal Bearish (Reversao de Gancho) |RANGE |1.868 |1.868 |
| nexus |SOL/USDT |4h |SHORT |RANGE |Double Bottom |Bullish Harami (Harami de Alta) |RANGE |1.867 |1.867 |
| nexus |ETH/USDT |4h |SHORT |RANGE |Rectangle Range |Doji Indecision |RANGE |1.847 |1.847 |
| nexus |BNB/USDT |4h |SHORT |PULLBACK |N/A |Hammer (Martelo) |TREND |1.847 |1.847 |
| nexus |BTC/USDT |4h |LONG |RANGE |Rectangle Range |N/A |RANGE |1.831 |1.831 |
| nexus |DOGE/USDT |15m |LONG |PULLBACK |Double Top |N/A |TREND |1.824 |1.824 |
| nexus |DOGE/USDT |1h |LONG |PULLBACK |Bullish Rectangle |N/A |TREND |1.814 |1.814 |
| nexus |AVAX/USDT |1h |SHORT |PULLBACK |Bearish Rectangle |N/A |TREND |1.814 |1.814 |
| nexus |XRP/USDT |1h |LONG |REVERSAL |Rounded Bottom |N/A |TREND |1.812 |1.812 |
| nexus |LINK/USDT |1h |SHORT |CHOP |N/A |Doji Indecision |RANGE |1.81 |1.81 |
| nexus |XRP/USDT |1h |LONG |CONTINUATION |Rounded Bottom |Doji Indecision |TREND |1.797 |1.797 |
| nexus |ETH/USDT |1h |SHORT |PULLBACK |Bearish Rectangle |N/A |RANGE |1.791 |1.791 |
| nexus |ETH/USDT |1h |SHORT |PULLBACK |N/A |Inverted Hammer (Martelo Invertido) |TREND |1.786 |1.786 |
| nexus |ETH/USDT |1h |SHORT |RANGE |Double Top |Hammer (Martelo) |RANGE |1.767 |1.767 |
| nexus |BNB/USDT |15m |LONG |CONTINUATION |Bearish Rectangle |Shooting Star (Estrela Cadente) |TREND |1.767 |1.767 |
| nexus |PEPE/USDT |4h |SHORT |RANGE |N/A |Evening Star (Estrela da Tarde) |RANGE |1.285 |1.285 |
| nexus |LINK/USDT |4h |SHORT |PULLBACK |Bearish Rectangle |N/A |TREND |1.283 |1.283 |
| manual |XRP/USDT |4h |SHORT |REVERSAL |Rectangle Breakout Down |N/A |TREND |1.279 |1.279 |
| automatic |XRP/USDT |4h |SHORT |REVERSAL |Rectangle Breakout Down |N/A |TREND |1.279 |1.279 |

## 20 piores trades

| Motor |Ativo |TF |Tipo |Setup |Padrao |Candle |Regime |R |Camadas R |
| --- |--- |--- |--- |--- |--- |--- |--- |--- |--- |
| manual |AVAX/USDT |4h |LONG |PULLBACK |N/A |N/A |BREAKOUT |-1.208 |-1.208 |
| automatic |AVAX/USDT |4h |LONG |PULLBACK |N/A |N/A |BREAKOUT |-1.208 |-1.208 |
| manual |BTC/USDT |15m |SHORT |CONTINUATION |Rectangle Breakout Down |Bearish Engulfing (Engolfo de Baixa) |TREND |-1.156 |-0.694 |
| automatic |BTC/USDT |15m |SHORT |CONTINUATION |Rectangle Breakout Down |Bearish Engulfing (Engolfo de Baixa) |TREND |-1.156 |-0.694 |
| nexus |BTC/USDT |15m |SHORT |CONTINUATION |Rectangle Breakout Down |Bearish Engulfing (Engolfo de Baixa) |TREND |-1.156 |-0.694 |
| nexus |BTC/USDT |5m |SHORT |RANGE |Rectangle Range |N/A |RANGE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |RANGE |Bear Flag |N/A |RANGE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |RANGE |N/A |Hook Reversal Bearish (Reversao de Gancho) |RANGE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |RANGE |Rectangle Range |N/A |SQUEEZE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |LONG |CHOP |Inverse Head & Shoulders (OCOI) |N/A |RANGE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |CHOP |Rectangle Range |N/A |RANGE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |CHOP |Rectangle Range |N/A |SQUEEZE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |CHOP |Inverse Head & Shoulders (OCOI) |Doji Indecision |RANGE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |LONG |PULLBACK |Double Top |Bearish Engulfing (Engolfo de Baixa) |TREND |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |CHOP |Diamond Top |N/A |SQUEEZE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |CHOP |Rounded Bottom |N/A |RANGE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |RANGE |Double Top |N/A |RANGE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |CHOP |N/A |N/A |SQUEEZE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |LONG |CHOP |Rectangle Range |N/A |RANGE |-1.133 |-0.34 |
| nexus |BTC/USDT |5m |SHORT |RANGE |N/A |N/A |RANGE |-1.133 |-0.34 |

## 20 melhores oportunidades perdidas

| Ativo |TF |Direcao |Regime |Potencial R |Motivo |Score |
| --- |--- |--- |--- |--- |--- |--- |
| SOL/USDT |1h |SHORT |TREND |30.17 |filtro rigoroso demais |95 |
| BNB/USDT |1h |SHORT |SQUEEZE |23.98 |padrão não reconhecido |42 |
| BNB/USDT |1h |SHORT |SQUEEZE |17.43 |score baixo demais |54 |
| XRP/USDT |1h |LONG |RANGE |17.07 |padrão não reconhecido |50 |
| BTC/USDT |1h |SHORT |TREND |16.67 |padrão não reconhecido |42 |
| PEPE/USDT |5m |SHORT |RANGE |16.31 |padrão não reconhecido |43 |
| PEPE/USDT |15m |LONG |RANGE |16.25 |score baixo demais |51 |
| PEPE/USDT |1h |SHORT |SQUEEZE |15.57 |padrão não reconhecido |45.6 |
| AVAX/USDT |1h |LONG |SQUEEZE |14.89 |padrão não reconhecido |45 |
| BTC/USDT |15m |SHORT |TREND |14.42 |filtro rigoroso demais |100 |
| LINK/USDT |5m |LONG |TREND |13.97 |padrão não reconhecido |42.1 |
| BNB/USDT |15m |SHORT |RANGE |12.92 |padrão não reconhecido |43 |
| BNB/USDT |1h |LONG |SQUEEZE |12.89 |padrão não reconhecido |42 |
| LINK/USDT |4h |LONG |SQUEEZE |12.78 |score baixo demais |61 |
| BTC/USDT |4h |SHORT |BREAKOUT |12.61 |filtro rigoroso demais |100 |
| BTC/USDT |1h |SHORT |TREND |12.12 |score baixo demais |54 |
| ETH/USDT |4h |SHORT |RANGE |12.12 |padrão não reconhecido |45 |
| XRP/USDT |4h |SHORT |RANGE |11.62 |score baixo demais |54 |
| ETH/USDT |5m |SHORT |TREND |11.31 |padrão não reconhecido |42 |
| SOL/USDT |4h |SHORT |SQUEEZE |11.22 |filtro rigoroso demais |90 |

## Modelo A vs Modelo B

Entrada unica A net R real: **-345.86**. Entrada em camadas B net R real: **260.07**.

## Anti-repaint e lookahead

O replay chama o motor com janelas historicas cortadas ate o tempo de decisao e o proprio motor descarta a vela aberta via `safeSlice`. A execucao ocorre somente em vela posterior, com delay, spread, slippage e taxa. O script nao otimiza parametros no trecho de teste; esta auditoria e diagnostica, nao calibracao.

## Correcoes prioritarias

1. Separar ainda mais padrao visual, padrao confirmado e padrao tradavel no score final; falso positivo visual ainda deve penalizar execucao.
2. Recalibrar thresholds por regime: range/chop precisa exigir reteste/aceitacao, enquanto tendencia forte nao pode esperar confirmacao perfeita.
3. Criar telemetria nativa de oportunidade perdida no radar: motivo, score no momento, movimento posterior em R e filtro responsavel.
4. Adicionar avaliacao de armadilha/fake breakout como bloqueio explicito antes de EXECUTABLE.
5. Rodar paper trading forward por pelo menos 4 semanas com os mesmos custos realistas antes de qualquer capital real.

## Arquivos gerados

- JSON completo: `C:\Users\rob-s\OneDrive\Desktop\Projeto titan\alpha-spark-scan\audit_results\advanced_operational\advanced_operational_audit.json`
- Relatorio: `C:\Users\rob-s\OneDrive\Desktop\Projeto titan\alpha-spark-scan\audit_results\advanced_operational\ADVANCED_OPERATIONAL_AUDIT.md`


## Graficos gerados

![Equity curve](equity_curve_real.svg)

![Drawdown](drawdown_curve_real.svg)
