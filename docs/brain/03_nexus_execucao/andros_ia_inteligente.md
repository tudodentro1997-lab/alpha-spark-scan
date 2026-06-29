# Andros IA Inteligente

Nota tecnica do agente privado **Andros IA Inteligente**.

## Objetivo

O Andros IA Inteligente e um cerebro separado de observacao e aprendizado de mercado.

Ele nao e o Andros/ANDROS AI da interface publica. Ele tambem nao substitui o motor oficial `backend/src/services/analysis/index.js`.

## Regra central

- Nao gera sinais para usuarios.
- Nao opera dinheiro real.
- Nao envia ordem.
- Nao altera o motor principal sozinho.
- Nao promete lucro.
- Nao transforma uma ocorrencia isolada em regra.
- Nao usa candle aberto como confirmacao definitiva.
- Nao inventa dados quando provedor falha.

## Implementacao inicial

Arquivos principais:

- `backend/src/services/androsIntelligent/androsIntelligentConfig.js`
- `backend/src/services/androsIntelligent/androsIntelligentRateLimiter.js`
- `backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/controllers/androsIntelligentController.js`
- `backend/src/routes/androsIntelligentRoutes.js`

Models Mongo isolados:

- `AndrosIntelligentAsset`
- `AndrosIntelligentCandle`
- `AndrosIntelligentSnapshot`
- `AndrosIntelligentObservation`
- `AndrosIntelligentOutcome`
- `AndrosIntelligentTimeline`
- `AndrosIntelligentLearningStat`
- `AndrosIntelligentPattern`
- `AndrosIntelligentReport`

Rotas privadas admin:

- `GET /api/admin/andros-intelligent/status`
- `GET /api/admin/andros-intelligent/dashboard`
- `POST /api/admin/andros-intelligent/assets/seed`
- `POST /api/admin/andros-intelligent/assets`
- `GET /api/admin/andros-intelligent/assets/history`
- `POST /api/admin/andros-intelligent/cycle`
- `GET /api/admin/andros-intelligent/observations`
- `GET /api/admin/andros-intelligent/patterns`
- `GET /api/admin/andros-intelligent/timelines`
- `GET /api/admin/andros-intelligent/learning-stats`
- `POST /api/admin/andros-intelligent/reports/daily`
- `POST /api/admin/andros-intelligent/chat`

## Cerebro separado

O namespace `androsIntelligent` e as colecoes `AndrosIntelligent*` existem para separar este cerebro do Andros visual/produto.

Isso evita misturar sinais do Radar, analise manual, executor, auditoria simulada, memoria de marca/interface e padroes aprendidos por observacao.

## Ativos fixos iniciais

Crypto:

- BTC/USDT, ETH/USDT, SOL/USDT, BNB/USDT, XRP/USDT
- DOGE/USDT, ADA/USDT, AVAX/USDT, LINK/USDT, DOT/USDT
- NEAR/USDT, SUI/USDT, SEI/USDT, ARB/USDT, OP/USDT
- INJ/USDT, FET/USDT, WIF/USDT, PEPE/USDT, FLOKI/USDT

Forex, acoes e commodities tambem possuem listas fixas iniciais em `androsIntelligentConfig.js`.

## Coleta e protecao

O modulo possui rate limit por provedor, backoff por erro/rate limit, cache persistido de candles fechados, deduplicacao por candle e limite de ativos por ciclo.

Variaveis:

```env
ANDROS_INTELLIGENT_ENABLED=true
ANDROS_INTELLIGENT_INTERVAL_MINUTES=5
ANDROS_INTELLIGENT_MAX_ASSETS_PER_CYCLE=8
```

Ativo por padrao. O desligamento operacional deve ser feito pelo painel admin, que persiste `andros_intelligent_enabled=false` em `Settings`.

## Aprendizado por observacao

Fluxo:

```txt
Ativo fixo
-> candles fechados multi-timeframe
-> snapshot de indicadores
-> observacao de evento
-> outcome posterior
-> timeline antes/durante/depois
-> padrao aprendido
-> relatorio/chat admin
```

