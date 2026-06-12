# Plano Correcao Radar Nexus 2026 06 11

Links principais: [[auditoria_radar_nexus_2026_06_11]], [[regras_nexus]], [[varredura_automatica]], [[nexus_execucao]], [[bugs_abertos]], [[decisoes_importantes]], [[changelog]]

## Regra operacional

Toda correcao do Radar Nexus deve ficar salva no repositorio local e registrada neste brain.

Nenhuma correcao deve ser considerada concluida sem:

- codigo salvo;
- validacao objetiva;
- atualizacao do brain;
- risco residual registrado.

## Arquitetura aprovada

Criar `RadarDecisionTrace` como contrato unico entre scanner, watcher, trigger, execution plan, permissao de usuario e painel.

A trace deve responder:

- por que o ativo entrou no radar;
- qual rota foi usada: tendencia, pullback, reversao, breakout, squeeze ou range;
- se o estado e `WATCH`, `WAIT_PULLBACK`, `SCOUT_CANDIDATE`, `SCOUT_READY`, `FULL_READY`, `BLOCKED` ou `EXPIRED`;
- quais scores, RR e thresholds foram aplicados;
- quais blockers duros e leves impediram execucao;
- quando foi a ultima analise e o ultimo trigger;
- se o usuario pode receber/executar aquele mercado;
- o que chegou ao painel.

## Sequencia tecnica

### 1. Separar Spot e Futures

- Remover dependencia de `symbol` unico isolado.
- Usar indice composto `{ symbol, marketType }`.
- Alterar `findOne`, `updateOne`, `deleteOne` e upserts para `_id` ou `{ symbol, marketType }`.
- Criar cuidado operacional para remover indice antigo unico de `symbol` no Mongo.

### 2. Integrar RadarDecisionTrace

- Criar helper puro.
- Chamar no `radarService.js` somente nos pontos de decisao completa.
- Nao gerar via middleware generico do model.
- Preservar trace existente em updates parciais.

### 3. Corrigir WAIT_PULLBACK

- Criar faixa de rechecagem propria para pullback aguardando.
- Priorizar quando virar `IDEAL_PULLBACK_ENTRY`.
- Registrar a transicao na trace.

### 4. Medir Trigger Engine

- Persistir duracao de ciclo.
- Persistir `skippedCount`.
- Persistir `lastSkippedAt`.
- Mostrar frescor real no painel.

### 5. Exchange por ativo

- Tratar timeout/rate limit por simbolo quando possivel.
- Evitar pausar fase inteira por erro de um ativo.

### 6. RR minimo

- Impedir RR ruim de ocupar slot principal.
- Excecao apenas para micro scout explicito com risco reduzido e registro na trace.

### 7. Painel explicavel

- Mostrar trace resumida.
- Permitir diagnostico detalhado por card.
- Exibir blockers, thresholds, RR, ultima analise, ultimo trigger e restricao Spot/Futures.
