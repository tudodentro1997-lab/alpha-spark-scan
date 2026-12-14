# Auditoria do bot de trading automatico — entrada, execucao e saida

Data: 2026-07-29  
Repositorio: `tudodentro1997-lab/alpha-spark-scan`  
Base auditada: `main` em `daffaa2600c24cc3530e4c972e5a031c80470a64`  
Escopo: Autoscan Futures, Radar Nexus, Sinais Automaticos, `binanceExecutor`, `RiskGuard`, `TradeMonitorEngine`, reconciliacao de ordens e add-ons.

## Veredito

`AUTOMATIC_TRADING_BOT_FAILED_LAUNCH_GATE`

O bot possui controles acima da media de um bot simples: contrato executavel, Risk Guard, filtro de sessao, spread, late-entry blocker, limite de posicoes, stop fisico logo apos a entrada, fechamento emergencial, TPs em escada, monitor de trade e reconciliacao periodica.

Entretanto, nao e seguro tentar torna-lo mais rapido ou mais agressivo antes de corrigir falhas de estado e protecao. Aumentar velocidade no estado atual pode apenas fazer o sistema chegar mais cedo a uma ordem errada, sem stop correto ou com banco divergente da exchange.

Esta auditoria nao promete lucro. O objetivo e reduzir atraso evitavel, impedir entradas invalidas e melhorar a captura de lucro depois de validacao por replay, shadow e paper trading.

## Fluxo atual resumido

```mermaid
flowchart TD
  A[Scanner macro 15m / fast discovery 15m] --> B[Prefiltros]
  B --> C[Analise profunda dos finalistas]
  C --> D[Adiciona ao Radar]
  C --> E[Contrato de Sinais Automaticos]
  D --> F[Watcher 3m]
  D --> G[Trigger 60s ou fechamento 1m/5m]
  E --> H[Ranking e selecao por setor]
  G --> H
  H --> I[Executor: DB + risco + sessao + posicoes + saldo + ticker + book]
  I --> J[Ordem market]
  J --> K[Salvar Trade]
  K --> L[Criar stop]
  L --> M[Criar TP1/TP2/TP3]
  M --> N[Monitor 60s]
  N --> O[Mover stop / parcial / fechar / add-on / expandir alvos]
  O --> P[Reconciliador 30s]
```

## Controles positivos confirmados

1. Sinal automatico FULL precisa estar `EXECUTABLE`, sem blockers e com plano estrutural.
2. O executor valida idade, zona de entrada, stop, TP1, RR restante e deslocamento do preco.
3. Entradas Spot nao sao encaminhadas ao executor Futures.
4. Existem locks, verificacao de posicao, limite de posicoes, trava direcional e pausa apos perdas.
5. Stop fisico e tentado antes dos TPs; falha inicial do stop aciona zeragem emergencial.
6. Reducoes e fechamentos usam `reduceOnly`.
7. O reconciliador compara protecoes do banco com a exchange a cada 30 segundos.
8. Add-on real e bloqueado quando modificacoes fisicas estao desativadas.
9. O codigo atual ja corrigiu parte de uma auditoria antiga: expansao de TPs e reducao de posicao agora tentam realinhar ordens reais.

Esses controles devem ser preservados.

# P0 — bloqueadores de dinheiro real

## P0-001 — troca de stop cancela o antigo antes de confirmar o novo

Arquivo: `backend/src/services/binanceExecutor.js`  
Funcao: `ensureStopLoss`

O fluxo atual:

1. localiza stops existentes;
2. cancela stops antigos;
3. somente depois tenta criar o novo stop;
4. se a criacao falha, o log afirma que o stop antigo foi mantido, embora ele ja tenha sido cancelado.

Consequencia: ao mover stop, a posicao pode ficar sem protecao. O problema tambem afeta add-ons, porque o add-on chama `ensureStopLoss` para ampliar a quantidade protegida.

Correcao minima:

- criar e confirmar o novo stop antes de cancelar o antigo quando a exchange permitir coexistencia temporaria;
- quando nao permitir, usar estado explicito `PROTECTION_REPLACEMENT_IN_PROGRESS`, rollback comprovado e zeragem de emergencia se a nova protecao nao for confirmada;
- confirmar preco, quantidade, lado, `reduceOnly/closePosition` e ID da ordem antes de declarar sucesso.

