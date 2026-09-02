# Backtest

Regras para backtest, replay e simulacao.

## Objetivo

Validar se analise manual, varredura automatica e Nexus conseguem identificar movimentos com consistencia, sem colar no futuro.

## Obrigatorio

- Sem lookahead bias.
- Usar apenas candles fechados ate o momento da decisao.
- Nao usar maxima/minima futura para definir entrada, stop ou alvo.
- Nao usar volume futuro para confirmar sinal.
- Se TP e SL tocarem no mesmo candle sem timeframe menor, usar regra conservadora.
- Incluir taxa, spread e slippage quando o teste avaliar execucao.
- Registrar metodologia, periodo, ativos e parametros.
- Deixar claro se o motor testado e o mesmo da producao.

## Metricas Minimas

- periodo testado;
- ativos testados;
- total de trades/sinais;
- win rate;
- profit factor;
- expectancy;
- max drawdown;
- stops;
- TPs;
- PnL realizado separado de MFE potencial;
- desempenho por setup;
- desempenho por timeframe;
- desempenho por ativo;
- oportunidades perdidas.

## Testes Obrigatorios

### 90 dias

Usar pelo menos 10 moedas e testar:

- varredura automatica;
- analise manual;
- Nexus;
- qualidade dos sinais;
- TP/SL;
- risco-retorno;
- falso positivo;
- oportunidades perdidas.

Validacao final deve usar `decisionSampleStep=1`. Valores maiores podem ser usados apenas para diagnostico preliminar e precisam ser rotulados como aproximacao.

### Walk-forward

Separar periodo de calibracao e periodo fora da amostra quando houver otimizacao.

### Comparacao com Producao

Confirmar se o motor usado no backtest e o mesmo usado no app ao vivo.

## Antes de Alterar Backtest

- Ler [[regras_nexus]].
- Verificar lookahead.
- Registrar alteracao em [[changelog]].
- Registrar decisao estrutural em [[decisoes_importantes]].

## Risco Conhecido

- A suite completa `binanceExecutor.test.js` tem falhas legadas ligadas a `ExchangeRegistry` nao inicializado em alguns testes antigos.
- Em 2026-06-05, o replay Spot 90d com 100 USDT reprovou execucao automatica: melhor modo terminou em 98,72 USDT, PF 0,72, win rate 47,22%, lookahead PASS.
- Apos a separacao `directionBias`/`tradeQuality` e `riskPlanQuality`, novo replay Spot 90d em 2026-06-05 ainda reprovou execucao automatica: melhor modo terminou em 98,59 USDT, PF 0,77, win rate 45,45%, lookahead PASS. Houve melhora de PF no modo atual, mas nao lucro.
- Os relatorios estao em `audit_results/nexus_backtest_90d_realistic_final_2026-06-05/`.

Melhor um backtest honesto com resultado mediano do que um backtest bonito e falso.

## Correcoes Registradas

### 2026-08-03 - Walk-forward shadow de qualidade do plano

- Criados `planQualityShadow.js`, testes e `auditPlanQualityShadow.mjs`.
- O avaliador usa somente trades congelados com zero lookahead e
  `decisionSampleStep=1`; nao recalcula nem altera o motor.
- Folds: 30 dias de treino, 15 dias de validacao e passo de 15 dias.
- Gates: minimo de cinco trades por fold, 30 trades agregados e tres folds
  elegiveis. Resultado Spot 90d: zero folds elegiveis para continuacao.
- Politicas observadas: baseline, TP1 estrutural, TP1/R >= 1,2, stop entre 0,8
  e 3 ATR, entrada nao late, distancia ate 1,5 ATR da EMA21 e combinacao.
- Todas ficaram `EVIDENCIA_INSUFICIENTE`; nenhuma alteracao quantitativa foi
  autorizada.
- Limitacao: pos-filtro de trades executados nao mede trades substitutos,
  capacidade liberada ou novos fills. Candidata futura ainda exige replay
  end-to-end, custos degradados, sensibilidade e teste cego.

Links: [[motor_continuacao]], [[entrada_stop_tp]], [[replay_30d_90d]].

