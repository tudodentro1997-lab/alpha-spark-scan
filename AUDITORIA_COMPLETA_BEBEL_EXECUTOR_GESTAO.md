# Auditoria tecnica completa - Bebel executor, gestao e inteligencia operacional

Data: 2026-05-14  
Escopo: executor real, risk guard, trade management, TradeMonitorEngine, scanner/radar, robustez de producao, historico local e backtest realista.

## Resumo executivo

A Bebel ja passou do nivel de bot varejo simples. Ela tem executor real, filtros antes da ordem, risk guard, max positions, trava direcional, tilt guard, stop loss blindado, parciais, breakeven, trailing por ATR, radar, scheduler, sincronizacao com exchange e TradeMonitorEngine com Trade Health Score.

Mas o ponto brutal: **a contabilidade operacional ainda nao e confiavel**. A API local retornou 48 trades no historico, 47 fechados, e **45 dos 47 fechados estao com `pnl = 0`**. Isso significa que o sistema pode ate operar, mas nao mede direito se ganha ou perde. Sem PnL realizado confiavel, risk guard, drawdown, profit factor, calibracao de score e validacao de edge ficam parcialmente cegos.

Classificacao final: **Intermediario alto em arquitetura, Intermediario em operacao real**. Ainda nao e institucional.

## Evidencias principais no codigo

- Executor real: `backend/src/services/binanceExecutor.js`
- Risk guard: `backend/src/services/riskGuard.js`
- Scheduler: `backend/src/services/schedulerService.js`
- Trade monitor: `backend/src/services/TradeMonitorEngine.js`
- Modelo de trade: `backend/src/models/Trade.js`
- Ranking/elite: `backend/src/services/scanner/ranking.js`
- Radar: `backend/src/services/scanner/radarService.js`
- Exchange/CCXT: `backend/src/services/exchange.js`
- Rotas do painel: `backend/src/routes/botRoutes.js`

## Numeros observados agora

Consulta local via API `http://127.0.0.1:3001/api/bot/history`:

- Total retornado: 48 trades.
- Abertos: 1 trade real aberto.
- Fechados: 47.
- Fechados com `pnl = 0`: 45.
- Percentual de PnL zerado nos fechados: **95,74%**.
- Soma de PnL registrada nos 47 fechados: **0,014877 USDT**.
- Direcao: 40 LONG vs 8 SHORT.

Consulta `api/bot/risk`:

- `dailyPnl`: 0.
- `tradesToday`: 3.
- `accountBalance`: 0.
- `lossLimitUSD`: `N/A`.
- Config atual: loss diario 3%, max trades dia 20, leverage 7x, maxConcurrentTrades 4, min score 75, max margem por trade 8%.

Consulta `api/bot/trade-monitor`:

- 1 trade real aberto: `FIL/USDT:USDT LONG`.
- O ultimo ciclo retornou score 58, estado `Enfraquecendo`.
- O registro persistido do trade, porem, mostrava `healthScore: 0` e `Dados insuficientes`.
- Isso indica inconsistencia entre resultado em memoria e estado persistido, ou corrida entre monitores/syncs.

Backtest realista em `backend/backtest_results_real.json`:

- BTC: 14 trades, win rate 14,29%, PF 0,29, net -59,66%, max DD 69,98%.
- ETH: 8 trades, win rate 25%, PF 0,92, net -6,33%, max DD 49,49%.
- SOL: 5 trades, win rate 40%, PF 1,96, net +35,63%, max DD 37,21%.

Conclusao quantitativa: a performance realista ainda nao prova edge. A contabilidade real tambem nao permite confiar no PnL exibido.

## Pontos fortes da Bebel

1. **Nao executa sinal fraco diretamente.** `executeTrade` exige `isExecutable === true`, `signalStage === EXECUTABLE`, sem `executionBlockers`, e bloqueia TP matematico puro.
2. **Tem protecao antes da entrada.** Risk guard, session filter, slippage guard, spread guard, OBI guard, max positions, trava direcional e tilt guard.
3. **Stop loss e colocado antes dos TPs.** `ensureStopLoss` e chamado logo depois da ordem market e antes das ordens de take profit.
4. **Stop loss tem retry e fallback emergencial.** Se nao consegue criar SL inicial, tenta fechamento emergencial.
5. **Nao cancela TP ao mover stop.** A logica tenta criar o novo stop antes de cancelar o antigo, reduzindo janela sem protecao.
6. **Tem max posicoes e diversificacao setorial no scanner.** O scanner seleciona sinais de elite e evita repetir setor quando possivel.
7. **Tem TradeMonitorEngine real.** Calcula health score, probabilidade de reversao, continuacao, forca de tendencia, sinais e recomendacoes.
8. **Anti-overmanagement existe.** O monitor exige multiplas confirmacoes, candle fechado, cooldown de 10 minutos, idade minima do trade e maximo de 5 alteracoes.
9. **Existe reentry block.** Apos fechamento por reversao provavel, bloqueia reentrada por 45 minutos.
10. **Scheduler e organizado.** Sync de posicoes 30s, trade logger 1m, radar 3m, trade monitor 1m, e `clearAll` reduz risco de timers duplicados.

