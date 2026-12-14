# Pesquisa externa — execucao, protecao e microestrutura

Esta pesquisa foi feita depois da leitura do codigo. Ela nao define thresholds universais e nao autoriza alteracoes quantitativas diretas.

## 1. Confirmacao de fills e estrutura de ordem

Fonte primaria:

- CCXT Manual: https://github.com/ccxt/ccxt/wiki/manual

Pontos aplicaveis:

- a estrutura unificada de ordem pode fornecer `average`, `filled`, `remaining`, `cost`, `trades` e `fee`;
- alguns campos podem vir nulos na resposta inicial;
- o ID retornado deve ser usado para consultar o estado posterior;
- market order nao garante o preco observado antes do envio;
- stop loss e take profit podem ser ordens trigger independentes ou, quando suportado, anexadas a uma ordem principal.

Aplicacao no Andros:

- nao congelar `actualEntryPrice` usando somente ticker anterior;
- confirmar media de fills por ordem/evento;
- manter estado `ENTRY_SENT/ENTRY_PARTIAL/ENTRY_CONFIRMED`;
- testar capacidades reais da exchange antes de escolher protecao anexada ou posterior.

## 2. Regras e filtros da exchange

Fontes primarias:

- Binance Filters: https://github.com/binance/binance-spot-api-docs/blob/master/filters.md
- Binance Futures Exchange Information: https://developers.binance.com/docs/derivatives/usds-margined-futures/market-data/rest-api/Exchange-Information

Pontos aplicaveis:

- `PRICE_FILTER`, `LOT_SIZE`, `MARKET_LOT_SIZE`, notional e limites de ordens devem ser validados antes do envio;
- arredondamento por precisao nao substitui validacao do contrato completo;
- numero de ordens condicionais por simbolo pode ter limite.

Aplicacao no Andros:

- cache versionado de `exchangeInfo`;
- preflight de stop/TP/lote antes da entrada;
- manifesto de cobertura que respeite limites de ordens condicionais.

## 3. Estado de ordens por stream

Fontes primarias:

- Binance USD-M Futures API: https://developers.binance.com/en/docs/products/derivatives-trading-usds-futures/Introduction
- Binance Futures User Data Streams / Order Update: https://developers.binance.com/docs/derivatives/usds-margined-futures/user-data-streams/Event-Order-Update

Aplicacao no Andros:

- usar eventos de ordem e conta como fonte primaria de fill/cancelamento/expiracao;
- manter REST polling como reconciliacao;
- nao marcar trade `CLOSED_CONFIRMED` sem evento ou consulta de posicao zerada;
- registrar transaction time e event time para medir latencia.

## 4. Order book imbalance e impacto

Papers primarios:

- Cont, Kukanov e Stoikov, “The Price Impact of Order Book Events”: https://arxiv.org/abs/1011.6402
- Gould e Bonart, “Queue Imbalance as a One-Tick-Ahead Price Predictor”: https://arxiv.org/abs/1512.03492
- Cont, Cucuringu e Zhang, “Cross-Impact of Order Flow Imbalance in Equity Markets”: https://arxiv.org/abs/2112.13213

Conclusoes relevantes:

- imbalance pode carregar informacao de curtissimo prazo;
- profundidade importa para impacto;
- sinais multi-nivel tendem a explicar melhor que um unico nivel;
- poder preditivo depende de ativo, tick size, horizonte e calibracao.

Aplicacao no Andros:

- nao tratar `askPct > 75%` em um snapshot como regra universal;
- calcular notional e distancia ao mid-price;
- acompanhar adicoes/cancelamentos e persistencia;
- estimar preco medio executavel para o lote;
- validar em shadow por ativo e regime.

## 5. Recomendacoes que nao devem ser implementadas sem teste

- trocar market por limit automaticamente;
- reduzir intervalo de scanner para todo o universo;
- alterar stop, parcial, BE ou trailing;
- aumentar leverage;
- aumentar risco por score;
- substituir OBI atual por um modelo novo diretamente em producao.

Todas exigem replay, custos, slippage, walk-forward e shadow/paper.