# Bugs Abertos

## 2026-07-31 - Replay BTC 2025 nao converte nenhum plano direcional em entrada

Severidade: ALTO
Status: ABERTO; EXIGE SHADOW PAREADO
Modulo: Execution Watcher / Hybrid Trigger / Timing

- No replay corrigido, cada modo processou 8.760 decisoes e mais de 1.070 planos direcionais validos, mas abriu 0 trades.
- Mais de 72% dos planos validos foram bloqueados por `ENTRY_TOO_LATE_WAIT_PULLBACK`; 94-98 chegaram a `SCOUT_READY`, mas terminaram como `EXECUTION_ENGINE_NOT_READY` no gatilho final.
- Forcar todos os planos bloqueados nao e solucao: o contrafactual anual ficou com PF abaixo de 1 nos dois modos.
- Corrigir primeiro o acompanhamento persistente de `WAIT_PULLBACK` e `SCOUT_READY`, usando reentrada propria e microgatilho 5m, sem remover blockers globalmente.
- Validar por shadow pareado, deduplicacao de evento, portfolio e walk-forward antes de mudar producao.

Evidencia: `docs/audits/replay_btc_2025_corrigido_2026-07-31.md`.

Links: [[execution_watcher]], [[backtest]], [[replay_30d_90d]]

## 2026-07-30 - Instalacao limpa nao reproduz toda a suite

Severidade: ALTO
Status: ABERTO
Modulo: Dependencias / Testes

- `npm test` interrompe quatro suites frontend porque `@testing-library/dom` nao e instalado como peer raiz.
- `yahoo-finance2` esta declarado em `package.json`, mas nao possui entrada raiz reproduzivel no lockfile instalado por `npm ci` neste worktree.
- O build frontend passa, mas a suite completa e imports backend dependentes de Yahoo nao sao reproduziveis somente com o lockfile atual.
- Corrigir em patch separado atualizando dependencias e lockfile por instalacao limpa, sem misturar com regras quantitativas do motor.

Links: [[infraestrutura]], [[testes_pre_lancamento]], [[backtest]]

## 2026-07-30 - Contrato contraditorio de TP matematico qualificado

Severidade: MEDIO
Status: ABERTO; FORA DO ESCOPO DO INSTRUMENTO
Modulo: Motor de analise / Entrada, stop e TP

- O teste `getAiSignal keeps qualified mathematical TP1 diagnostic-only without structural target` exige simultaneamente alvo matematico qualificado e bloqueio por alvo matematico nao executavel.
- A implementacao atual define `qualifiedMathematicalTP` somente quando nao existe bloqueio de execucao, tornando as duas expectativas incompatveis.
- Nao corrigir alterando threshold ou regra operacional sem contrato de produto e replay historico separado.

Links: [[entrada_stop_tp]], [[backtest]]

Este arquivo registra problemas, suspeitas e riscos que ainda precisam de auditoria ou correcao.

## Modelo

```md
## AAAA-MM-DD - Titulo

Severidade: CRITICO | ALTO | MEDIO | BAIXO
Status: ABERTO
Modulo:
Arquivo(s):
Descricao:
Impacto:
Como reproduzir:
Evidencia:
Plano de correcao:
Links:
- nome_da_nota_relacionada
```

## Lista Atual

### 2026-07-06 - Andros IA tem uma divergencia residual entre outcome salvo e recalc

Severidade: BAIXO
Status: ABERTO
Modulo: Andros IA Inteligente / Auditoria de outcomes
Arquivo(s): `backend/scratch/androsRealityAudit.mjs`, `backend/src/services/androsIntelligent/androsIntelligentBrain.js`, `backend/src/services/androsIntelligent/androsIntelligentService.js`
Descricao: A auditoria de realidade recalculou 1.238 timelines de cripto 15m e encontrou 1 divergencia residual: NEAR/USDT `start_up_move` de 2026-07-04T16:11:39Z estava salvo como inconclusivo, mas o recalc local classificou como falha.
Impacto: Baixo no agregado (99,92% de match), mas impede afirmar 100% de reproducibilidade dos outcomes historicos.
Como reproduzir: Rodar `node --use-system-ca backend/scratch/androsRealityAudit.mjs` e consultar `summary.mismatches.rows` no JSON gerado.
Evidencia: `audit_results/andros_reality_audit_2026-07-06/andros_reality_audit.json`.
Plano de correcao: Investigar se a divergencia veio de revisao/atualizacao de candle cache, arredondamento ou quantidade de candles no momento da resolucao; se necessario, congelar snapshot dos candles usados no outcome.
Links:
- [[andros_ia_inteligente]]
- [[backtest]]