### 2026-08-03 - Relogio de analise 15m separado da execucao 5m

- Corrigido `liveReplayEngine.js` para sempre processar cada candle fechado de
  execucao em `5m`, mesmo quando uma nova decisao e calculada somente em `15m`.
- Antes da correcao, usar `decisionTimeframe=15m` fazia o simulador ignorar os
  candles intermediarios de 5m entre duas decisoes, podendo perder TP ou stop.
- Criado `replayClock.js` com linha do tempo deterministica e teste que comprova
  seis ticks de execucao e somente dois ticks de decisao em uma janela de 30m.
- Os perfis novos mantem `decisionSampleStep=1`, `closedCandlesOnly=true`,
  `noLookahead=true` e `derivativesMode=disabled`.
- Smoke 7d BTC/ETH/SOL e replay 90d com 10 ativos terminaram `COMPLETE`, com
  decisao/analise `15m`, execucao `5m` e zero falhas de lookahead.
- O gate permanece `PARTIAL_PARITY`; os resultados nao representam o funil ao
  vivo completo sem prefilters, ranking, cooldown, watcher multi, trigger de
  producao, Risk Guard integral e contexto historico de fluxo/book/noticias.

Perfis:

- `backend/backtest/configs/spot_7d_3_assets_analysis15m_execution5m_v1.json`
- `backend/backtest/configs/spot_90d_10_assets_analysis15m_execution5m_v1.json`

Links: [[replay_30d_90d]], [[execution_watcher]], [[entrada_stop_tp]].

### 2026-08-02 - Contrato historico de fluxo e gate de paridade ao vivo

- Criado `historicalMarketContext.js` para fornecer funding, OI, aggTrades/CVD,
  snapshots de book, eventos macro conhecidos, sessao e liquidacoes estritamente
  no instante `asOfTime`.
- Dado ausente permanece `UNAVAILABLE/null`; zero so e aceito quando veio de uma
  fonte real. Proxies sinteticos continuam proibidos no baseline.
- Eventos macro historicos distinguem `knownAt` de `eventTime`, evitando usar um
  calendario que ainda nao era conhecido naquele instante.
- `historical-real` exige dataset local com `metadata.source`, `retrievedAt`,
  caminho e hash SHA-256 no manifesto.
- O motor aceita snapshots historicos por opcoes explicitas durante backtest;
  nenhuma busca de rede e liberada nesse caminho.
- Criado gate que classifica a rodada como `FULL_LIVE_PARITY` ou
  `PARTIAL_PARITY`. O baseline atual permanece parcial porque ainda nao reproduz
  prefilters, ranking, cooldown, contrato de publicacao, watcher `multi`, trigger
  `5m`, Risk Guard completo nem fills/rejeicoes da exchange.
- Criado contrato dos relogios reais: Autoscan 15m; Futures watcher 3m e trigger
  1m com alvo 5m; Spot watcher 3m30 e trigger 5m; execucao simulada 5m.
- Corrigido o simulador para continuar processando candles de execucao 5m mesmo
  quando o relogio de decisao for 1m.
- Smoke Spot 7d BTC/ETH/SOL: `COMPLETE`, `LOOKAHEAD=0`, gate
  `PARTIAL_PARITY`, tres trades por modo. As metricas financeiras nao validam
  edge; validam somente o instrumento e a honestidade do manifesto.

Artefato:

- `audit_results/replay_runs/spot_7d_3_assets_smoke_v1/2026-08-02T21-19-15-528Z_65af13d/run_manifest.json`

Links: [[api_exchanges]], [[replay_30d_90d]], [[decisoes_importantes]].

### 2026-08-02 - Perfis congelados e manifestos de replay