Teste obrigatorio: falhar a criacao do novo stop e comprovar que o antigo continua ativo ou que a posicao foi zerada.

## P0-002 — qualquer stop existente pode ser aceito como o stop correto

Na entrada inicial, `ensureStopLoss` retorna sucesso quando encontra qualquer stop e `oldStopPrice` nao foi informado. Nao confirma se o stop encontrado possui o preco e a quantidade desejados.

Consequencia: uma ordem antiga, manual ou com quantidade incorreta pode fazer o executor declarar a posicao protegida sem estar protegida pelo plano atual.

Correcao minima: sucesso somente quando existir uma ordem compativel com `symbol + side + triggerPrice + quantity/closePosition + marketType + account`.

## P0-003 — fechamento virtual pode marcar trade REAL como fechado sem fechar a exchange

Arquivo: `backend/src/services/TradeMonitorEngine.js`  
Funcoes: `executeActions`, `closeTrade`

Quando `modify_sl_tp_auto=false`, o monitor define `skipPhysical=true`. Mesmo assim, uma acao `CLOSE_TRADE` pode:

- nao enviar ordem de fechamento;
- marcar o documento como `CLOSED_VIRTUAL_BY_TRADE_MONITOR`;
- zerar `remainingAmount`;
- registrar `pnlReliable=true`;
- atualizar o Risk Guard como se o trade tivesse sido encerrado.

A posicao real pode continuar aberta e deixar de ser monitorada porque o banco a considera fechada.

Correcao minima: em trade `REAL`, `CLOSE_TRADE`, `REDUCE_POSITION` e `MOVE_STOP` devem retornar `PHYSICAL_ACTION_DISABLED` sem alterar estado financeiro. Nunca marcar REAL como fechado sem confirmacao da exchange.

## P0-004 — score ausente recebe valor 100

Arquivo: `backend/src/services/binanceExecutor.js`  
Funcao: `resolveSignalScore`

Quando nenhum campo de score valido existe, o fallback e `100`.

Consequencia: contrato incompleto pode ultrapassar o score minimo do perfil. Mesmo que outros gates ainda existam, a ausencia de dado e tratada como perfeicao, violando fail-closed.

Correcao minima:

- score ausente retorna `null`/`NaN` controlado;
- execucao automatica falha com `MISSING_TECHNICAL_SCORE`;
- o campo usado para elegibilidade deve ser o mesmo usado para sizing e auditoria.

## P0-005 — direcao shadow pode chegar ao Radar operacional

Achado herdado e reconfirmado na auditoria de consistencia: `nexusAgentsShadow` pode transformar `NO_TRADE` em LONG/SHORT dentro do Radar, e o watcher pode preservar direcao anterior.

Consequencia: o executor pode receber uma tese que nao foi autorizada pelo motor central.

Correcao minima: shadow somente telemetria; `decisionSnapshot.rawSignal` imutavel; nenhuma promocao de observacao pode inventar direcao operacional.

## P0-006 — Radar nao separa corretamente Spot e Futures

O modelo do Radar usa `symbol` unico e queries por simbolo, apesar de possuir `marketType`.

Consequencia: estado, plano ou direcao de Spot e Futures podem colidir. Para o bot automatico Futures, isso e risco de entrada baseada no mercado errado.

Correcao minima: identidade composta `exchange + marketType + symbol`, migracao idempotente e todas as queries/cooldowns usando a mesma identidade.

# P1 — falhas materiais de entrada e saida

## P1-001 — reconciliacao de TP possui variavel fora do escopo

No reconciliador, `expectedTargets` e declarado dentro de `if (currentPrice)` e usado depois fora desse bloco quando `tpNeedsSync=true`.

Consequencia: uma divergencia real de TPs pode gerar `ReferenceError` justamente quando o sistema tenta corrigir a protecao.

## P1-002 — falha em TP individual nao bloqueia sucesso da entrada

Depois do stop, TP1/TP2/TP3 sao enviados sequencialmente. Falhas individuais sao apenas registradas em log; o trade pode terminar marcado como protegido mesmo com cobertura parcial ou sem TPs.