### 2026-07-06 - Andros IA Inteligente com cobertura recente insuficiente para calibracao

Severidade: ALTO
Status: ABERTO
Modulo: Andros IA Inteligente / Motor de analise / Calibracao
Arquivo(s): `.env`, `backend/src/services/androsIntelligent/androsIntelligentConfig.js`, `backend/src/services/schedulerService.js`
Descricao: A auditoria de 2026-07-06 confirmou que o Andros possui base observacional relevante, mas a coleta recente estava baixa e o ambiente local usava `ANDROS_INTELLIGENT_MAX_ASSETS_PER_CYCLE=8`, abaixo do alvo documentado de 60 ativos por ciclo. O ultimo relatorio diario salvo era de 2026-07-03.
Status 2026-07-07: `.env`, `backend/.env` e `.env.example` foram alinhados para `ANDROS_INTELLIGENT_INTERVAL_MINUTES=2`, `ANDROS_INTELLIGENT_MAX_ASSETS_PER_CYCLE=120`, `ANDROS_INTELLIGENT_ASSET_CONCURRENCY=4` e `NEXUS_SIMULATED_AUDIT_ENABLED=false`. O universo fixo do Andros IA foi ampliado para 120 ativos deterministas. O bug permanece aberto ate confirmar que o backend em execucao foi reiniciado/refreshado e que a cobertura recente subiu nos snapshots/observacoes.
Impacto: A baixa cobertura recente e a concentracao da amostra podem levar a calibracao prematura do motor oficial com dados incompletos ou enviesados.
Como reproduzir: Consultar as colecoes `AndrosIntelligent*` no Mongo e comparar snapshots/observacoes recentes, relatorio diario mais recente e variaveis `ANDROS_INTELLIGENT_*`.
Evidencia: `audit_results/andros_calibration_2026-07-06/andros_calibration_audit.md`.
Plano de correcao: Ajustar cobertura operacional para 60 ativos por ciclo, garantir relatorio diario ativo, rodar pelo menos 7 dias com cobertura cheia e repetir auditoria antes de promover qualquer hipotese ao motor.
Links:
- [[andros_ia_inteligente]]
- [[score_e_filtros]]
- [[backtest]]

### 2026-06-25 - Play Billing real ainda nao valida recibo no backend

Severidade: CRITICO
Status: ABERTO
Modulo: Planos / Play Store / Billing
Arquivo(s): `src/lib/billing.ts`, `src/components/PricingModal.tsx`
Descricao: O frontend ja separa Android de web e bloqueia compra real no Android, mas ainda nao existe plugin nativo, produtos publicados no Play Console, restore purchases nem endpoint backend para validar recibo/token de compra.
Impacto: Nao e seguro conceder plano ou creditos via Android ate a compra ser validada server-side; liberar antes disso pode gerar fraude, plano falso ou reprovacao na Play Store.
Como reproduzir: Abrir o app em Android nativo e tentar assinar; o checkout e bloqueado com mensagem de Play Billing preparado, mas nao ativo.
Evidencia: `src/lib/billing.ts` retorna erro para `isAndroidNativeBilling()`.
Plano de correcao: Criar produtos no Play Console, instalar plugin/RevenueCat, implementar verificacao backend de recibo e restore purchases antes de liberar assinaturas Android.
Links:
- [[planos_e_creditos]]
- [[infraestrutura]]
- [[seguranca]]

### 2026-06-17 - Poluicao do Radar global por varreduras isoladas de usuarios comuns

Severidade: ALTO
Status: RESOLVIDO em 2026-06-25
Modulo: Sinais / Varredura / Radar
Arquivo(s): `backend/src/services/scanner/scannerV2.js`, `backend/src/services/scanner/radarService.js`
Descricao: Quando um usuário comum aciona uma varredura isolada HTTP (`isolated: true`), o scanner chama `radarService.addToRadar(analysis)` para todo candidato promissor encontrado.
Impacto: Sinais detectados em varreduras públicas sob demanda infectam a coleção global do Radar, fazendo com que o robô Nexus do administrador reavalie e possa abrir ordens automáticas indevidas na conta real do admin baseado nas buscas de usuários comuns.
Evidencia: Auditoria em `backend/src/services/scanner/scannerV2.js` (chamada a `addToRadar`).
Resolucao: `scannerV2.js` agora publica no Radar operacional somente em scans nao isolados. Registro completo em [[bugs_resolvidos]].
Plano de correcao: Não persistir análises no Radar global se a varredura for do tipo isolada ou disparada por usuários comuns.
Links:
- [[varredura_automatica]]
- [[nexus_execucao]]

