# Bugs Abertos

## 2026-08-02 - Import do motor inicia CVD durante replay offline

Severidade: MEDIO
Status: ABERTO
Modulo: Backtest / CVD
Arquivo(s): `backend/src/services/analysis/index.js`, servico CVD e `backend/src/backtest/liveReplayEngine.js`
Descricao: Ao executar o replay, importar o motor tenta abrir o WebSocket do CVD mesmo com derivativos historicos desabilitados. O replay continua apenas quando `CVD_DISABLE_AUTOSTART=true` esta definido.
Impacto: aumenta tempo de boot, gera tentativas de rede e pode falhar por certificado sem afetar diretamente os candles do replay.
Plano de correcao: mover o start do CVD para bootstrap explicito do servidor e manter o motor puro/importavel em testes.
Links:
- [[backtest]]
- [[execution_watcher]]

## 2026-07-11 - Andros SQLite acumula observacoes sem gerar outcomes

- Evidencia: 36.126 observacoes e zero documentos nas colecoes locais `outcomes` e `timelines`.
- O ciclo chama `resolveOpenOutcomes({ limit: 300 })`, mas o backlog nao esta convertendo observacoes abertas em desfechos.
- Impacto: bloqueia qualquer recalibracao, MFE/MAE por evento e aprendizagem local verificavel.
- Escopo desta etapa: somente auditoria; nenhuma correcao operacional foi aplicada.
- Referencia: [[auditoria_suficiencia_andros_2026_07_11]].

## 2026-07-11 - Retencao e versionamento nao sustentam dataset de recalibracao

- Signal journal trunca para os ultimos 1.000 registros.
- Mongo expira snapshots em 7 dias, outcomes/timelines em 14 dias e agregados de estado em 30 dias.
- Snapshots atuais nao registram versao de motor, configuracao ou algoritmo.
- Impacto: impede reproducao de decisoes por versao e cobertura de multiplos regimes.
- Referencia: [[auditoria_suficiencia_andros_2026_07_11]].

Este arquivo registra problemas, suspeitas e riscos que ainda precisam de auditoria ou correcao.

## Modelo

