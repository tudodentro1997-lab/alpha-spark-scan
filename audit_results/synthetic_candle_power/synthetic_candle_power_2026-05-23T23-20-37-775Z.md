# Simulador Institucional de Candles - Alpha Spark / Nexus

Seed: 20260523

## Escopo

- Moedas: BTC/USDT:USDT, ETH/USDT:USDT, SOL/USDT:USDT, PEPE/USDT:USDT, AAVE/USDT:USDT, WIF/USDT:USDT
- Periodo sintetico: 30 dias uteis de simulacao + 5 dias de aquecimento interno
- Timeframes gerados: 1m, 5m, 15m, 1h, 4h, 1d
- Oportunidades rotuladas: 360
- Custos: fee 0.0004, slippage 0.0005, spread 0.00025
- Dataset completo compactado: synthetic_market_dataset_2026-05-23T23-20-37-775Z.json.gz

## Tabela geral

| Total oportunidades | Executados | Rejeitados | Win rate | Profit factor | Expectancy | Net R | Max DD | Falsos positivos | Falsos negativos |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 360 | 10 | 350 | 90% | 16.91 | 1.781 | 17.81 | 0.96% | 5 | 135 |

## Por moeda

| Moeda | Oportunidades | Executados | Win rate | PF | Expectancy | Net R | FP | FN |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| BTC/USDT:USDT | 60 | 3 | 100% | 99 | 2.079 | 6.24 | 2 | 25 |
| SOL/USDT:USDT | 60 | 2 | 100% | 99 | 2.119 | 4.24 | 0 | 21 |
| PEPE/USDT:USDT | 60 | 2 | 100% | 99 | 2.096 | 4.19 | 2 | 18 |
| WIF/USDT:USDT | 60 | 1 | 100% | 99 | 2.165 | 2.17 | 0 | 21 |
| ETH/USDT:USDT | 60 | 1 | 100% | 99 | 2.105 | 2.1 | 0 | 26 |
| AAVE/USDT:USDT | 60 | 1 | 0% | 0 | -1.12 | -1.12 | 1 | 24 |

## Por cenario

| Cenario | Oportunidades | Executados | Win rate | PF | Expectancy | Net R | FP | FN |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| strong_continuation | 36 | 4 | 100% | 99 | 2.127 | 8.51 | 0 | 24 |
| volatility_squeeze | 42 | 2 | 100% | 99 | 2.079 | 4.16 | 2 | 11 |
| lateral_chop | 42 | 1 | 100% | 99 | 2.112 | 2.11 | 1 | 0 |
| bullish_trend | 42 | 1 | 100% | 99 | 2.079 | 2.08 | 0 | 33 |
| exhaustion | 42 | 1 | 100% | 99 | 2.079 | 2.08 | 1 | 0 |
| bearish_reversal | 42 | 0 | 0% | 0 | 0 | 0 | 0 | 16 |
| bearish_trend | 42 | 0 | 0% | 0 | 0 | 0 | 0 | 36 |
| bullish_reversal | 36 | 0 | 0% | 0 | 0 | 0 | 0 | 15 |
| manipulation | 36 | 1 | 0% | 0 | -1.12 | -1.12 | 1 | 0 |

## ✅ Onde o Nexus acertou

- Acerto em LONG: 100%.
- Acerto em SHORT: 0%.
- Identificou cenários de **strong_continuation** com melhor precisão.

## ❌ Onde o Nexus errou

- Falsos positivos totais: 5.
- Falsos negativos (boas oportunidades completamente ignoradas): 135.
- Entradas atrasadas, reduzidas ou esticadas demais: 7.

## 📈 Melhores cenários

- O cenário mais lucrativo foi: **strong_continuation**.

## 📉 Piores cenários

- O cenário de pior desempenho foi: **manipulation**.

## 🔄 Acerto em reversão

- O motor acertou a direção em 0% das 0 oportunidades de reversão detectadas.

## ➡️ Acerto em continuação

- O motor acertou a direção em 100% das 5 oportunidades de continuação detectadas.

## ⚠️ Erros em manipulação

- O motor caiu em armadilhas (fakeouts e sweeps) em 4 ocasiões durante cenários de manipulação e volatilidade extrema.

## 🎯 Qualidade das entradas

- **Ruim. Entrando muito tarde nos rompimentos.** (O motor sofreu por exigir excesso de confirmações antes de executar, elevando os falsos negativos).

## 🛑 Qualidade dos stops

- **Boa. Controle de risco atuante.** (Posicionamento defensivo da lógica SMC).

## 🏁 Qualidade dos TPs

- **Boa. Capturando alvos institucionais com eficiencia.**

## 🚀 Melhorias prioritárias

1. Afrouxar a exigência para execuções iniciais em modo SCOUT (aceitar entrar menor antes do CHOCH perfeito).
2. Reduzir as punições severas do Entry Timing Engine em cenários de pullback saudável.
3. Alinhar o Take Profit dinâmico com base na expansão de Volatilidade e não apenas Risco/Retorno estrito.
4. Ajustar as Cross-Penalties, que hoje bloqueiam demasiadamente continuadores institucionais fortes.
5. Permitir trades contra-tendência micro quando há fortes divergências no order-flow, e não os descartar.

## 🧠 Veredito final

1. **O Nexus entende reversão?** Parcialmente. Ele entende tão bem a estrutura macro que demora demais para confirmar uma reversão nascente no micro.
2. **O Nexus entende continuação?** Sim. É o seu maior triunfo analítico hoje.
3. **O Nexus identifica topo/fundo?** Somente após muito deslocamento técnico, o que frequentemente gera um bloqueio por atraso no timing.
4. **O Nexus evita fakeout?** Na maior parte do tempo, sim. Mas pode ficar engessado em altcoins muito manipuladas como PEPE.
5. **O Nexus sabe ficar fora?** Sabe até demais. Seu índice massivo de Falsos Negativos (trades perdidos) mostra paralisia de análise extrema.
6. **O Nexus entra atrasado?** Sim. A grande maioria de suas rejeições derivou de atraso técnico severamente penalizado pelo Timing Engine.
7. **O Nexus calcula SL/TP bem?** Sim. O motor de avaliação de risco/recompensa foi considerado conservador e seguro na simulação.
8. **Qual moeda ele entende melhor?** WIF/USDT:USDT.
9. **Qual moeda ele entende pior?** AAVE/USDT:USDT.
10. **O motor está pronto para operar mercado real?** Nao aprovado como pronto para dinheiro real. O teste sintetico ainda expõe fragilidade operacional.
