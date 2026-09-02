# Auditoria e Reestruturacao do Motor Andros - 2026-07-11

## Resumo

O motor oficial continua sendo `backend/src/services/analysis/index.js`.

Foram corrigidos problemas P0/P1 de matematica, autoridade, plano, estados publicos, MTF, mercados tradicionais e isolamento do Andros IA. Nenhuma evidencia permite afirmar que o motor ficou mais preciso.

## Problemas encontrados

### P0

1. Pesos da calibracao V1 somavam 1,10.
2. `SCORE_CALIBRATION_V2_ENABLED=true` promovia a V2 candidata sem validacao fora da amostra.
3. Validation Map criava stop/TP percentuais quando o plano real estava ausente.
4. Validation Map chamava direcao de executavel sem exigir `isExecutable` e plano aprovado.
5. TP matematico qualificado podia contar como alvo operacional.
6. A flag `ANDROS_AI_ENGINE_INTEGRATION_ENABLED` atravessava o Pre-Move, mesmo sem uso efetivo dos dados do Andros IA.

### P1

1. Market Regime, Movement Lifecycle e Pre-Move podiam expor fases diferentes sem estado canonico.
2. Blockers eram criados em mais de um modulo e chegavam sem catalogo central de autoridade, severidade e proxima acao.
3. Nao havia uma unica estrutura final responsavel por liberar `isExecutable`.
4. MTF somava direcao sem expor estado contextual de forca, extensao, exaustao e reversao em formacao.
5. Mercados tradicionais usavam `confidenceLevel` sem deixar explicito que a nota era pesquisa, nao probabilidade operacional.
6. A trace final nao provava de forma central que o Andros IA ficou fora da decisao.

## Correcoes implementadas

### Score

- Criado `SCORE_CALIBRATION_WEIGHTS`, soma validada em 1,00.
- Criado `validateWeightSum()` com erro `INVALID_SCORE_WEIGHT_SUM`.
- V1 corrigida permanece operacional.
- V2 permanece sempre shadow, mesmo se a variavel de ambiente estiver `true`.
- `shadowComparison` registra delta por analise e informa que promocao nao e permitida.

Pesos V1 normalizados:

| Bloco | Peso |
| --- | ---: |
| technicalConfluence | 0,1455 |
| directionalEdge | 0,1455 |
| regimeSpecificEdge | 0,1455 |
| executionTiming | 0,1455 |
| riskRewardQuality | 0,1090 |
| riskPlanQuality | 0,1000 |
| flowConfirmation | 0,0910 |
| dataIntegrity | 0,0360 |
| smcLifecycleQuality | 0,0820 |
| Total | 1,0000 |

### Autoridade final

Criado `backend/src/services/analysis/executionDecision.js` como contrato puro consumido pelo motor oficial. Ele nao busca dados, nao calcula indicadores e nao constitui motor concorrente.

Funcoes:

- `normalizeExecutionBlockers()`;
- `resolveCanonicalMarketState()`;
- `buildTradePlanContract()`;
- `buildFinalExecutionDecision()`;
- `buildDecisionTrace()`.

Somente `buildFinalExecutionDecision()` pode retornar `ENTRY_RELEASED` no novo contrato. A compatibilidade legada foi preservada.

### Blockers

- Criado catalogo `EXECUTION_BLOCKERS` com codigo, categoria, severidade, autoridade, mensagem e proxima acao.
- Duplicatas sao removidas e os blockers sao ordenados por severidade.
- `primaryBlocker` e `secondaryBlockers` ficam expostos separadamente.

### Plano de trade

- Criado contrato `tradePlan` aditivo com entrada, stop, targets, fontes, flags estruturais/matematicas, RR e aprovacoes.
- `planExecutionApproved` exige entrada, stop e pelo menos um alvo executavel validos.
- TP matematico e `MATHEMATICAL_PROJECTION`, `diagnosticOnly=true` e `executable=false`.
- Validation Map executavel usa somente niveis do `tradePlan` aprovado.
- Removidos fallbacks percentuais de stop e TP do ramo executavel do Validation Map.
- Campos legados continuam presentes e derivados do plano existente.

### Estado canonico e MTF

- `result.marketState` consolida regime, fase, direcao, autoridade, razoes e conflitos.
- Leituras por timeframe agora expoem `state`, `trendStrength`, `exhaustionRisk`, `reversalPressure`, `compressionPressure`, `timingQuality` e `evidence`.
- RSI extremo com momentum forte nao vira reversao automatica.
- RSI extremo com perda de MACD/ADX, rejeicao e extensao aumenta exaustao/reversal pressure.
- Conflito macro/micro produz `entryAction=WAIT`; nao inverte automaticamente a direcao.

### Estados publicos e trace