### 2026-06-12 - Aba de Sinais ainda nao prova edge financeiro

Severidade: CRITICO
Status: ABERTO
Modulo: Sinais / Nexus / Backtest
Descricao: O motor tecnico encontra movimentos e possui regras reais, mas os replays 90d existentes continuam com retorno, Profit Factor e expectancy negativos.
Impacto: Nao e seguro prometer lucro ou liberar execucao automatica como estrategia validada.
Plano de correcao: Validar score, entrada, stop e TP por regime em walk-forward fora da amostra e somente aprovar execucao apos edge liquido consistente.
Links:
- [[auditoria_sinais_2026_06_12]]
- [[backtest]]

### 2026-06-12 - Analise por print sem baseline real de acuracia

Severidade: ALTO
Status: ABERTO
Modulo: Sinais / Print / Gemini
Descricao: O fallback seguro foi provado, mas o ambiente auditado nao possui `GEMINI_API_KEY`; nao foi possivel medir classificacao de tendencia, range, falso rompimento e pullback.
Impacto: A seguranca contra alucinacao melhorou, mas a qualidade visual do modelo permanece nao comprovada.
Plano de correcao: Rodar fixtures rotulados e amostra real com Gemini configurado, medir matriz de confusao, niveis inventados e taxa de `AGUARDAR`.
Links:
- [[auditoria_sinais_2026_06_12]]

### 2026-06-12 - Universo do scanner nao possui protecoes completas por ativo

Severidade: ALTO
Status: ABERTO
Modulo: Varredura automatica
Descricao: Nao existe filtro central comprovado para idade de listagem, stablecoins, tokens alavancados, profundidade minima de book ou politica por classe de ativo.
Impacto: Ativos estruturalmente inadequados podem consumir analise ou chegar ao Radar, principalmente quando o full scan usa fallback.
Plano de correcao: Criar politica de universo versionada com blacklist, idade minima, profundidade, spread obrigatorio e perfil de risco por classe.
Links:
- [[varredura_automatica]]
- [[auditoria_sinais_2026_06_12]]

### 2026-06-05 - Relatorios antigos do backtest Nexus contradizem metricas reais

Severidade: CRITICO
Status: ABERTO
Modulo: Nexus / Backtest / Auditoria
Arquivo(s): `backend/src/services/simulation/generate_nexus_reports.mjs`, `trades_nexus_backtest_90d.csv`, `nexus_backtest_raw_results.json`
Descricao: O gerador antigo escreve conclusoes otimistas sobre score, aprovacao e robustez, mas o CSV real auditado mostra 424 sinais, 61 wins, 349 losses, win rate de 14,39% e expectancy de -0,499R.
Impacto: Pode induzir decisao errada sobre liberar execucao automatica ou calibrar filtros com base em narrativa falsa.
Como reproduzir: Comparar textos gerados por `generate_nexus_reports.mjs` com agregacao de `trades_nexus_backtest_90d.csv`.
Evidencia: Auditoria em `audit_results/nexus_decision_audit_2026-06-05/`.
Plano de correcao: Reescrever gerador para derivar todas as conclusoes das metricas e invalidar relatorios quando o CSV nao tiver campos suficientes.
Links:
- [[backtest]]
- [[regras_nexus]]

### 2026-06-05 - Backtest Nexus antigo mede modo agressivo com blockers ativos

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Backtest
Arquivo(s): `backend/src/services/simulation/nexus_audit_runner.mjs`, `nexus_backtest_raw_results.json`
Descricao: O backtest bruto transforma score >= 50 em trade agressivo mesmo quando o motor tinha blockers como `RANGING_STRUCTURE`, `ENTRY_TOO_LATE_WAIT_PULLBACK` e `TARGET_ZONE_RR_TOO_LOW`.
Impacto: Mistura sinal executavel com watchlist/bloqueado e distorce win rate, drawdown e expectativa.
Como reproduzir: Agregar `nexus_backtest_raw_results.json.results[*].blockers`; ha 328 ocorrencias de `RANGING_STRUCTURE`.
Evidencia: `audit_results/nexus_decision_audit_2026-06-05/nexus_decision_audit.csv`.
Plano de correcao: Backtest oficial deve usar o mesmo pipeline do Radar + Hybrid Trigger + executor paper, preservando `WATCH`, `SCOUT`, `FULL` e blockers.
Links:
- [[backtest]]
- [[regras_nexus]]

