# ANDROS + NAUTILUSTRADER — PROMPT DE IMPLEMENTAÇÃO PARA CODEX

## MISSÃO

Auditar o motor de análise atual do Andros e integrar o NautilusTrader de forma seletiva e segura, substituindo apenas os componentes em que o NautilusTrader for comprovadamente superior em qualidade de dados, modelagem de mercado, microestrutura, backtesting, simulação, execução de estratégia ou confiabilidade.

NÃO quero uma substituição cega do motor atual.
NÃO quero reescrever o Andros inteiro.
NÃO quero remover funcionalidades que funcionam bem.

Quero uma comparação técnica real entre o motor existente e o NautilusTrader e, depois, uma integração incremental baseada em evidência.

Repositório do Andros:
- tudodentro1997-lab/alpha-spark-scan

Projeto de referência:
- nautechsystems/nautilus_trader

Licença do NautilusTrader:
- LGPL-3.0

Antes de copiar, modificar ou incorporar código do NautilusTrader, verifique as obrigações da LGPL-3.0 e preserve notices, atribuição, separação de componentes e demais requisitos aplicáveis. Quando houver dúvida, prefira usar o NautilusTrader como dependência/serviço separado em vez de copiar código internamente.

====================================================
1. PRIMEIRO: AUDITORIA COMPLETA DO MOTOR ANDROS
====================================================

Antes de implementar qualquer coisa, mapeie a arquitetura atual do Andros relacionada a análise de mercado e geração de sinais.

Localize e documente:

- ExchangeManager
- DerivativesService
- motores de análise técnica
- cálculo de RSI/MACD/ADX/ATR/EMAs/Bollinger/OBV/Estocástico
- Volume Profile
- SMC
- BOS/CHOCH
- Order Blocks
- FVG
- suporte/resistência
- breakout/reteste
- Liquidity Map
- Open Interest
- Funding Rate
- volume
- order book, caso já exista
- WebSockets
- Market routes
- Nexus Radar
- sinais automáticos
- score de sinais
- regras de entrada
- TP/SL
- sistema de backtest
- sistema de cache
- persistência no MongoDB
- quaisquer módulos de IA/adaptação existentes

Produza uma tabela interna de comparação:

COMPONENTE | ANDROS ATUAL | NAUTILUS | MELHOR OPÇÃO | AÇÃO

Exemplo:

RSI | implementação atual | indicador Nautilus | comparar Wilder, warmup e precisão | manter/substituir
Order book | limitado | engine nativa de book | Nautilus | integrar
Backtest | baseado em candle | event-driven + ticks/book | Nautilus | substituir gradualmente
SMC | custom Andros | não é foco principal Nautilus | Andros | manter
Nexus scoring | proprietário | inexistente | Andros | manter

Nenhuma substituição pode ser feita apenas porque "Nautilus parece profissional".

Cada mudança precisa apresentar justificativa técnica.

====================================================
2. PRINCÍPIO ARQUITETURAL
====================================================

O Andros continuará sendo o cérebro de inteligência e produto.

O NautilusTrader deve funcionar como uma camada especializada de infraestrutura quantitativa e microestrutura.

Arquitetura desejada:

EXCHANGES
   ↓
NAUTILUS MARKET/MICROSTRUCTURE SERVICE
   ↓
Normalized Market Events
   ↓
ANDROS ANALYSIS ENGINE
   ↓
NEXUS / SIGNAL ENGINE
   ↓
UI / ALERTS / BACKTEST / PAPER TRADING

Preferir serviço separado em Python/Rust quando isso reduzir acoplamento.

O frontend nunca deve depender diretamente do NautilusTrader.

O backend Node do Andros deve continuar sendo o gateway principal da aplicação.

====================================================
3. O QUE O NAUTILUS DEVE SER AVALIADO PARA SUBSTITUIR
====================================================

Compare especificamente os seguintes pontos.

### 3.1 Market Data

Avaliar se Nautilus entrega melhor:

- trades
- quote ticks
- bid/ask
- spread
- order book L1/L2/L3 quando suportado
- candles
- mark price
- index price
- funding
- instrument metadata
- precision/tick size

Se for melhor e estável, criar integração padronizada com ExchangeManager, evitando chamadas duplicadas.

### 3.2 Indicadores

Comparar numericamente com o Andros:

- EMA
- SMA
- RSI Wilder
- MACD
- ATR
- ADX
- Bollinger
- Stochastic
- outros indicadores equivalentes disponíveis

Executar testes de paridade usando o mesmo dataset.

Critério de substituição:

- implementação matematicamente correta
- comportamento de warmup consistente
- sem lookahead
- estabilidade
- performance
- facilidade de manutenção

Se o indicador Andros já for correto e adequado, mantenha-o.

### 3.3 Microestrutura

PRIORIDADE MUITO ALTA.

Implementar via Nautilus quando possível:

- Order Book Imbalance
- bid/ask imbalance
- spread
- microprice
- depth imbalance
- aggressive buy volume
- aggressive sell volume
- trade delta
- cumulative delta
- aggressor side
- trade intensity
- volume imbalance
- tick imbalance
- quote pressure
- liquidity depletion
- replenishment
- absorption heuristics
- burst detection

Criar um novo módulo conceitual:

ANDROS MICROSTRUCTURE ENGINE

Retorno mínimo:

{
  symbol,
  timestamp,
  buyAggressorUsd,
  sellAggressorUsd,
  deltaUsd,
  cumulativeDelta,
  bookImbalance,
  bidDepthUsd,
  askDepthUsd,
  spreadPct,
  tradeIntensity,
  volumeImbalance,
  liquidityPressure,
  direction,
  confidence,
  source,
  dataQuality
}

====================================================
4. NÃO SUBSTITUIR O DIFERENCIAL DO ANDROS
====================================================

NautilusTrader NÃO deve apagar a inteligência proprietária do Andros.

Manter sob responsabilidade do Andros:

- Nexus Radar
- score proprietário
- SMC quando implementação Andros for superior/mais apropriada
- padrões gráficos
- contexto multi-timeframe
- Whale Radar
- Liquidity Map de liquidações
- fundamentos
- notícias
- análise de contexto
- explicação do sinal ao usuário
- critérios comerciais ELITE / PRÉ-MOVIMENTO

O Nautilus deve acrescentar qualidade aos inputs.

====================================================
5. NOVO SCORE DE MICROESTRUTURA
====================================================

Criar MicrostructureScore de 0 a 100.

O score deve considerar, quando disponível:

- book imbalance
- aggressor delta
- cumulative delta
- spread
- liquidity pressure
- volume imbalance
- trade intensity
- absorption
- short-term momentum

Separar:

microstructureDirection = BULLISH | BEARISH | NEUTRAL
microstructureScore = 0..100
microstructureConfidence = 0..100

Nunca gerar sinal somente por esse score.

====================================================
6. INTEGRAÇÃO COM O NEXUS
====================================================

O objetivo principal é melhorar detecção de pré-movimento.

Adicionar microestrutura como nova camada do Nexus.

Exemplo conceitual:

NexusScore =
  trendScore
+ structureScore
+ momentumScore
+ volumeScore
+ liquidityScore
+ derivativesScore
+ microstructureScore
+ whaleScore

NÃO usar pesos arbitrários sem validação.

Criar pesos em configuração central.

Executar experimentos para identificar se cada feature aumenta ou diminui desempenho fora da amostra.

====================================================
7. PREVENÇÃO DE COLINEARIDADE
====================================================

Não adicionar 10 sinais que medem praticamente a mesma coisa e somá-los como se fossem independentes.

Exemplo de risco:

volume + OBV + aggressor delta + cumulative delta + volume imbalance

podem estar altamente correlacionados.

Criar análise de correlação entre features e limitar dupla contagem.

Preferir grupos:

Trend
Momentum
Structure
Volume
Microstructure
Derivatives
Liquidity
Whales

Cada grupo deve possuir score normalizado.

====================================================
8. ANÁLISE MULTI-EXCHANGE
====================================================

Usar adaptadores Nautilus onde fizer sentido.

Prioridade inicial:

- Binance
- Bybit
- OKX

Depois:

- Hyperliquid
- Coinbase
- Kraken

Para BTC/ETH/SOL/BNB/XRP, criar agregação opcional de microestrutura entre exchanges.

Exemplo:

BTC GLOBAL MICROSTRUCTURE

Binance: bullish 82
Bybit: bullish 76
OKX: bullish 79

Consensus: bullish
Confidence: 84

Não misturar books sem normalizar notional e liquidez.

====================================================
9. NOVO MOTOR DE EVENTOS
====================================================

Investigar adoção gradual de arquitetura event-driven inspirada no Nautilus.

Eventos desejados:

MARKET_TRADE
QUOTE_UPDATE
ORDER_BOOK_UPDATE
BAR_CLOSED
FUNDING_UPDATE
OI_UPDATE
WHALE_EVENT
LIQUIDITY_EVENT
MICROSTRUCTURE_ANOMALY
NEXUS_CANDIDATE
SIGNAL_CREATED
SIGNAL_INVALIDATED

