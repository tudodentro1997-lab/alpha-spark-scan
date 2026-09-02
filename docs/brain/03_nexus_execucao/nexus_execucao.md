# Nexus Execucao

Nota de execucao do Nexus.

## Estado Atual Importante

- TEST automatico foi corrigido para usar pipeline real paper.
- Admin pode Futures.
- Publico deve ser Spot.
- Execucao Spot publica real ainda nao deve ser liberada sem executor isolado.
- Desde 2026-06-05, o Nexus separa `directionBias` de `tradeQuality`: acertar direcao nao significa liberar execucao se entrada, stop e alvo forem fracos.
- Desde 2026-06-09, o motor oficial tambem expõe `opportunityState` para separar `SCOUT_READY`, `REVERSAL_SCOUT`, `ENTRY_READY`, `FULL_EXECUTABLE` e `DATA_BLOCKED`.
- Desde 2026-07-02, execucao automatica so pode chamar o executor se o sinal tambem passar pelo contrato dos Sinais Automaticos (`auto_signal_feed`) com direcao, entrada, stop e TP1 validos.
- Desde 2026-07-03, o contrato dos Sinais Automaticos e a fonte oficial da fila do Nexus: sinal pronto na aba Sinais Automaticos vira candidato de execucao, sem exigir novamente o corte legado de `elite >= MIN_SCORE_ENTRY`.
- Desde 2026-07-03, os ciclos Futures que publicam o feed automatico (`scheduler_boot`, `scheduler_scan` e `futures_fast_discovery`) devem rodar com `executeNexus: true`; Spot publico e mercados tradicionais continuam sem execucao real.

## Funil Esperado

Sinal aprovado -> Risk Guard -> sizing -> ordem -> protecao -> trade no banco -> monitoramento -> fechamento -> journal.

## Regras

- Toda entrada precisa estar auditavel.
- Toda nao entrada precisa explicar motivo.
- TEST nao envia ordem real.
- REAL nao usa paper.
- Stop e alvo precisam ser coerentes com o regime.
- Score alto sem `riskPlanQuality` aceitavel nao deve virar trade executavel.
- `TRADE_QUALITY_POOR` deve bloquear execucao e manter a oportunidade apenas como observacao/watch.
- O Quality Gate deve avaliar o modo de execucao:
  - `FULL` exige `SINAL_FORTE` e `executionAllowed`.
  - `SCOUT` confirmado pode passar com `SETUP_BOM+`, zero hard blockers, entrada/stop/alvo validos e RR minimo de `1.0`.
- O Quality Gate nao pode apagar `scoutReady` antes do Hybrid Trigger quando os requisitos de scout seguro forem atendidos.
- `SCOUT_READY` deve ser tratado como estado de risco reduzido/paper ate que exista validacao estatistica.
- Add-on real em producao continua bloqueado ate replay/paper comprovar edge e existir trava por ativo, risco total, duplicidade e perda de estrutura.
- O Trigger Engine Futures admin usa uma tese congelada em 15m e prioridade operacional:
  - Futures: analise/criacao da tese em 15m; gatilho e possivel execucao somente em novo candle 5m fechado, ate 10 ativos prioritarios.
  - Spot publico sem execucao real: ciclo de 5 minutos, ate 3 ativos.
  - Spot nao deve consumir o lock compartilhado com frequencia suficiente para sufocar Futures.
- O executor automatico nao deve inventar plano: entradas vindas de scanner, Radar/Trigger ou scanner legado precisam ser convertidas por `buildAutoSignalExecutionContract()`.
- Se o contrato automatico falhar, registrar `AUTO_SIGNAL_CONTRACT_BLOCKED` e nao chamar `executeTrade`.
- O filtro legado de elite fica apenas como diagnostico (`legacyEliteSymbols`); ele nao deve impedir a tentativa de execucao de um Sinal Automatico pronto.
- Quando `strictSignalPlan=true`, o executor deve respeitar o stop/TP do sinal e nao recalcular alvos de SCOUT nem criar TP2/TP3 artificiais.
- O contrato dos Sinais Automaticos nao e permissao cega: antes de enviar ordem, o Nexus deve buscar preco atual e revalidar se a oportunidade continua igual o suficiente para executar.
- Essa revalidacao bloqueia a ordem se o sinal estiver velho, se o preco ja perdeu stop, ja atingiu TP1, ficou perto demais do alvo, ou se o RR ao vivo ficou abaixo do minimo configurado.
- Em modo REAL, rotinas privadas de saldo/posicao nao devem usar cliente publico sem chave. Se API key/secret nao estiverem carregadas, o executor deve pular sync privado, registrar aviso controlado e impedir consulta/ordem real.