- Criados perfis versionados em `backend/backtest/configs/` e o runner `backend/scripts/runReplayConfig.mjs`.
- Cada rodada exige `endTime` fixo, `decisionSampleStep=1`, candles fechados, derivativos historicos desabilitados e custos declarados.
- O runner grava `run_manifest.json` com perfil integral, hash SHA-256 da configuracao, commit, ambiente, janela, hashes dos artefatos e resumo por modo.
- O replay agora registra de forma explicita `decisionTimeframe`, `analysisTargetTimeframe` e `executionTimeframe`; o motor recebe o timeframe de analise declarado pelo perfil em vez de usar `15m` fixo.
- Smoke Spot de 7 dias, BTC/ETH/SOL, encerrado com `LOOKAHEAD=0`. Houve somente tres trades por modo e PF abaixo de 1; a rodada valida o instrumento, nao e evidencia de edge.
- Limitação observada: importar o motor ainda tenta iniciar CVD se `CVD_DISABLE_AUTOSTART` nao estiver definido. O replay deve manter essa variavel ativa ate o bootstrap do CVD ser isolado.

Links: [[replay_30d_90d]], [[execution_watcher]], [[score_e_filtros]].

### 2026-06-10 - Avaliador compartilhado deixa de contar MFE como lucro em expirados

- `backend/src/services/sharedEvaluator.js` foi ajustado para que `EXPIRED` sem TP retorne `pnlR = 0`.
- `potentialPnlR` preserva o maior movimento favoravel observado, mas nao entra no PnL realizado.
- Em sinais com TP tocado, o PnL realizado passa a usar o alvo atingido em R, nao o maior MFE posterior.
- O avaliador periodico do Radar recalcula agregados de forma conservadora para nao confiar em `pnl` legado inflado.
- Esta regra deve ser mantida em qualquer backtest/replay futuro: MFE mede oportunidade/potencial, nao lucro.

Links:
- [[varredura_automatica]]
- [[regras_nexus]]

### 2026-06-14 - Guardrails aprovados, edge de 90 dias reprovado

- Replay Futures com 10 simbolos, decisao em 5m e `sampleStep=3` manteve `LOOKAHEAD=0`.
- Em 30 dias, o modo atual teve PF 1,73 no Conservador e 1,60 no Hunter.
- Em 90 dias, o mesmo motor caiu para PF 0,55 no Conservador e 0,59 no Hunter.
- O score v2 permaneceu sombra porque melhorou o Conservador, mas piorou o Hunter no teste comparativo de 30 dias.
- Resultado: correcoes de seguranca aprovadas; execucao automatica real reprovada.
- Revisao posterior confirmou que `sampleStep=3` era diagnostico preliminar, nao validacao final.
- A validacao corrigida usou `sampleStep=1` e bloqueios horarios compartilhados com producao.
- Resultado corrigido: Conservador PF 0,55 e Hunter PF 0,67; ambos continuam reprovados.
- Todos os trades foram scouts; scanner, entrada FULL, Asset DNA e auto learner ainda exigem validacoes proprias.

Relatorio:
- [[calibracao_motor_sinais_2026_06_14]]

### 2026-06-14 - Triagem walk-forward de politicas SCOUT

- Criado `backend/scripts/auditScoutPolicyWalkForward.mjs` com core testavel em `backend/src/backtest/scoutPolicyWalkForward.js`.
- Metodologia: quatro folds cronologicos, cada um com 30 dias de treino e 15 dias de holdout, passo de 15 dias.
- Integridade exigida pelo auditor: `LOOKAHEAD=0` e `decisionSampleStep=1`.
- Politicas testadas: baseline, somente alvo estrutural, sem continuacao crua, sem override de rejeicao, somente pullback/reteste e pullback/reteste com alvo estrutural.
- Todas as politicas foram reprovadas na triagem.
- Melhor recorte observado: `pullback_retest_only` no Hunter, PF 1,01 e PnL +0,0481 nos holdouts; resultado insuficiente e instavel.
- A triagem usa trades congelados e nao mede trades substitutos, capacidade liberada ou mudancas futuras do Risk Guard. Mesmo um candidato aprovado ainda exigiria replay completo end-to-end.

Comando reproduzivel:

```powershell
node backend/scripts/auditScoutPolicyWalkForward.mjs --input=audit_results/live_replay_binance_30d/live_replay_binance_30d_2026-06-14T13-37-31-919Z.json
```

Relatorio:
- `audit_results/live_replay_binance_30d/scout_policy_walk_forward_2026-06-14T19-03-55-949Z.md`

