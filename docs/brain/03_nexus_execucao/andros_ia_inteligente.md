# Andros IA Inteligente

Nota tecnica do agente privado **Andros IA Inteligente**.

Brain expandido no Obsidian:

- [[andros_ia_index|Andros IA - Cerebro Expandido]]
- Pasta: `docs/brain/03_nexus_execucao/andros_ia/`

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
- `AndrosIntelligentMarketStatePattern`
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
- `GET /api/admin/andros-intelligent/market-state-patterns`
- `POST /api/admin/andros-intelligent/reports/daily`
- `POST /api/admin/andros-intelligent/chat`

## Cerebro separado

O namespace `androsIntelligent` e as colecoes `AndrosIntelligent*` existem para separar este cerebro do Andros visual/produto.

Isso evita misturar sinais do Radar, analise manual, executor, auditoria simulada, memoria de marca/interface e padroes aprendidos por observacao.

## Ativos fixos

O universo do Andros IA e fixo e deterministico. Nao ha sorteio de ativos.

Total fixo: 120 ativos.

- Crypto: 90
- Forex: 10
- Acoes: 10
- Commodities: 10

Selecao no ciclo:

- busca ativos `enabled: true`;
- prioriza `fixed: true`;
- ordena por `updatedAt` mais antigo primeiro;
- respeita `ANDROS_INTELLIGENT_MAX_ASSETS_PER_CYCLE`.

Como o teto atual e 120 e o universo fixo tambem e 120, o objetivo operacional e tentar cobrir todo o universo fixo por ciclo.

Crypto fixos:

- BTC/USDT, ETH/USDT, SOL/USDT, BNB/USDT, XRP/USDT
- DOGE/USDT, ADA/USDT, AVAX/USDT, LINK/USDT, DOT/USDT
- NEAR/USDT, SUI/USDT, SEI/USDT, ARB/USDT, OP/USDT
- INJ/USDT, FET/USDT, WIF/USDT, PEPE/USDT, FLOKI/USDT
- LTC/USDT, BCH/USDT, TRX/USDT, TON/USDT, HBAR/USDT
- APT/USDT, ATOM/USDT, FIL/USDT, ETC/USDT, ICP/USDT
- VET/USDT, ALGO/USDT, AAVE/USDT, UNI/USDT, MKR/USDT
- RUNE/USDT, GRT/USDT, LDO/USDT, TIA/USDT, JUP/USDT
- PYTH/USDT, JTO/USDT, ORDI/USDT, SATS/USDT, RAY/USDT
- JASMY/USDT, GALA/USDT, SAND/USDT, MANA/USDT, AXS/USDT
- CHZ/USDT, ENJ/USDT, IMX/USDT, APE/USDT, DYDX/USDT
- GMT/USDT, STX/USDT, KAS/USDT, XLM/USDT, EOS/USDT
- KAVA/USDT, FLOW/USDT, EGLD/USDT, MINA/USDT, ROSE/USDT
- ZIL/USDT, IOTA/USDT, KSM/USDT, ZEC/USDT, DASH/USDT
- COMP/USDT, SNX/USDT, CRV/USDT, 1INCH/USDT, LRC/USDT
- BAT/USDT, ZRX/USDT, ANKR/USDT, HOT/USDT, ONE/USDT
- CELO/USDT, WOO/USDT, MASK/USDT, ENS/USDT, BLUR/USDT
- AR/USDT, LPT/USDT, RNDR/USDT, AGIX/USDT, OCEAN/USDT

Forex fixos:

- EUR/USD, GBP/USD, USD/JPY, USD/CHF, AUD/USD
- USD/CAD, NZD/USD, EUR/JPY, GBP/JPY, XAU/USD

Acoes fixas:

- AAPL, MSFT, NVDA, TSLA, AMZN
- META, GOOGL, PETR4.SA, VALE3.SA, ITUB4.SA

Commodities fixas:

- GC=F, SI=F, CL=F, NG=F, KC=F
- ZS=F, ZC=F, HG=F, CT=F, SB=F

## Coleta e protecao

O modulo possui rate limit por provedor, backoff por erro/rate limit, cache persistido de candles fechados, deduplicacao por candle e limite de ativos por ciclo.