Eventos iniciais:

- lateralizacao;
- rejeicao em resistencia;
- rejeicao em suporte;
- inicio/continuidade de queda;
- inicio/continuidade de alta;
- compressao de volatilidade;
- expansao de volatilidade;
- padrao grafico detectado.

Eventos focados adicionados em 2026-06-29:

- `range_rotation`
- `pullback_trend_up`
- `pullback_trend_down`
- `breakout_confirmed`
- `breakdown_confirmed`
- `false_breakout_up`
- `false_breakout_down`
- `reversal_up_confirmed`
- `reversal_down_confirmed`
- `exhaustion_up`
- `exhaustion_down`

Esses eventos continuam sendo observacionais. Eles nao possuem entrada, stop, take profit ou ordem.

## Criterio de confianca

- Menos de 10 ocorrencias: `hypothesis`.
- 10 a 29 ocorrencias: `low`.
- 30 a 99 ocorrencias: `medium` se taxa de confirmacao >= 58%.
- 100+ ocorrencias: `high` somente se taxa de confirmacao >= 62%.

O Andros IA Inteligente deve sempre tratar baixa amostra como hipotese.

## Movement Timeline

Implementado em 2026-06-29.

Arquivos:

- `backend/src/models/AndrosIntelligentTimeline.js`
- `backend/src/services/androsIntelligent/androsIntelligentTimeline.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `src/components/AndrosIntelligentPanel.tsx`

Quando uma observacao recebe outcome posterior, o Andros IA Inteligente monta uma timeline do movimento usando snapshots ja persistidos, sem buscar dados futuros para alterar a observacao original.

Janelas analisadas:

- T-60m
- T-30m
- T-15m
- T0
- T+15m
- T+30m
- T+60m
- T+240m

Para cada janela, registra preco, RSI, MACD histograma, ADX, ATR percentual, volume relativo, estado das EMAs, tendencia, estrutura, volatilidade, candle pattern e pattern grafico quando disponivel.

A timeline tambem registra a leitura `candleIndicatorRead`, que conecta:

- movimento do candle;
- estado dos indicadores no mesmo momento;
- indicadores que ja estavam alinhados antes do candle/movimento;
- indicadores que confirmaram no evento;
- indicadores que atrasaram;
- indicadores que contradiziam o movimento;
- desfecho posterior.

Objetivo dessa leitura:

- descobrir o que os indicadores diziam antes de uma queda, alta ou reversao;
- separar indicador antecipado de indicador atrasado;
- criar base de refinamento para o motor de analise/sinais do app;
- impedir que ajustes futuros sejam baseados apenas em impressao visual ou em resultado isolado.

Classificacao lead/lag:

- `anticipated`: indicador alinhou antes de T0.
- `confirmed`: indicador alinhou em T0 ou ate T+15m.
- `lagged`: indicador alinhou apenas depois de T+15m.
- `failed`: indicador nao alinhou na janela observada.
- `neutral`: evento sem direcao esperada.

Uso correto:

- Explicar o que os indicadores mostravam antes, durante e depois do movimento.
- Separar indicador antecipado de indicador atrasado.
- Alimentar relatorio e chat admin com evidencia.

Uso proibido:

- Gerar sinal para usuario.
- Alterar automaticamente o motor oficial.
- Tratar timeline com poucas janelas como regra definitiva.

## Validacao

```powershell
node --test backend/src/tests/androsIntelligentBrain.test.js
```

## 2026-06-29 - Painel admin visivel e scheduler ativado localmente

- Criado `src/components/AndrosIntelligentPanel.tsx`.
- O painel foi adicionado dentro da area Nexus/admin na aba `Andros IA`.
- O painel mostra status, ativos monitorados, observacoes abertas, observacoes do dia, observacoes recentes, padroes aprendidos e chat admin.
- A interface permite semear ativos fixos, rodar ciclo observacional manual e gerar relatorio diario.
- `ANDROS_INTELLIGENT_ENABLED=true` foi adicionado ao `.env` raiz e ao `backend/.env`; o backend le efetivamente `backend/.env`.
- O dev server foi reiniciado e o log confirmou: `Andros IA Inteligente iniciado (5m, observador privado, sem sinais)`.
- Observacao operacional: havia `buffering timed out` do Mongo local apos o restart; o scheduler esta ativo, mas persistencia/painel dependem do Mongo conectar.

## 2026-06-29 - Movement Timeline

- Criada a colecao `AndrosIntelligentTimeline`.
- Criado o servico `androsIntelligentTimeline.js` para comparar snapshots de T-60m ate T+240m.
- `resolveOpenOutcomes()` passou a criar timeline apos resolver cada observacao.
- Dashboard admin passou a expor `timelinesToday` e timelines recentes.
- Criado endpoint `GET /api/admin/andros-intelligent/timelines`.
- O painel admin mostra quais indicadores anteciparam, confirmaram ou atrasaram o movimento.
- Teste deterministico adicionado para validar RSI antecipado, MACD confirmado e EMA/volume atrasados.

## 2026-06-29 - Candle vs Indicadores

- A `AndrosIntelligentTimeline` passou a salvar leitura de candle por janela:
  - open/high/low/close;
  - direcao do candle;
  - tipo de movimento do candle;
  - corpo percentual;
  - range percentual;
  - pavio superior/inferior percentual.
- Criado campo `candleIndicatorRead`.
- O `candleIndicatorRead` resume:
  - candle antes do evento;
  - candle no evento;
  - candles depois;
  - primeiro candle direcional;
  - indicadores que anteciparam;
  - indicadores que confirmaram;
  - indicadores que atrasaram;
  - indicadores que contradiziam antes do movimento;
  - aprendizado textual para refinamento futuro.
- O painel admin mostra a leitura `Candle vs indicadores` em timelines e no ultimo movimento do ativo.
- Uso correto: base de estudo para melhorar a analise do Andros e dos sinais.
- Uso proibido: gerar sinal direto ou alterar regra de trade automaticamente sem replay/backtest.

Validacao:

```powershell
node --check backend/src/models/AndrosIntelligentTimeline.js
node --check backend/src/services/androsIntelligent/androsIntelligentTimeline.js
node --check backend/src/services/androsIntelligent/androsIntelligentService.js
node --test backend/src/tests/androsIntelligentBrain.test.js
node node_modules/vite/bin/vite.js build --outDir C:\tmp\alpha-spark-build-check-candle-indicator-read
```

## 2026-06-29 - Historico por ativo monitorado

- Criado endpoint `GET /api/admin/andros-intelligent/assets/history`.
- O endpoint resume por ativo monitorado:
  - total de observacoes;
  - observacoes abertas/resolvidas/inconclusivas;
  - total de timelines/movimentos resolvidos;
  - confirmados/falhos/inconclusivos;
  - taxa de confirmacao apenas sobre movimentos resolvidos;
  - eventos mais recorrentes;
  - ultima observacao;
  - ultimo movimento resolvido;
  - indicadores que anteciparam, confirmaram ou atrasaram o ultimo movimento.
- O painel admin recebeu a secao `Ativos monitorados e historico`.

## 2026-06-29 - Eventos focados e estatisticas aprendidas

Arquivos:

- `backend/src/services/androsIntelligent/androsIntelligentEventClassifier.js`
- `backend/src/models/AndrosIntelligentLearningStat.js`
- `backend/src/services/androsIntelligent/androsIntelligentStatsService.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `src/components/AndrosIntelligentPanel.tsx`