### 2026-06-05 - Suite completa do binanceExecutor possui falhas legadas de registry em testes antigos

Severidade: MEDIO
Status: ABERTO
Modulo: Nexus / Testes
Arquivo(s): `backend/src/tests/binanceExecutor.test.js`, `backend/src/services/exchange/ExchangeRegistry.js`
Descricao: O teste especifico do TEST automatico passa, mas a suite completa do arquivo possui falhas antigas quando alguns testes legados dependem de registry nao inicializado.
Impacto: Pode dificultar validacao completa do executor.
Plano de correcao: Isolar mocks do ExchangeRegistry ou inicializar registry nos testes legados.
Links:
- [[regras_nexus]]

### 2026-06-07 - Trigger Engine frequentemente perde ciclos por sobreposicao

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Radar / Scheduler
Descricao: O Trigger Engine de Futures e Spot frequentemente ainda esta executando quando o proximo ciclo inicia, gerando `Ciclo trigger ignorado`.
Impacto: Reduz a frequencia efetiva de reavaliacao e pode perder gatilhos rapidos.
Plano de correcao: Medir tempo por ativo e etapa, limitar trabalho duplicado, reutilizar candles em cache e separar prioridades Futures/Spot.
Links:
- [[nexus_execucao]]
- [[varredura_automatica]]

### 2026-06-07 - Rate limit recorrente na Bybit reduz cobertura do Radar

Severidade: ALTO
Status: ABERTO
Modulo: Dados / Nexus / Radar
Descricao: Chamadas OHLCV da Bybit Futures atingem `Too many visits`, abrem o circuit breaker e deixam ativos sem candles suficientes.
Impacto: Parte dos ativos nao chega ao motor de analise e o Trigger Engine gasta tempo em chamadas que falham.
Plano de correcao: Aplicar rate limiter por exchange, cache compartilhado de OHLCV e backoff mais longo com exclusao temporaria da fila.
Links:
- [[api_exchanges]]
- [[nexus_execucao]]
- [[backtest]]

### 2026-06-05 - Risco de motores paralelos divergentes

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Analise manual / Varredura / Backtest
Descricao: Existe risco de logicas diferentes para analise ao vivo, varredura e backtest.
Impacto: Backtest pode validar logica diferente da usada pelo usuario real.
Plano de correcao: Auditar motores existentes e definir fonte de verdade.
Links:
- [[arquitetura_atual]]
- [[regras_nexus]]

### 2026-06-05 - Risco de lookahead bias no backtest

Severidade: CRITICO
Status: ABERTO
Modulo: Backtest
Descricao: Todo backtest precisa ser revisado para garantir que nao usa dados futuros.
Impacto: Resultado falso pode gerar confianca indevida.
Plano de correcao: Criar testes automaticos contra lookahead bias.
Links:
- [[backtest]]

### 2026-06-05 - Risco de candle aberto usado como confirmacao

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Varredura automatica
Descricao: Sinais baseados em candle aberto podem sumir ou inverter no fechamento.
Impacto: Repainting e falsos sinais.
Plano de correcao: Separar alerta em tempo real de confirmacao por candle fechado.
Links:
- [[regras_nexus]]

### 2026-06-05 - Risco de score inflado por indicadores correlacionados

Severidade: MEDIO
Status: EM TRATAMENTO
Modulo: Motor de analise
Descricao: Indicadores parecidos podem somar pontos repetidos para a mesma informacao de mercado.
Impacto: Score alto sem vantagem real.
Plano de correcao: Reestruturar score por familias independentes.
Atualizacao 2026-06-05: Adicionada camada `riskPlanQuality`, `directionBias` e `tradeQuality` no Nexus para separar direcao provavel de trade executavel. Ainda precisa replay 90d completo para confirmar melhora estatistica.
Atualizacao 2026-06-12: Os coeficientes do score direcional somam 110%. A tentativa de normalizar foi revertida na revisao adversarial porque alteraria thresholds operacionais sem replay A/B. Antes de mudar, comparar distribuicao de score, quantidade de sinais, PF, expectancy e drawdown fora da amostra.
Links:
- [[regras_nexus]]
- [[auditoria_sinais_2026_06_12]]
### 2026-06-11 - Radar pode misturar Spot e Futures por identidade baseada so em symbol

