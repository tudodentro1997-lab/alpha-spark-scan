# Plano de correcao do Radar Nexus - 2026-06-11

## Regra operacional

Toda correcao aprovada deve ficar salva no repositorio, com codigo, teste ou documentacao rastreavel. Ajuste sem registro nao conta como concluido.

## Melhor melhoria estrutural

Criar `RadarDecisionTrace` como contrato unico entre scanner, watcher, trigger, execution plan, permissao de usuario e painel.

A trace deve responder, por ativo:

- por que entrou no radar;
- se e tendencia, pullback, reversao, breakout, squeeze ou range;
- se esta em `WATCH`, `WAIT_PULLBACK`, `SCOUT_CANDIDATE`, `SCOUT_READY`, `FULL_READY`, `BLOCKED` ou `EXPIRED`;
- qual score bruto, score calibrado, quality score e RR foram usados;
- quais thresholds foram aplicados;
- quais blockers duros e leves impediram execucao;
- quando foi a ultima analise e o ultimo trigger;
- se o usuario pode receber ou executar aquele mercado;
- qual foi o resultado final entregue ao painel.

## Decisao de engenharia

A trace nao deve ser gerada automaticamente por middleware generico do model, porque muitos updates do radar sao parciais. Um update parcial poderia sobrescrever a trace com informacao incompleta.

A regra correta e:

- o model armazena `decisionTrace`;
- `radarDecisionTrace.js` monta a trace;
- `radarService.js` chama o builder quando tiver o snapshot completo da decisao;
- updates tecnicos ou parciais nao devem rebaixar a trace existente.

## Ordem recomendada

### 0. Base estrutural: `RadarDecisionTrace`

Status: iniciado na branch `codex/radar-decision-trace`.

Arquivos principais:

- `backend/src/models/Radar.js`
- `backend/src/services/scanner/radarDecisionTrace.js`
- `backend/src/services/scanner/radarService.js`
- `src/components/RadarPanel.tsx`

Resultado esperado:

- cada card do radar deve ter uma trilha auditavel;
- o painel deve conseguir explicar scout, full, watch, pullback aguardando ou bloqueio.

### 1. Separar spot e futures

Status: iniciado no modelo.

Correcao necessaria:

- indice unico composto `{ symbol, marketType }`;
- todos os `findOne`, `updateOne`, `deleteOne` e upserts devem usar `symbol + marketType` ou `_id`;
- remover indice unico antigo de `symbol` no banco de producao.

### 2. Corrigir `WAIT_PULLBACK`

Correcao necessaria:

- criar fila de rechecagem para pullback em espera;
- nao depender apenas do trigger limitado;
- priorizar ativo quando virar `IDEAL_PULLBACK_ENTRY`.

### 3. Medir e corrigir trigger skips

Correcao necessaria:

- registrar duracao do ciclo;
- registrar `skippedCount` e `lastSkippedAt`;
- mostrar frescor real no painel.

### 4. Falha de exchange por ativo

Correcao necessaria:

- substituir pausa global por backoff por simbolo;
- seguir processando os demais ativos quando um simbolo falhar.

### 5. RR minimo antes de ocupar slot

Correcao necessaria:

- bloquear RR abaixo do minimo para entrada padrao;
- permitir excecao somente para micro scout explicito.

### 6. Score e calibragem versionados

Correcao necessaria:

- remover dependencia cega de estatisticas hardcoded;
- salvar `calibrationVersion`, amostra, mercado, timeframe e data;
- marcar relatorios antigos contraditorios como obsoletos.

### 7. Painel explicavel

Correcao necessaria:

- exibir trace resumida;
- abrir diagnostico detalhado por card;
- mostrar blockers, thresholds, RR, ultima analise, ultimo trigger e permissao de mercado.

## Primeira entrega salva

Branch: `codex/radar-decision-trace`

Mudanca feita:

- `backend/src/models/Radar.js` agora tem `decisionTrace`;
- a identidade do radar foi preparada para `symbol + marketType`;
- `backend/src/services/scanner/radarDecisionTrace.js` monta a trace de forma explicita;
- foi salvo este plano no `docs/brain`.

## Proximo passo tecnico

A proxima mudanca deve ser em `backend/src/services/scanner/radarService.js`:

1. trocar buscas por `symbol` isolado por filtros com `marketType` ou `_id`;
2. chamar `attachRadarDecisionTrace` somente nos pontos com snapshot completo;
3. ajustar `removeAsset(symbol, marketType)`;
4. incluir pullbacks em espera na rechecagem do watcher;
5. registrar metricas de ciclo do trigger.
