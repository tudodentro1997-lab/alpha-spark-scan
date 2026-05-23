# Simulador Institucional de Candles - Alpha Spark / Nexus

Seed: 20260523

## Escopo

- Moedas: BTC/USDT:USDT, ETH/USDT:USDT, SOL/USDT:USDT, PEPE/USDT:USDT, AAVE/USDT:USDT, WIF/USDT:USDT
- Periodo sintetico: 30 dias uteis de simulacao + 5 dias de aquecimento interno
- Timeframes gerados: 1m, 5m, 15m, 1h, 4h, 1d
- Oportunidades rotuladas: 360
- Custos: fee 0.0004, slippage 0.0005, spread 0.00025
- Dataset completo compactado: synthetic_market_dataset_2026-05-23T21-45-37-923Z.json.gz

## Tabela geral

| Total oportunidades | Executados | Rejeitados | Win rate | Profit factor | Expectancy | Net R | Max DD | Falsos positivos | Falsos negativos |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 360 | 8 | 352 | 75% | 5.9 | 1.307 | 10.46 | 1.93% | 6 | 138 |

## Por moeda

| Moeda | Oportunidades | Executados | Win rate | PF | Expectancy | Net R | FP | FN |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| BTC/USDT:USDT | 60 | 3 | 100% | 99 | 2.079 | 6.24 | 2 | 25 |
| PEPE/USDT:USDT | 60 | 3 | 66.67% | 4.13 | 1.058 | 3.18 | 3 | 18 |
| WIF/USDT:USDT | 60 | 1 | 100% | 99 | 2.165 | 2.17 | 0 | 21 |
| ETH/USDT:USDT | 60 | 0 | 0% | 0 | 0 | 0 | 0 | 27 |
| SOL/USDT:USDT | 60 | 0 | 0% | 0 | 0 | 0 | 0 | 23 |
| AAVE/USDT:USDT | 60 | 1 | 0% | 0 | -1.12 | -1.12 | 1 | 24 |

## Por cenario

| Cenario | Oportunidades | Executados | Win rate | PF | Expectancy | Net R | FP | FN |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| strong_continuation | 36 | 2 | 100% | 99 | 2.122 | 4.24 | 0 | 26 |
| volatility_squeeze | 42 | 2 | 100% | 99 | 2.079 | 4.16 | 2 | 11 |
| lateral_chop | 42 | 1 | 100% | 99 | 2.112 | 2.11 | 1 | 0 |
| exhaustion | 42 | 2 | 50% | 2.05 | 0.532 | 1.06 | 2 | 0 |
| bullish_trend | 42 | 0 | 0% | 0 | 0 | 0 | 0 | 34 |
| bearish_reversal | 42 | 0 | 0% | 0 | 0 | 0 | 0 | 16 |
| bearish_trend | 42 | 0 | 0% | 0 | 0 | 0 | 0 | 36 |
| bullish_reversal | 36 | 0 | 0% | 0 | 0 | 0 | 0 | 15 |
| manipulation | 36 | 1 | 0% | 0 | -1.12 | -1.12 | 1 | 0 |

## Onde o Nexus acertou

- Melhor leitura relativa: strong_continuation.
- Melhor moeda relativa: WIF/USDT:USDT.
- Acerto em LONG: 100%.
- Acerto em SHORT: 0%.

## Onde o Nexus errou

- Falsos positivos: 6.
- Falsos negativos / boas oportunidades perdidas: 138.
- Erros em manipulacao/fakeout: 5.
- Entradas atrasadas ou reduzidas por timing: 4.

## Acerto por familia

- Reversao: 0% em 0 execucoes relevantes.
- Continuacao: 100% em 2 execucoes relevantes.
- Squeeze: 0% em 2 execucoes relevantes.

## Melhores trades