### 2026-06-18 - P0 de timing: reentrada obrigatoria reprovada

- O replay de 30 dias foi executado de forma pareada, com janela congelada, Futures, seis ativos, decisao em 5m e `decisionSampleStep=1`.
- `LOOKAHEAD=0` nos quatro modos.
- Exigir novo pullback para todo scout `SLIGHTLY_LATE` reduziu o PF Conservador de 2,14 para 1,07 e o Hunter de 1,67 para 0,95.
- A regra tambem reduziu trades, aumentou oportunidades perdidas e elevou o movimento perdido antes da entrada.
- O candidato foi reprovado e nao avancou para replay de 90 dias.
- O suporte de saida compacta foi adicionado ao script de 30 dias para preservar relatorios grandes sem `RangeError` de serializacao.
- A execucao automatica real continua reprovada; o recorte positivo de 30 dias nao substitui o replay historico de 90 dias com PF abaixo de 1.

Relatorio:
- `audit_results/p0_radar_2026-06-18/p0_validation.md`

### 2026-06-23 - Auditoria simulada ao vivo de sinais publicados

- Criado monitor persistente para medir sinais Nexus como trades simulados apos a publicacao do sinal.
- Fonte oficial: `recordSignal()` em `backend/src/services/signalJournal.js`.
- O trade simulado e criado somente no momento do sinal, usando plano congelado: direcao, entrada, stop e TPs.
- O monitor posterior usa candles/preco depois da abertura para fechar em `FECHADO_TP` ou `FECHADO_STOP`.
- Regra conservadora: se TP e stop forem tocados no mesmo candle sem granularidade menor, conta stop primeiro.
- O fechamento diario em `America/Sao_Paulo` salva `NexusDailyAudit` com win rate, PnL percentual, melhor/pior trade, streaks e cortes por ativo/estrategia/timeframe/score.
- Essa auditoria nao substitui replay historico de 30/90 dias; ela mede a performance operacional dos sinais publicados ao vivo.

Links:
- [[nexus_dashboard]]
- [[nexus_execucao]]
- [[regras_nexus]]

### 2026-07-06 - Auditoria de realidade dos numeros do Andros IA

- Criado `backend/scratch/androsRealityAudit.mjs` para verificar se os numeros do Andros IA sao reproduziveis a partir de MongoDB e candles fechados.
- Recorte: cripto 15m, eventos `start_up_move`, `pullback_trend_up`, `reversal_attempt_up` e `reversal_attempt_down`.
- Periodo auditado: 2026-06-29 a 2026-07-06, conforme timestamps das timelines do Andros.
- Regra anti-lookahead: indicadores ate snapshot da observacao/T0; outcomes recalculados somente com candles posteriores ao timestamp da observacao.
- Resultado: 1.238 timelines auditadas, 1.237 outcomes bateram com recalc (99,92%) e anti-lookahead passou em 100%.
- Nos longs promissores, `start_up_move` e `pullback_trend_up`, 764/765 bateram com recalc (99,87%).
- Divergencia residual: 1 evento `start_up_move` em NEAR/USDT de 2026-07-04T16:11:39Z mudou de inconclusivo salvo para falha no recalc local.
- Conclusao: os numeros sao materialmente reais/reproduziveis, mas continuam sendo memoria observacional; nao aprovam recalibracao do motor oficial sem replay pareado e walk-forward.

Relatorio:
- `audit_results/andros_reality_audit_2026-07-06/andros_reality_audit.md`

### 2026-07-20 - Paridade do replay e auditoria honesta de rejeitados

- `liveReplayEngine.js` preserva o watcher anterior por `marketType:symbol`.
- O replay usa series reais de `1m` e `1w`; derivativos ausentes ficam `available: false` e `null`.
- `replayInputBuilder.js` centraliza janelas fechadas, stub aberto e limites.
- `noLookaheadValidator.js` valida `1m` e `1w`.
- `rejectedTradesAnalyzer.js` exige plano congelado; sem plano retorna `NOT_EVALUABLE_MISSING_FROZEN_PLAN`, e sem desfecho retorna `INCONCLUSIVE` ou `NOT_FILLED` com `wasCorrectBlock = null`.
- `movementCaptureAnalyzer.js` estende episodios enquanto a rota direcional continua ativa.

