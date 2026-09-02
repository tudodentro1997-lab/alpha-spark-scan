# Auditoria pesada do motor de analise - 2026-08-20

## Identificacao

- Repositorio: `alpha-spark-scan`
- Branch auditada: `feat/andros-mobile-first-simple-pro-2026-08-05`
- Commit base: `26fa44dac57275ab3f7b71f4972135c3e9a2d4d7`
- Motor oficial: `backend/src/services/analysis/index.js`
- Estado do worktree: muito modificado; a auditoria preservou as alteracoes existentes.
- Escopo: LONG/SHORT/NO_TRADE, score, setup, entrada, stop, alvos, Autoscan, Radar, watcher, trigger, executor e medicao.
- Nenhum threshold, peso, sinal, Risk Guard ou executor foi alterado.

## Veredito executivo

O nucleo de analise possui componentes tecnicos bons, mas o fluxo operacional ainda nao possui uma unica autoridade confiavel de decisao.

- Motor tecnico isolado: INTERMEDIARIO/AVANCADO.
- Plano de trade: INTERMEDIARIO, com protecoes importantes e fallbacks perigosos.
- Radar e Autoscan operacional: FUNCIONAL COM RISCO.
- Medicao atual: INSUFICIENTE E PARCIALMENTE CONTAMINADA.
- Execucao automatica real: NAO APROVADA ate corrigir os P0.

O problema principal nao e apenas filtro rigoroso. Camadas posteriores podem mudar o significado da decisao central ou usar um plano diferente daquele criado no 15m.

## Fluxo real

1. `exchange.js` coleta OHLCV e marca `closeTime`/`isClosed`.
2. `analysis/index.js::safeSlice()` seleciona candles fechados.
3. `smartMoney.js` detecta estrutura, liquidez, OB, FVG, BOS, CHOCH e zonas.
4. `patternEngine.js` e `reversalDetector.js` adicionam padroes e evidencias de reversao.
5. `marketRegimeEngine.js`, `preMoveIntelligenceEngine.js`, `earlyMoveEngine.js` e `movementLifecycleEngine.js` classificam regime e fase.
6. `decisionEngine.js::buildDirectionalDecision()` calcula placares LONG e SHORT.
7. `smartMoney.js::getAiSignal()` cria direcao, entrada, stop e alvos.
8. `setupAwarePlanBuilder.js` adapta o plano ao setup.
9. Entry Timing, Late Entry, score e guards validam timing e qualidade.
10. `buildTradePlanContract()` e a decisao final liberam ou bloqueiam execucao cheia.

Depois do nucleo:

- Manual apresenta o snapshot e plano condicional.
- Autoscan aplica prefilter, ranking, analise 15m e uma rota separada 5m.
- Radar pode promover observacao, persistir tese, rodar watcher e microgatilho.
- Executor valida perfil, risco, direcao e protecao antes da ordem.

## Como LONG e SHORT sao decididos

`decisionEngine.js` usa familias com caps:

- estrutura: 30;
- localizacao: 16;
- fluxo: 18;
- momentum: 18;
- contexto HTF: 18.

O lado com maior placar vira `preferredDirection`. Blockers podem converter o candidato para `NO_TRADE`. Os minimos sao 45 de placar direcional e 8 de vantagem, reduzidos para 38 e 5 em contexto scout elegivel.

Pontos fortes:

- LONG e SHORT sao calculados separadamente;
- empate nao inventa direcao;
- caps reduzem inflacao por colinearidade;
- CHOP, timing tardio, alvo ruim, HTF contrario e risco estrutural podem bloquear;
- score final e ordinal, nao probabilidade.

Fragilidades:

- `inferSetupType()` classifica qualquer candidato restante como `CONTINUATION`;
- `hasLiveDirectionalMomentum()` usa percentuais fixos, sem ATR/ativo/timeframe;
- ausencia de zonas SMC ou vetor de regime recebe nota neutra positiva 62.

## Entrada, stop e take profit

### Entrada

- `entry` e o fechamento do ultimo candle de execucao.
- `plannedEntry` pode ser o ponto medio da zona.
- stop e RR sao normalmente calculados a partir de `entry`, mas outras camadas podem priorizar `plannedEntry`.

Risco: interface, Radar e executor podem interpretar entradas diferentes.

### Stop

Preferencias: zona operacional, estrutura protegida, swing, extremos locais e buffer ATR.

Protecoes boas:

- geometria LONG/SHORT validada;
- stop estrutural acima de 5% bloqueia em vez de ser artificialmente apertado;
- perfis diferentes por setup;
- stops fora do ruido podem ser reconstruidos ou rejeitados.

Risco: quando a geometria inicial e invalida, `smartMoney.js` pode forcar stop a 1%. Em alguns perfis, o setup-aware pode preservar esse stop como plano existente, apesar de ele nao ter origem estrutural.