Melhoria: criar manifesto de protecao com quantidade total coberta. O estado `PROTECTED` exige stop confirmado e politica explicita de TP/runner. Caso contrario usar `PROTECTION_PARTIAL_REVIEW_REQUIRED`.

## P1-003 — fechamento market nao e confirmado antes de marcar CLOSED

O Trade Monitor envia uma ordem market reduce-only e em seguida marca o trade fechado, sem uma verificacao obrigatoria de posicao zerada/fill completo.

Melhoria: estado `CLOSING`, aguardar evento/fill, consultar posicao, somente entao `CLOSED_CONFIRMED`.

## P1-004 — preco medio real da entrada pode ser substituido pelo ticker anterior

O `BinanceAdapter.createMarketOrder` retorna `filled`, mas nao retorna `price/average`. O executor usa `order.price || ticker.last`, portanto pode salvar o preco observado antes da ordem em vez do preco medio executado.

Consequencia: R, stop relativo, PnL, MFE/MAE e sizing de add-on podem ficar deslocados.

Melhoria: usar `order.average`, `order.cost / order.filled`, fills ou evento `ORDER_TRADE_UPDATE` antes de congelar `actualEntryPrice`.

## P1-005 — scanner espera todos os finalistas antes de executar o melhor sinal

As analises profundas ocorrem em lotes; existe atraso entre lotes; ranking e execucao so acontecem depois do processamento dos finalistas.

Consequencia: o primeiro setup executavel pode envelhecer enquanto o scanner termina ativos menos relevantes.

Melhoria: fila de candidatos executaveis por evento. Um candidato com contrato completo entra imediatamente na fila de preflight; ranking global continua em paralelo para os slots restantes.

## P1-006 — descoberta inicial continua lenta para ativo fora do Radar

- scan macro e fast discovery: aproximadamente 15 minutos;
- watcher: 3 minutos;
- trigger: 60 segundos;
- fechamento 1m/5m acelera apenas ativos ja no Radar;
- ativo fora do Radar recebe varredura estrutural em tempo real principalmente no fechamento de 1h.

Melhoria: shortlist dinamica via streams 1m/5m para ativos liquidos, usando prefilter barato e sem analise completa do universo. Nao reduzir todos os filtros; antecipar descoberta e manter confirmacao separada.

## P1-007 — preflight repete consultas e filtros

Antes da ordem existem varias operacoes sequenciais: Settings, exchanges ativas, Risk Guard, sessao, trades ativos, reentrada, posicoes, perdas recentes, margem, alavancagem, saldo, ticker e order book. Spread e validado duas vezes.

Melhoria:

- snapshot de risco/config versionado em memoria;
- consultas independentes em paralelo;
- uma unica leitura de book/ticker;
- preflight puro com prazo de validade curto;
- telemetria por etapa para medir p50/p95/p99 antes de remover qualquer protecao.

## P1-008 — capacity lock pode esperar ate 30 segundos

A fila de capacidade aguarda ate 30 segundos. Em mercado rapido, o sinal pode expirar durante a espera e ser rejeitado somente depois.

Melhoria: fila real com prioridade, deadline do sinal e revalidacao antes de ocupar o lock. Nao bloquear a thread de execucao aguardando polling.

## P1-009 — slippage hardcoded permite chasing em ativos escolhidos por regex

O executor aceita deslocamento absoluto de ate 0,85% para uma lista fixa de ativos e 0,35% para os demais. O calculo usa distancia absoluta e nao diferencia movimento favoravel de movimento que consumiu o alvo.

Melhoria: limite derivado de ATR, spread, profundidade, RR restante e direcao. Calcular preco medio executavel para o tamanho real da ordem; nao usar lista fixa de moedas.

## P1-010 — OBI guard e simplista e vulneravel a ruido/spoofing

O guard soma quantidades brutas dos 20 niveis e bloqueia em 75%. Nao pondera distancia do preco, notional, persistencia, cancelamentos ou resiliencia do book.

Melhoria: usar order-flow imbalance multi-nivel, profundidade monetaria, preco medio executavel e persistencia por varios snapshots. Manter em shadow ate demonstrar reducao de slippage/falsos positivos.

