# Relatorio de Medias Moveis do Andros

Data: 2026-07-07

## 1. EMAs/MAs usadas hoje

- `EMA9`: usada em `movementLifecycleEngine`, `movingAverageContext`, agentes Nexus de continuacao/pullback por contexto, e servicos de inteligencia por mercado (`crypto/forex/stock/commodity`) como resumo rapido.
- `EMA21`: usada em `marketRegimeEngine`, `movementLifecycleEngine`, `preMoveIntelligenceEngine`, `macroCompass`, `movingAverageContext`, `TradeMonitorEngine`, prefilter/scanner e Nexus Agents como zona de valor/tendencia.
- `EMA50`: usada em `marketRegimeEngine`, `movementLifecycleEngine`, `macroCompass`, `movingAverageContext`, `TradeMonitorEngine`, `validationMap` e agentes Nexus como contexto de tendencia/valor.
- `EMA200`: usada em `marketRegimeEngine`, `macroCompass`, `movingAverageContext`, `TradeMonitorEngine` e `validationMap` como filtro macro/tendencia maior.
- `EMA12/EMA26/EMA9`: usadas dentro do `MACD` em `indicators.js`. Nao sao medias direcionais de contexto.
- `SMA20`: usada localmente em `smartMoney.js` para squeeze/Bollinger/Keltner; nao e media direcional operacional.
- `SMA200`: adicionada no contexto central para perfil `MACRO_BIAS`.

## 2. Onde sao usadas

- `backend/src/services/analysis/indicators.js`: fonte central segura de `calcEMA` e `calcSMA`.
- `backend/src/services/analysis/index.js`: agora constroi `result.maContext`, `result.multiTimeframeMAContext`, adiciona em `stages` e envia aos Nexus Agents em shadow.
- `backend/src/services/analysis/marketRegimeEngine.js`: calcula EMA21/50/200 internamente para regime, trend/reversal/continuation.
- `backend/src/services/analysis/movementLifecycleEngine.js`: calcula EMA9/21/50 para compressao, continuacao, late/chase e distancia da EMA21.
- `backend/src/services/analysis/preMoveIntelligenceEngine.js`: calcula EMA21/50 para pullback/valor/distancia.
- `backend/src/services/analysis/macroCompass.js`: calcula EMA21/50/200 para leitura macro BTC.
- `backend/src/services/nexusAgents/PriceActionAgents.js`: consome `marketContext.maContext` como contexto, nunca como gatilho unico.
- `backend/src/services/nexusAgents/BreakoutRetestAgent.js`: usa MA como contexto/warning em rompimentos.
- `backend/src/services/nexusAgents/MultiTimeframeBiasAgent.js`: prefere `multiTimeframeMAContext`, com fallback para `classifyBias`.

## 3. Necessarias

- `EMA9`: util para continuacao e compressao curta.
- `EMA21`: principal zona de valor para Radar Nexus, pullback e pre-movimento.
- `EMA50`: tendencia intermediaria e filtro de pullback/continuidade.
- `EMA200`: tendencia macro, risco contra tendencia e barreira.
- `SMA200`: util para macro/tradicional, especialmente `MACRO_BIAS`.

## 4. Redundancias

- `marketRegimeEngine`, `movementLifecycleEngine` e `preMoveIntelligenceEngine` recalculam EMAs separadamente. Isso nao foi removido para evitar alterar comportamento operacional.
- `cryptoIntelligenceService`, `forexIntelligenceService`, `stockIntelligenceService` e `commodityIntelligenceService` possuem `calculateEMA` local para resumo setorial. Proposta futura: migrar para `indicators.calcEMA` se esses modulos forem padronizados.
- `detailedReasoning.js` possui `calcEMA_Simple(50)` local. Proposta futura: trocar por `calcEMA` seguro.

## 5. EMA14/EMA24/EMA100

- `EMA14`: nao encontrada como media movel direcional.
- `EMA24`: nao encontrada.
- `EMA100`: nao encontrada como calculo ativo; existe apenas campo reservado `ema100` em `movingAverageContext.values`.

