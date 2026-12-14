# Plano de correcao — bot automatico

Nenhuma correcao foi implementada nesta branch.

## Principio

Nao otimizar lucro antes de garantir que o estado da exchange, banco, stop, TP, fill e Risk Guard sejam reconciliaveis.

Arquitetura alvo:

```text
MarketEvent
→ CandidateSnapshot
→ DecisionSnapshot imutavel
→ ExecutionVerdict
→ OrderStateMachine
→ ProtectionManifest
→ TradeManagementPolicy
→ Exchange-confirmed outcome
```

# Fase 0 — fail-closed e protecao real

## R0.1 Score ausente

- Alterar fallback 100 para bloqueio `MISSING_TECHNICAL_SCORE`.
- Unificar `technicalScore` entre gate, sizing, log e Trade.
- Nao alterar pesos.

## R0.2 Stop replacement seguro

- Criar teste que reproduz cancelamento do stop antigo seguido de falha do novo.
- Implementar fluxo create-confirm-cancel quando suportado.
- Quando nao suportado, pausar gestao, tentar substituicao com rollback e fechar posicao se ficar desprotegida.
- Nunca registrar “stop antigo mantido” sem consulta que o confirme.

## R0.3 Protecao inicial exata

- Qualquer stop existente nao basta.
- Comparar trigger, lado, quantidade, tipo, reduceOnly/closePosition, mercado e conta.
- Persistir `stopOrderId` real e hash da protecao.

## R0.4 Proibir fechamento virtual em REAL

- `skipPhysical` em REAL vira acao rejeitada.
- Banco permanece OPEN e registra `PHYSICAL_ACTION_DISABLED`.
- Risk Guard nao recebe PnL.

## R0.5 Isolamento de direcao e mercado

- Shadow nao altera decisao.
- Radar usa identidade composta.
- Migracao com dry-run e rollback.

Criterio de saida da fase 0: testes de caos comprovam que nenhuma posicao real fica sem stop e nenhuma posicao aberta e marcada como fechada.

# Fase 1 — maquina de estados de ordens

Estados minimos:

```text
SIGNAL_ACCEPTED
VALIDATING
ENTRY_QUEUED
ENTRY_SENT
ENTRY_PARTIALLY_FILLED
ENTRY_CONFIRMED
PROTECTION_PENDING
PROTECTION_CONFIRMED
OPEN
REDUCING
CLOSING
CLOSED_CONFIRMED
DESYNC_REQUIRES_ATTENTION
```

Regras:

- transicoes idempotentes;
- `clientOrderId` deterministico por trade/tentativa;
- evento duplicado nao duplica estado;
- restart recupera a maquina;
- banco nao antecipa a exchange;
- `actualEntryPrice`, quantidade e taxas vêm de fills.

# Fase 2 — reconciliacao e cobertura

## R2.1 Corrigir `expectedTargets`

Adicionar teste de integracao com TP divergente.

## R2.2 Manifesto de protecao

Campos:

```text
positionAmount
stopCoveredAmount
stopOrderIds
tpCoveredAmount
tpOrderIds
runnerAmount
coveragePct
verifiedAt
source
```

`PROTECTED` exige stop confirmado. TP parcial deve ser explicito.

## R2.3 Cancelamento por propriedade

- Nunca usar `cancelAllOrders(symbol)` no fechamento normal.
- Cancelar ordens do trade por ID/clientOrderId.
- Preservar ordens manuais.

# Fase 3 — velocidade observavel

## R3.1 Instrumentacao

Adicionar spans:

```text
detection_ms
analysis_ms
queue_wait_ms
risk_preflight_ms
exchange_preflight_ms
order_submit_ms
fill_confirmation_ms
protection_confirmation_ms
```

Relatar p50/p95/p99.

## R3.2 Shortlist event-driven

- ativos fora do Radar: prefilter barato em 1m/5m para shortlist;
- ativos no Radar: trigger por candle fechado e evento;
- analise profunda somente para shortlist;
- nao esperar todos os finalistas para enfileirar contrato completo.

## R3.3 Preflight paralelo

- cache curto de Settings/risk/exchangeInfo;
- consultas independentes em paralelo;
- uma leitura de ticker/book;
- deadline e cancelamento do sinal na fila.

Criterio: melhorar latencia sem aumentar sinais invalidos, slippage ou erros de protecao.

# Fase 4 — execucao por impacto

Calcular para o lote real:

```text
bestBid/bestAsk
midPrice
weightedAverageExecutablePrice
estimatedSlippagePct
depthConsumedPct
remainingRR
afterCostExpectancyProxy
```

OBI atual permanece apenas como telemetria ate validacao. Nova politica deve usar profundidade multi-nivel e persistencia, nao regex de moedas.

# Fase 5 — gestao de lucro

## R5.1 Contrato unico de protecao

Unificar:

- `breakevenAtR`;
- `partialAtR`;
- trailing;
- hard invalidation;
- runner;
- add-on.

Remover threshold hardcoded de 0,4R quando contradiz perfil.

## R5.2 Cooldowns por tipo

- hard invalidation: sem cooldown;
- mover stop: cooldown curto e idempotente;
- parcial: uma vez por camada;
- expandir TP: exige stop protegido;
- add-on: exige protecao e risk budget confirmados.

## R5.3 Runner explicito

Pesos devem somar:

```text
tp1Weight + tp2Weight + tp3Weight + runnerWeight = 1
```

Runner possui trailing e encerramento próprios.

## R5.4 Add-on seguro

- TP realinhado antes de sucesso final;
- falha de protecao gera rollback;
- nunca aumentar exposicao com revisao manual pendente.

# Fase 6 — validacao quantitativa

Comparar no instrumento Gate Zero corrigido:

1. gestao atual;
2. politica unica de BE;
3. parcial + runner;
4. trailing ATR;
5. trailing estrutural;
6. hard invalidation imediata;
7. sem add-on versus add-on atual.

Metricas:

- resultado em R;
- PF;
- drawdown;
- MFE capturado;
- lucro devolvido do MFE ate saida;
- MAE;
- slippage;
- taxas;
- tempo em trade;
- estabilidade por ativo, setup e regime.

Walk-forward 60/20/20, sem alterar teste cego.

# Fase 7 — rollout

1. testes unitarios;
2. fake exchange com falhas injetadas;
3. Mongo isolado;
4. paper trading;
5. shadow paralelo;
6. feature flag em uma conta de teste;
7. exposicao minima;
8. revisao manual de eventos;
9. liberacao progressiva.

# Testes de caos obrigatorios

- ordem entry aceita e DB save falha;
- fill parcial;
- stop antigo existe em preco errado;
- novo stop falha depois do cancelamento;
- TP2 falha;
- websocket duplica evento;
- REST e stream discordam;
- exchange timeout apos aceitar ordem;
- restart durante `ENTRY_SENT`;
- restart durante `PROTECTION_PENDING`;
- close market parcial;
- modify_sl_tp_auto desativado;
- duas contas no mesmo simbolo;
- Spot e Futures simultaneos;
- ordem manual no mesmo simbolo.

# Gate final

Use um dos estados:

```text
BOT_FIXES_PASSED
BOT_FIXES_PARTIALLY_PASSED
BOT_FIXES_FAILED
BOT_FIXES_INCONCLUSIVE
```

Nao usar PASSED sem:

- stop replacement fail-safe;
- nenhuma close virtual em REAL;
- score ausente fail-closed;
- identidade composta;
- fill e close confirmados;
- build/testes limpos;
- paper/shadow sem desync;
- metricas de latencia e outcome confiaveis.