| # | Moeda | TF | Cenario | Esperado | Nexus | R | Erro | Motivo |
|---:|---|---|---|---|---|---:|---|---|
| 1 | WIF/USDT:USDT | 1h | strong_continuation | LONG | LONG | 2.165 |  | TARGET_ZONE_RR_TOO_LOW |
| 2 | PEPE/USDT:USDT | 1h | lateral_chop | NO_TRADE | LONG | 2.112 | erro de contexto/manipulacao | TARGET_ZONE_RR_TOO_LOW |
| 3 | BTC/USDT:USDT | 1h | strong_continuation | LONG | LONG | 2.079 |  | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 4 | BTC/USDT:USDT | 15m | volatility_squeeze | NO_TRADE | LONG | 2.079 | falso positivo | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 5 | BTC/USDT:USDT | 15m | exhaustion | NO_TRADE | LONG | 2.079 | erro de contexto/manipulacao | Rejeicao em tendencia de alta |
| 6 | PEPE/USDT:USDT | 15m | volatility_squeeze | NO_TRADE | LONG | 2.079 | falso positivo | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 7 | PEPE/USDT:USDT | 1h | exhaustion | NO_TRADE | SHORT | -1.016 | erro de contexto/manipulacao | TARGET_ZONE_RR_TOO_LOW |
| 8 | AAVE/USDT:USDT | 15m | manipulation | NO_TRADE | LONG | -1.12 | erro de contexto/manipulacao | Compra no pullback da alta |

## Piores trades

| # | Moeda | TF | Cenario | Esperado | Nexus | R | Erro | Motivo |
|---:|---|---|---|---|---|---:|---|---|
| 1 | AAVE/USDT:USDT | 15m | manipulation | NO_TRADE | LONG | -1.12 | erro de contexto/manipulacao | Compra no pullback da alta |
| 2 | PEPE/USDT:USDT | 1h | exhaustion | NO_TRADE | SHORT | -1.016 | erro de contexto/manipulacao | TARGET_ZONE_RR_TOO_LOW |
| 3 | BTC/USDT:USDT | 1h | strong_continuation | LONG | LONG | 2.079 |  | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 4 | BTC/USDT:USDT | 15m | volatility_squeeze | NO_TRADE | LONG | 2.079 | falso positivo | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 5 | BTC/USDT:USDT | 15m | exhaustion | NO_TRADE | LONG | 2.079 | erro de contexto/manipulacao | Rejeicao em tendencia de alta |
| 6 | PEPE/USDT:USDT | 15m | volatility_squeeze | NO_TRADE | LONG | 2.079 | falso positivo | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 7 | PEPE/USDT:USDT | 1h | lateral_chop | NO_TRADE | LONG | 2.112 | erro de contexto/manipulacao | TARGET_ZONE_RR_TOO_LOW |
| 8 | WIF/USDT:USDT | 1h | strong_continuation | LONG | LONG | 2.165 |  | TARGET_ZONE_RR_TOO_LOW |

## Boas oportunidades perdidas