BTC 2025: 525.600 candles 1m, 2.005 analises apos warmup, zero lookahead, -8,43R, PF 0,824 e zero entradas executaveis. O replay serve para comparar planos congelados e o funil corrigido, mas nao certifica paridade integral sem historico real de CVD/OI/funding e toda a cadencia do scheduler.

Links: [[auditoria_andros_btc_2025_2026_07_20]], [[execution_watcher]], [[entrada_stop_tp]].

### 2026-08-14 - BTC Futures 30d: tese 15m e execucao observada em 5m

- Perfil congelado V1: `backend/backtest/configs/futures_30d_btc_signal15m_trigger5m_shadow_v1.json`.
- Perfil V2 criado sem alterar o V1: `futures_30d_btc_signal15m_trigger5m_shadow_v2.json`.
- Janela: BTC/USDT Futures, 2026-07-01 a 2026-07-31 UTC, warmup de 60 dias, tese e decisao em 15m, acompanhamento de execucao em cada candle fechado de 5m.
- Integridade: `LOOKAHEAD=0`; historico de derivativos/CVD/book/noticias esta desabilitado. Portanto o resultado e `PARTIAL_PARITY`, nao equivalencia integral ao bot Futures ao vivo.
- Correcao do instrumento: `evaluateFrozenPlan` recebeu a politica `limit_touch_strict` para a auditoria V2. Um plano so e avaliado apos o preco tocar a entrada; toque simultaneo de entrada e stop/alvo fica `ENTRY_AMBIGUOUS_SAME_CANDLE`. O comportamento padrao anterior `assume_filled` foi preservado para compatibilidade.
- A auditoria Nexus versus Manual agora separa acerto de `LONG/SHORT` da classificacao `NO_TRADE`; nao pode mais chamar toda espera durante movimento de erro direcional nem declarar vencedor com denominadores diferentes.
- Replay operacional: zero trades liberados em ambos os modos. Logo, win rate, PF e PnL do bot executavel continuam sem amostra neste recorte.
- Auditoria de planos candidatos preenchidos: Conservador 104 TP antes do stop em 317 entradas nao ambiguas (32,8%) contra 109 stops (34,4%); Cacador 93 TP em 318 (29,2%) contra 116 stops (36,5%). Isso nao e PnL de carteira e nao inclui custos; e diagnostico bruto de geometria de entrada, stop e alvo.
- Principais bloqueios: `PLANO_SEM_SL_TP_VALIDO` (1.135), `ENTRY_TOO_LATE_WAIT_PULLBACK` (232) e janelas de risco UTC. Nenhum plano passou integralmente os gates de execucao.
- Conclusao: nao recalibrar thresholds nem liberar Futures a partir deste replay. Primeiro auditar por que planos estruturais faltam e por que o watcher nao promove candidatos validos.

Artefato: `audit_results/replay_runs/futures_30d_btc_signal15m_trigger5m_shadow_v2/2026-08-14T01-29-07-138Z_469d215/RESULTADO_RESUMIDO.md`.

Links: [[entrada_stop_tp]], [[execution_watcher]], [[regras_nexus]].

### 2026-08-03 - Diagnostico causal do replay Spot 15m/5m

- Snapshot `WATCH` sem score de scout nao deve ser contado como falha de criacao
  de plano operacional.
- `movementCaptureAnalyzer` v1 associa episodios a qualquer trade posterior do
  mesmo simbolo/direcao no horizonte. Sua metrica nao representa latencia real
  sem `economicEventId` ou hash causal do plano.
- No replay Spot 90d, o atraso real sinal->fill ficou em aproximadamente 3,5
  minutos, nao oito horas.
- Stops executados ficaram largos frente ao ATR 15m (mediana Hunter 2,99 ATR),
  enquanto TP1 ficou em 0,95R mediano. Nao apertar stop por intuicao; validar
  espaco estrutural e qualidade de alvo por setup em shadow/walk-forward.