```md
## AAAA-MM-DD - Titulo

Severidade: CRITICO | ALTO | MEDIO | BAIXO
Status: ABERTO | INVESTIGANDO | RESOLVIDO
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

### 2026-07-10 - Gmail SMTP rejeita senha de app e impede envio de OTP

Severidade: CRITICO
Status: ABERTO
Modulo: Auth / Login / Recuperacao de senha / E-mail
Arquivo(s): `backend/src/config/env.js`, `backend/src/services/auth/index.js`, `backend/.env`
Descricao: Teste local de SMTP com Nodemailer retornou `EAUTH` / `AUTH PLAIN`, indicando que o Gmail rejeita a senha de app configurada para envio de OTP e recuperacao de senha.
Impacto: Codigos de verificacao e recuperacao nao chegam ao usuario; login por e-mail com OTP/reset fica bloqueado quando depende de envio.
Como reproduzir: Executar verificacao SMTP com `nodemailer.createTransport(...).verify()` usando a configuracao carregada pelo backend.
Evidencia: `smtpOk=false`, `code=EAUTH`, `command=AUTH PLAIN`.
Plano de correcao: Gerar nova senha de app no Google para o remetente configurado, atualizar `GMAIL_PASS` no ambiente correto (`backend/.env` local e variaveis do deploy, se aplicavel) e reiniciar o backend. Confirmar com `smtpOk=true`.
Atualizacao 2026-07-10: `GMAIL_PASS` passou a ser normalizado sem espacos e o backend agora retorna erro claro para `EAUTH`, mas a credencial atual continua rejeitada pelo Gmail.
Links:
- [[auth_login]]
- [[seguranca]]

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

### 2026-07-28 - Legado Andros anterior ao historico V2 permanece sem outcome confiavel

Severidade: ALTO
Status: ABERTO
Modulo: Andros IA / Historico local
Descricao: As observacoes antigas foram gravadas sem status e nao possuem cadeia causal completa para reconstruir outcomes automaticamente sem risco de fabricar dados.
Impacto: O volume legado nao pode ser usado como amostra de calibracao; apenas dados V2 completos podem alimentar estatisticas confiaveis.
Plano de correcao: Parar o backend, fazer backup do SQLite, executar o migrador com confirmacao explicita para marcar o legado como `legacy_unresolved` e iniciar uma nova janela V2 monitorada.
Links:
- [[andros_ia_fluxo_de_aprendizado]]
- [[bugs_resolvidos]]

### 2026-07-28 - Eventos primarios Andros nao cobrem todos os timeframes coletados

Severidade: MEDIO
Status: ABERTO
Modulo: Andros IA / Cobertura estatistica
Descricao: O coletor calcula varios timeframes, mas a abertura de observacoes primarias continua concentrada em 15m para cripto e 1h para mercados tradicionais.
Impacto: Ainda nao e possivel responder com evidencia independente como cada indicador se comporta em todos os ativos e timeframes desejados.
Plano de correcao: Criar politica versionada de eventos por timeframe, com deduplicacao economica e limites de volume, somente depois de estabilizar a janela V2.
Links:
- [[andros_ia_fluxo_de_aprendizado]]

### 2026-07-10 - Andros IA possui outcomes conflitantes e estatisticas infladas

Severidade: CRITICO
Status: ABERTO
Modulo: Andros IA Inteligente / Aprendizado / Banco
Arquivos: `backend/src/services/androsIntelligent/androsIntelligentBrain.js`, `androsIntelligentService.js`, `androsIntelligentStatsService.js`
Descricao: Auditoria encontrou 96 outcomes com `confirmed=true` e `failed=true`, 564 observations inconclusivas sem outcome e LearningStats com 63.923 ocorrencias para apenas 3.353 timelines. Existem snapshots repetidos para o mesmo candle primario.
Impacto: Taxas de confirmacao, falha, MFE/MAE, estagios de amostra e qualquer recalibracao do Nexus podem ficar matematicamente invalidos.
Plano de correcao: Tornar outcome mutuamente exclusivo por ordem de toque, garantir snapshot unico por candle primario, tornar atualizacao de LearningStats idempotente e reconstruir as colecoes aprendidas a partir de dados limpos.
Links:
- [[auditoria_andros_ia_2026_07_10]]
- [[andros_ia_inteligente]]

### 2026-07-10 - Mongo Atlas bloqueia escrita do Andros IA por quota cheia

Severidade: CRITICO
Status: ABERTO
Modulo: Andros IA Inteligente / Infraestrutura / Banco
Descricao: Logs registram `you are over your space quota, using 512 MB of 512 MB. Writes are blocked on your cluster`. O scheduler continua tentando executar a cada dois minutos sem conseguir gravar.
Impacto: O Andros nao coleta nem aprende; o historico passa a ficar desatualizado e o retry recorrente gera ruido operacional.
Plano de correcao: Liberar espaco ou migrar armazenamento, pausar o scheduler ao detectar bloqueio de escrita e expor alerta de saude no painel admin.
Atualizacao 2026-07-10: escrita do Andros foi migrada para SQLite local. O item permanece aberto ate confirmar ciclos completos com candles publicos e adicionar alerta especifico para a quota Mongo global.
Links:
- [[auditoria_andros_ia_2026_07_10]]
- [[infraestrutura]]

### 2026-08-19 - Saida Spot por deterioracao analitica ainda nao foi promovida

Severidade: MEDIO
Status: ABERTO
Modulo: Execucao pessoal Spot / Monitor
Descricao: O monitor pessoal reconcilia OCO, saldo e fills, mas a saida antecipada por uma nova leitura de deterioracao do motor permanece desativada. A protecao operacional atual usa stop e take profit fisicos definidos no contrato inicial.
Impacto: O ativo pode ser mantido ate o stop mesmo quando uma nova analise posterior indicar enfraquecimento antes da invalidacao estrutural.
Plano de correcao: Depois dos ciclos reais de validacao mecanica, testar em replay/shadow uma regra de saida baseada somente em candle fechado e decisao oficial, comparando contra a OCO original antes de permitir venda automatica antecipada.
Links:
- [[spot_vs_futures]]
- [[trade_monitor]]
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
Status: RESOLVIDO EM CODIGO EM 2026-07-15; relatorios antigos permanecem invalidos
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
Status: RESOLVIDO EM CODIGO EM 2026-07-15; migracao Mongo pendente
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

### 2026-07-14 - Nexus Alpha ainda nao tem base de oportunidades unicas para provar antecipacao

Severidade: ALTO
Status: ABERTO
Modulo: Radar / Scanner / Backtest
Descricao: Antes da correcao inicial, o Radar identificava registros apenas por `symbol` e atualizacoes nao possuíam identidade de oportunidade/snapshot suficiente para medir antecipacao sem duplicar observacoes.
Impacto: Nao e possivel afirmar que o Nexus encontra movimentos nascentes, nem comparar com controles momentum/compressao, com os dados antigos.
Plano de correcao: Aplicar a migracao de identidade apos dry-run, persistir snapshots metricos e executar replay/walk-forward separados por rota, ativo e regime.
Links:
- [[auditoria_nexus_alpha_pre_movimento_2026_07_14]]
- [[backtest]]

### 2026-08-05 - Build Vite bloqueado por acesso ao OneDrive

Severidade: MEDIO
Status: ABERTO
Modulo: Infraestrutura local / Build frontend
Descricao: `vite.config.ts` existe e pode ser lido pelo Node, mas o esbuild falha ao resolver o arquivo dentro de `OneDrive\\Desktop\\Projeto titan\\alpha-spark-scan`, com `Cannot read directory \"../../../..\": Acesso negado`.
Impacto: o build de frontend nao pode ser usado como evidencia de release nesta maquina ate o bloqueio de filesystem ser resolvido.
Plano de correcao: validar o build fora da pasta sincronizada do OneDrive ou ajustar a permissao/bloqueio de sincronizacao; nao alterar a configuracao Vite somente para esconder o erro.
Links:
- [[infraestrutura]]
- [[testes_pre_lancamento]]
- [[changelog]]