Variaveis:

```env
ANDROS_INTELLIGENT_ENABLED=true
ANDROS_INTELLIGENT_INTERVAL_MINUTES=2
ANDROS_INTELLIGENT_MAX_ASSETS_PER_CYCLE=120
ANDROS_INTELLIGENT_ASSET_CONCURRENCY=4
NEXUS_SIMULATED_AUDIT_ENABLED=false
```

Ativo por padrao. O desligamento operacional deve ser feito pelo painel admin, que persiste `andros_intelligent_enabled=false` em `Settings`.

Nota de calibragem: o valor padrao `60` existe para tentar cobrir o universo fixo inteiro em cada ciclo de 5 minutos. O valor antigo `8` era insuficiente para estudar movimentos de 15 minutos em muitos ativos, porque um ativo poderia demorar varios ciclos para voltar a ser observado.

## 2026-07-07 - Foco operacional em coleta do Andros IA

- Auditorias/backtests ficaram pausados operacionalmente para priorizar coleta observacional do Andros IA.
- A auditoria simulada Nexus pode ser pausada por `NEXUS_SIMULATED_AUDIT_ENABLED=false`, liberando chamadas que eram usadas pelo monitor TP/STOP simulado.
- `.env`, `backend/.env` e `.env.example` foram alinhados para `ANDROS_INTELLIGENT_INTERVAL_MINUTES=2`, `ANDROS_INTELLIGENT_MAX_ASSETS_PER_CYCLE=120` e `ANDROS_INTELLIGENT_ASSET_CONCURRENCY=4`.
- O Andros IA passou a permitir processamento concorrente de ativos com rate limiter por provedor preservado.
- `GET /api/admin/andros-intelligent/status` agora expõe `intervalMinutes`, `maxAssetsPerCycle`, `assetConcurrency`, `estimatedCyclesPerHour` e `estimatedAssetsPerHour`.
- Para processo backend ja em execucao, e necessario reiniciar ou refrescar o scheduler para carregar o novo `.env`.
- A coleta continua observacional: nao gera sinal, nao executa ordem e nao recalibra motor oficial sozinha.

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

Eventos de movimento forte observado adicionados em 2026-06-30:

- `observed_strong_up_move`
- `observed_strong_down_move`

Esses eventos existem para o caso principal de estudo: o ativo andou forte em candle fechado e o Andros IA precisa arquivar o que RSI, MACD, ADX, volume, EMAs, ATR, candle, estrutura e timeframes maiores estavam mostrando antes/durante/depois do movimento.

Regra inicial:

- corpo do candle >= 2.5%; ou
- range do candle >= 3%; ou
- corpo >= 0.8%, range >= 1.2% e volume relativo >= 0.9.

Para esses eventos, a deduplicacao foi reduzida para 1 candle do timeframe principal. Isso evita perder uma sequencia de movimentos fortes por causa de uma janela de deduplicacao longa demais.

Limitacao honesta: o Andros IA Inteligente ainda nao e stream tick-a-tick. Ele trabalha com ciclos e candles fechados. Se o scheduler estiver rodando, o provedor responder e os candles estiverem disponiveis, ele deve ter snapshots anteriores para eventos como BTC +5% em 15 minutos. Se a API falhar, o ciclo atrasar ou o ativo nao estiver no universo observado, nao existe garantia absoluta de snapshot imediatamente anterior.

Eventos de transicao de estado adicionados em 2026-06-30:

- `downtrend_weakening`
- `bottom_reaction_watch`
- `reversal_attempt_up`
- `uptrend_weakening`
- `top_reaction_watch`
- `reversal_attempt_down`

Esses eventos comparam o snapshot atual com o snapshot anterior do mesmo ativo. O objetivo e registrar quando o mercado muda de fase, por exemplo:

```txt
BTC vinha caindo
-> RSI/MACD comecam a melhorar
-> candle reage perto do suporte/fundo
-> Andros IA registra downtrend_weakening ou bottom_reaction_watch
-> outcome posterior mede se virou reversao, repique fraco ou falha
-> timeline salva T-60/T-30/T-15/T0/T+...
-> memoria estatistica agrega estados parecidos
```