### Take profit

Preferencias: liquidez estrutural/zona operacional, alvo setup-aware em R e alvo matematico diagnostico.

Protecoes boas:

- TP puramente matematico nao libera execucao sozinho;
- TP distante recebe limite por ADR;
- direcao do alvo e validada;
- primeiro alvo estrutural tem prioridade.

Risco: alvo `setup_aware` e reconstruido por multiplos de R e pode liberar execucao. Isso garante geometria, mas nao prova que existe suporte, resistencia ou liquidez real no preco.

## P0 - bloqueadores de execucao real

### P0-01 - FAST_5M pode executar plano proprio fora da tese 15m

Evidencias:

- `scannerV2.js:724` implementa `executeFast5mImmediately()`;
- `scannerV2.js:961` roda nova analise completa em 5m;
- `autoSignalTimeframePolicy.js:211-300` torna o plano 5m um scout executavel quando a direcao coincide com 15m;
- `scannerV2.js:1086/1142` chama o executor imediatamente;
- `scannerAutoSignalExecution.test.js:56` exige preferencia do FAST_5M sobre o contrato 15m;
- `.env` e `.env.example` usam `AUTOSCAN_5M_MODE=operational`;
- `NEXUS_FUTURES_15M_5M_SHADOW_ONLY` protege o Radar, nao essa execucao direta.

Impacto: 5m pode redefinir entrada, stop, TP e gestao; uma ordem pode sair antes da tese congelada 15m.

Correcao: remover execucao real de `scannerV2`, encaminhar FAST_5M ao Radar, executar apenas `buildFrozen15mExecutionSignal()` e aplicar a trava shadow a todas as rotas.

### P0-02 - Promocao do Radar transforma NO_TRADE em direcao consumivel

Evidencias:

- `radarService.js:148` promove antes de `buildOfficialRadarDecision()`;
- `promoteReversalFormationForRadar()` grava `rawSignal` LONG/SHORT em analise central NO_TRADE;
- `promoteEarlyMoveForRadar()` faz o mesmo em `radarService.js:1763`;
- `executionWatcher.js:466-471` aceita direcao de promocao ou plano anterior;
- Hybrid Trigger pode liberar SCOUT por `scoutReady` sem exigir execucao cheia;
- `binanceExecutor.js:1696-1706` autoriza scout por contrato separado.

Impacto: observacao contextual pode adquirir autoridade operacional sem nova decisao central.

Correcao: preservar `decisionSnapshot.rawSignal`, usar `radarBiasDirection`/`observationStage` e impedir que promocao crie plano, scout ou tese executavel.

## P1 - falhas altas

### P1-01 - Sweep sem alinhamento no Pre-Move

`preMoveIntelligenceEngine.js:308` considera qualquer sweep alinhado e adiciona ate 14 pontos. `movementLifecycleEngine.js:406` faz a verificacao direcional correta.

Impacto: sweep bearish pode fortalecer LONG e sweep bullish pode fortalecer SHORT.

### P1-02 - Direcao anterior preservada cedo demais

`resolveWatcherDirection()` retorna `previousPlan.direction` quando a leitura atual e NO_TRADE. Ha TTL e invalidacoes posteriores, mas a preservacao nao exige previamente mesma identidade, mesma tese, ausencia de lado oposto e validade completa.

### P1-03 - Prefilter remove ultimo candle por posicao

`exchange.js` fornece `isClosed`, mas `prefilter.js:325` usa `slice(0, -1)`. Se a fonte ja retornar so candles fechados, o Autoscan perde um candle valido e pode divergir do Manual.

### P1-04 - Fallback de stop a 1% pode parecer estrutural

`smartMoney.js:1435/1443` corrige silenciosamente stop invertido para +/-1%. O setup-aware pode preservar o valor se ele couber no perfil percentual.

### P1-05 - Alvo setup-aware mede R, nao necessariamente nivel real

`setupAwarePlanBuilder.js` reconstrui TP1/TP2/TP3 por R e o plano pode ser executavel. Falta validar obstaculos estruturais entre entrada e alvo.

### P1-06 - Setup ambiguo vira continuacao

`decisionEngine.js:78` retorna `CONTINUATION` para candidato nao classificado. Isso pode aplicar perfil de continuacao a tese ambigua.

### P1-07 - Metricas aceitam protecao invalida e escala errada de R

O journal possui `BTW/USDT` publicado como `WATCHING`, sem stop e TP, com `outcome=SL` e `pnl=-3.3934`. A reavaliacao atual classifica o registro como `INVALID_PROTECTION`, mas o relatorio ainda conta um loss de -3.3934R.

Causa:

- `resolveRealizedPnlR()` trata `LOSS` e `SL_SAME_CANDLE`, mas nao o valor exato `SL`;
- `compileStats()` agrega outcome antigo sem exigir elegibilidade e protecao valida.

