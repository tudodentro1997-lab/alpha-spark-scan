# Linhagem da direcao

## Sequencia real

1. `decisionEngine.buildDirectionalDecision` soma evidencias LONG/SHORT e escolhe `candidate`.
2. Se houver blocker, retorna `signal:NO_TRADE`, mas preserva `preferredDirection` (`decisionEngine.js:490-505`).
3. `smartMoney.getAiSignal` aceita apenas `directionalDecision.signal`; em fallback antigo pode inferir pela tendencia se o decision object faltar (`smartMoney.js:1147-1161`).
4. HTF guard pode transformar LONG/SHORT em `NO_TRADE` (`smartMoney.js:1192-1205`).
5. O regime pode transformar a direcao em `NO_TRADE` quando ha reversao formando contra o sinal (`analysis/index.js:1301-1321`).
6. Blockers de dados, timing, regime, pre-move, SMC e plano controlam `isExecutable`, sem necessariamente zerar `rawSignal` (`analysis/index.js:1434-1522`).
7. O resultado publica `signal` humano (`Long`, `Short`, `Aguardar`) e `rawSignal` tecnico (`LONG`, `SHORT`, `NO_TRADE`).

## Autoridade final

- Autoridade direcional do motor: `aiResult.signal`, formado por `decisionEngine` e validado/mutado por `smartMoney.getAiSignal` e pelo regime em `analysis/index.js`.
- Autoridade de execucao: `isExecutable` + `executionBlockers` + plano operacional.
- Autoridade do feed: `buildAutoSignalFeedItem`, que prioriza `rawSignal`.
- Autoridade do Radar: **nao respeita integralmente o motor**. `radarService.addToRadar` pode usar `nexusAgentsShadow.finalDirection` quando o motor disse `NO_TRADE` (`radarService.js:100-125`). `promoteEarlyMoveForRadar` tambem substitui `rawSignal` (`:1420-1523`).
- O watcher preserva `previousPlan.direction` quando a reanalise volta `NO_TRADE` (`executionWatcher.js:465-471`).

## Viés LONG/SHORT

- O calculo central e simetrico em varios pontos e o teste nao mostrou divergencia de direcao Manual/Autoscan.
- Existe viés LONG de apresentacao em `buildRadarDisplayCandidate`: direcao desconhecida recebe `LONG` (`scannerV2.js:185-186`).
- Fallback de `smartMoney.getAiSignal` segue trend bullish=>LONG e qualquer outra tendencia nao-ranging=>SHORT; esse fallback so atua se `directionalDecision` estiver ausente.
- Nao foi possivel medir viés estatistico de acerto nesta auditoria estrutural sem uma amostra historica fechada comum.

## Respostas

- A direcao pode mudar depois da decisao principal? **Sim.** Dentro do motor pode virar `NO_TRADE`; no Radar pode voltar de `NO_TRADE` para LONG/SHORT.
- Hard blocker e removido pelo feed? **Nao encontrado.** O teste de score 95 + blocker foi rejeitado.
- Um plano anterior pode manter direcao? **Sim**, no watcher.