Isso aproxima o comportamento desejado: aprender por observacao repetida o que os indicadores estavam mostrando antes de queda, alta, fundo, topo, pullback, continuacao e reversao.

## 2026-06-30 - Resumo visual de aprendizado

O painel admin do Andros IA exibe no topo a secao `Resumo de aprendizado agora`.

Essa secao cruza:

- quantidade de snapshots/leitura por ativo na ultima janela;
- eventos recentes detectados por ativo;
- melhor estado aprendido que antecedeu alta;
- melhor estado aprendido que antecedeu queda;
- RSI, MACD, EMA, volume, regime, evento, ocorrencias, taxa de confirmacao e taxa de falha.

Objetivo: o admin nao precisa abrir cada timeline para entender o que o Andros IA esta aprendendo. A tela ja mostra frases do tipo:

```txt
BTC teve 15 leituras nos ultimos 60 min.
Alta: 70% em 20 ocorrencias quando RSI neutral, MACD positive, EMA bullish e volume above_average.
Queda: 64% em 14 ocorrencias quando RSI weak, MACD negative, EMA bearish e volume surge.
```

Observacao: esse resumo nao e sinal operacional. Ele e uma leitura estatistica do que ja foi observado/resolvido.

## 2026-06-30 - Faixas numericas para calibragem

O Andros IA passou a salvar estatisticas numericas dos indicadores dentro de `AndrosIntelligentMarketStatePattern`.

Campos:

- `indicatorSamples`: ultimas amostras numericas do estado antes, no evento e delta;
- `indicatorStats`: distribuicao calculada por indicador.

Indicadores/ranges salvos:

- RSI antes/evento/delta;
- MACD histograma antes/evento/delta;
- ADX antes/evento/delta;
- ATR percentual antes/evento/delta;
- volume relativo antes/evento/delta;
- corpo do candle;
- range do candle;
- pavio superior/inferior;
- preco e variacao.

Cada estatistica guarda:

- quantidade;
- minimo;
- p25;
- mediana;
- p75;
- maximo;
- media.

Isso permite calibrar o motor com faixas reais, por exemplo:

```txt
BTC reversao para alta 15m
RSI antes: p25 38.4 / mediana 42.1 / p75 46.8
MACD hist antes: p25 -0.12 / mediana -0.05 / p75 0.01
Volume antes: p25 1.20x / mediana 1.43x / p75 1.80x
Delta RSI: p25 +3.2 / mediana +5.7 / p75 +8.1
```

Uso correto:

- comparar as regras atuais do motor oficial com as faixas reais aprendidas;
- descobrir se o motor entra atrasado;
- descobrir se filtros de RSI, MACD, volume ou ADX estao frouxos ou duros demais;
- propor mudancas apenas depois de amostra suficiente, replay e walk-forward.

Limitacao: padroes antigos sem `indicatorSamples` so passam a ter faixas quando forem atualizados por novos outcomes ou por um backfill controlado.

## Criterio de confianca

- Menos de 10 ocorrencias: `hypothesis`.
- 10 a 29 ocorrencias: `low`.
- 30 a 99 ocorrencias: `medium` se taxa de confirmacao >= 58%.
- 100+ ocorrencias: `high` somente se taxa de confirmacao >= 62%.

## 2026-07-06 - Auditoria de suficiência para calibrar o motor

Relatorio:

- `audit_results/andros_calibration_2026-07-06/andros_calibration_audit.md`
- `audit_results/andros_calibration_2026-07-06/andros_calibration_audit.json`
- `audit_results/andros_calibration_2026-07-06/andros_15m_timeline_detail.json`

Veredito:

- O Andros IA Inteligente ja possui base observacional relevante, mas ainda nao deve recalibrar automaticamente o motor oficial.
- Existem hipoteses diagnosticas para cripto 15m em `start_up_move` e `pullback_trend_up`, com 66 a 80 ocorrencias agregadas e confirmacao aproximada de 68% a 71%.
- Essas hipoteses ainda nao atingem o criterio de promocao para regra operacional direta, que exige 100+ ocorrencias, taxa resolvida adequada, baixa concentracao e replay/walk-forward.
- A coleta recente estava baixa no momento da auditoria: 1 snapshot no dia, 2 snapshots nas ultimas 24h e ultimo relatorio diario em 2026-07-03.
- O ambiente local consultado estava com `ANDROS_INTELLIGENT_MAX_ASSETS_PER_CYCLE=8`, abaixo do alvo documentado de 60 ativos por ciclo, reduzindo cobertura e confianca estatistica.
- A amostra era toda de cripto; Forex, acoes e commodities ainda nao tinham timelines suficientes para calibrar agentes.
- A leitura detalhada de 15m separou eventos pre-desfecho (`start_up_move`, `pullback_trend_up`, `reversal_attempt_up/down`, enfraquecimentos e reacoes) de eventos de observacao durante/depois de candle fechado (`observed_strong_up/down_move`, range/lateralizacao/padrao grafico).
- Exemplos de maior MFE confirmada envolveram NEAR/USDT, ETH/USDT e INJ/USDT; ainda devem ser tratados como evidencia observacional, nao como regra operacional.

Uso permitido agora:

- Usar os achados apenas como hipoteses para replay pareado.
- Priorizar testes de confirmacao/filtro em `start_up_move` e `pullback_trend_up`.
- Nao alterar pesos, thresholds, score, filtros ou agentes do motor oficial sem replay 30d e depois walk-forward/90d.

Links:

- [[score_e_filtros]]
- [[entrada_stop_tp]]
- [[backtest]]
- [[bugs_abertos]]

O Andros IA Inteligente deve sempre tratar baixa amostra como hipotese.

## 2026-07-06 - Auditoria de realidade dos numeros salvos

Relatorio:

- `audit_results/andros_reality_audit_2026-07-06/andros_reality_audit.md`
- `audit_results/andros_reality_audit_2026-07-06/andros_reality_audit.json`

Metodologia:

- Consulta direta em MongoDB nas colecoes `AndrosIntelligentTimeline`, `AndrosIntelligentObservation`, `AndrosIntelligentOutcome`, `AndrosIntelligentCandle`, `AndrosIntelligentSnapshot` e `AndrosIntelligentPatternAggregate`.
- Recorte auditado: cripto 15m nos eventos `start_up_move`, `pullback_trend_up`, `reversal_attempt_up` e `reversal_attempt_down`.
- Outcomes recalculados com a mesma quantidade de candles registrada em `evaluatedAfterCandles`, usando apenas candles com `openTime` posterior ao timestamp da observacao.
- Checagem anti-lookahead: indicadores de decisao usaram snapshot da observacao/T0; candles futuros entraram apenas na medicao posterior.
- Comparacao com o motor oficial feita como proxy dos blocos objetivos 15m do motor atual, sem chamar executor, ordem real ou rede externa de mercado.

Resultado:

- 1.238 timelines auditadas no recorte.
- 1.237 de 1.238 outcomes bateram com o recalc do JSON salvo: 99,92%.
- Anti-lookahead passou em 1.238 de 1.238 eventos: 100%.
- Nos padroes long promissores (`start_up_move` e `pullback_trend_up`), 764 de 765 bateram com recalc: 99,87%.
- `pullback_trend_up` teve match perfeito: 332/332.
- `start_up_move` teve 1 divergencia residual em NEAR/USDT em 2026-07-04T16:11:39Z.

Leitura operacional:

- Os numeros do Andros sao materialmente reproduziveis no recorte auditado.
- A divergencia residual impede afirmar perfeicao absoluta, mas nao muda a conclusao estatistica geral.
- A maior diferenca contra o motor atual permanece: muitos confirmados do Andros ocorreram sem volume classico acima de 1,15x; nos longs promissores, apenas cerca de 31% teriam volume confirmador pelo proxy do motor.
- A evidencia continua observacional. Nao autoriza trocar pesos, thresholds, score ou agente sem replay pareado e walk-forward.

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

## 2026-06-29 - Market State Pattern Memory

Objetivo:

- aprender o estado completo do mercado antes/durante um movimento;
- agrupar repeticoes parecidas por ativo, timeframe, evento e direcao esperada;
- responder perguntas do tipo: "nas vezes em que BTC fez pullback e subiu, como estavam RSI, MACD, EMAs, ADX, volume, candle e timeframes maiores?";
- manter isso como memoria privada de estudo, sem gerar sinal operacional.

