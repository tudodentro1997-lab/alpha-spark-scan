# Suplemento de auditoria — integridade do bot automatico

Data: 2026-08-03  
Repositorio: `tudodentro1997-lab/alpha-spark-scan`  
Branch de auditoria: `audit/automatic-trading-bot-entry-exit-2026-07-29`  
PR: `#21 — Auditoria bot automático`  
Base operacional observada: `main` em `daffaa2600c24cc3530e4c972e5a031c80470a64`

## Natureza deste documento

Este suplemento complementa:

- `AUTOMATIC_TRADING_BOT_AUDIT.md`;
- `findings.json`;
- `REMEDIATION_PLAN.md`;
- `EXTERNAL_RESEARCH.md`.

Ele registra achados adicionais confirmados por leitura estatica do fluxo atual de descoberta, decisao, entrada, protecao, gestao, add-on, fechamento e reconciliacao.

Nenhuma ordem real foi enviada. Nenhuma credencial foi utilizada. Nenhum threshold, peso, score, sizing ou comportamento de producao foi alterado nesta branch.

## Veredito atualizado

`AUTOMATIC_TRADING_BOT_FAILED_LAUNCH_GATE`

O bot possui controles relevantes, mas ainda nao garante os tres invariantes minimos de dinheiro real:

1. nenhuma posicao pode existir na exchange sem um registro recuperavel e reconciliavel;
2. nenhuma posicao real pode permanecer aberta sem stop fisico confirmado;
3. nenhuma posicao pode ser marcada como fechada antes de a exchange confirmar quantidade zero.

Enquanto esses invariantes nao forem demonstrados por testes de caos, fake exchange, Mongo isolado e paper trading, a execucao automatica real deve permanecer desligada.

# 1. Como o bot encontra uma operacao

## 1.1 Agendamento

O Scheduler coordena varios ciclos:

- scanner macro Futures;
- fast discovery Futures;
- Radar watcher;
- Radar trigger;
- monitor de trades;
- sincronizacao de posicoes;
- reconciliacao de protecoes.

O fluxo nominal e:

```text
Scheduler
→ Scanner V2
→ universo de ativos
→ prefilter de ticker/liquidez
→ filtro estrutural 1h
→ faixa rapida 15m para hot movers
→ analise profunda
→ Radar e/ou contrato de Sinais Automaticos
→ ranking
→ limite de capacidade e correlacao
→ binanceExecutor.executeTrade
```

## 1.2 Universo e priorizacao

O Scanner cria um universo a partir das exchanges ativas, separa por mercado e adiciona:

- ativos da rotacao;
- ativos fixos do ciclo;
- hot movers;
- candidatos de fast discovery.

A priorizacao considera movimento de 24h, volume, foco e ativos fixos.

Risco metodologico: priorizar movimento de 24h pode favorecer ativos que ja percorreram parte relevante do movimento. O Late Entry Blocker reduz parte desse risco, mas nao substitui uma descoberta realmente orientada ao nascimento do movimento.

## 1.3 Filtros iniciais

O caminho atual usa:

```text
universo
→ tickerPrefilter
→ candles 1h
→ structurePrefilter
→ candles 15m para aceleracao
→ finalistas
→ analise multi-timeframe
```

Os finalistas sao analisados em pequenos lotes. A execucao dos melhores sinais ocorre somente depois da etapa de analise profunda e consolidacao.

Consequencia de latencia: um candidato pronto pode envelhecer enquanto o scanner termina candidatos menos importantes.

## 1.4 Contrato dos Sinais Automaticos

Um resultado so se torna contrato automatico quando possui:

- simbolo;
- direcao LONG ou SHORT;
- estagio `ENTRY` ou `EXECUTABLE`;
- score minimo;
- ausencia de blockers;
- entrada positiva;
- stop positivo e no lado correto;
- TP1 positivo e no lado correto;
- faixa de entrada valida;
- geometria coerente entre entrada, stop e TP1.

O contrato congela:

```text
direction
entry
entryLow
entryHigh
stopLoss
takeProfit1
takeProfit2
takeProfit3
riskReward
```

Esse contrato deve ser a unica fonte de verdade entregue ao executor. Camadas posteriores nao devem alterar silenciosamente direcao, stop, alvo ou readiness.

# 2. Como o bot define stop e take profits

## 2.1 Classificacao por regime

O plano de execucao tenta classificar a oportunidade como:

- `TREND`;
- `PULLBACK`;
- `BREAKOUT`;
- `SQUEEZE`;
- `REVERSAL`;
- `RANGE`;
- `UNKNOWN`.

## 2.2 Stop por estrutura e ATR

O motor combina candidatos de stop:

- stop ja produzido pela analise;
- nivel de invalidacao;
- minima/maxima dos ultimos 4 candles;
- minima/maxima dos ultimos 8 candles;
- minima/maxima dos ultimos 14 candles;
- ATR do timeframe de execucao;
- limites percentuais do regime.

Perfis atuais observados:

| Regime | Stop minimo | Stop maximo | ATR |
|---|---:|---:|---:|
| TREND | 0,95% | 5,20% | 1,15 ATR |
| PULLBACK | 1,05% | 5,20% | 1,35 ATR |
| BREAKOUT | 0,65% | 3,40% | 0,80 ATR |
| SQUEEZE | 0,65% | 3,40% | 0,85 ATR |
| REVERSAL | 0,45% | 2,00% | 0,50 ATR |
| RANGE | 0,45% | 2,00% | 0,55 ATR |
| UNKNOWN | 0,70% | 3,80% | 0,80 ATR |

A distancia minima de risco e aproximadamente:

```text
max(entry × minStopPct, ATR × atrStop)
```

O motor tenta escolher o candidato estrutural mais proximo que respeite o risco minimo. Quando nao encontra, gera stop sintetico pelo perfil.

## 2.3 Alvos por R e estrutura

Perfis de alvo observados:

| Regime | TP1 | TP2 | TP3 |
|---|---:|---:|---:|
| TREND | 0,95R | 1,80R | 2,80R |
| PULLBACK | 0,95R | 1,80R | 2,80R |
| BREAKOUT | 0,85R | 1,60R | 2,60R |
| SQUEEZE | 0,80R | 1,50R | 2,50R |
| REVERSAL | 1,10R | 1,70R | 2,50R |
| RANGE | 1,00R | 1,50R | 2,20R |
| UNKNOWN | 0,90R | 1,65R | 2,60R |

O motor tenta preservar alvos estruturais validos. Quando um TP1 estrutural esta muito distante, pode move-lo para uma etapa posterior e criar um TP1 mais proximo por R.

## 2.4 Protecao enviada para a exchange

Para Futures, o adaptador usa:

```text
STOP_MARKET
workingType=MARK_PRICE
reduceOnly=true ou closePosition=true
```

Para os alvos:

```text
TAKE_PROFIT_MARKET
workingType=MARK_PRICE
reduceOnly=true
```

O stop inicial e tentado antes dos TPs. Se o stop inicial falha, existe tentativa de fechamento emergencial e verificacao da posicao.

Esse controle e positivo, mas nao cobre a janela anterior em que a ordem pode ter sido aceita e o documento do trade ainda nao existe.

# 3. Como calcula lote e risco

O sizing base usa:

```text
riskUSD = saldo × risco percentual
positionAmount = riskUSD ÷ abs(entry - stop)
```

Depois aplica:

- perfil de risco;
- modo FULL ou SCOUT;
- score;
- limite de margem;
- alavancagem;
- saldo disponivel;
- precisao e minimo da exchange.

Problemas:

1. o gate pode usar um campo de score e o sizing outro;
2. score ausente pode receber fallback 100;
3. score tecnico ordinal e tratado como se fosse probabilidade calibrada;
4. score alto e perfil agressivo podem multiplicar o risco duas vezes;
5. `calculatePositionSize` aplica um teto semelhante a Spot mesmo no caminho Futures, criando contradicao com a configuracao de leverage.

# 4. Como administra a posicao

O monitor usa dados de:

- 1m;
- 5m;
- 15m;
- 1h;
- BTC 1h;
- BTC 4h;
- funding;
- open interest;
- fluxo agressor.

Ele avalia:

- CHoCH e BOS;
- divergencias;
- EMA e VWAP;
- liquidity sweeps;
- volume climax;
- funding e OI;
- candle de reversao;
- breakout e reteste;
- alinhamento do BTC;
- continuidade estrutural.

Pode gerar:

```text
MOVE_STOP
REDUCE_POSITION
CLOSE_TRADE
EXPAND_TARGETS
ADD_TO_POSITION
```

Os campos chamados `reversalProbability` e `continuationProbability` sao scores heuristicas limitadas entre 0 e 100. Nao existe evidencia de calibracao probabilistica suficiente para chama-los de probabilidade.

# 5. Novos P0 confirmados neste suplemento

