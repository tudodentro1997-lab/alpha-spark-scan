# Score e Filtros

Nota especifica para scores, caps, thresholds, filtros hard/soft e bloqueadores.

## Principios

- Score nao pode inflar por indicadores correlacionados.
- Filtros devem ser separados por regime.
- Filtro global nao pode matar squeeze, reversao ou continuacao por exigir contexto errado.
- Score alto deve melhorar taxa de acerto em backtest; se nao melhorar, e score decorativo.

## Familias recomendadas

- Estrutura.
- Momentum.
- Volume/fluxo.
- Localizacao.
- Multi-timeframe.
- Risco/plano.
- Timing.
- Manipulacao/fakeout.

## Filtros hard

- Dados insuficientes.
- Candle futuro/lookahead.
- Candle aberto usado como confirmacao definitiva.
- Stop/TP invalidos ou invertidos.
- RR ruim sem justificativa.
- Liquidez/spread inaceitavel.
- Bloqueio Spot publico para short executavel.

## Filtros soft

- Score baixo.
- HTF parcialmente contra.
- Volume fraco.
- Entrada levemente atrasada.
- Mercado em range.
- Funding/OI suspeitos.

## Onde registrar

- Mudanca de threshold: esta nota.
- Mudanca de score por regime: esta nota + nota do regime.
- Mudanca de blocker operacional: [[regras_nexus]] ou [[nexus_execucao]].

## Registro de mudancas

### 2026-07-20 - Ausencia de fluxo nao e fluxo negativo

- `analysis/index.js` publica disponibilidade explicita de derivativos, order flow e CVD.
- Funding e OI permanecem `null` quando a fonte nao existe.
- `hybridTrigger.js` diferencia `BTC_FLOW_DATA_UNAVAILABLE` de `BTC_FLOW_CONFIRMATION_REQUIRED_55`.
- Em replay sem fluxo historico, a entrada nao e autorizada pelo guard, mas a ausencia nao vira evidencia bearish.
- Nao houve reducao de threshold. Liberar ausencia gerou cinco entradas pos-warmup com resultado aproximado negativo; a candidata foi rejeitada.

### 2026-07-11 - V1 normalizada e V2 permanentemente shadow

- Os pesos V1 somavam 1,10 e foram normalizados para 1,00 preservando aproximadamente a proporcao relativa.
- `validateWeightSum()` impede uso silencioso de pesos invalidos.
- `SCORE_CALIBRATION_V2_ENABLED=true` nao promove mais a V2; a candidata permanece somente em `shadowCandidate`.
- `shadowComparison` registra delta por analise, mas nenhuma conclusao de precisao foi feita sem replay concluido.
- Blockers passam por catalogo central com deduplicacao, severidade, autoridade e proxima acao.
- Relatorio: [[auditoria_reestruturacao_motor_andros_2026_07_11]].

### 2026-07-07 - Medias moveis como contexto, nao score operacional

- `movingAverageContext.js` passou a entregar `maContext` e `multiTimeframeMAContext` para auditoria e agentes em shadow.
- O score final, sinal final, Sinais Automaticos, Risk Guard e contratos de execucao nao foram alterados.
- EMA/SMA pode aumentar explicabilidade de tendencia, zona de valor, compressao e chase, mas nao libera entrada sozinha.
- Agentes podem reduzir agressividade quando preco esta muito longe da EMA21/EMA50, preservando a regra anti-FOMO/chase.
- Qualquer uso futuro em score oficial exige replay cronologico e walk-forward antes de mudar threshold.

### 2026-07-03 - Scoring puro para cenarios condicionais do Mapa de Validacao

- Criado `backend/src/services/analysis/validationMapScoring.js` como funcao pura e isolada para classificar cenarios condicionais LONG/SHORT em `STRONG`, `MEDIUM`, `WEAK` ou `INVALID`.
- O score usa blocos auditaveis: estrutura, alinhamento multi-timeframe, volume, volatilidade, risco/retorno, concordancia de indicadores e espaco ate liquidez.
- `riskReward` virou veto duro: R:R abaixo do minimo invalida o cenario mesmo com outros blocos fortes.
- `liquidityRoom` trata Volume Profile/POC como opcional e remove o peso da normalizacao quando ausente, evitando penalizar o setup por dado opcional indisponivel.
- Cada componente retorna `reason` em `breakdown` e tambem em `audit.calculationNotes`, preservando explicabilidade sem reexecutar o calculo.
- O modulo ainda nao altera `analyzeAsset()` nem libera execucao; ele prepara o criterio objetivo para o futuro `generateValidationMap`.