### 2026-08-13 - MongoDB Atlas bloqueia a origem do backend durante login

Severidade: CRITICO
Status: ABERTO
Modulo: Auth / Banco / Infraestrutura
Arquivo(s): `backend/src/config/db.js`, configuracao Network Access do MongoDB Atlas
Descricao: A tentativa direta de conexao ao cluster falhou com `MongooseServerSelectionError` e indicacao de IP nao autorizado. O processo permanece em `connecting` e consultas de login antigas terminavam em `users.findOne()` buffering timed out.
Impacto: Nao e possivel validar credenciais, emitir token ou recuperar o perfil enquanto o backend nao alcancar o MongoDB.
Mitigacao aplicada: Guard de banco na rota de auth, resposta 503 controlada, retry unico e mensagem de frontend sem detalhe tecnico.
Plano de correcao: Liberar no Atlas a origem real do backend (maquina local, tunel ou Render, conforme o ambiente em uso), confirmar a regra sem expor a URI e reiniciar o processo.
Links:
- [[auth_login]]
- [[banco_de_dados]]
- [[infraestrutura]]

### 2026-08-19 - Ranker operacional usa estatisticas sem procedencia reproduzivel

Severidade: CRITICO
Status: MITIGADO / ABERTO
Modulo: Nexus / Score / Quality Gate
Arquivo(s): `backend/src/services/scanner/opportunityQualityRanker.js`
Descricao: `SETUP_STATS` e `SYMBOL_STATS` fixos alteram score e gate de execucao sem dataset, periodo, commit, custos ou holdout rastreavel.
Impacto: oportunidades podem ser promovidas ou bloqueadas por calibracao impossivel de auditar e possivelmente desatualizada.
Plano de correcao: retirar a autoridade operacional ou gerar artefato versionado por oportunidade unica, rota, regime, lado e walk-forward.
Mitigacao: a influência legada foi marcada como `LEGACY_UNVERIFIED` e ganhou comparação neutra somente shadow. Os priors ainda afetam produção e não foram recalibrados.
Link: [[auditoria_motor_analise_execucao_2026_08_19]].