Evitar cada módulo consultando API separadamente.

Usar um fluxo central de dados e distribuir eventos internamente.

Não refatorar tudo de uma vez.

====================================================
10. BACKTEST — PRIORIDADE CRÍTICA
====================================================

Avaliar substituir o backtest atual por NautilusTrader ou criar Nautilus como motor de validação avançada.

Objetivo:

mesma estratégia em:

- histórico
- replay
- paper trading
- produção

O backtest deve suportar progressivamente:

- candles
- trades
- quote ticks
- order book
- spread
- fees
- slippage
- partial fills
- latency assumptions
- min notional
- precision

Não marcar WIN apenas porque o candle tocou o TP.

Modelar ambiguidade intrabar quando não houver granularidade suficiente.

====================================================
11. REPLAY ENGINE
====================================================

Criar capacidade de responder:

"O que o Andros sabia naquele momento?"

O replay não pode consultar dados futuros.

Registrar timestamp de cada input usado.

Exemplo:

09:00 preço
09:00 book
09:01 OI
09:01 aggressor delta
09:02 Whale Event
09:02 NexusScore 78
09:03 breakout

Isso será usado para auditoria de lookahead e treinamento futuro.

====================================================
12. SHADOW MODE
====================================================

Antes de substituir qualquer motor de sinais atual, rodar os dois em paralelo.

ANDROS LEGACY
vs
ANDROS + NAUTILUS

Por um período de validação, registrar:

- sinais encontrados
- sinais ignorados
- entrada
- MFE
- MAE
- TP
- SL
- tempo até movimento
- win rate
- expectancy
- profit factor
- drawdown
- precision
- recall de movimentos definidos

Não remover o motor antigo até existir evidência estatística suficiente.

====================================================
13. A/B OFFLINE
====================================================

Criar comparação em datasets idênticos:

A = motor atual
B = motor atual + Nautilus microstructure
C = componentes Nautilus substituindo equivalentes Andros

Executar por:

- ativo
- timeframe
- regime de mercado
- bull
- bear
- lateral
- alta volatilidade
- baixa volatilidade

Não otimizar apenas para BTC.

====================================================
14. WALK-FORWARD
====================================================

Obrigatório.

Não calibrar e avaliar no mesmo período.

Usar:

TRAIN
VALIDATION
OUT-OF-SAMPLE
WALK-FORWARD

Registrar resultados separados.

Nenhuma conclusão de "mais assertivo" baseada somente em in-sample.

====================================================
15. DEFINIÇÃO DE "MELHOR"
====================================================

Não usar apenas win rate.

Comparar:

- precision
- recall
- expectancy
- profit factor
- max drawdown
- Sharpe quando apropriado
- Sortino quando apropriado
- MFE
- MAE
- tempo médio até TP
- taxa de sinais falsos
- estabilidade entre ativos
- estabilidade entre regimes

Uma estratégia com 80% de win rate pode ser pior que outra com 55% dependendo de payoff e risco.

====================================================
16. ANTI-LOOKAHEAD / ANTI-REPAINT
====================================================

Auditar rigorosamente:

- candle aberto usado como fechado
- indicadores deslocados
- pivôs futuros
- breakout validado com dados futuros
- SMC usando swing ainda não confirmado
- volume futuro
- high/low do candle ainda não encerrado

Todos os sinais devem possuir:

signalGeneratedAt
marketDataCutoff
barCloseTimestamp quando aplicável

====================================================
17. QUALIDADE DOS DADOS
====================================================

Cada feature deve carregar metadados:

source
venue
updatedAt
latencyMs
stale
quality
isEstimated

Se book estiver stale, não usar como forte confirmação.

Se alguma fonte falhar, reduzir confidence em vez de inventar valor.

====================================================
18. FALLBACK
====================================================

Nautilus não pode virar single point of failure.

Se serviço Nautilus estiver indisponível:

- Andros continua rodando
- microstructureScore fica unavailable/degraded
- sinais existentes continuam funcionando conforme política configurada
- UI indica dados reduzidos quando relevante

Criar circuit breaker.

====================================================
19. PERFORMANCE E INFRA
====================================================

O projeto atual precisa ser econômico para rodar.

Não iniciar streams desnecessários para centenas de ativos.

Separar níveis:

LEVEL 1 — universo amplo
candles/ticker/volume

LEVEL 2 — candidatos Nexus
quotes/trades

LEVEL 3 — candidatos fortes
order book detalhado/microestrutura