## Falhas criticas

### 1. PnL real esta quebrado ou incompleto

Impacto: **altissimo**.

Com 45 de 47 trades fechados mostrando `pnl = 0`, a Bebel nao sabe se esta ganhando ou perdendo. Isso contamina:

- daily loss limit;
- consecutive losses;
- profit factor;
- drawdown;
- calibracao de score;
- ranking de setups;
- diario de sinais;
- decisao de pausar ou continuar.

Sem PnL realizado confiavel, o sistema pode continuar operando depois de uma sequencia ruim ou pausar sem motivo. Em termos de PnL real, essa e a falha numero 1.

### 2. Risk Guard esta sem saldo real em memoria

`api/bot/risk` mostrou `accountBalance: 0` e `lossLimitUSD: N/A`.

O codigo atual depende de `updateAccountBalance` chamado pelo executor. Se o saldo nao estiver carregado, o limite de perda diaria vira fallback interno de 50 USDT ou fica mal exibido no painel.

Impacto: **alto**. Uma conta pequena pode aceitar perda diaria grande demais; uma conta maior pode ficar com protecao mal calibrada.

### 3. Nao ha idempotencia forte na execucao

O executor bloqueia se ja existe posicao aberta na exchange, mas nao cria um registro `PENDING`/lock antes da ordem. Scanner, radar e outros fluxos podem chamar `executeTrade` quase ao mesmo tempo.

Impacto: **alto**. O risco e ordem duplicada em corrida curta, especialmente quando:

- dois scanners detectam o mesmo sinal;
- radar e scanner promovem o mesmo ativo;
- exchange demora para refletir a posicao em `fetchPositions`;
- DB ainda nao tem o trade salvo.

Sistema institucional usa `clientOrderId`, lock por simbolo/direcao e estado `PENDING_ORDER`.

### 4. Entrada market sem validacao robusta de fill parcial

A Bebel envia `createOrder(symbol, 'market', side, amount)`, mas salva `amount` solicitado e coloca SL/TP usando esse tamanho. Nao vi reconciliacao imediata obrigatoria do fill real antes de posicionar protecao.

Impacto: **alto** em ativos iliquidos/volateis. Se houver preenchimento parcial, SL/TP podem ficar com tamanho incorreto.

### 5. TP expandido pelo TradeMonitorEngine nao altera ordens reais

`expandTargets` atualiza `trade.takeProfit2` e `trade.takeProfit3` no banco, mas nao cancela/recria ordens `TAKE_PROFIT_MARKET` na Binance.

Impacto: **alto**. A interface pode dizer que deixou winner correr, mas a exchange ainda pode ter TP antigo que fecha cedo. Isso destrói a promessa de "expandir TP2/TP3".

### 6. Reducao adaptativa nao reequilibra TPs restantes

Quando `reducePosition` fecha parte da posicao, ele reduz `trade.amount`, mas nao recalibra as ordens TP ja abertas. O mesmo vale para algumas parciais defensivas.

Impacto: **medio/alto**. Ordens reduce-only podem rejeitar, fechar mais do que o planejado ou deixar sobras sem TP adequado.

### 7. Fechamento emergencial usa preco estimado, nao fill real

`closeTrade` calcula PnL com `assessment.currentPrice`, nao com o fill real da ordem de fechamento nem com taxas. O `syncPositions` tenta corrigir depois, mas o historico com PnL zerado mostra que essa correcao nao esta confiavel.

Impacto: **alto**. Risk guard pode registrar win/loss errado.

### 8. MAX_DRAWDOWN existe na config, mas nao e realmente aplicado

`MAX_DRAWDOWN_PCT` aparece na configuracao, mas a avaliacao de risco usa perda diaria e losses consecutivos. Nao vi uma curva de equity real acionando drawdown breaker.