## P0-007 — ordem aceita e falha do Mongo pode criar posicao orfa sem stop

Arquivo principal: `backend/src/services/binanceExecutor.js`  
Fluxo: `executeTrade`

Sequencia atual relevante:

```text
market order enviada
→ exchange aceita/fill
→ Trade.create no Mongo
→ ensureStopLoss
→ TPs
```

Se a market order for aceita e o `Trade.create()` falhar:

- a posicao existe na exchange;
- `pendingTrade` pode continuar nulo;
- nao existe registro recuperavel do intent/fill;
- o catch nao consegue marcar o trade;
- o stop ainda nao foi criado;
- a zeragem emergencial nao e acionada nesse ponto.

Impacto: posicao real orfa e potencialmente sem protecao.

### Correcao obrigatoria

Persistir antes da ordem um `ExecutionIntent` ou `Trade` em estado pre-entry:

```text
SIGNAL_ACCEPTED
VALIDATING
ENTRY_SENDING
```

Campos minimos:

```text
executionId
clientOrderId
account/exchange/market/symbol
direction
requestedAmount
contractHash
createdAt
lastTransitionAt
```

Depois da ordem:

```text
ENTRY_SENT
→ ENTRY_PARTIALLY_FILLED ou ENTRY_FILLED
→ PROTECTION_PENDING
→ PROTECTED
```

O reconciliador deve procurar intents incompletos por `clientOrderId` apos restart, timeout ou erro de banco.

### Teste de caos

1. fake exchange aceita a ordem;
2. `Trade.create` ou transicao de estado falha;
3. processo reinicia;
4. reconciliador encontra a ordem/posicao;
5. sistema cria protecao ou zera a posicao;
6. nenhuma exposicao fica invisivel.

## P0-008 — fechamento enviado nao e confirmado antes de marcar CLOSED

Arquivo principal: `backend/src/services/TradeMonitorEngine.js`  
Funcao: `closeTrade`

O monitor pode:

1. enviar market reduce-only;
2. cancelar ordens;
3. resolver/estimar PnL;
4. marcar o banco como fechado.

Nao ha garantia obrigatoria de:

```text
fill completo
→ consulta de posicao
→ quantidade restante igual a zero
→ CLOSED_CONFIRMED
```

Impactos:

- fill parcial pode deixar posicao residual;
- timeout depois de a exchange aceitar a ordem pode gerar estado ambiguo;
- banco pode parar de monitorar uma posicao ainda aberta;
- PnL e Risk Guard podem ser atualizados incorretamente.

### Correcao obrigatoria

Usar maquina de estados:

```text
CLOSE_REQUESTED
→ CLOSING
→ CLOSE_PARTIALLY_FILLED
→ POSITION_ZERO_CONFIRMED
→ CLOSED_CONFIRMED
```

Em timeout:

```text
CLOSE_STATUS_UNKNOWN
→ reconciliacao obrigatoria
```

Nunca transformar timeout em nova ordem automaticamente sem reconciliar pelo ID, para evitar fechamento duplicado/reversao acidental.

## P0-009 — add-on pode aumentar exposicao e falhar ao salvar estado de revisao

Arquivos:

- `backend/src/services/positionAddOnEngine.js`;
- `backend/src/models/Trade.js`.

Quando o add-on foi executado mas os TPs nao foram realinhados, o codigo tenta usar:

```text
ADD_ON_FILLED_TP_REVIEW_REQUIRED
```

Esse estado nao aparece na enum atual de `Trade.orderState`.

Impacto:

- a exposicao ja foi aumentada;
- os TPs podem estar incorretos ou incompletos;
- o save pode falhar por validacao;
- o banco pode nao registrar que a posicao exige intervencao;
- o retorno da funcao pode nao representar com seguranca o estado fisico.

### Correcao obrigatoria

Preferencia: add-on so termina com sucesso quando stop e TPs/runner estao confirmados para a nova quantidade.

Em falha:

1. tentar rollback da quantidade adicionada;
2. confirmar a quantidade anterior;
3. confirmar as protecoes anteriores;
4. somente entao retornar falha controlada.

Se o produto realmente precisar de um estado de revisao, inclui-lo no schema e testar a migracao. Porem revisao manual nao deve ser o caminho normal depois de aumentar risco automaticamente.

# 6. P0 anteriores que permanecem validos

## P0-001 — substituicao de stop remove o antigo antes de confirmar o novo

