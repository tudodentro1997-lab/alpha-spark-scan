# Plano de correcao proposto

Nenhuma correcao abaixo foi implementada nesta branch.

## Fase 0 - Bloqueios de lancamento

### R0.1 - Restaurar isolamento shadow

- Prioridade: P0.
- Arquivos: `radarService.js`, `executionWatcher.js`, testes.
- Mudanca minima: remover consumo de `nexusAgentsShadow` de `addToRadar`; impedir fallback para `previousPlan.direction` quando a decisao atual possui invalidacao/hard blocker.
- Risco: reduzir candidatos no Radar.
- Feature flag: sim, `RADAR_DIRECTION_PROMOTION_V2`, iniciando em shadow.
- Testes: NO_TRADE imutavel; shadow nunca entra em watcher operacional; invalidacao atual vence plano anterior.
- Aceite: zero divergencia entre `decisionSnapshot.rawSignal=NO_TRADE` e direcao operacional sem uma politica versionada e auditada.

### R0.2 - Identidade composta de mercado

- Prioridade: P0.
- Arquivos: `Radar.js`, `radarService.js`, `signalCooldown.js`, migracao.
- Mudanca minima: chave `{exchange, marketType, symbol}` e indice composto unico; atualizar queries e cooldown.
- Risco: migracao de registros existentes e duplicatas antigas.
- Migracao: necessaria, com dry-run e backup.
- Shadow: nao aplicavel; dual-read/dual-write temporario e recomendado.
- Aceite: BTC Spot e Futures coexistem e nenhuma atualizacao cruza mercados.

### R0.3 - Gate publico Spot-only

- Prioridade: P0.
- Arquivo: `marketController.js`.
- Mudanca minima: construir `marketsToFetch` por permissao; filtrar novamente itens antes da resposta.
- Risco: baixo, pode reduzir cards publicos.
- Testes: matriz admin/publico x spot/futures/all.
- Aceite: nenhum item Futures/SHORT Futures em resposta nao-admin.

## Fase 1 - Snapshot central imutavel

### R1.1 - Normalizador unico de candles

- Arquivos: exchange adapters, `analysis/index.js`, `prefilter.js`.
- Mudanca: `normalizeClosedCandles({candles, asOfTime, source})`; remover `slice(0,-1)` duplicado.
- Risco: alto; muda o candle analisado.
- Feature flag/shadow: obrigatorio comparar V1/V2 por 30 dias ou replay historico.
- Testes: open/closeTime, boundary exato, gaps, arrays ja fechados, mesmo `maxCandleUsed` em todos os fluxos.
- Aceite: nenhum candle aberto e nenhum fechado removido.

### R1.2 - DecisionSnapshot versionado

- Campos: `engineVersion`, `configHash`, `marketIdentity`, `asOfTime`, `maxCandleUsed`, `rawSignal`, `technicalScore`, `analysisStage`, `blockers`, `plan`, `dataAvailability`.
- Regra: objeto congelado; adapters podem apenas anexar `productDecision`.
- Aceite: testes falham se Manual/Autoscan/feed alterarem campos centrais.

## Fase 2 - Contratos de produto

### R2.1 - Stage tecnico versus acao do produto

- `analysisStage`: estado do mercado/motor.
- `manualAction`: entrar/aguardar/cancelar explicado.
- `autoscanAction`: ignorar/watchlist/publicar.
- `autoSignalAction`: reject/publish/execute.
- Aceite: mesma direcao, score e analysisStage para mesmo snapshot; diferencas de produto explicitas e justificadas.

### R2.2 - Plano unico

- Mover faixa operacional para `setupAwarePlanBuilder` ou marcar explicitamente `derivedByPolicy` e proibir execucao sem revalidacao central.
- Tradicional deve consumir um contrato compartilhado por mercado.
- Aceite: hash de entry/stop/targets nao muda entre motor e executor.

### R2.3 - Feed atual, nao acumulado silenciosamente

- Itens nao vistos no ciclo atual mudam para `REVALIDATION_REQUIRED` e nunca ficam `readyToTrade`.
- Manter historico separado da lista operacional.

## Fase 3 - Score e dados

### R3.1 - Corrigir semantica antes de recalibrar

- Renomear score atual para `technicalScore`.
- Preservar `null + available:false + source` para dados ausentes.
- Incluir versao/hash em cache e eventos.
- Nao alterar pesos nesta fase.

### R3.2 - Recalibracao em shadow

- Somente depois da consistencia: reliability curve, Brier decomposition, holdout temporal por setup/regime e registro do numero de variantes.
- Criterio: amostra suficiente, estabilidade por ativo/regime, custos e walk-forward.

## Fase 4 - Pureza e manutencao

- Iniciar CVD no bootstrap do servidor, nao no import do motor.
- Corrigir `validationMap` para usar `rawSignal` enum.
- Remover fallback LONG de display.
- Tornar cache dependente de market identity, engine/config hash e candle.
- Criar contract tests permanentes com os 20 cenarios desta auditoria.