## 2026-07-07 - Pausa da auditoria simulada para priorizar Andros IA

- `NEXUS_SIMULATED_AUDIT_ENABLED=false` pausa os timers de auditoria simulada Nexus (`monitorOpenSimulatedTrades` e fechamento diario).
- A mesma flag tambem blinda `registerSimulatedTradeFromSignal()`, `monitorOpenSimulatedTrades()` e `runDailySimulatedAuditIfNeeded()` dentro de `simulatedNexusAuditService.js`.
- Com auditoria off, o servico retorna `NEXUS_SIMULATED_AUDIT_DISABLED`, nao cria trade simulado, nao chama `exchange.fetchOHLCV`, nao fecha auditoria diaria e nao apaga historico.
- A pausa reduz chamadas de API usadas para acompanhar TP/STOP simulado e libera margem para coleta do Andros IA.
- Isso nao altera executor real, Risk Guard, Sinais Automaticos ou contratos de execucao.
- Para voltar a medir auditoria simulada, reativar a flag e reiniciar/refreshar o scheduler.

Links:
- [[regras_nexus]]
- [[backtest]]
- [[bugs_abertos]]
- [[bugs_resolvidos]]

## 2026-06-11 - RadarDecisionTrace para entrega auditavel

- O Radar Nexus precisa entregar uma trilha unica de decisao por ativo.
- `SCOUT_READY`, `WATCH`, `WAIT_PULLBACK`, `FULL_READY`, `BLOCKED` e `EXPIRED` devem ser explicaveis ao usuario.
- A trace deve carregar rota, scores, thresholds, RR, blockers, frescor da analise e restricao Spot/Futures.
- A trace deve ser montada explicitamente no service, nao por middleware generico do model.

Links:
- [[auditoria_radar_nexus_2026_06_11]]
- [[plano_correcao_radar_nexus_2026_06_11]]
- [[varredura_automatica]]

## 2026-06-12 - Verificacao operacional de entradas reais

- O Nexus REAL Futures foi confirmado ativo e executando.
- Entre 2026-06-11 e 2026-06-12, foram confirmadas entradas automaticas SCOUT em STG, NAORIS, NOT e COAI.
- Mensagem `Executando trade automatica` representa tentativa; a ordem so deve ser considerada aberta depois de `execution.success` e persistencia do trade.
- Bloqueios corretos observados: janela de risco `11:00 - 13:00 UTC`, pausa de 4h apos dois scouts perdedores, Quality Gate e `LATE_EXECUTION`.
- Falha de observabilidade: recusas do executor, limite simultaneo e bot inativo nao entram no `signal_journal`.
- O journal de 5.000 registros reteve menos de nove horas no volume observado.
- O reconciler repetiu que nao conseguia confirmar Stops fisicos, inclusive em trades que depois fecharam por SL.
- A prioridade e corrigir confirmacao de protecao e trilha de execucao antes de afrouxar filtros.

Links:
- [[verificacao_execucao_nexus_2026_06_12]]
- [[varredura_automatica]]
- [[bugs_abertos]]

## 2026-06-13 - Contrato de apresentacao do plano no Nexus Radar

- O painel deve separar autorizacao atual do plano tecnico:
  - `SCOUT_CANDIDATE`, watch e movimento em formacao: `Ainda nao entrar`.
  - `SCOUT_READY`: entrada pequena apenas, com multiplicador quando disponivel.
  - `READY_TO_EXECUTE`: plano pronto, sem transformar isso em garantia de resultado.
- Entrada, stop e primeira saida exibidos ao usuario devem vir de `executionPlan.levels`.
- `keyLevel` e `invalidation` podem orientar espera e cancelamento da tese, mas nao devem ser apresentados como ordem confirmada quando entrada/stop ainda nao existem.
- Nivel ausente deve permanecer explicitamente pendente; a interface nao pode fabricar alvo ou stop.
- O usuario deve receber tambem a confirmacao que falta, combinando rota esperada e blockers traduzidos.