Severidade: CRITICO
Status: ABERTO
Modulo: Nexus / Radar / Banco de dados
Arquivo(s): `backend/src/models/Radar.js`, `backend/src/services/scanner/radarService.js`, `backend/src/routes/radarRoutes.js`
Descricao: O radar usava `symbol` como chave unica isolada, mas Spot e Futures podem compartilhar o mesmo simbolo normalizado.
Impacto: Um sinal Futures pode sobrescrever Spot ou vice-versa, afetando entrega ao usuario e permissao de mercado.
Plano de correcao: Usar identidade `{ symbol, marketType }` ou `_id` em buscas, updates, deletes e upserts; remover indice unico antigo de `symbol` no Mongo.
Links:
- [[auditoria_radar_nexus_2026_06_11]]
- [[plano_correcao_radar_nexus_2026_06_11]]
- [[varredura_automatica]]

### 2026-06-11 - Falta trilha unica de decisao do Radar ate o painel

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Radar / Painel
Arquivo(s): `backend/src/services/scanner/radarService.js`, `src/components/RadarPanel.tsx`
Descricao: A decisao passa por varias camadas, mas o usuario nao recebe uma explicacao unica de watch/scout/full/bloqueado.
Impacto: Dificulta auditar erros de analise, trigger, quality gate, permissao e entrega ao usuario.
Plano de correcao: Implementar `RadarDecisionTrace` explicita no service e expor resumo/diagnostico no painel.
Progresso em 2026-06-13: O painel passou a expor plano operacional com setup, entrada, stop/invalidation, primeira saida e confirmacao pendente usando `executionPlan`. A trace persistida e a explicacao completa de quality gate/permissao/entrega continuam abertas.
Links:
- [[plano_correcao_radar_nexus_2026_06_11]]
- [[nexus_execucao]]

### 2026-06-11 - Erro temporario de exchange pode pausar fase inteira do Radar

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Radar / Exchange
Arquivo(s): `backend/src/services/scanner/radarService.js`
Descricao: Backoff temporario de exchange pode interromper o ciclo da fase em vez de pular apenas o ativo com falha.
Impacto: Ativos saudaveis deixam de ser reavaliados e gatilhos rapidos podem ser perdidos.
Plano de correcao: Aplicar backoff por simbolo/endpoint quando possivel e continuar processando demais ativos.
Links:
- [[api_exchanges]]
- [[varredura_automatica]]

### 2026-06-12 - Bloqueios do executor nao entram no signal journal

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Radar / Auditoria
Arquivo(s): `backend/src/services/scanner/radarService.js`, `backend/src/services/signalJournal.js`
Descricao: Quando o Radar chega ao executor, mas `executeTrade()` retorna `success: false`, o motivo fica no documento Radar/log, mas nao e registrado no `signal_journal`. O mesmo ocorre para limite simultaneo e bot inativo.
Impacto: O usuario e a auditoria podem concluir que nenhum gatilho chegou ao executor, sem enxergar bloqueio horario, pausa de scout, `LATE_EXECUTION`, limite cheio ou Nexus desligado.
Plano de correcao: Registrar toda tentativa de execucao com estado `EXECUTION_BLOCKED`, codigo estruturado, motivo, horario de retomada quando houver e origem.
Links:
- [[verificacao_execucao_nexus_2026_06_12]]
- [[nexus_execucao]]

### 2026-06-12 - Signal journal perde historico de execucao em poucas horas

Severidade: ALTO
Status: ABERTO
Modulo: Nexus / Radar / Journal
Arquivo(s): `backend/src/services/signalJournal.js`
Descricao: O journal preserva apenas os ultimos 5.000 registros. Na medicao de 2026-06-12, isso representava cerca de 8,96 horas e 558 registros por hora.
Impacto: Trades reais saem rapidamente da auditoria corrente e geram falsa percepcao de que o Nexus nao executou.
Plano de correcao: Persistir eventos de decisao/execucao no Mongo e separar retencao de diagnostico detalhado da retencao de eventos operacionais.
Links:
- [[verificacao_execucao_nexus_2026_06_12]]
- [[nexus_execucao]]