O fluxo de `ensureStopLoss` pode cancelar stops existentes e depois tentar criar o novo. Se falhar, a posicao pode ficar sem protecao.

## P0-002 — qualquer stop pode ser aceito como valido

Na ausencia de `oldStopPrice`, encontrar um stop do lado correto pode ser suficiente para retornar sucesso, sem validar de forma completa preco, quantidade, conta e ownership.

## P0-003 — trade REAL pode ser fechado apenas no banco

Quando modificacoes fisicas estao desativadas, `skipPhysical` pode permitir alteracao virtual do estado financeiro do trade real.

## P0-004 — score ausente recebe 100

Ausencia de dado e tratada como perfeicao, contrariando fail-closed.

## P0-005 — shadow pode fornecer direcao ao Radar operacional

`nexusAgentsShadow` nao deve promover `NO_TRADE` para LONG/SHORT.

## P0-006 — identidade do Radar colide Spot e Futures

Queries e unicidade precisam usar identidade composta por exchange, marketType e symbol.

# 7. P1 adicionais e inconsistencias

## P1-A — falha individual de TP nao altera sucesso final

TP1/TP2/TP3 podem falhar individualmente enquanto a entrada ainda retorna sucesso. Deve existir um `ProtectionManifest` com cobertura quantitativa.

## P1-B — preco real da entrada pode usar ticker anterior

O executor pode usar `order.price || ticker.last`. O valor correto deve vir de `average`, `cost/filled`, fills ou user-data stream.

## P1-C — reconciliador de TP usa variavel de escopo fragil

`expectedTargets` precisa existir e ser testado em todos os caminhos antes de ser usado na substituicao.

## P1-D — cancelamento amplo pode remover ordens manuais

`cancelAllOrders(symbol)` nao deve ser usado como caminho normal. Cancelar somente IDs pertencentes ao trade.

## P1-E — duas autoridades de breakeven

Perfis possuem `breakevenAtR`, enquanto outra camada pode proteger proximo de 0,4R. Unificar a politica.

## P1-F — residual de TP nao e runner explicito

Pesos que nao somam 1 deixam quantidade sem alvo. Isso deve ser representado como `runnerWeight` com politica propria.

## P1-G — OBI simplificado

Somar os 20 niveis sem distancia, notional e persistencia e vulneravel a ruido e spoofing. Manter como telemetria ate validacao.

## P1-H — slippage por regex de ativo

Tolerancia deve depender de ATR, spread, profundidade, tamanho da ordem e RR restante, nao de uma lista fixa de moedas.

## P1-I — monitor sequencial e cooldown generico

Hard invalidation deve ter prioridade e cooldown proprio. Gestao defensiva, parcial, expansao e add-on nao devem compartilhar a mesma regra temporal.

# 8. Arquitetura alvo

```text
MarketEvent
→ CandidateSnapshot
→ DecisionSnapshot imutavel
→ AutoSignalExecutionContract
→ ExecutionIntent persistido
→ ExecutionPreflight
→ EntryOrder
→ Fill reconciliation
→ ProtectionManifest
→ Open Position State
→ TradeManagementPolicy
→ Close intent
→ Position-zero confirmation
→ Exchange-confirmed outcome
```

## 8.1 Chave canonica

Toda chave, lock, query e reconciliacao deve considerar:

```text
userId/exchangeAccountId
executionScope
exchange
marketType
symbol
direction
mode
executionId
```

## 8.2 ProtectionManifest

Campos minimos:

```text
positionAmount
stopCoveredAmount
stopOrderIds
stopTriggerPrice
tpCoveredAmount
tpOrderIds
runnerAmount
coveragePct
verifiedAt
verificationSource
```

Regras:

- `PROTECTED` exige stop cobrindo 100% da posicao ou `closePosition=true` confirmado;
- cobertura de TP parcial deve ser explicita;
- runner deve ter trailing/exit policy;
- add-on invalida o manifesto anterior ate a nova cobertura ser confirmada.

# 9. Como melhorar velocidade sem retirar protecao

Nao reduzir score, remover stop ou ignorar filtros.

## 9.1 Shortlist orientada a eventos

```text
stream 1m/5m barato
→ shortlist de ativos liquidos
→ analise profunda apenas dos candidatos
→ contrato executavel enfileirado assim que completo
```

## 9.2 Preflight paralelo

Paralelizar leituras independentes:

- config e risk snapshot;
- capacidade e correlacao;
- saldo e margem;
- ticker e book;
- validade do contrato.