### 2026-07-03 - Camada pura generateValidationMap

- Criado `backend/src/services/analysis/validationMap.js` com `generateValidationMap()` para montar o objeto puro do Mapa de Validacao Andros.
- A funcao recebe indicadores ja calculados em `marketData` e nao recalcula suporte, resistencia, ATR, RSI, MACD ou EMAs.
- A camada aplica guard clause para `tradeSignal.validated === true`, bloqueios de dados minimos, ATR anomalo, conflito RSI/MACD + tendencias e estrutura fraca.
- LONG e SHORT sao sempre avaliados como candidatos separados, com vetos auditaveis em `rejectedBecause`; cenarios simultaneos permanecem visiveis como zona de decisao.
- A saida ainda nao possui camada visual: `chartAnnotations` fica `null` ate o prompt especifico de renderizacao.
- O modulo foi adicionado ao script `npm test` junto com `validationMapScoring.test.js`.

### 2026-07-03 - Mapa de Validacao migrado para fontes oficiais do motor

- `generateValidationMap()` deixou de tratar `tradeSignal.validated` como criterio de entrada e passou a bloquear somente quando `signalStage` ja for `EXECUTABLE` ou `ENTRY`.
- A camada rejeita dados com `antiRepaintVerdict` diferente de `CLEAN`, preservando a regra de candle fechado/anti-repaint antes de montar cenarios condicionais.
- ATR nao e mais recalculado por `high-low` local; o mapa usa `marketData.atr`, percentil oficial quando existir, ou amostra explicita de `candle.atr`.
- Volume passou a aceitar `volumeData` bruto do motor oficial (`currentVolume`/`avgVolume`) antes de cair para `volumeState`.
- Estrutura usa `marketData.structure`/`analyzeMarketStructure` como fonte preferencial para tendencia, fase e regime; `swingStructure` fica como fallback.
- Multi-timeframe usa `multiTimeframeComposite` via `mtfAdapter.js`, evitando reinterpretar 1D/4H/1H de forma diferente do motor principal.
- Zonas oficiais de `zoneMap` passaram a ser preferidas para score, entrada, stop e alvo, mantendo `supportLevel`/`resistanceLevel` legados na saida para compatibilidade.
- O modulo segue sem integrar `analyzeAsset()` nem liberar execucao automatica; e uma camada pura de calculo/auditoria para o Mapa de Validacao.

## Links

- [[motor_visao_geral]]
- [[entrada_stop_tp]]
- [[backtest]]
- [[regras_nexus]]

## 2026-08-19 - Ranker historico operacional nao reproduzivel

- `opportunityQualityRanker.js` ainda possui `SETUP_STATS` e `SYMBOL_STATS` fixos sem dataset, periodo, commit, custos ou holdout rastreavel.
- Esses numeros alteram o quality score, adicionam blockers e participam do gate FULL/SCOUT; portanto nao sao apenas texto de interface.
- A auditoria recomenda retirar sua autoridade operacional ou gera-los por pipeline versionado com oportunidade unica, rota, regime, lado e validacao fora da amostra.
- Nenhum threshold ou score foi alterado nesta auditoria.

Link: [[auditoria_motor_analise_execucao_2026_08_19]].

### 2026-08-19 - Comparador neutro para o quality ranker

- O resultado operacional legado foi preservado para evitar alteração de entradas sem replay comparativo.
- A saída agora identifica os ajustes fixos como `legacyPriorAudit.source=LEGACY_UNVERIFIED`.
- `reproducibleShadow` recalcula score e estágio sem ajuste por ativo/setup e sem o blocker histórico de setup fraco.
- O shadow sempre retorna `operational=false` e `executionAllowed=false`; `wouldAllow` serve apenas para comparação.
- Próxima etapa obrigatória: substituir os priors somente após pipeline reproduzível por oportunidade única, custos, walk-forward e validação fora da amostra.