### 2026-06-12 - Reconciler nao confirma Stop Loss fisico

Severidade: CRITICO
Status: ABERTO
Modulo: Nexus / Executor / Reconciler
Descricao: O reconciler repetiu `Nenhum Stop Loss confirmado` para STG, NOT e COAI depois da criacao das entradas. NOT posteriormente fechou por SL, indicando que a consulta de confirmacao pode nao enxergar a classe correta de ordem.
Impacto: O sistema nao consegue provar se uma posicao REAL esta protegida e bloqueia recriacao por receio de duplicar ordem.
Plano de correcao: Auditar endpoint/tipo de ordem usado para Stops Futures, reconciliar por order id/clientOrderId e criar estado explicito `PROTECTION_UNVERIFIED` com alerta operacional.
Links:
- [[verificacao_execucao_nexus_2026_06_12]]
- [[nexus_execucao]]

### 2026-06-12 - Radar repete tentativas durante bloqueios com horario conhecido

Severidade: MEDIO
Status: ABERTO
Modulo: Nexus / Radar / Executor
Arquivo(s): `backend/src/services/scanner/radarService.js`, `backend/src/services/binanceExecutor.js`, `backend/src/services/riskGuard.js`
Descricao: ZBT foi reenviado durante bloqueio horario e ARC/COAI durante pausa de scout, mesmo quando o horario de retomada era conhecido.
Impacto: Gera ruido, trabalho repetido e pressao adicional sobre scanner/exchange.
Plano de correcao: Aplicar cooldown por motivo ate o horario de retomada, mantendo retry curto apenas para bloqueios realmente transitorios.
Links:
- [[verificacao_execucao_nexus_2026_06_12]]
- [[varredura_automatica]]

### 2026-06-14 - Motor nao sustenta edge no replay de 90 dias

Severidade: CRITICO
Status: ABERTO
Modulo: Analise / Score / Nexus / Backtest
Descricao: Apos guardrails de stop, alvo, Asset DNA, publicacao e auto learner, o replay Futures de 90 dias terminou com PF 0,55 no Conservador e 0,59 no Hunter.
Impacto: O recorte lucrativo de 30 dias nao generaliza; liberar execucao automatica real tende a perder capital.
Plano de correcao: Decompor resultados por regime, setup, ativo, lado, horario, timing e motivo de saida; calibrar em treino e aprovar somente em holdout/walk-forward.
Atualizacao 2026-06-14: A triagem walk-forward de seis politicas SCOUT reprovou todas as variantes. O melhor recorte, somente pullback/reteste no Hunter, ficou em PF 1,01 e PnL +0,0481 nos holdouts, sem margem ou estabilidade suficientes. O proximo diagnostico deve focar gatilho de entrada por regime/timing, nao apenas bloqueio de categorias.
Links:
- [[calibracao_motor_sinais_2026_06_14]]
- [[backtest]]

### 2026-06-14 - Fundamental Score ainda nao possui calibracao historica

Severidade: ALTO
Status: ABERTO
Modulo: Analise Fundamentalista
Descricao: Os guardrails impedem recomendacoes perigosas, mas os pesos do Fundamental Score continuam heuristicas sem validacao contra snapshots historicos e resultados futuros.
Impacto: O score serve para triagem comparativa, mas nao prova capacidade de prever sobrevivencia, drawdown ou retorno relativo ao BTC.
Plano de correcao: Criar dataset temporal versionado, separar treino/holdout e medir calibracao, falsos positivos, drawdown e sobrevivencia em 30/90/180 dias.
Links:
- [[analise_fundamentalista]]
- [[backtest]]

### 2026-06-14 - Replay de execucao cobre apenas scouts e nao valida todo o funil

Severidade: ALTO
Status: ABERTO
Modulo: Backtest / Scanner / Nexus
Descricao: A validacao de 90 dias analisou dez simbolos, mas todos os 107/112 trades executados foram `SCOUT`, somente quatro ativos tiveram trades fechados, e o replay ignora Asset DNA, auto learner e selecao inicial do scanner.
Impacto: O replay e util para diagnosticar a politica de scout, mas nao prova qualidade da varredura, entrada FULL ou calibracao adaptativa.
Plano de correcao: Criar suites separadas de paridade para scanner, FULL, scout e modulos adaptativos; exigir cobertura minima por rota e ativo no relatorio.
Links:
- [[calibracao_motor_sinais_2026_06_14]]
- [[backtest]]
### 2026-08-01 - Replay nao acompanha watcher e microgatilho em 5m