- Adicionados `publicStatus`, `publicLabel`, `publicExplanation`, `nextRequiredTrigger` e `invalidationCondition`.
- Estados novos: `NO_OPPORTUNITY`, `WATCHING`, `SETUP_FORMING`, `WAIT_TRIGGER`, `SCOUT_ONLY`, `WAIT_PULLBACK`, `ENTRY_RELEASED`, `BLOCKED`.
- `decisionTrace` e detalhada somente com `options.auditTrace=true`; no fluxo normal retorna resumo.
- `decisionTrace.androsIntelligentUsed=false` em todo caso.

### Mercados tradicionais

- Forex, acoes e commodities retornam `scoreType=TRADITIONAL_RESEARCH_SCORE`.
- `executionVenue=analysis_only`, `operationalCapability=ANALYSIS_ONLY` e `isExecutable=false`.
- `analysisDepth` informa blocos disponiveis, ausentes e qualidade de dados.
- Cripto usa `CRYPTO_OPERATIONAL_CONFIDENCE`, sem liberar execucao pela camada de Market Intelligence.

## Comparacao de scores

Antes: V1 somava 110% e superponderava todos os componentes.

Depois: a proporcao relativa foi normalizada para 100%. V2 continua shadow e cada nova analise registra `scoreDelta` e `absoluteScoreDelta`.

Nao existe amostra pos-mudanca suficiente para informar media, maximo ou mudancas de estado. O replay oficial de 30 dias nao concluiu dentro de 20 minutos; portanto nenhum numero foi inventado.

## Mudanca na quantidade de sinais

Nao mensurada com validade estatistica.

Efeito logico esperado, ainda nao apresentado como resultado historico:

- TP exclusivamente matematico deixa de liberar entrada.
- Plano sem stop/alvo aprovado deixa de ser executavel.
- V2 deixa de alterar producao por variavel de ambiente.
- Observacoes e setups continuam visiveis por `publicStatus`.

## Mudancas nos blockers

- Blockers repetidos passam a uma unica entrada.
- TP matematico recebe `MATHEMATICAL_TARGET_DIAGNOSTIC_ONLY`.
- Plano incompleto recebe `PLAN_EXECUTION_NOT_APPROVED`.
- Blocker principal e selecionado por severidade, sem apagar os secundarios.

## Resultados dos testes

- Novos contratos + Pre-Move: 27/27 passaram.
- Motor tecnico, regime, lifecycle, setup plan e Smart Money: 62/62 passaram.
- MTF contextual + Market Intelligence: 18/18 passaram.
- Pipeline manual + Validation Map + scanner policy: 26/26 passaram.
- Build Vite de producao: passou.
- Import do backend: `APP_IMPORT_OK`.
- ESLint somente nos arquivos alterados: passou.
- Lint global: falhou por 411 erros preexistentes fora do escopo, incluindo frontend e artefatos Android.
- `npm test`: interrompido no Vitest por dependencia ausente `@testing-library/dom`; os testes Node do backend nao chegaram a iniciar por esse comando.
- Execucao glob de todos os testes backend ficou viva por servicos/timers e foi interrompida sem resultado final; suites focadas foram executadas separadamente.
- Walk-forward local: nao gerou folds por janela insuficiente.
- Replay 30d, `sampleStep=1`: iniciou, criou cache de candles, mas excedeu 20 minutos sem gerar relatorio final.

## Compatibilidade

- Campos legados de score, sinal, entrada, stop e TP foram mantidos.
- Radar, Sinais Automaticos, Validation Map e frontend continuam recebendo os contratos anteriores.
- Novos campos sao aditivos.
- Andros IA Inteligente permanece observacional e isolado.
- Nenhuma execucao de mercado tradicional foi habilitada.
- Nenhuma mudanca em autenticacao, creditos ou WebSocket.

## Riscos restantes

1. Replay e walk-forward ainda nao provaram efeito em PF, drawdown, expectancy ou falsos positivos.
2. `index.js` continua grande e possui varios consumidores legados; migracao para o contrato final deve ser gradual.
3. Nem todos os blockers legados possuem descritor especifico; desconhecidos usam fallback seguro.
4. O lint global e a suite frontend continuam com dividas de infraestrutura.
5. A base do Andros IA continua insuficiente para recalibracao, conforme [[auditoria_suficiencia_andros_2026_07_11]].

## Proximos passos

1. Corrigir a infraestrutura de testes frontend (`@testing-library/dom`) em tarefa separada.
2. Tornar o replay 30d retomavel por checkpoints e concluir baseline/candidato com `sampleStep=1`.
3. Acumular telemetria de `shadowComparison` antes de avaliar V2.
4. Migrar consumidores para `publicStatus` e `finalExecutionDecision` sem remover campos legados.
5. Completar descritores dos blockers mais frequentes observados no journal.

Links:

- [[motor_de_analise]]
- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[multi_timeframe]]
- [[regras_nexus]]
- [[backtest]]
- [[auditoria_suficiencia_andros_2026_07_11]]