Impacto: **medio/alto**. Drawdown acumulado pode escapar se vier em varios dias sem bater limite diario.

### 9. Estado do monitor inconsistente no trade real aberto

O endpoint mostrou o ultimo resultado do monitor como score 58/enfraquecendo, mas o trade persistido no painel estava com score 0/dados insuficientes.

Impacto: **medio/alto**. Se o painel e a logica persistida divergem, o operador nao sabe qual estado e verdadeiro. Tambem pode haver corrida de escrita no documento `Trade`.

### 10. Sem websocket/order stream para estado de ordens

A arquitetura e REST polling. Isso e aceitavel para swing/15m/1h, mas nao e execucao institucional.

Impacto: **medio**. Em movimento rapido, 30s-60s de latencia entre fill, sync, monitor e fechamento pode custar muito.

## Riscos estruturais

- **Risco de desync exchange/DB:** se a ordem abre mas o save no Mongo falha, a posicao fica real sem trade gerenciado.
- **Risco de TP/SL stale:** ajustes adaptativos no banco podem nao refletir ordens reais.
- **Risco de metricas falsas:** historico com PnL zerado invalida PF, win rate e drawdown.
- **Risco de overconfidence:** score alto e execucao real nao significam edge se a medicao posterior esta quebrada.
- **Risco de sobrealavancagem operacional:** config atual mostra leverage 7x e max trades dia 20; para uma estrategia ainda nao validada, isso e agressivo.
- **Risco de ordem duplicada:** falta lock atomico/idempotencia por simbolo.
- **Risco de monitor cego:** quando OHLCV/derivatives falham e viram dados insuficientes, o trade pode ficar sem gestao adaptativa no momento critico.

## Nivel de inteligencia operacional

**Intermediario alto.**

A Bebel ja tem inteligencia operacional real:

- Trade Health Score;
- reversal probability;
- continuation probability;
- categoria por estrutura/momentum/tendencia/fluxo/liquidez/BTC/volatilidade/exaustao;
- acoes adaptativas;
- cooldown anti-overmanagement;
- fechamento por reversao provavel;
- expansao de alvos.

Mas ainda nao e institucional porque:

- parte das acoes adaptativas nao chega na exchange;
- PnL real nao fecha;
- nao existe order-state machine;
- nao ha websocket de ordens/posicoes;
- o monitor pode ficar com dados insuficientes;
- nao ha calibracao por resultado real.

## Qualidade da gestao de risco

**Boa intencao, execucao incompleta.**

Pontos bons:

- daily loss limit;
- max trades/day;
- max consecutive losses;
- max margin per trade;
- max concurrent trades;
- directional tilt guard;
- directional exposure limit;
- sector correlation guard no scanner.

Pontos fracos:

- account balance estava 0 no status;
- drawdown acumulado nao aplicado;
- PnL real zerado inutiliza circuit breaker;
- sizing nao e adaptativo por volatilidade/regime alem do stop distance;
- nao ha reducao de risco apos volatilidade extrema ou regime ruim;
- max trades dia 20 e alto para um motor ainda em validacao.

Nota: **6/10 no desenho, 3/10 enquanto PnL/saldo nao forem confiaveis.**

## Qualidade do trade management

**Intermediario.**

O que existe:

- parcial 50% em 1R;
- BE em 0,7R;
- ATR trailing depois de 2,5R;
- TradeMonitorEngine aproxima stop, reduz posicao, fecha trade e expande targets;
- limite maximo de mudancas;
- cooldown entre ajustes.

Problemas:

- BE em 0,7R pode cortar trades saudaveis cedo demais em ativos volateis;
- parcial fixa de 50% pode destruir expectativa se o sistema depender de winners longos;
- trailing so entra depois de 2,5R no executor classico;
- TP expansion nao atualiza ordens reais;
- parciais adaptativas nao reequilibram TPs existentes;
- sem comparacao estatistica de "com parcial vs sem parcial".

Nota: **6/10 conceitual, 4/10 operacional real.**

## Qualidade do fechamento emergencial

**Media.**

Pontos bons:

- se nao consegue criar SL inicial, tenta fechar emergencia;
- TradeMonitorEngine fecha por reversao provavel com confirmacoes;
- evita fechar winner forte sem prova extra;
- cancela ordens remanescentes apos fechamento pelo monitor.

Pontos fracos:

- depende de REST polling e ciclo de 1 minuto;
- PnL calculado por preco atual, nao fill real;
- se close market falha, nao ha fila persistente de retry;
- sem ordem OCO real completa com estado auditavel;
- sem alerta critico persistente de posicao sem DB.