Quando uma timeline e criada, o Andros IA Inteligente atualiza estatisticas por combinacao:

```txt
mercado + ativo + timeframe + evento + indicador + papel + regime
```

Campos principais:

- ocorrencias;
- outcomes confirmados;
- outcomes falhos;
- outcomes inconclusivos;
- taxa de confirmacao;
- taxa de falha;
- movimento medio;
- MFE medio;
- MAE medio;
- estagio da amostra.

Estagios da amostra:

- `initial_observation`: menos de 10 ocorrencias;
- `forming_hypothesis`: 10 a 29 ocorrencias;
- `probable_pattern`: 30 a 99 ocorrencias;
- `strong_pattern`: 100 a 299 ocorrencias;
- `consolidated_pattern`: 300+ ocorrencias.

Endpoint:

- `GET /api/admin/andros-intelligent/learning-stats`

Uso correto:

- medir quais indicadores anteciparam, confirmaram ou atrasaram cada tipo de movimento;
- identificar em qual regime a combinacao aparece;
- apoiar futuras propostas de refinamento do motor grafico com evidencia acumulada.

Uso proibido:

- recomendar filtro automaticamente;
- afrouxar threshold para melhorar resultado visual;
- tratar `initial_observation` como regra de trade;
- misturar essa memoria com sinal executavel sem replay/walk-forward.