- O simulador usa stop e parciais, mas nao replica fechamento antecipado por
  deterioracao do Trade Monitor. Nao usar esse replay para validar esse tipo de
  saida.

Relatorio:
- `audit_results/replay_runs/spot_90d_10_assets_analysis15m_execution5m_v1/2026-08-03T07-58-27-023Z_04f8f24/DIAGNOSTICO_ANALISE_15M_EXECUCAO_5M.md`

### 2026-07-15 - Relatorios Nexus deixam de fabricar conclusoes

- `periodicEvaluator.js` classifica cada agregado como `INSUFFICIENT_SAMPLE`, `EXPERIMENTAL`, `VALIDATED` ou `INVALIDATED`.
- Menos de 100 resultados fechados e sempre `INSUFFICIENT_SAMPLE`; sem resultados fechados, win rate e exibido como `N/A`.
- A quantidade de 300 resultados, sozinha, nao valida o motor: `VALIDATED` exige metadados de teste fora da amostra e estabilidade entre periodos.
- Resultados sao separados por `marketType` e `assetClass`; MFE permanece potencial e nao entra no PnL realizado.
- O gerador legado `generate_nexus_reports.mjs` foi reescrito para calcular win rate, PnL realizado, expectativa e profit factor. Notas, percentuais e aprovacao automatica fixos foram removidos.
- O gerador legado declara que nao comprova anti-lookahead, custos, estabilidade ou prontidao para execucao sozinho.
## 2026-08-03 - Medicao real do gatilho 5m para tese 15m

- O replay anterior com decisao 15m e execucao 5m processava TP/SL em cada candle 5m, mas ainda recalculava o gatilho apenas no tick de decisao 15m.
- `liveReplayEngine.js` agora pode ativar `signal15m5mShadow` para avaliar uma tese 15m em todo fechamento 5m, sem alterar os trades oficiais.
- Perfil V2 de smoke: `spot_7d_3_assets_signal15m_trigger5m_shadow_v2.json`.
- Perfil V2 longo preparado: `spot_90d_10_assets_signal15m_trigger5m_shadow_v2.json`.
- Smoke V2: zero lookahead; 159 teses por modo; 87 gatilhos no Conservador e 89 no Cacador.
- PF diagnostico antes de custos: 1,132 e 1,110. Esse numero nao inclui taxa/slippage nem gates de portfolio e nao aprova producao.
- Artefato: `audit_results/replay_runs/spot_7d_3_assets_signal15m_trigger5m_shadow_v2/2026-08-03T12-17-29-021Z_04f8f24/SIGNAL_15M_TRIGGER_5M_SHADOW_REPORT.md`.

Veredito: `SHADOW_IMPLEMENTED_RESEARCH_INCONCLUSIVE`.

### 2026-08-14 - Motivos reais do watcher no BTC Futures 30d

- Corrigida somente a classificacao diagnostica: observacao em `WATCH` nao e mais rotulada automaticamente como plano sem SL/TP.
- Principais motivos reais: entrada tardia aguardando pullback, score direcional insuficiente, estrutura lateral, tendencia 4h contraria e bloqueios de risco por horario.
- Shadow sem gates: Conservador -11,6459R/PF 0,5687; Cacador -16,5407R/PF 0,4831, antes de custos.
- Veredito permanece `PARTIAL_PARITY`: nao existem CVD, OI, funding, book e news guard historicos neste replay.
- Nenhum resultado autoriza mudanca de threshold ou execucao real.

### Resultado longo 90d

- A rodada V2 de 90 dias terminou `COMPLETE`, com zero lookahead.
- Conservador: 6.161 teses, 3.206 gatilhos 5m, PF diagnostico 1,593 e +0,165R medio antes de custos.
- Cacador: 6.140 teses, 3.261 gatilhos, PF diagnostico 1,660 e +0,183R medio antes de custos.
- O volume inclui repeticoes do mesmo movimento e nao aplica portfolio/custos; nao tratar como 3 mil trades independentes.
- Artefato: `audit_results/replay_runs/spot_90d_10_assets_signal15m_trigger5m_shadow_v2/2026-08-03T12-23-57-587Z_04f8f24/SIGNAL_15M_TRIGGER_5M_SHADOW_REPORT.md`.
- Novo veredito: `SHADOW_PROMISING_DEDUPLICATION_AND_COSTS_REQUIRED`.