### 2026-08-19 - Relatorio automatico mistura amostra, notas fixas e episodios

Severidade: CRITICO
Status: RESOLVIDO EM 2026-08-19
Modulo: Backtest / Relatorios
Arquivo(s): `backend/src/backtest/performanceReport.js`, `backend/src/backtest/movementCaptureAnalyzer.js`
Descricao: a nota de timing deriva do win rate, conclusoes prontas podem declarar maioria de bloqueios correta com a maioria sem avaliacao futura e varios episodios podem apontar para os mesmos trades.
Impacto: resultados pequenos parecem mais fortes que a evidencia real; o replay de 7 dias mostrou 7 episodios executados para apenas 2 trades.
Plano de correcao: separar oportunidade, snapshot, trigger e trade; remover notas prontas; exigir denominadores e `INSUFFICIENT_SAMPLE`.
Correcao: IDs de oportunidade/snapshot foram persistidos, um trade não pode mais atender vários episódios e o relatório removeu notas fixas, exigindo amostra mínima.
Link: [[auditoria_motor_analise_execucao_2026_08_19]].

### 2026-08-19 - XAU entra no journal como cripto Futures

Severidade: ALTO
Status: RESOLVIDO EM 2026-08-19
Modulo: Scanner / Identidade de mercado
Arquivo(s): `backend/src/services/scanner/fixedCycleAssets.js`, `backend/src/services/scanner/scannerV2.js`
Descricao: registros recentes persistem `XAU/USDT` com `marketType=futures` e `assetClass=crypto`, inclusive no Radar.
Impacto: mistura commodity com cripto, desperdicando slots e contaminando metricas por mercado.
Plano de correcao: resolver XAU apenas pela fonte/identidade de commodity e rejeitar alias sem instrumento valido no mercado selecionado.
Correcao: `XAU` foi removido dos ativos fixos Futures cripto e preservado na identidade de commodities.
Link: [[auditoria_motor_analise_execucao_2026_08_19]].

### 2026-08-19 - Microgatilho do Radar recebe candles 5m em parametro 1m

Severidade: MEDIO
Status: ABERTO
Modulo: Radar / Trigger
Arquivo(s): `backend/src/services/scanner/radarService.js`, `backend/src/services/scanner/hybridTrigger.js`
Descricao: o Radar chama `detectRegimeMicroTrigger(klines5m, ...)`, enquanto funcoes, argumentos e testes descrevem `klines1m`.
Impacto: documentacao, telemetria e calibracao podem atribuir desempenho ao timeframe errado.
Plano de correcao: tornar o timeframe explicito e generico ou coletar 1m real, mantendo candles fechados.
Link: [[auditoria_motor_analise_execucao_2026_08_19]].

### 2026-08-19 - Radar reaproveita tese e oportunidade quando a direcao muda

Severidade: CRITICO
Status: ABERTO
Modulo: Radar / Identidade / Frozen Thesis
Arquivo(s): `backend/src/services/scanner/radarService.js`
Descricao: `addToRadar()` encontra o registro por exchange, simbolo e mercado e reutiliza `previousPlan`, `firstDetectedAt`, `opportunityId` e `frozen15mThesis` sem verificar se `existing.signal` e igual a nova direcao.
Impacto: uma nova tese SHORT pode herdar identidade e plano de uma tese LONG anterior, ou vice-versa, contaminando trigger, lead time e auditoria.
Plano de correcao: ao detectar mudanca direcional, arquivar/cancelar a oportunidade anterior e criar nova identidade, preco, horario, plano e tese congelada; cobrir LONG->SHORT e SHORT->LONG com testes.
Link: [[auditoria_motor_analise_pos_integridade_2026_08_19]].