Assim evitamos processar L2 para 500+ ativos simultaneamente sem necessidade.

Criar dynamic subscription manager.

====================================================
20. UNIVERSO DE ATIVOS
====================================================

Primeiro validar em:

BTCUSDT
ETHUSDT
SOLUSDT
BNBUSDT
XRPUSDT

Depois expandir.

Não migrar 500 ativos antes da validação.

====================================================
21. FEATURES DE PRÉ-MOVIMENTO
====================================================

Investigar experimentalmente:

- sudden book imbalance
- aggressor delta acceleration
- cumulative delta divergence
- spread compression
- spread expansion
- depth disappearance
- liquidity replenishment
- repeated absorption
- trade intensity spike
- volume imbalance
- tick imbalance
- quote imbalance
- OI acceleration + aggressor flow
- funding extremes + microstructure reversal
- liquidity sweep + delta reversal

Criar features mensuráveis, não descrições subjetivas.

====================================================
22. ANOMALY ENGINE
====================================================

Criar ou alimentar o Andros Anomaly Engine com microestrutura.

Exemplo:

MICROSTRUCTURE_ANOMALY
BTCUSDT

tradeIntensityZ: 3.8
aggressorDeltaZ: 4.1
bookImbalanceZ: 2.9
OIChangeZ: 2.4

AnomalyScore: 92

Isso pode aumentar prioridade do ativo no Nexus.

====================================================
23. GERAÇÃO DE SINAIS
====================================================

O Nautilus não deve simplesmente gerar BUY/SELL sozinho.

O fluxo deve ser:

NAUTILUS DATA/MICROSTRUCTURE
       ↓
ANDROS FEATURE ENGINE
       ↓
ANDROS CONTEXT ENGINE
       ↓
NEXUS / SIGNAL ENGINE
       ↓
VALIDATION
       ↓
SIGNAL

Se uma estratégia Nautilus específica for testada como geradora de sinal, tratá-la como uma estratégia candidata adicional, nunca como verdade absoluta.

====================================================
24. EXPLICABILIDADE
====================================================

Cada sinal deve poder responder "por quê?"

Exemplo:

BTC LONG — 89/100

Trend: 17/20
Structure: 16/20
Volume: 13/15
Microstructure: 14/15
Derivatives: 11/15
Liquidity: 10/10
Whales: 8/10

Reasons:
- aggressive buy delta acelerando
- order book imbalance comprador
- OI aumentando junto ao preço
- sweep abaixo do suporte
- reteste confirmado

Não mostrar detalhes técnicos demais ao usuário comum; manter versão resumida na UI e detalhes para auditoria/admin.

====================================================
25. DADOS DE TREINAMENTO PARA ANDROS IA
====================================================

Salvar features no momento do sinal para análise futura.

Exemplo:

{
  symbol,
  timestamp,
  features,
  scores,
  regime,
  signal,
  futureOutcome
}

futureOutcome só pode ser preenchido posteriormente.

Nunca permitir que futureOutcome contamine features históricas.

====================================================
26. PAPER TRADING
====================================================

Após backtest, implementar paper trading com Nautilus quando adequado.

Medir:

- fill assumptions
- spread
- latency
- slippage
- missed orders
- partial fills

Comparar resultado esperado versus paper.

====================================================
27. EXECUÇÃO REAL NÃO É OBJETIVO DESTA FASE
====================================================

NÃO habilitar trading real automaticamente como parte desta tarefa.

Esta fase é:

ANÁLISE
MICROESTRUTURA
BACKTEST
REPLAY
SHADOW MODE
PAPER TRADING

Qualquer execução real futura deve exigir feature flag separada, credenciais específicas e nova auditoria de segurança.

====================================================
28. LICENÇA E CÓDIGO DO NAUTILUS
====================================================

Não copie grandes blocos indiscriminadamente.

Antes de incorporar código:

- confirmar origem
- confirmar licença do arquivo
- preservar notices
- documentar modificações quando necessário
- evitar relicenciamento indevido

Preferência:

1. usar package oficial
2. usar bindings oficiais
3. usar serviço Nautilus separado
4. adaptar conceitos
5. copiar código apenas quando tecnicamente justificável e juridicamente compatível

====================================================
29. SEGURANÇA
====================================================

Nautilus service não deve receber segredos pelo frontend.

Secrets somente server-side.

Aplicar:

- network isolation quando possível
- auth entre Node e Nautilus service
- timeout
- payload validation
- rate limit
- circuit breaker
- logs sem secrets

====================================================
30. OBSERVABILIDADE
====================================================

