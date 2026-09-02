# Execution Watcher

Nota especifica para watcher, scout, trigger e fila prioritaria.

## Responsabilidade

Converter oportunidades do Radar em gatilhos monitoraveis, sem confundir observacao com entrada cheia.

## Estados

- `WATCHING`
- `SETUP_READY`
- `SCOUT_READY`
- `REVERSAL_SCOUT`
- `ENTRY_READY`
- `FULL_EXECUTABLE`
- `DATA_BLOCKED`
- `WAIT_PULLBACK`

## Regras

- Scout nao e entrada cheia.
- Micro trigger deve respeitar regime.
- 1m e ruidoso; usar apenas como gatilho com contexto maior.
- Fila prioritaria pode incluir `SCOUT_READY`, `EARLY_CONTINUATION_SCOUT`, `SQUEEZE_EXPANSION_STARTED` e `fast_discovery`.
- Limite de execucao deve continuar separado do tamanho do Radar.
- `WAIT_PULLBACK` preserva tese, zona, invalidacao e ultima verificacao; nao e blocker terminal.
- Em replay, o relogio vem de `decisionTime`, nunca de `Date.now()`.

## Registro de mudancas

### 2026-08-03 - Contrato shadow de sinal 15m para trigger 5m

- Criado `signal15m5mShadow.js` no backtest para medir uma tese 15m persistente em cada fechamento 5m.
- Estados medidos: `SETUP_15M_DETECTED`, `WAITING_5M_TRIGGER`, `ENTRY_5M_READY`, `INVALIDATED`, `EXPIRED` e `DATA_BLOCKED`.
- Ruido 5m oposto nao inverte a tese; so a perda da invalidacao estrutural encerra por estrutura.
- TTL de 60 minutos e parametro de pesquisa, nao threshold de producao.
- Nenhum estado shadow chama executor ou altera o watcher operacional.
- No Radar Futures, `frozen15mThesis` preserva a tese criada no fechamento 15m. O 5m apenas confirma o gatilho ou invalida na perda estrutural da tese; ele nao pode reescrever direcao, entrada, stop ou alvos.
- `NEXUS_FUTURES_15M_5M_SHADOW_ONLY=true` registra gatilhos 5m confirmados no journal e bloqueia qualquer chamada ao executor. Usar antes de liberar este fluxo em conta real.

### 2026-08-05 - Validacao isolada da protecao do executor

- O ambiente local foi configurado com `NEXUS_FUTURES_15M_5M_SHADOW_ONLY=true`; o trigger Futures 5m continua registrando a evidencia, sem enviar ordens reais.
- Os testes do executor agora isolam os dois aliases Futures (publico e privado) no mesmo mock. Isso impede que um cliente preexistente alcance a Binance durante testes de PnL, TP ou stop.
- A mudanca e apenas de teste e configuracao local: nao altera score, thresholds, tamanho de posicao nem permissao de execucao REAL.
- O historico de replay Futures de 90 dias continua reprovando promocao para dinheiro real; esta protecao permanece obrigatoria ate uma validacao operacional posterior.

### 2026-07-20 - Pullback persistente e replay stateful

- `executionWatcher.js` materializa `WAIT_PULLBACK` com `requestedAt`, `lastCheckedAt`, `targetPrice`, `invalidation`, `status` e `expiresAt`.
- Reavaliacao inconclusiva preserva a espera ate confirmacao, invalidacao ou TTL; timing operacional encerra a espera.
- `liveReplayEngine.js` entrega o watcher anterior na analise seguinte por ativo e mercado.
- BTC 2025 produziu 1.605 snapshots `WAIT_PULLBACK`. Isso melhora rastreabilidade, mas o volume alto exige auditar a classificacao por setup antes de relaxar filtros.

## Links

- [[varredura_automatica]]
- [[regras_nexus]]
- [[multi_timeframe]]
- [[risk_guard]]
- [[nexus_execucao]]

### 2026-08-14 - Auditoria BTC Futures 30d do watcher

- O replay atribuía incorretamente `PLANO_SEM_SL_TP_VALIDO` a observacoes ainda em `WATCH`.
- O diagnostico passou a priorizar o motivo real do watcher/hybrid trigger; ausencia de protecao so e reportada depois que `SCOUT` ou `FULL` foi autorizado.
- Nenhum threshold ou estado operacional foi alterado.
- O shadow 15m/5m sem os gates oficiais ficou negativo nos dois modos, portanto nao ha evidencia para afrouxar o watcher em bloco.
- O zero de trades oficiais veio de gates de timing, score, contexto e risco, nao de falha generalizada do plan builder.

Relatorio: `audit_results/replay_runs/futures_30d_btc_signal15m_trigger5m_shadow_v2/2026-08-14T10-11-08-267Z_469d215/AUDITORIA_PLAN_BUILDER_WATCHER.md`.

### 2026-08-19 - Observabilidade de retorno ao pullback

- `pullbackReentryShadow.js` registra a evolução de teses que já estavam em `WAIT_PULLBACK`.
- O snapshot mede retorno à zona, distância percentual, expiração, invalidação e se o watcher teria promovido a tese.
- `wouldReenter` é somente contrafactual; o snapshot força `operational=false` e `canExecute=false`.
- O watcher, o trigger, o Risk Guard, os níveis e a autorização de execução não foram alterados.
- Flag: `NEXUS_PULLBACK_REENTRY_SHADOW_ENABLED`.

### 2026-08-20 - Autoridade do watcher e rota FAST_5M

- A tese congelada 15m do Radar esta implementada e seus testes passam.
- A rota direta FAST_5M do Autoscan contorna esse contrato e pode chamar o executor com geometria 5m.
- Promocao de Radar deve permanecer observacional e nao transformar `NO_TRADE` em scout executavel.
- Preservar plano anterior exige identidade, validade, ausencia de direcao oposta e TTL explicitos.
- Relatorio: [[auditoria_pesada_motor_analise_2026_08_20]].