## 6. SMA200

Vale a pena manter. Ela foi adicionada apenas no perfil `MACRO_BIAS`, sem alterar score, sinal, execucao, Auto Signals ou Risk Guard.

## 7. Uso por agente

- `PullbackAgent`: EMA21/50 indicam zona de valor e ajudam a bloquear chase quando o preco esta esticado.
- `ContinuationAgent`: EMA9/21/50 ajudam a identificar organizacao/compressao; candle longe da EMA21 vira espera/pullback, nao entrada por EMA.
- `BreakoutRetestAgent`: EMA21/50/200 adicionam contexto; rompimento contra EMA200 gera warning.
- `ReversalAgent`: distancia de EMA21/50 ajuda exaustao, mas reversao ainda depende de sweep/reclaim/CHOCH/rejeicao.
- `LiquiditySweepAgent`: EMA21/50 medem retorno ao valor apos sweep, sem liberar entrada so por toque na media.
- `FalseBreakoutAgent`: EMA21/50/200 entram como barreira/contexto e warning perto da EMA200.
- `MultiTimeframeBiasAgent`: usa `multiTimeframeMAContext` quando disponivel; HTF contra reduz confianca/warning e nao bloqueia pre-movimento.

## 8. Riscos encontrados

- Recalculo duplicado de EMAs em motores diferentes pode gerar divergencia de leitura se thresholds mudarem separadamente.
- Alguns modulos antigos usam funcoes locais de EMA que retornam valor unico e nao array alinhado.
- `marketRegimeEngine` permite leitura macro mesmo sem EMA200 (`!ema200`), o que e aceitavel hoje por compatibilidade, mas deve ser explicitado em futuras refatoracoes.
- O modulo central nao busca dados externos e so calcula sobre candles recebidos. Candles marcados como abertos (`isClosed:false`, `closed:false`, `isFinal:false`) sao filtrados.

## 9. Alteracoes feitas

- Criado/validado `movingAverageContext.js` com perfis por tipo de analise.
- Adicionado `calcSMA` seguro em `indicators.js`.
- Integrado `maContext` e `multiTimeframeMAContext` ao resultado principal, `stages` e input shadow dos Nexus Agents.
- Atualizados Nexus Agents para consumir medias como contexto informativo.
- Corrigido `multiTimeframeMAContext.alignment.htfDirection` quando HTF nao esta disponivel.
- Filtrado candle explicitamente aberto no modulo central.

## 10. Alteracoes propostas, nao feitas

- Migrar calculos internos de `marketRegimeEngine`, `movementLifecycleEngine` e `preMoveIntelligenceEngine` para o contexto central com flag/canary.
- Remover `calculateEMA` local dos servicos de inteligencia por mercado.
- Trocar `calcEMA_Simple` de `detailedReasoning.js` por `indicators.calcEMA`.
- Adicionar `maContext` diretamente aos contratos visuais/relatorios quando a UI precisar exibir detalhes.

## 11. Testes criados

- `calcSMA` com padding alinhado e dados insuficientes.
- `buildMovingAverageContext` com dados insuficientes.
- Stack bullish/bearish.
- Preco longe demais da EMA21.
- Pullback perto da EMA21.
- Macro acima/abaixo da SMA200.
- Multi-timeframe alinhado/conflitante.
- HTF indisponivel mantendo direcao `MIXED`.
- Agente nao vira `EXECUTABLE` apenas por EMA.
- Candle aberto marcado nao entra no calculo.

## 12. Proximos passos

1. Rodar uma auditoria comparativa por amostra entre leituras antigas e `maContext`.
2. Se a divergencia for baixa, migrar primeiro `preMoveIntelligenceEngine` para consumir `maContext`.
3. Depois migrar `movementLifecycleEngine` e `marketRegimeEngine` com flag.
4. Expor no Radar Nexus somente campos explicativos: tendencia, zona de valor, distancia e warnings; nunca como promessa de entrada.