Nota: **5/10**.

## Filtros operacionais

### Ajudam de verdade

- `SIGNAL_NOT_EXECUTABLE` gate.
- Risk guard antes da ordem.
- Max positions.
- Trava direcional.
- Tilt guard por perdas recentes na mesma direcao.
- Slippage guard.
- Spread guard.
- SL antes de TP.
- News/BTC guard no motor de analise.
- Cooldown de sinais.

### Atrapalham ou podem distorcer

- OBI guard com snapshot unico do book: pode bloquear trade bom por parede falsa/spoofing.
- Session filter sem calibracao por PnL de sessao.
- BE 0,7R e parcial 1R podem reduzir convexidade.
- Max trades dia 20 e leverage 7x podem ser agressivos demais.

### Fracos

- Liquidity guard nao estima impacto real da ordem no book.
- Slippage guard usa ticker last vs expected entry, nao fill esperado por book depth.
- Correlacao por setor e manual/lista fixa; nao mede beta/correlacao real.
- Rate-limit/backoff nao e centralizado.

## Robustez em producao

**Aguenta operacao pequena, nao operacao pesada institucional.**

Pontos positivos:

- `enableRateLimit` no CCXT.
- timeout 15s.
- scheduler evita duplicar timers.
- trade monitor tem lock `running`.
- scanner usa chunks e pausas.

Pontos fracos:

- sem websocket de user data stream;
- sem lock atomico de ordem por simbolo;
- sem `clientOrderId` idempotente;
- sem estado `PENDING/FILLED/PARTIALLY_FILLED/PROTECTED`;
- sem reconciliador de ordens abertas vs plano do trade;
- falhas de `fetchOHLCV` viram array vazio e podem gerar monitor "dados insuficientes";
- DB save pode falhar depois da posicao real abrir;
- tradeLogger tenta reconstruir PnL por income/trades, mas historico mostra que nao esta resolvendo.

## Monitoramento do trade

Existe e e uma das melhores partes da arquitetura:

- health score 0-100;
- reversal probability;
- continuation probability;
- trend strength;
- category scores;
- reason/summary;
- action log;
- painel via rota `/api/bot/trade-monitor`.

Mas:

- precisa persistir de forma consistente;
- precisa nao sobrescrever score real com `Dados insuficientes`;
- precisa mostrar quando uma acao foi planejada mas bloqueada por cooldown/confirmacao;
- precisa confirmar se ordens reais foram alteradas apos cada decisao;
- precisa gravar timeline completa com fill id/order id.

## Performance operacional

Para ate 4 posicoes e dezenas/centenas de ativos, esta aceitavel. Para escala maior, existem gargalos:

- scanner baixa muitos candles por ativo;
- radar reanalisa ativos com OHLCV multi-timeframe;
- trade monitor faz 8 chamadas por trade por ciclo;
- sem fila centralizada de requisicoes;
- sem cache/coalescing por simbolo/timeframe entre scanner/radar/monitor;
- sem prioridade para trade aberto em evento critico.

Para cripto intraday, funciona. Para forex/acoes ou multi-exchange pesado, precisa fila, cache e streaming.

## O que aumenta Profit Factor

1. Corrigir PnL realizado e fees. Sem isso, nao ha PF confiavel.
2. Implementar order-state machine.
3. Reconciliar ordens reais de TP/SL apos cada parcial/BE/trailing/expansao.
4. Trocar TP expansion de "DB only" para "cancel/recreate real TP orders".
5. Medir efeito de BE 0,7R e parcial 50% por backtest A/B.
6. Reduzir max trades dia ate a estrategia provar edge.
7. Calibrar score por bucket e setup type usando resultado real.
8. Usar trailing adaptativo por regime: volatilidade alta precisa trailing mais largo.
9. Melhorar entrada limit/marketable limit em vez de market seco quando spread/impacto pioram.
10. Criar "do not trade" por regime de mercado e por desempenho recente do setup.

## O que esta causando drawdown

Pelo backtest realista:

- BTC PF 0,29 e DD 69,98%;
- ETH PF 0,92 e DD 49,49%;
- SOL positivo, mas amostra pequena e DD 37,21%.

Provaveis causas:

- entradas ainda atrasadas em rompimento;
- parciais/BE podem cortar winners;
- stop/TP nao calibrados por regime;
- score nao calibrado por PnL;
- reversao/continuacao ainda em maturacao;
- execucao market com slippage;
- filtro HTF/SMC protege, mas nao garante expectancy;
- gestao real e backtest/produção nao perfeitamente alinhados.