Impacto: win rate e PnL do relatorio nao sao confiaveis.

### P1-08 - Fallback LONG em rotas auxiliares

- `scannerV2.js:215` usa `|| 'LONG'` em card de Radar;
- `botRoutes.js` transforma direcao ausente/invalida em LONG na execucao manual admin;
- o caminho automatico real valida depois, mas as rotas auxiliares nao sao fail-closed.

## P2 - consistencia e calibracao

- Sem zonas SMC ou vetor de regime, `scoreCalibration.js:84/108` retorna 62.
- Momentum usa 8%, 2,5% e 1,2% fixos, sem normalizacao por volatilidade.
- `entry` atual e `plannedEntry` da zona possuem semantica operacional ambigua.
- O Radar chama o microtrigger com 5m, mas nomes internos ainda falam em `klines1m`.

## Evidencia operacional atual

`radar_report_2026-08-20.json`:

- 82 registros;
- 81 pendentes;
- 1 resolvido;
- 0 wins e 1 loss reportado;
- 62 continuations, 13 pullbacks, 3 reversoes, 2 breakouts e 1 squeeze;
- status `INSUFFICIENT_SAMPLE`.

A amostra nao mede assertividade. O unico resolvido esta contaminado por protecao invalida e PnL incorreto.

## Validacoes

- 116 testes focados de direcao, score, regime, plano, watcher, trigger, qualidade, identidade e relogio: PASS.
- 68 testes de tese congelada, politica Futures, Autoscan 5m, executor e avaliador: PASS.
- Checks de sintaxe dos arquivos principais: PASS.
- Build Vite: PASS.
- Avisos: chunks grandes e Browserslist desatualizado.

Testes verdes provam o comportamento implementado, nao que a politica e correta. Alguns exigem explicitamente a rota FAST_5M imediata classificada aqui como P0.

Nao executado: suite completa, ordem real, replay novo 30/90 dias, E2E Binance e recalibracao.

## Ordem de correcao

### Fase 0 - contencao

1. FAST_5M em shadow.
2. Scanner nao chama executor.
3. Trava shadow cobre Radar e Autoscan.
4. Direcao ausente falha fechada.

### Fase 1 - autoridade unica

1. Snapshot central imutavel.
2. Separar `rawSignal`, `radarBiasDirection`, `productAction` e `executionDecision`.
3. Promocao de observacao nao cria scout executavel.
4. Validar identidade e validade antes de preservar direcao anterior.

### Fase 2 - contrato 15m/5m

1. Tese, entrada, stop e alvos somente do 15m.
2. 5m confirma gatilho fechado e nunca reescreve geometria.
3. Executar apenas sinal reconstruido pela tese congelada.

### Fase 3 - correcao tecnica

1. Sweep direcional unico.
2. Candles fechados normalizados uma vez.
3. Remover fallback generico de continuacao.
4. Stop percentual marcado `NON_STRUCTURAL_FALLBACK` ou bloqueado.
5. TP setup-aware validado contra zonas.

### Fase 4 - medicao

1. Excluir `INVALID_PROTECTION`.
2. Normalizar `SL` somente com risco valido.
3. Exigir elegibilidade operacional na estatistica.
4. Separar observacao, sinal, scout, ordem e trade.

### Fase 5 - validacao quantitativa

1. Replay 15m decisao + 5m execucao sem lookahead.
2. Custos, slippage e TP/SL no mesmo candle conservador.
3. Walk-forward por setup, lado, ativo e regime.
4. Shadow live com pelo menos 100 oportunidades elegiveis e 30-50 trades executaveis por setup.
5. So depois estudar thresholds e pesos.

## Criterios de aceite

- NO_TRADE nunca vira ordem por promocao.
- Scanner nunca chama executor direto para FAST_5M.
- 5m nao altera direcao, entrada, stop ou TP do 15m.
- direcao ausente sempre falha fechada.
- sweep so pontua lado compativel.
- Manual e Autoscan usam o mesmo ultimo candle fechado.
- stop executavel possui origem de invalidacao auditavel.
- TP setup-aware respeita obstaculos estruturais.
- registro sem stop/TP valido nao entra em win rate/PnL.
- replay, shadow e producao usam o mesmo contrato.

## Conclusao

O Andros entende varios elementos do mercado e possui protecoes melhores que um scanner simples. Ainda nao e possivel afirmar que os sinais sao assertivos porque a decisao central pode ser reinterpretada no Radar/Autoscan e a medicao viva nao e confiavel.

Primeiro corrigir autoridade, timeframe e medicao. Afrouxar filtros agora aumentaria o risco de sinais falsos.

Links: [[motor_de_analise]], [[entrada_stop_tp]], [[execution_watcher]], [[varredura_automatica]], [[backtest]], [[bugs_abertos]], [[changelog]].