Validacao:

```powershell
node --check backend/src/services/androsIntelligent/androsIntelligentEventClassifier.js
node --check backend/src/models/AndrosIntelligentLearningStat.js
node --check backend/src/services/androsIntelligent/androsIntelligentStatsService.js
node --check backend/src/services/androsIntelligent/androsIntelligentBrain.js
node --check backend/src/services/androsIntelligent/androsIntelligentTimeline.js
node --check backend/src/services/androsIntelligent/androsIntelligentService.js
node --check backend/src/controllers/androsIntelligentController.js
node --check backend/src/routes/androsIntelligentRoutes.js
node --test backend/src/tests/androsIntelligentBrain.test.js
node node_modules/vite/bin/vite.js build --outDir C:\tmp\alpha-spark-build-check-andros-learning-stats
```
- Objetivo: deixar claro quais movimentos cada moeda ja tem na base, em vez de mostrar apenas que ela esta sendo monitorada.

Validacao:

```powershell
node --check backend/src/services/androsIntelligent/androsIntelligentService.js
node --check backend/src/controllers/androsIntelligentController.js
node --check backend/src/routes/androsIntelligentRoutes.js
node --test backend/src/tests/androsIntelligentBrain.test.js
node node_modules/vite/bin/vite.js build --outDir C:\tmp\alpha-spark-build-check-andros-asset-history
```

## 2026-06-29 - Sempre ativo ate desligamento admin

- O Andros IA Inteligente passou a ficar ativo por padrao.
- O scheduler nao depende mais exclusivamente de `ANDROS_INTELLIGENT_ENABLED=true`.
- A configuracao persistente fica em `Settings` com a chave `andros_intelligent_enabled`.
- Se a chave nao existir, o sistema cria/assume `true`.
- O painel admin recebeu botao `Desligar` / `Ligar Andros IA`.
- `POST /api/admin/andros-intelligent/enabled` altera o estado e liga/desliga o timer sem reiniciar o servidor.
- Ao desligar, o scheduler limpa o intervalo e o boot timeout pendente para evitar ciclo atrasado.

Validacao:

```powershell
node --check backend/src/services/androsIntelligent/androsIntelligentConfig.js
node --check backend/src/services/schedulerService.js
node --check backend/src/controllers/androsIntelligentController.js
node --check backend/src/routes/androsIntelligentRoutes.js
node --input-type=module -e "await import('./backend/src/app.js'); console.log('APP_IMPORT_OK'); process.exit(0);"
node node_modules/vite/bin/vite.js build --outDir C:\tmp\alpha-spark-build-check-andros-toggle
```

Validacao:

```powershell
node --check backend/src/models/AndrosIntelligentTimeline.js
node --check backend/src/services/androsIntelligent/androsIntelligentTimeline.js
node --check backend/src/services/androsIntelligent/androsIntelligentService.js
node --check backend/src/controllers/androsIntelligentController.js
node --test backend/src/tests/androsIntelligentBrain.test.js
node node_modules/vite/bin/vite.js build --outDir C:\tmp\alpha-spark-build-check-andros-timeline
```

Links:

- [[arquitetura_atual]]
- [[motor_de_analise]]
- [[api_exchanges]]
- [[banco_de_dados]]
- [[seguranca]]
- [[changelog]]