### 2026-08-19 - Replay diagnostico atual do motor Futures

- O perfil congelado de 1 dia BTC concluiu 96 decisoes, zero trades e zero falhas anti-lookahead.
- O perfil de 7 dias BTC/ETH/SOL concluiu 672 decisoes por modo e somente 2 trades por modo; Conservador e Hunter tiveram o mesmo resultado.
- Os 2 trades positivos nao permitem estimar edge. O relatorio permanece `INSUFFICIENT_SAMPLE` para decisao de threshold.
- O movement capture associou 7 episodios a apenas 2 trades; deteccoes/episodios nao podem ser apresentados como ordens independentes.
- Principais blockers: entrada tardia, score direcional, range, RR de alvo e stop estrutural largo.
- O replay ainda e `PARTIAL_PARITY` porque derivativos historicos estao desativados.

Links: [[auditoria_motor_analise_execucao_2026_08_19]], [[score_e_filtros]], [[entrada_stop_tp]].

### 2026-08-19 - Integridade de oportunidades e relatórios

- O signal journal passa a persistir `opportunityId` estável e `snapshotId` por observação; IDs explícitos do Radar têm prioridade.
- A auditoria de oportunidades pendentes e a deduplicação de movimentos preferem `opportunityId` quando disponível.
- `movementCaptureAnalyzer` não pode mais atribuir o mesmo trade a episódios diferentes e expõe `uniqueExecutedTrades`.
- `performanceReport` usa `INSUFFICIENT_SAMPLE` abaixo de 100 trades fechados, `EXPERIMENTAL` sem amostra/holdout suficiente e `VALIDATED` somente com 300 ou mais e validação fora da amostra.
- Notas fixas, nota geral e aprovação automática para capital real foram removidas do veredito de auditoria.
- Dados antigos sem `opportunityId` continuam com deduplicação de fallback e não devem ser tratados como base integralmente corrigida.

### 2026-08-19 - Reauditoria pos-integridade

- Novo replay BTC Futures de 1 dia: 96 decisoes, zero trades e zero lookahead.
- Novo replay BTC/ETH/SOL Futures de 7 dias: 672 decisoes por modo, 2 trades por modo e zero lookahead.
- O movement capture agora associa somente 2 episodios executados aos 2 trades, mas ainda reporta 50 episodios favoraveis por identidade/fenda temporal aproximada. Eles nao sao 50 oportunidades independentes comprovadas.
- O journal vivo auditado continua com 1.000 registros sem `opportunityId`/`snapshotId`; a correcao de codigo ainda precisa ser observada apos restart/deploy.
- O shadow 5m possui 13.293 linhas e todos os outcomes estao pendentes; nao usar a quantidade como evidencia de acerto.
- Nao existem controles reproduziveis de momentum, compressao ou aleatorio pareado no backtest atual.
- Veredito: `INSUFFICIENT_SAMPLE` e `PARTIAL_PARITY`; nao recalibrar thresholds.

Artefatos:

- `audit_results/replay_runs/futures_1d_btc_15m_5m_operational_smoke_v1/2026-08-19T09-18-43-796Z_fd67638/`
- `audit_results/replay_runs/futures_7d_3_assets_analysis15m_execution5m_v1/2026-08-19T09-19-04-701Z_fd67638/`

Link: [[auditoria_motor_analise_pos_integridade_2026_08_19]].

### 2026-08-20 - Medicao viva nao esta apta a calibracao

- O relatorio atual possui 82 registros, 81 pendentes e um unico resolvido.
- O resolvido nao tinha stop/TP validos, mas foi agregado como loss de -3,3934R.
- Nao usar esse journal para recalibrar score, stop ou alvo ate validar elegibilidade, protecao e escala de R.
- Relatorio: [[auditoria_pesada_motor_analise_2026_08_20]].