## P1-011 — elegibilidade e tamanho usam campos de score diferentes

A aprovacao usa `resolveSignalScore`, mas o sizing usa diretamente `signal.confidenceScore`.

Consequencia: o mesmo trade pode ser aprovado com um score e dimensionado por outro. Alem disso, o score tecnico atual nao e probabilidade calibrada.

Melhoria: `technicalScore` unico e versionado; risco nao deve aumentar automaticamente por score antes de calibracao fora da amostra.

## P1-012 — multiplicadores podem elevar risco para 2,25 vezes o risco base

Score >=92 multiplica o risco por 1,5 e perfil Aggressive multiplica novamente por 1,5. Como o score nao e probabilidade calibrada, a exposicao pode aumentar com base em overconfidence.

Melhoria: congelar sizing por score; usar risco base por R, volatilidade e limites do portfolio. Qualquer curva de sizing deve ser validada separadamente em walk-forward.

## P1-013 — calculo de lote limita Futures como se fosse Spot

`calculatePositionSize` aplica `min(calculatedSize, balance / entry)` para todas as execucoes. Isso limita notional a aproximadamente 1x o saldo mesmo quando existe configuracao de alavancagem.

Nao e necessariamente inseguro, mas contradiz o perfil de leverage e torna a configuracao enganosa. Definir explicitamente se a alavancagem serve apenas para margem ou para exposicao.

## P1-014 — locks e consultas de trade nao sao completamente escopados

`activeLocks`, lock de execucao e varias queries usam principalmente `symbol/mode/direction`, enquanto o modelo possui `userId`, `exchangeAccountId`, `executionScope`, `exchange` e `marketType`.

Consequencia: uma conta pode bloquear outra ou um trade de uma exchange pode ser confundido com outro.

Melhoria: chave canonica de execucao por conta/exchange/mercado/simbolo/direcao/modo.

## P1-015 — monitor pode reagir tarde e processa trades sequencialmente

O monitor roda a cada 60 segundos, busca varios timeframes e processa trades um a um. Depois de uma acao, existe cooldown de 10 minutos; fechamento de reversao exige cinco confirmacoes e score heuristico alto.

Consequencia: pode devolver lucro ao mercado em reversoes rapidas. Aumentar agressividade sem replay tambem pode cortar winners cedo demais.

Melhoria:

- eventos de preco/ordem via WebSocket para protecao imediata;
- analise estrutural fechada continua em 1m/5m;
- cooldown diferente para protecao, parcial, expansao e add-on;
- hard invalidation ignora cooldown;
- comparar saida atual contra stop progressivo, parcial por R e trailing estrutural em shadow.

## P1-016 — `reversalProbability` e `continuationProbability` nao sao probabilidades calibradas

Sao somas de pesos heuristicas limitadas a 0–100. Devem ser chamadas de scores, nao probabilidades, ate existir reliability curve e validacao fora da amostra.

## P1-017 — politica de breakeven esta duplicada e contraditoria

Perfis definem `breakevenAtR` entre 0,5R e 1,2R, mas `getProtectiveStop` move para proximo da entrada a partir de 0,4R. O monitor nao usa claramente o `breakevenAtR` armazenado no perfil nessa decisao.

Melhoria: uma unica politica de protecao por contexto/setup, versionada e testada.

## P1-018 — pesos de TP deixam residual implicito

Algumas estrategias usam pesos que somam 0,75–0,90. Na entrada inicial, os pesos sao aplicados sem normalizacao, deixando parte da posicao sem TP. Isso pode ser um runner desejado, mas nao esta representado como contrato explicito.

Melhoria: `runnerWeight` explicito e soma obrigatoria igual a 1,00. O runner precisa de stop/trailing e criterio de encerramento proprios.

## P1-019 — add-on pode ficar sem TPs realinhados

Depois de adicionar posicao, se a substituicao dos TPs falhar, o sistema registra revisao manual, mas retorna sucesso e mantem a exposicao maior.

Melhoria: rollback do add-on ou protecao alternativa confirmada. Add-on nunca pode aumentar exposicao e depender de revisao manual posterior.

## P1-020 — cancelamento amplo pode atingir ordens alheias