### 2026-08-20 - FAST_5M executa plano proprio fora da tese congelada 15m

Severidade: CRITICO
Status: ABERTO
Modulo: Autoscan / Futures / Execucao
Arquivo(s): `backend/src/services/scanner/scannerV2.js`, `backend/src/services/scanner/autoSignalTimeframePolicy.js`
Descricao: a rota operacional analisa 5m separadamente e pode chamar o executor com entrada, stop e alvos do proprio 5m, antes do contrato congelado do Radar.
Impacto: o 5m deixa de ser somente gatilho e pode substituir a geometria estrutural 15m.
Plano de correcao: remover execucao direta do scanner, rotear pelo Radar e executar somente a tese congelada 15m apos confirmacao 5m.
Link: [[auditoria_pesada_motor_analise_2026_08_20]].

### 2026-09-02 - Dependencias de producao com vulnerabilidades criticas e altas

Severidade: ALTO
Status: ABERTO
Modulo: Supply chain / Deploy
Arquivo(s): `package.json`, `package-lock.json`
Descricao: `npm audit --omit=dev --json` reportou 30 vulnerabilidades de producao: 4 criticas, 13 altas, 11 moderadas e 2 baixas. Entre os caminhos diretos ou expostos estao Axios, ws, Nodemailer e React Router; ha tambem transitivas de Firebase/concurrently.
Impacto: o produto nao possui baseline de dependencias apto a ser chamado de institucional, mesmo que esta entrega nao tenha introduzido um achado direto nas bibliotecas de observabilidade.
Plano de correcao: abrir bloco isolado de atualizacao, mapear uso de Axios/ws/Nodemailer/Router, atualizar com testes e validar build/deploy; nao executar `npm audit fix --force` no worktree de trading.
Link: [[open_source_quality_audit_2026-09-02]].

### 2026-08-20 - Promocao do Radar altera rawSignal central NO_TRADE

Severidade: CRITICO
Status: ABERTO
Modulo: Radar / Decisao / Scout
Arquivo(s): `backend/src/services/scanner/radarService.js`, `backend/src/services/scanner/radarPromotions.js`, `backend/src/services/scanner/executionWatcher.js`
Descricao: promocoes de reversao, Early Move e Lifecycle transformam `NO_TRADE` em LONG/SHORT antes da fronteira oficial. O watcher e o trigger podem consumir essa direcao como scout.
Impacto: observacao contextual pode adquirir autoridade operacional sem nova decisao central.
Plano de correcao: manter `rawSignal` imutavel, criar campo de vies observacional e impedir promocao de criar plano/scout executavel.
Link: [[auditoria_pesada_motor_analise_2026_08_20]].

### 2026-08-20 - Relatorio conta protecao invalida como loss de -3,3934R

Severidade: ALTO
Status: ABERTO
Modulo: Journal / Avaliador / Metricas
Arquivo(s): `backend/src/services/periodicEvaluator.js`, `backend/data/signal_journal.json`
Descricao: registro `BTW/USDT` sem stop e TP possui `outcome=SL` e `pnl=-3.3934`; a reavaliacao o classifica como `INVALID_PROTECTION`, mas o relatorio ainda soma o loss.
Impacto: win rate, PnL em R e calibracao podem usar resultado invalido.
Plano de correcao: exigir elegibilidade e protecao valida, normalizar `SL` somente com risco valido e excluir `INVALID_PROTECTION`.
Link: [[auditoria_pesada_motor_analise_2026_08_20]].

### 2026-08-20 - Prefilter remove ultimo candle por posicao