Arquivos:

- `backend/src/models/AndrosIntelligentMarketStatePattern.js`
- `backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/controllers/androsIntelligentController.js`
- `backend/src/routes/androsIntelligentRoutes.js`
- `src/components/AndrosIntelligentPanel.tsx`

Entrada:

- timeline resolvida;
- observacao original;
- janelas T-30/T-15/T0 quando disponiveis;
- contexto multi-timeframe salvo na evidencia da observacao.

Estado normalizado:

- RSI por faixa: `oversold`, `weak`, `neutral`, `strong`, `overbought`;
- MACD: `positive`, `negative`, `flat`;
- ADX: `weak`, `developing`, `strong`, `very_strong`;
- EMAs: `bullish`, `bearish`, `mixed`, `unknown`;
- volume relativo: `below_average`, `normal`, `above_average`, `surge`;
- ATR: `compressed`, `normal`, `expanded`;
- candle: direcao, tipo de movimento, corpo, range e pavio;
- tendencia, estrutura e volatilidade;
- contexto 1m, 5m, 15m, 1h, 4h e 1d quando presente.

Chave de agrupamento:

```txt
mercado + classe do ativo + ativo + timeframe + evento + direcao esperada + assinatura macro do estado
```

Desde 2026-07-01, `stateSignature` usa assinatura macro (`macro-v1`) para somar ocorrencias de estados parecidos. A assinatura detalhada fica preservada em `detailedStateSignature` e nas variantes de sequencia.

Motivo: a versao anterior era detalhada demais e criava muitas memorias com `occurrences=1`, mesmo quando o ativo repetia comportamento parecido no mesmo dia. A assinatura macro agrupa por RSI/MACD/EMA/ADX/volume/estrutura/tendencia e contexto 15m/1h/4h/1d, enquanto ignora microvariacoes de 1m/5m e nomes especificos de padrao grafico para fins de contagem estatistica.

Segmentacao por classe de ativo:

- `crypto_btc`
- `crypto_eth`
- `crypto_large_cap`
- `crypto_altcoin`
- `crypto_memecoin`
- `crypto_ai`
- `forex`
- `stock`
- `commodity`

Motivo: BTC, ETH, altcoins, memecoins, acoes, forex e commodities nao devem compartilhar o mesmo padrao estatistico. O mesmo estado de RSI/MACD/volume pode ter comportamento diferente em cada classe.

Campos agregados:

- ocorrencias;
- confirmacoes;
- falhas;
- inconclusivos;
- taxa de confirmacao;
- taxa de falha;
- movimento medio;
- MFE medio;
- MAE medio;
- estagio da amostra;
- resumo aprendido.

Endpoint:

- `GET /api/admin/andros-intelligent/market-state-patterns`

Filtros aceitos:

- `market`
- `assetClass`
- `assetTag`
- `symbol`
- `timeframe`
- `eventType`
- `expectedDirection`
- `regime`

Painel:

- nova secao `Estados completos aprendidos`;
- mostra ocorrencias, confirmacao, falha, classe do ativo, tags, estado antes, estado no evento, regime, movimento medio e contexto multi-timeframe.

Uso correto:

- descobrir estados recorrentes antes de alta, queda, pullback, correcao, rompimento, falso rompimento e reversao;
- comparar como indicadores estavam posicionados antes do movimento;
- separar comportamento frequente de caso isolado.

Uso proibido:

- converter diretamente em entrada/stop/TP;
- dizer que o Andros "sabe operar" com pouca amostra;
- aplicar regra no motor principal sem replay, backtest e walk-forward.

## 2026-07-03 - Auditoria e correcao de aprendizado fragmentado

Problema auditado:

- O painel do Andros IA mostrava muitos padroes com apenas 1 ocorrencia.
- A causa principal estava na fragmentacao estatistica: o aprendizado antigo agrupava por `market + symbol + timeframe + eventType`, entao cada ativo ficava isolado demais.
- Isso preserva detalhe por moeda, mas impede descobrir recorrencias de classe, mercado e tipo de evento.