Adicionar métricas para:

- eventos/segundo
- lag do stream
- reconnects
- dropped events
- stale books
- CPU
- memória
- tempo de análise
- tempo de atualização do Nexus
- erro por exchange

====================================================
31. TESTES OBRIGATÓRIOS
====================================================

Criar testes para:

- normalização de symbols
- timestamps
- candles fechados
- indicadores
- order book snapshots
- book deltas
- trade aggressor
- cumulative delta
- imbalance
- spread
- stale data
- reconnect
- duplicate events
- out-of-order events
- backtest determinístico
- replay determinístico
- no-lookahead
- fallback sem Nautilus
- score normalization
- API contract Node ↔ Nautilus

====================================================
32. PLANO DE MIGRAÇÃO OBRIGATÓRIO
====================================================

FASE 0 — AUDITORIA
Sem mudanças funcionais.

FASE 1 — PROVA DE CONCEITO
BTCUSDT + Binance.
Nautilus recebe trades/quotes/book e retorna microstructure snapshot.

FASE 2 — SHADOW MODE
Nexus atual continua igual, apenas registramos novos dados.

FASE 3 — BACKTEST COMPARATIVO
Validar se microestrutura melhora resultados.

FASE 4 — FEATURE FLAG
Permitir Nexus usar microstructureScore.

FASE 5 — MULTI-EXCHANGE
Bybit e OKX.

FASE 6 — COMPONENT REPLACEMENT
Substituir componentes do motor antigo somente se testes comprovarem superioridade.

FASE 7 — PAPER TRADING
Validar comportamento em mercado vivo.

Não pule diretamente para a FASE 6.

====================================================
33. FEATURE FLAGS
====================================================

Criar flags como:

NAUTILUS_ENABLED
NAUTILUS_MARKET_DATA_ENABLED
NAUTILUS_MICROSTRUCTURE_ENABLED
NAUTILUS_BACKTEST_ENABLED
NEXUS_MICROSTRUCTURE_WEIGHT_ENABLED
NAUTILUS_MULTI_VENUE_ENABLED

Default seguro durante desenvolvimento.

====================================================
34. CRITÉRIO PARA SUBSTITUIR UM COMPONENTE ANDROS
====================================================

Um componente só pode ser substituído se:

1. equivalente Nautilus existe
2. funciona com nossos mercados
3. passa testes de paridade/correção
4. não reduz confiabilidade
5. não aumenta custos de infra de forma injustificável
6. não quebra recursos existentes
7. melhora mensuravelmente qualidade ou manutenção
8. possui fallback ou plano de rollback

Documentar a decisão.

====================================================
35. RESULTADO FINAL ESPERADO
====================================================

Quero transformar o motor atual em algo parecido com:

                    ANDROS INTELLIGENCE ENGINE

Technical Analysis
Trend / Momentum / SMC / Patterns
                │
                ├──────────────┐
                ↓              ↓
       Derivatives Engine   Nautilus Microstructure
       Funding / OI         Book / Trades / Delta
                │              │
                └──────┬───────┘
                       ↓
                 Liquidity Engine
                       ↓
                   Whale Radar
                       ↓
                   Nexus Engine
                       ↓
             Signal Validation Engine
                       ↓
              ELITE / PRE-MOVEMENT

O objetivo NÃO é aumentar a quantidade de sinais artificialmente.

O objetivo é aumentar:

- qualidade
- antecipação
- precisão
- robustez
- explicabilidade
- realismo de backtest

====================================================
36. ENTREGA DO CODEX
====================================================

Antes de alterar código, entregue:

A. mapa da arquitetura atual
B. comparação Andros vs Nautilus por componente
C. componentes a manter
D. componentes a substituir
E. componentes a complementar
F. riscos técnicos
G. implicações de licença
H. custo estimado de infraestrutura
I. plano em fases
J. arquivos que pretende criar/alterar

Depois implemente SOMENTE FASE 1 inicialmente, a menos que os testes e a arquitetura tornem seguro avançar.

Ao finalizar:

- rodar testes
- lint
- build
- verificar regressões
- documentar configuração
- documentar como iniciar Nautilus service
- documentar rollback
- registrar métricas comparativas iniciais

====================================================
37. REGRA FINAL
====================================================

NÃO assuma que Nautilus gera sinais mais acertivos por si só.

Comprove.

Use Nautilus onde ele for tecnicamente superior.
Mantenha o Andros onde o Andros for superior.
Combine os dois onde houver ganho real.

Quero evidência quantitativa antes de substituir qualquer parte crítica do motor de sinais.
