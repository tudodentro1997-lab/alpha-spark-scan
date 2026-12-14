# Pesquisa externa primaria

## 1. Fechamento de candles

**Problema local:** `safeSlice` e `structurePrefilter` removem o ultimo item sem verificar se ele esta aberto. Isso funciona quando a fonte retorna o candle corrente, mas atrasa snapshots que ja contem apenas candles fechados.

**Fontes:**

- A [documentacao oficial da Binance Spot](https://github.com/binance/binance-spot-api-docs/blob/master/rest-api.md#klinecandlestick-data) fornece `open time` e `close time` em cada kline. A condicao correta pode ser determinada comparando `closeTime` com o relogio do snapshot/exchange.
- O [manual oficial do CCXT](https://github.com/ccxt/ccxt/wiki/manual#ohlcv-candlestick-charts) alerta que o ultimo candle atual pode estar incompleto ate o fechamento. Ele nao afirma que o ultimo candle deve ser sempre descartado; a aplicacao precisa conhecer o instante e a fonte.

**Alternativas comparadas:**

1. Remover sempre o ultimo candle: simples, seguro contra candle corrente, mas perde o ultimo fechado em replay e fixtures.
2. Normalizar por `closeTime <= asOfTime` e passar `candlesClosed:true`: exige contrato explicito, mas funciona igualmente em live/replay.

**Melhor encaixe:** alternativa 2, com normalizador unico antes do motor e assert de monotonicidade/fechamento.

## 2. Score nao e probabilidade

**Problema local:** o score v1 soma pesos de 1,10 e e exibido em 0-100, o que pode ser interpretado como confianca probabilistica.

**Fonte:** a [documentacao oficial de calibracao do scikit-learn](https://scikit-learn.org/stable/modules/calibration.html) define reliability diagrams comparando probabilidade prevista com frequencia observada e recomenda proper scoring rules como Brier/log loss, ressalvando que Brier mistura calibracao e discriminacao.

**Alternativas comparadas:**

1. Renomear o valor para `technicalScore` e manter ranking ordinal.
2. Calibrar probabilidade por setup/regime com holdout temporal, usando reliability curve e Brier decomposition.

**Melhor encaixe:** fazer 1 imediatamente; executar 2 em shadow somente quando houver amostra suficiente por setup. Nao usar score 85 como “85% de chance”.

## 3. Identidade Spot/Futures

**Problema local:** o Radar usa `symbol` unico e o cooldown usa `symbol:direction`.

**Fonte:** a [documentacao oficial do MongoDB](https://www.mongodb.com/docs/manual/core/index-unique/index.html#unique-compound-index) estabelece que um indice composto unico garante unicidade da combinacao de campos.

**Alternativas comparadas:**

1. Prefixar simbolo em string (`spot:BTC/USDT`).
2. Identidade estruturada `{exchange, marketType, symbol}` com indice composto.

**Melhor encaixe:** alternativa 2; e consultavel, validavel e evita colisao entre exchanges.

## 4. Side effects de import

**Problema local:** importar o motor instancia o CVD e abre WebSocket por padrao.

**Fonte:** a [documentacao oficial de ESM do Node.js](https://nodejs.org/api/esm.html) descreve avaliacao de modulos importados. Codigo no escopo do modulo e executado na avaliacao; por isso singleton com `connect()` no construtor cria efeito colateral.

**Alternativas comparadas:**

1. Flag de ambiente antes do import, usada nesta auditoria.
2. Factory explicita `createCvdStreamService()` iniciada somente pelo bootstrap do servidor.

**Melhor encaixe:** factory/injecao no longo prazo; a flag e mitigacao para testes.

## 5. Pesquisa quantitativa e multiplos testes

**Problema local:** depois de corrigir consistencia, thresholds nao devem ser recalibrados no mesmo conjunto usado para encontrar o problema.

**Fonte:** Bailey e Lopez de Prado discutem como selecionar a melhor configuracao entre varias tentativas produz overfitting em [How Backtest Overfitting in Finance Leads to False Discoveries](https://escholarship.org/uc/item/9tq3327h). O paper reforca a necessidade de contabilizar multiplas tentativas e validacao fora da amostra.

**Melhor encaixe:** esta auditoria nao recalibrou. A etapa seguinte deve congelar contrato, executar shadow, holdout temporal nao usado e registrar numero de variantes tentadas.

## Pesquisas pendentes

- Quantificar historicamente quantos `NO_TRADE` promovidos pelo Radar chegaram a `SCOUT_READY`, `READY_TO_EXECUTE` ou ordem.
- Quantificar a utilidade individual de cada blocker por setup e regime.
- Medir reliability curve por setup; a amostra nao foi consultada nesta auditoria de consistencia.
- Confirmar em todas as adapters se `closeTime` e preservado; os objetos normalizados atuais usam principalmente `time` de abertura.