Severidade: CRITICO
Status: CORRIGIDO NA BRANCH; AGUARDA MERGE E REGRESSAO 90D
Modulo: Backtest / Radar / Execution Watcher
Arquivo(s): `backend/src/backtest/liveReplayEngine.js`
Descricao: O replay processa candles 5m apenas no `TradeSimulator`, mas executa watcher e microgatilho somente quando `tick.shouldAnalyze` e verdadeiro. Com decisao 1h, oportunidades nao sao reavaliadas nos candles intermediarios. O replay tambem passa `previousPlan=null` em todas as chamadas do watcher.
Impacto: Estados `WAIT_PULLBACK` e `SCOUT_READY` nao evoluem como no Radar real; o resultado de zero trades e a taxa de conversao para entrada ficam tecnicamente invalidos.
Plano de correcao: Persistir teses por identidade de mercado, preservar `previousPlan`, reavaliar watcher/microgatilho em cada candle 5m fechado e adicionar testes de transicao entre decisoes macro.
Atualizacao 2026-08-02: implementado. O tick de decisao tambem deixou de avaliar a tese antiga antes da atualizacao macro. Smoke 7d e Q1 90d concluiram sem erro de reanalise.
Links:
- [[backtest]]
- [[execution_watcher]]
- [[replay_30d_90d]]

### 2026-08-01 - Direcao final conflita com early move e lifecycle

Severidade: ALTO
Status: ABERTO
Modulo: Motor de analise / Direcao / Entry Timing
Arquivo(s): `backend/src/services/analysis/decisionEngine.js`, `backend/src/services/analysis/entryTimingEngine.js`, `backend/src/services/analysis/index.js`
Descricao: No replay BTC 2025 Conservador, 265 de 1.077 teses direcionais tinham `earlyMove.direction` e `movementLifecycle.direction` opostos a decisao final. Foram classificados 885 casos como `TOO_LATE_WAIT_PULLBACK`; 785 tinham baixo `lateEntryRisk` no lifecycle e early move nao estendido.
Impacto: Autoridades internas podem discordar sem uma classificacao explicita de conflito; o timing pode bloquear uma tese com base em `plannedEntry` enquanto a saida publica mostra `entry` no preco atual.
Plano de correcao: Exportar as metricas completas de entry timing, medir a origem da direcao por familia e testar uma politica de conflito em shadow antes de qualquer mudanca de threshold.
Links:
- [[motor_visao_geral]]
- [[score_e_filtros]]
- [[entrada_stop_tp]]

### 2026-08-01 - Replay remove candle fechado do microgatilho

Severidade: CRITICO
Status: CORRIGIDO NA BRANCH; AGUARDA MERGE E REGRESSAO 90D
Modulo: Backtest / Micro Trigger
Arquivo(s): `backend/src/backtest/liveReplayEngine.js`, `backend/src/services/scanner/hybridTrigger.js`
Descricao: O replay entrega arrays compostos apenas por candles fechados, mas o microgatilho remove sempre o ultimo item com `slice(0, -1)`. O candle mais recente e valido e descartado.
Impacto: O gatilho e avaliado uma vela atrasado e pode perder rompimento, reclaim, deslocamento e expansao de volume.
Plano de correcao: Formalizar o contrato de entrada do microgatilho (`closed_only` ou `includes_open_tail`) e testar ambos sem alterar o comportamento live.
Atualizacao 2026-08-02: criado contrato `CLOSED_ONLY`; replay passou a usar 1m historico real. O smoke mostrou que o proxy de 5m superestimava confirmacoes.
Links: [[backtest]], [[execution_watcher]]

### 2026-08-01 - Pullback contrafactual usa preco atual em vez da zona planejada