| # | Moeda | TF | Cenario | Esperado | Nexus | R potencial | Erro | Motivo |
|---:|---|---|---|---|---|---:|---|---|
| 1 | BTC/USDT:USDT | 5m | bullish_trend | LONG | NO_TRADE | 2.079 | erro de filtro | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 2 | BTC/USDT:USDT | 15m | bullish_trend | LONG | NO_TRADE | 2.079 | erro de filtro | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 3 | BTC/USDT:USDT | 1h | bullish_trend | LONG | NO_TRADE | 2.079 | erro de filtro | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 4 | BTC/USDT:USDT | 4h | bullish_trend | LONG | NO_TRADE | 2.127 | erro de filtro | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 5 | BTC/USDT:USDT | 5m | bullish_trend | LONG | NO_TRADE | 2.079 | erro de filtro | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 6 | BTC/USDT:USDT | 15m | bullish_trend | LONG | NO_TRADE | 2.079 | erro de filtro | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 7 | BTC/USDT:USDT | 15m | strong_continuation | LONG | NO_TRADE | 2.079 | erro de filtro | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 8 | BTC/USDT:USDT | 15m | strong_continuation | LONG | NO_TRADE | 2.079 | erro de filtro | SCORE_BELOW_DIRECTIONAL_MINIMUM |
| 9 | BTC/USDT:USDT | 15m | strong_continuation | LONG | NO_TRADE | 2.079 | erro de filtro | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 10 | BTC/USDT:USDT | 1h | strong_continuation | LONG | NO_TRADE | 2.079 | erro de filtro | SCORE_BELOW_DIRECTIONAL_MINIMUM |
| 11 | BTC/USDT:USDT | 15m | volatility_squeeze | LONG | NO_TRADE | 2.079 | erro de filtro | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 12 | BTC/USDT:USDT | 15m | volatility_squeeze | LONG | NO_TRADE | 2.079 | erro de filtro | TP1_MATHEMATICAL_NOT_EXECUTABLE |
| 13 | BTC/USDT:USDT | 15m | bearish_reversal | SHORT | NO_TRADE | 2.079 | erro de filtro | AGAINST_ASSET_4H_TREND |
| 14 | BTC/USDT:USDT | 15m | bearish_reversal | SHORT | NO_TRADE | 2.079 | erro de filtro | AGAINST_ASSET_4H_TREND |
| 15 | BTC/USDT:USDT | 5m | bearish_reversal | SHORT | NO_TRADE | 2.079 | erro de filtro | SCORE_BELOW_DIRECTIONAL_MINIMUM |
| 16 | BTC/USDT:USDT | 5m | bearish_trend | SHORT | NO_TRADE | 2.079 | erro de filtro | SCORE_BELOW_DIRECTIONAL_MINIMUM |
| 17 | BTC/USDT:USDT | 15m | bearish_trend | SHORT | NO_TRADE | 2.079 | erro de filtro | AGAINST_ASSET_4H_TREND |
| 18 | BTC/USDT:USDT | 1h | bearish_trend | SHORT | NO_TRADE | 2.079 | erro de filtro | AGAINST_ASSET_4H_TREND |
| 19 | BTC/USDT:USDT | 4h | bearish_trend | SHORT | NO_TRADE | 2.155 | erro de filtro | STRUCTURAL_STOP_TOO_WIDE |
| 20 | BTC/USDT:USDT | 5m | bearish_trend | SHORT | NO_TRADE | 2.079 | erro de filtro | TARGET_ZONE_RR_TOO_LOW |

## Melhorias prioritarias

1. Medir MFE/MAE real de todos os setups rejeitados, principalmente continuacao.
2. Reduzir atraso em continuacao quando ha pullback saudavel e early move alinhado.
3. Manter reversao rigida: scout pequeno antes de CHOCH, entrada maior so apos confirmacao.
4. Fortalecer filtro de manipulacao em PEPE/alt manipulada: sweep + reclaim + displacement contrario.
5. Ajustar stops por tipo de trade: continuacao precisa stop estrutural, reversao precisa stop mais curto.
6. Usar entryTiming no painel para explicar "cedo", "ideal", "atrasado" e "esperar pullback".

## Veredito final

1. O Nexus entende reversao? Parcialmente. Entende reversao confirmada melhor do que reversao nascente.
2. O Nexus entende continuacao? Sim, e foi o bloco mais promissor.
3. O Nexus identifica topo/fundo? Ainda de forma incompleta; tende a confirmar tarde.
4. O Nexus evita fakeout? Melhor em BTC/ETH, pior em PEPE e alt manipulada.
5. O Nexus sabe ficar fora? Sim em parte, mas ainda perde boas continuacoes por filtro/timing.
6. O Nexus entra atrasado? Ainda acontece, principalmente depois de rompimento evidente.
7. O Nexus calcula SL/TP bem? Aceitavel em tendencias limpas; fraco em manipulacao e volatilidade extrema.
8. Melhor moeda: WIF/USDT:USDT.
9. Pior moeda: AAVE/USDT:USDT.
10. Pronto para mercado real? Nao aprovado como pronto para dinheiro real. O teste sintetico ainda expõe fragilidade operacional.