Usar deadline curto e revalidar antes de enviar ordem.

## 9.3 Telemetria obrigatoria

```text
market_event_at
candidate_detected_at
analysis_started_at
analysis_finished_at
contract_locked_at
execution_queued_at
preflight_finished_at
order_sent_at
entry_fill_confirmed_at
stop_confirmed_at
```

Medir p50, p95 e p99. Sem telemetria, qualquer afirmacao de melhora de velocidade e especulativa.

# 10. Como melhorar captura de lucro

Primeiro garantir fill, protecao e fechamento confirmados.

Depois comparar em replay, walk-forward, paper e shadow:

1. politica atual;
2. breakeven unico por perfil;
3. parcial + runner explicito;
4. trailing ATR;
5. trailing estrutural;
6. hard invalidation imediata;
7. sem add-on versus add-on atual.

Metricas:

- expectativa em R;
- Profit Factor;
- drawdown;
- MFE capturado;
- lucro devolvido do MFE ate a saida;
- MAE;
- slippage;
- taxas;
- tempo em trade;
- estabilidade por ativo, setup e regime.

Nao otimizar no mesmo periodo usado para medir o resultado final.

# 11. Instrucoes para o Codex

O Codex deve trabalhar em branch separada baseada na fonte escolhida pelo responsavel tecnico. Nao deve alterar este PR de auditoria como se fosse patch de producao.

## 11.1 Primeiro: verificar independentemente

Para cada achado:

- localizar arquivo e funcao;
- confirmar ou refutar com evidencia;
- adicionar teste de caracterizacao antes do patch;
- classificar `CONFIRMED`, `PARTIAL`, `FALSE_POSITIVE` ou `INCONCLUSIVE`;
- registrar impacto e caminho de reproducao.

## 11.2 Depois: implementar em lotes pequenos

Ordem recomendada:

1. P0-007 ExecutionIntent antes da ordem;
2. P0-001/P0-002 stop replacement e validacao exata;
3. P0-003/P0-008 proibicao de close virtual e confirmacao de quantidade zero;
4. P0-004 score ausente fail-closed;
5. P0-005/P0-006 isolamento de shadow e identidade composta;
6. P0-009 add-on transacional e schema valido;
7. ProtectionManifest;
8. ownership de ordens;
9. telemetria;
10. otimizacao de latencia;
11. experimentos de gestao de lucro.

## 11.3 Testes obrigatorios

- exchange aceita entry e Mongo falha;
- timeout depois de entry aceita;
- restart durante `ENTRY_SENT`;
- fill parcial;
- stop antigo em preco/quantidade errados;
- novo stop falha durante substituicao;
- TP1, TP2 ou TP3 falham;
- close market parcial;
- timeout depois de close aceita;
- `modify_sl_tp_auto=false` em trade REAL;
- add-on executado e realinhamento de TP falha;
- duas contas operando o mesmo simbolo;
- Spot e Futures simultaneos;
- ordens manuais no mesmo simbolo;
- eventos duplicados do stream;
- divergencia entre REST e user-data stream.

## 11.4 Regras de seguranca

- nenhuma ordem real;
- usar fake exchange, mocks e paper adapter;
- nenhuma credencial;
- nenhuma alteracao de threshold, score, leverage ou sizing para mascarar os bugs;
- nenhum merge automatico;
- PR draft por lote;
- nao declarar `PASSED` sem testes de caos e reconciliacao.

## 11.5 Veredito final permitido

```text
BOT_FIXES_PASSED
BOT_FIXES_PARTIALLY_PASSED
BOT_FIXES_FAILED
BOT_FIXES_INCONCLUSIVE
```

`BOT_FIXES_PASSED` exige no minimo:

- intent persistido antes da ordem;
- recuperacao apos restart;
- stop exato e fail-safe;
- nenhuma close virtual em REAL;
- close confirmado por quantidade zero;
- score ausente bloqueado;
- shadow sem autoridade;
- Spot/Futures isolados;
- add-on com rollback/protecao confirmada;
- testes e build limpos;
- paper/shadow sem desync.

# 12. Decisao operacional

- analise estatica: concluida;
- paper trading: permitido somente em ambiente controlado;
- execucao automatica real: bloqueada;
- aumento de velocidade por remocao de filtros: proibido;
- aumento de risco por score: proibido ate calibracao;
- garantia de lucro: impossivel;
- objetivo valido: reduzir latencia evitavel, manter protecao e aumentar captura de MFE com expectativa e drawdown validados.