Severidade: CRITICO
Status: CORRIGIDO NA BRANCH; AGUARDA MERGE E REGRESSAO 90D
Modulo: Backtest / Entrada / Pullback
Arquivo(s): `backend/src/services/analysis/smartMoney.js`, `backend/src/backtest/liveReplayEngine.js`, `backend/src/backtest/tradeSimulator.js`
Descricao: O motor retorna `entryPrice` no preco atual e `plannedEntry` na zona operacional. O replay prioriza `entryPrice`; ao simular pullback, a ordem pendente e criada no preco atual.
Impacto: Fill, risco, PF e expectancy dos pullbacks bloqueados nao representam o plano aguardado pelo motor.
Plano de correcao: Congelar a tese com zona e criar ordem pendente no nivel planejado somente quando o watcher confirmar que a tese continua valida.
Atualizacao 2026-08-02: replay usa `plannedEntry` para setups de pullback e mantem entrada corrente para continuacao. Teste focado passou.
Links: [[entrada_stop_tp]], [[backtest]], [[replay_30d_90d]]

### 2026-08-01 - Simulador perde outcomes de ordens pendentes

Severidade: ALTO
Status: ABERTO
Modulo: Backtest / Trade Simulator
Arquivo(s): `backend/src/backtest/tradeSimulator.js`
Descricao: Ordens pendentes expiradas, invalidadas antes do fill ou cujo TP foi atingido sem fill sao removidas sem registro `NOT_FILLED`. O limite diario e consumido na criacao, antes do preenchimento, e pendentes no fim do replay nao sao finalizadas.
Impacto: Funil, fill rate, limite diario e contagem de resultados ficam incorretos.
Plano de correcao: Criar ledger de pending outcomes, contar trade no fill e finalizar pendentes no encerramento do replay.
Links: [[backtest]], [[replay_30d_90d]]

### 2026-08-01 - Replay nao reproduz gates finais da producao

Severidade: ALTO
Status: ABERTO
Modulo: Backtest / Paridade de execucao
Arquivo(s): `backend/src/backtest/liveReplayEngine.js`, `backend/src/services/scanner/radarService.js`, `backend/src/services/autoSignalFeedService.js`, `backend/src/services/binanceExecutor.js`
Descricao: O replay abre apos watcher/hibrido e um Risk Guard simplificado. Producao ainda aplica Opportunity Quality Gate, contrato dos Sinais Automaticos, Risk Guard do executor e filtro de sessao.
Impacto: Mesmo depois de corrigir o microgatilho, o numero de trades simulados pode divergir do fluxo real.
Plano de correcao: Extrair contratos puros e reutiliza-los no replay, deixando I/O e ordem real fora da simulacao.
Links: [[backtest]], [[execution_watcher]]

### 2026-08-02 - Ausencia de derivativos ainda nao tem semantica propria no gate BTC

Severidade: ALTO
Status: ABERTO
Modulo: Backtest / Hybrid Trigger / Dados de fluxo
Arquivo(s): `backend/src/services/scanner/hybridTrigger.js`, `backend/src/backtest/liveReplayEngine.js`
Descricao: O replay principal desabilita derivativos corretamente, mas `flowScore=0` ainda conduz ao motivo `BTC_FLOW_CONFIRMATION_REQUIRED_55`. O relatorio nao distingue no codigo do gate entre fluxo realmente fraco e fluxo historico indisponivel.
Impacto: Zero trades no replay OHLCV-only nao pode ser projetado diretamente para o Radar live com CVD/OI/funding reais.
Plano de correcao: Adotar disponibilidade tri-state no gate, manter o estudo principal bloqueado como `FLOW_DATA_UNAVAILABLE` e executar ablation separada sem tratar ausencia como confirmacao.
Evidencia Q1: entre eventos microconfirmados bloqueados pelo gate de fluxo, 8/9 foram stop no Conservador e 7/7 no Cacador. Nao remover o gate globalmente.
Links: [[backtest]], [[execution_watcher]], [[api_exchanges]]

### 2026-08-02 - Deduplicacao de scouts ainda e apenas temporal

Severidade: MEDIO
Status: ABERTO
Modulo: Backtest / Relatorio
Arquivo(s): `backend/scripts/summarizeOperationalScoutReplay.mjs`
Descricao: O resumo agrupa mesma direcao e setup por janela temporal, mas ainda nao usa estrutura protegida, faixa de preco e tese para formar `economicEventId`.
Impacto: Contagens de oportunidades independentes podem variar conforme a janela de 30, 60 ou 240 minutos.
Plano de correcao: implementar deduplicador economico deterministico e manter observacoes originais ligadas ao evento primario.
Links: [[backtest]], [[replay_30d_90d]]