Severidade: ALTO
Status: ABERTO
Modulo: Autoscan / Candles fechados
Arquivo(s): `backend/src/services/scanner/prefilter.js`, `backend/src/services/exchange.js`
Descricao: a exchange marca `isClosed`, mas o prefilter executa `slice(0, -1)` sem consultar fechamento temporal.
Impacto: quando o ultimo candle ja esta fechado, o Autoscan usa um candle a menos que o Manual.
Plano de correcao: usar o normalizador central por `closeTime <= asOfTime` e impedir novo corte posterior.
Link: [[auditoria_pesada_motor_analise_2026_08_20]].

### 2026-08-20 - Fallback LONG permanece em rotas auxiliares

Severidade: ALTO
Status: ABERTO
Modulo: Scanner / Execucao manual / Fail-closed
Arquivo(s): `backend/src/services/scanner/scannerV2.js`, `backend/src/routes/botRoutes.js`, `backend/src/services/binanceExecutor.js`
Descricao: cards do Radar e execucao manual/admin ainda usam LONG como fallback para direcao ausente ou invalida.
Impacto: payload incompleto pode ser apresentado ou tratado como compra.
Plano de correcao: retornar `NO_TRADE`/erro 400 e nunca escolher direcao por padrao.
Link: [[auditoria_pesada_motor_analise_2026_08_20]].

### 2026-08-19 - Pre-Move ainda trata qualquer sweep como alinhado

Severidade: CRITICO
Status: ABERTO
Modulo: Analise / Reversao / Pre-Move
Arquivo(s): `backend/src/services/analysis/preMoveIntelligenceEngine.js`, `backend/src/services/analysis/marketRegimeEngine.js`
Descricao: o Market Regime usa `isSweepAligned(direction, sweeps)`, mas o Pre-Move define `sweepAligned` apenas pela existencia de qualquer sweep e adiciona 14 pontos a reversao.
Impacto: sweep bearish pode favorecer hipotese LONG e sweep bullish pode favorecer SHORT, criando divergencia entre motores e inflando reversao.
Plano de correcao: centralizar o helper direcional e testar LONG/bullish, LONG/bearish, SHORT/bearish, SHORT/bullish, vazio e conflito.
Link: [[auditoria_motor_analise_pos_integridade_2026_08_19]].

### 2026-08-19 - Integridade do journal ainda nao esta ativa nos dados vivos

Severidade: ALTO
Status: ABERTO
Modulo: Journal / Medicao / Backtest
Arquivo(s): `backend/src/services/signalJournal.js`, `backend/data/signal_journal.json`
Descricao: o codigo atual gera `opportunityId` e `snapshotId`, mas os 1.000 registros vivos auditados nao possuem nenhum dos campos. O arquivo tambem corta em 1.000 linhas e descarta NO_TRADE.
Impacto: a base atual continua incapaz de medir oportunidades unicas, falsos negativos e historico longo, apesar da correcao existir no codigo.
Plano de correcao: implantar/reiniciar o processo atualizado, verificar IDs novos e migrar a persistencia minima para eventos auditaveis sem candles completos.
Link: [[auditoria_motor_analise_pos_integridade_2026_08_19]].

### 2026-08-19 - Relatorio automatico ainda possui conclusoes auxiliares com amostra pequena

Severidade: ALTO
Status: REABERTO / PARCIALMENTE CORRIGIDO
Modulo: Backtest / Relatorios
Arquivo(s): `backend/src/backtest/performanceReport.js`, `backend/src/backtest/nexusVsManualAuditor.js`
Descricao: o veredito principal agora exige amostra, mas `setupObservation()` ainda pode exibir `Edge promissor` com apenas tres casos e a auditoria mistura acerto direcional, NO_TRADE e trades executados em secoes proximas.
Impacto: leitores podem interpretar classificacao direcional como rentabilidade operacional ou considerar tres observacoes como edge.
Plano de correcao: aplicar o status amostral em toda conclusao, nomear denominadores e separar decisao, oportunidade, trigger, trade e resultado.
Link: [[auditoria_motor_analise_pos_integridade_2026_08_19]].