Correcao aplicada:

- Criado agregado estatistico em quatro camadas:
  - `symbol`: comportamento do ativo especifico;
  - `asset_class`: BTC, ETH, altcoins, memecoins, Forex, acoes e commodities separados;
  - `market`: cripto, forex, stock e commodity;
  - `global_event`: comportamento geral do tipo de evento dentro do mercado.
- O agregado salva ocorrencias, confirmacoes, falhas, inconclusivos, taxa de confirmacao, taxa de falha, MFE/MAE/movimento medio, ranges de indicadores antes/durante/depois e lead-lag.
- O update e idempotente por timeline via `sourceTimelineKeys`, evitando contagem duplicada.
- O ciclo do Andros IA executa backfill leve das timelines recentes para popular agregados ja existentes.
- Admin ganhou endpoint:
  - `GET /api/admin/andros-intelligent/audit`
  - `GET /api/admin/andros-intelligent/pattern-aggregates`
  - `POST /api/admin/andros-intelligent/pattern-aggregates/backfill`
- O painel ganhou bloco `Aprendizado agregado por camadas` e acao `Consolidar historico`.
- Thresholds de deteccao/outcome passaram a respeitar mercado:
  - cripto;
  - forex;
  - acoes;
  - commodities.

Arquivos principais:

- `backend/src/models/AndrosIntelligentPatternAggregate.js`
- `backend/src/services/androsIntelligent/androsIntelligentPatternAggregateService.js`
- `backend/src/services/androsIntelligent/androsIntelligentService.js`
- `backend/src/services/androsIntelligent/androsIntelligentConfig.js`
- `backend/src/services/androsIntelligent/androsIntelligentEventClassifier.js`
- `backend/src/services/androsIntelligent/androsIntelligentBrain.js`
- `src/components/AndrosIntelligentPanel.tsx`

Limite tecnico:

- O Andros IA continua sendo cerebro observacional privado. Ele nao gera sinal, nao opera e nao altera regra do motor principal sozinho.
- Os agregados sao hipotese ate alcancarem amostra minima. Recalibracao do motor principal ainda exige replay/backtest/walk-forward.

Validacao:

```powershell
node --check backend/src/models/AndrosIntelligentMarketStatePattern.js
node --check backend/src/services/androsIntelligent/androsIntelligentMarketStateService.js
node --check backend/src/services/androsIntelligent/androsIntelligentService.js
node --check backend/src/controllers/androsIntelligentController.js
node --check backend/src/routes/androsIntelligentRoutes.js
node --test backend/src/tests/androsIntelligentBrain.test.js
node node_modules/vite/bin/vite.js build --outDir C:\tmp\alpha-spark-build-check-andros-market-state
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

## 2026-07-10 - Persistencia local SQLite para o aprendizado

- O armazenamento observacional do Andros passou a usar por padrao o arquivo local
  `backend/data/andros-intelligent/andros-learning.db`.
- Mongo permanece para usuarios, auth, planos, sinais e Nexus; o Andros nao deve mais
  pressionar a quota do Atlas com candles, snapshots, outcomes e estatisticas.
- A variavel `ANDROS_INTELLIGENT_STORAGE=mongo` permite fallback legado, mas o padrao
  e `sqlite`.
- O historico antigo do Atlas nao foi migrado porque a auditoria de 2026-07-10 o
  classificou como contaminado. A base local inicia limpa.
- O SQLite usa WAL e banco local; desligar o PC pausa a coleta, mas nao apaga o que ja
  foi gravado. Backup do arquivo `.db` deve ser feito antes de formatar ou mover a pasta.
- A correcao tambem impede snapshot repetido quando o candle primario nao mudou e torna
  outcomes mutuamente exclusivos. Toques favoravel e adverso no mesmo candle viram
  inconclusivos por falta de ordem intrabar comprovavel.

Validacao:

```powershell
node --test backend/src/tests/androsIntelligentBrain.test.js
```

Resultado: 28 testes aprovados. A consulta publica de candles da Binance falhou durante
o ciclo minimo de validacao e abriu o circuit breaker; isso nao foi tratado como falha
do SQLite.