`cancelRemainingOrders` pode chamar `cancelAllOrders(symbol)`. Em conta compartilhada com ordens manuais, isso pode cancelar ordens nao pertencentes ao bot.

Melhoria: cancelar apenas IDs/clientOrderIds pertencentes ao trade e confirmar cada cancelamento.

## P1-021 — Risk Guard nao restaura corretamente todos os escopos

O estado por usuario/conta existe em memoria, mas o recovery do banco reconstroi principalmente o estado global. A consulta usa `timestamp` de abertura, nao `closedAt`, para PnL diario/semanal.

Consequencia: restart pode perder circuit breaker por escopo e atribuir resultado ao dia incorreto.

## P1-022 — feed pode permanecer visivel por 45 minutos, executor aceita 20

A UI/feed e a execucao possuem janelas diferentes. Isso e aceitavel somente se o card for degradado explicitamente para `REVALIDATION_REQUIRED`; caso contrario o usuario ve sinal ativo que o executor rejeita.

# Como ficar mais rapido sem remover seguranca

## 1. Separar descoberta, decisao e execucao

```text
stream barato 1m/5m
→ shortlist
→ analise central fechada
→ trigger confirmado
→ preflight cacheado
→ ordem
```

Nao executar analise profunda de todo o universo antes de liberar o primeiro sinal valido.

## 2. Medir latencia antes de otimizar

Registrar timestamps:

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

Gerar p50/p95/p99 por etapa, ativo e motivo de rejeicao.

## 3. Usar streams em vez de polling para estado de ordem

Market stream para shortlist; user-data stream para fill, parcial, cancelamento e posicao. REST continua como reconciliacao, nao como unica fonte de verdade.

## 4. Calcular impacto da propria ordem

Antes da entrada, percorrer a profundidade do book para o lote real e calcular:

- preco medio executavel;
- slippage esperado;
- profundidade consumida;
- RR apos slippage e taxas.

Substituir o OBI bruto por medida multi-nivel em shadow.

## 5. Preflight imutavel e paralelo

Config, risco, posicoes e mercado devem formar um snapshot curto e versionado. Validacoes independentes rodam em paralelo e produzem um unico `ExecutionVerdict`.

# Como melhorar captura de lucro sem prometer lucro

## 1. Primeiro garantir estado real

Nenhuma estrategia de saida e confiavel se fill, stop, TP e fechamento nao estiverem confirmados na exchange.

## 2. Unificar gestao em R

Registrar por trade:

- R atual;
- MFE e MAE em R;
- lucro maximo devolvido;
- motivo de saida;
- tempo ate MFE;
- resultado antes/depois de custos.

## 3. Separar protecao de lucro de encerramento de tese

- hard invalidation: acao imediata, sem cooldown;
- protecao de winner: stop progressivo/runner;
- parcial: somente quando melhora expectativa validada;
- expansao de alvo: somente com stop ja protegendo risco;
- add-on: somente depois de protecao confirmada e budget de risco preservado.

## 4. Comparar politicas em shadow

Comparar sem alterar producao:

A. gestao atual;  
B. stop para BE por perfil;  
C. parcial + runner explicito;  
D. trailing ATR;  
E. trailing estrutural;  
F. saida por hard invalidation.

Medir retorno em R, PF, drawdown, MFE capturado, lucro devolvido, custos e estabilidade por ativo/regime. Nao escolher a politica com maior lucro no mesmo periodo usado para cria-la.

# Ordem recomendada

1. corrigir todos os P0;
2. criar testes de integracao com exchange fake e Mongo isolado;
3. implantar telemetria de latencia e estado de ordens;
4. executar paper/shadow sem mudar thresholds;
5. otimizar descoberta e preflight;
6. comparar saidas em replay/walk-forward;
7. somente depois habilitar mudancas pequenas por feature flag.

## Decisao de lancamento

- Analise e paper trading: podem continuar em ambiente controlado.
- Execucao real automatica: nao recomendada enquanto P0-001 a P0-006 permanecerem.
- Aumentar velocidade, alavancagem ou sizing por score: proibido antes da correcao e validacao.
- Garantia de sair no lucro: tecnicamente impossivel; o objetivo correto e aumentar captura de MFE e reduzir perdas/devolucao de lucro com risco controlado.