## Melhorias prioritarias

### P0 - Antes de aumentar lote

1. **Consertar PnL realizado.**
   - Usar Binance income `REALIZED_PNL`, comissões e funding.
   - Associar por `orderId`, `clientOrderId`, symbol, side e timestamp.
   - Nunca fechar trade com `pnl = 0` por fallback silencioso.

2. **Criar order-state machine.**
   - `SIGNAL_ACCEPTED`
   - `PENDING_ENTRY`
   - `ENTRY_FILLED`
   - `PROTECTION_PLACED`
   - `PARTIALLY_CLOSED`
   - `CLOSING`
   - `CLOSED`
   - `DESYNC_REQUIRES_ATTENTION`

3. **Adicionar idempotency/lock.**
   - Lock por `symbol + direction`.
   - `clientOrderId` unico.
   - TTL de lock.
   - Nao permitir duas execucoes simultaneas do mesmo ativo.

4. **Reconciliador de ordens.**
   - Comparar DB vs Binance:
     - posicao;
     - SL;
     - TPs;
     - quantidade restante;
     - reduceOnly;
     - closePosition.
   - Reparar ou alertar.

5. **TP expansion real.**
   - Cancelar TPs antigos.
   - Recriar TP2/TP3 na exchange.
   - Validar quantidade restante.

### P1 - Para aumentar PF

6. Backtest A/B de BE/parcial/trailing.
7. Sizing adaptativo por volatilidade e score calibrado.
8. Correlacao real entre ativos, nao so setor fixo.
9. Slippage por profundidade do book.
10. Monitor nao deve persistir `healthScore 0` por falha de dados; deve manter ultimo estado valido e marcar `dataStale`.

### P2 - Para ficar profissional

11. User data stream/websocket de ordens e posicoes.
12. Fila centralizada de requests com retry/backoff.
13. Painel de timeline de eventos por trade.
14. Auditoria de cada ordem com payload, resposta, fill e fee.
15. Alertas criticos para posicao real sem trade no DB.

## O que remover ou reduzir

- Nao usar PF/win rate atual como prova, enquanto `pnl = 0` dominar historico.
- Reduzir reliance em OBI snapshot unico.
- Reduzir max trades/day de 20 ate validar edge.
- Nao vender "TP expandido" como real enquanto nao alterar ordem na exchange.
- Remover/aposentar qualquer logica legada que execute fora do motor unificado.
- Evitar modo REAL com leverage alto enquanto reconciliacao nao estiver completa.

## O que adicionar

- `OrderExecution` model separado de `Trade`.
- `PositionReconciler`.
- `OrderRepairService`.
- `clientOrderId` idempotente.
- `dataStale` no TradeMonitor.
- `realizedPnlSource`.
- `feePaid`, `fundingPaid`, `slippageReal`.
- `mfe/mae` real por candle ou tick.
- `setupType` no resultado final do trade.
- `riskUnitR` e PnL em R.
- Dashboard: "por que abriu", "por que mexeu stop", "por que fechou", "ordem real confirmada?".

## Veredito final

1. **A Bebel protege capital de verdade?** Parcialmente. Ela tem boas travas, mas PnL/saldo/reconciliacao quebrados reduzem muito a protecao real.
2. **A gestao operacional e boa?** Conceitualmente sim; operacionalmente ainda incompleta.
3. **O trailing e inteligente?** Melhor que fixo, mas ainda nao validado. ATR trailing apos 2,5R e TradeMonitor adaptativo sao bons, mas precisam A/B test.
4. **O sistema fecha trades bem?** Ainda nao da para afirmar. O fechamento usa market e PnL aproximado; historico real nao esta confiavel.
5. **A Bebel entende reversao e continuacao?** Melhorou bastante com TradeMonitorEngine e novo motor estrutural, mas precisa provar em PnL e refletir ordens reais.
6. **Existe edge operacional real?** Hipotese existe; prova ainda nao.
7. **Maior vazamento de edge:** PnL/reconciliacao/ordens reais desalinhadas com o plano.
8. **Maior risco oculto:** posicao real desincronizada do DB ou ordens TP/SL stale apos gestao adaptativa.
9. **O que falta para institucional:** state machine de ordens, websocket, idempotencia, reconciliacao, PnL real, auditoria de fills e calibracao estatistica.
10. **Classificacao final:** **Intermediario**. Arquitetura caminhando para avancado, mas operacao real ainda nao e institucional.