Links:
- [[varredura_automatica]]
- [[bugs_abertos]]

## 2026-06-14 - Configuracao apos validacao

- Replay Futures de 90 dias reprovou execucao automatica: PF 0,55 no Conservador e 0,59 no Hunter.
- Score v2 e auto learner devem permanecer desligados.
- Guardrails de stop, alvo, Asset DNA, cooldown e publicacao permanecem ativos.
- O Nexus pode continuar em observacao/paper, mas nao esta aprovado para dinheiro real.

Links:
- [[calibracao_motor_sinais_2026_06_14]]
- [[backtest]]

## 2026-06-23 - Auditoria simulada dos sinais gerados

- `recordSignal()` agora alimenta uma auditoria simulada separada da execucao.
- Sinais com direcao, entrada, stop e TP validos criam `SimulatedNexusTrade` com status inicial `OPEN`.
- O monitor simulado roda a cada 1 minuto e fecha por `FECHADO_TP` ou `FECHADO_STOP`.
- O resumo diario fica em `NexusDailyAudit` e registra win rate, PnL percentual, melhor/pior trade, streaks e cortes por ativo, estrategia, timeframe e score.
- Essa auditoria mede a qualidade do sinal publicado pelo Nexus; ela nao mede fill real, slippage, taxa ou protecao na corretora.
- Nao usar esse resultado sozinho para liberar REAL. Ele serve para diagnosticar entrada, stop e alvo antes de qualquer decisao de execucao.

Links:
- [[nexus_dashboard]]
- [[backtest]]
- [[regras_nexus]]

## 2026-07-08 - Journal nao pode chamar plano incompleto de executavel

- Diagnostico operacional: o bot REAL Futures estava rodando em modo REAL, mas os ciclos recentes registravam `0 executaveis`; os sinais publicados eram majoritariamente `WATCHING`, `NEUTRAL`, `SETUP` ou pre-movimento.
- Foi encontrado caso de telemetria contraditoria: sinal com `signalStage=EXECUTABLE` e score alto, mas `setupType=NO_TRADE`, `stopLoss=0` e `takeProfit=0`.
- `signalJournal.buildSignalRecord()` agora valida geometria minima antes de marcar `isExecutable` ou `decisionStatus=EXECUTABLE`.
- Um sinal so fica executavel no journal se tiver direcao, entrada, stop e TP1 coerentes com LONG/SHORT e sem execution blockers.
- Se faltar plano operacional, o registro ganha `INCOMPLETE_TRADE_PLAN` e permanece publicado/monitorado, sem contaminar auditoria como entrada real.
- Essa mudanca nao afrouxa filtros e nao libera execucao. Ela melhora rastreabilidade para explicar por que o Nexus nao entrou.

Links:
- [[varredura_automatica]]
- [[execution_watcher]]
- [[entrada_stop_tp]]

## 2026-08-17 - Spot pessoal real separado do funil global

- O scheduler Spot publico continua com `executeNexus:false` e somente chama o executor pessoal depois de publicar o feed normal. Falha pessoal nao interrompe o scan publico.
- `PERSONAL_REAL` usa `Trade` com `userId`, `exchangeAccountId`, `marketType=spot` e `autoManage=false`; ele nao e entregue ao `TradeMonitorEngine` global de Futures.
- A execucao fica limitada a uma conta configurada no ambiente, uma posicao e contratos ja bloqueados pelos Sinais Automaticos. Nenhum agente shadow, score ou decisao de Radar passa a enviar ordem por essa integracao.

## 2026-08-19 - Separacao do monitor pessoal

- O scheduler exclui `executionScope=PERSONAL_REAL` do `TradeMonitorEngine` global e executa o monitor Spot pessoal a cada 30 segundos.
- O monitor continua reconciliando uma posicao aberta mesmo quando novas entradas foram desarmadas.
- O rollout nasce em `VALIDATION`, com teto de US$10 por compra e uma posicao simultanea. A promocao para 95% nao e automatica.
- Se `NEXUS_PERSONAL_SPOT_OWNER_UID` nao estiver definido, um unico administrador pode assumir a titularidade ao armar a configuracao persistida. Mais de uma configuracao armada e tratada como ambiguidade e nao executa.
- O frontend administrativo expoe conexao, teste Spot e armamento no Perfil, mas a rota backend continua sendo a autoridade e valida conta, permissao e feature flag.
