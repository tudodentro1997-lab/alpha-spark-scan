# Backtest

## 2026-07-31 - Proveniencia obrigatoria no replay BTC 2025

- O passo de execucao do workflow deve receber e persistir `GIT_COMMIT` e `GIT_REF`, alem do hash da configuracao.
- Alteracoes no proprio workflow tambem podem disparar o replay em PR isolado, permitindo validar a branch sem merge na `main`.
- Resultado sem commit/branch identificaveis nao pode ser usado para calibracao, mesmo quando as metricas estiverem completas.
- O replay corrigido permanece com execucao 5m, decisao/analise 1h, `decisionSampleStep=1`, derivativos desabilitados e custos explicitos.

Links: [[replay_30d_90d]], [[score_e_filtros]]

## 2026-07-31 - Replay BTC 2025 corrigido concluido

- Fonte oficial Binance Vision Futures, BTCUSDT, ano civil de 2025.
- Por modo: 8.760 decisoes 1h e 105.120 candles de execucao 5m, com zero lookahead.
- Q1 repetido produziu o mesmo hash deterministico apos excluir somente campos de geracao.
- Conservador: 1.077 planos direcionais, 0 trades, contrafactual -21,06R e PF 0,9250.
- Cacador: 1.081 planos direcionais, 0 trades, contrafactual -8,31R e PF 0,9711.
- O contrafactual nao e PnL de carteira; os snapshots se sobrepoem e todos estavam bloqueados.
- Principal gargalo: `ENTRY_TOO_LATE_WAIT_PULLBACK` em mais de 72% dos planos validos, seguido do contrato `EXECUTION_ENGINE_NOT_READY`.
- Q3 foi fortemente negativo e Q4 fortemente positivo, evidenciando dependencia de regime.
- Veredito: instrumento aprovado; motor continua NO-GO para execucao automatica e recalibracao direta.

Relatorio: `docs/audits/replay_btc_2025_corrigido_2026-07-31.md`.

Links: [[replay_30d_90d]], [[execution_watcher]], [[entrada_stop_tp]], [[score_e_filtros]]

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

## Paridade operacional do Radar

- Processar todo candle de 5m no simulador de posicoes nao basta para validar o Radar.
- O replay precisa separar tres relogios: decisao/contexto, watcher persistente e microgatilho.
- Uma tese criada no relogio de decisao deve preservar `previousPlan` e ser reavaliada em cada candle fechado do relogio de trigger ate confirmar, invalidar ou expirar.
- O manifesto deve contar separadamente `positionExecutionTicks`, `watcherEvaluations` e `microTriggerEvaluations`.
- Um replay com watcher/microgatilho avaliados somente no timeframe macro nao pode ser usado para afirmar quantos trades seriam executados.

### 2026-08-01 - Replay BTC 2025 falhou na paridade do watcher

- `liveReplayEngine.js` entregou todos os candles 5m ao `TradeSimulator`, mas o `continue` do relogio de decisao impediu watcher e microgatilho de rodarem entre as analises de 1h.
- `buildExecutionWatcherDecision()` recebeu `previousPlan=null` em todos os pontos.
- O resultado de zero trades foi reclassificado como invalido para medir execucao operacional.
- Anti-lookahead, candles fechados e reprodutibilidade permanecem aprovados para os escopos que realmente foram testados.

### 2026-08-02 - Relogio operacional, 1m e semanal corrigidos em branch

- O replay passou a preservar teses e reavaliar watcher/microgatilho entre as decisoes de 1h.
- Em tick de decisao, a tese macro e atualizada antes do gatilho; a tese antiga nao e avaliada duas vezes no mesmo timestamp.
- O contrato `CLOSED_ONLY` preserva o ultimo candle fechado do microgatilho.
- O replay usa 1m historico real com limite equivalente ao live e 1w real; 5m deixou de ser proxy principal e 1d deixou de fingir ser semanal.
- Pullback usa `plannedEntry`; a direcao do hibrido so supera `NO_TRADE` depois de `allowed=true`.
- Q1 BTC 2025: 2.160 decisoes, 25.920 ticks 5m, mais de 21 mil microavaliacoes por modo, zero lookahead e zero erro de reanalise.
- Depois de microgatilho 1m confirmado e deduplicacao diagnostica de 60 minutos, houve 15 eventos por modo; 11 `LOSS_SL` no Conservador e 12 no Cacador.
- Zero trades permaneceu, mas agora por gates explicitos. O resultado ainda nao mede producao live porque derivativos historicos reais e gates finais nao estao completos.

Relatorio: `docs/audits/replay_operacional_causa_raiz_2026-08-02.md`.

## Risco Conhecido

- A suite completa `binanceExecutor.test.js` tem falhas legadas ligadas a `ExchangeRegistry` nao inicializado em alguns testes antigos.
- Em 2026-06-05, o replay Spot 90d com 100 USDT reprovou execucao automatica: melhor modo terminou em 98,72 USDT, PF 0,72, win rate 47,22%, lookahead PASS.
- Apos a separacao `directionBias`/`tradeQuality` e `riskPlanQuality`, novo replay Spot 90d em 2026-06-05 ainda reprovou execucao automatica: melhor modo terminou em 98,59 USDT, PF 0,77, win rate 45,45%, lookahead PASS. Houve melhora de PF no modo atual, mas nao lucro.
- Os relatorios estao em `audit_results/nexus_backtest_90d_realistic_final_2026-06-05/`.

Melhor um backtest honesto com resultado mediano do que um backtest bonito e falso.

### 2026-07-30 - Auditoria Comparativa 1.0 invalidada e instrumento corrigido

- A evidencia BTC 2025 anterior foi invalidada para calibracao: o replay pulava candles intermediarios de 5m, declarava 1h mas analisava 15m e usava `decisionSampleStep=4`.
- O workflow nao modifica mais o codigo durante a execucao e usa o commit solicitado.
- Execucao passou a ter relogio fixo de 5m, separado da decisao/analise em 1h.
- Entrada planejada precisa ser tocada; caso contrario o resultado e `NOT_FILLED`.
- MFE e MAE so contam depois do fill.
- Parcial seguida de stop nao recebe PnL inventado sem pesos explicitos de saida.
- Bloqueio sem TP nem SL dentro da janela e inconclusivo, nao acerto.
- Derivativos sinteticos ficam desligados no replay principal.
- Proxima validacao exige `decisionSampleStep=1`, fim fixo, hash de configuracao e novo replay BTC 2025.

Relatorio: `docs/audits/correcao_auditoria_comparativa_1.0.md`.

## Correcoes Registradas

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
