# API Exchanges

## 2026-08-02 - Disponibilidade tri-state e dados historicos de Futures

- `exchange.buildDerivativesPayload()` nao converte mais falha de funding/OI em
  zero. Ausencia retorna `available=false`, valores `null`, motivo e fonte nula.
- `markDerivativesAvailable()` so marca disponibilidade quando existe funding,
  OI ou order flow real; funding realmente igual a zero continua valido.
- Replays podem receber datasets historicos locais com funding, OI, aggTrades,
  book, noticias e liquidacoes. Cada dataset precisa declarar procedencia e e
  registrado por hash no manifesto.
- Order book historico nao pode ser reconstruido de OHLCV. Sem snapshots reais,
  permanece indisponivel e impede declarar paridade integral.
- Liquidacoes sao preservadas como telemetria historica; ainda nao participam da
  decisao do motor oficial.

Links: [[backtest]], [[spot_vs_futures]], [[decisoes_importantes]].

## 2026-06-29 - Andros IA Inteligente usa coleta observacional protegida

- O [[andros_ia_inteligente]] adiciona rate limit proprio por provedor, backoff e cache de candles fechados.
- O modulo fica desligado por padrao (`ANDROS_INTELLIGENT_ENABLED=false`) para nao competir com Radar, autoscan e analise manual.
- A coleta inicial reaproveita a fachada `exchange.js` e salva candles em colecao propria `AndrosIntelligentCandle`.
- O modulo nao envia sinal, nao executa ordem e nao altera o motor principal automaticamente.

## 2026-06-23 - Market Intelligence E Falha Total De Fonte

- Quando Yahoo Finance, exchange ou fonte fundamentalista falham totalmente, o Market Intelligence nao deve inventar dados.
- Em producao, falha total de ticker/candles/fundamentos retorna analise indisponivel com `confidenceLevel: low`.
- Em desenvolvimento/teste, mock pode ser usado para manter tela e testes vivos, mas nao pode ter score operacional.
- Falhas parciais continuam permitindo resposta mista, com blocos `"dados indisponiveis"` e queda de confianca.

Links:
- [[market_intelligence_engine]]
- [[seguranca]]

Nota de APIs de exchanges.

## Regras

- Nao expor API keys.
- Separar dados publicos de endpoints privados.
- TEST deve usar adapter paper.
- REAL nunca pode usar adapter paper.
- Publico Spot precisa executor isolado por usuario.
- Futures automatico somente admin.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[seguranca]]

## Metricas de provider - 2026-09-02

- `exchange.js` mede OHLCV, ticker e abertura de circuit breaker sem mudar throttle, retry, candle ou fallback.
- Timeout e 429 ficam agregados quando `METRICS_ENABLED=true`; simbolos e parametros nunca entram em Prometheus.

Link: [[open_source_quality_audit_2026-09-02]]
# 2026-06-19 - Prioridade para análise manual

- O batch de OHLCV do scanner global usa concorrência 4 em vez de 10 para reduzir rajadas, `Too many visits` e abertura do circuit breaker.
- Antes de iniciar cada novo lote, o scanner aguarda análises manuais ativas terminarem, com espera cooperativa limitada a 120 segundos.
- Chamadas já enviadas não são canceladas; a prioridade atua entre lotes para preservar consistência do ciclo.
- Esta mudança não altera candles, indicadores, score ou critérios de publicação.
# 2026-06-29 - Binance market data sem chave privada

- `backend/src/services/exchange.js` passou a manter clientes Binance publicos para market data:
  - `exchange.binanceSpot`
  - `exchange.binanceFutures`
- Chaves privadas Binance ficam separadas apenas para fallback legado:
  - `exchange.binanceSpotPrivate`
  - `exchange.binanceFuturesPrivate`
- Motivo: quando `BINANCE_API_KEY` esta invalida, bloqueada por IP ou sem permissao, a Binance retorna `code -2015`. Antes, isso quebrava `loadMarkets`, `fetchOHLCV` e abria circuit breaker em cascata mesmo para dados publicos.
- O executor principal continua dependendo do `ExchangeRegistry`; market data nao deve depender de API key.
- O circuit breaker agora ignora erro de credencial como falha de market data para evitar bloquear spot/futures por problema de chave.

Validacao:

```powershell
node --check backend/src/services/exchange.js
node --check backend/src/services/binanceExecutor.js
node --test backend/src/tests/exchangePublicClient.test.js
node --input-type=module -e "process.env.BINANCE_API_KEY='bad-key'; process.env.BINANCE_API_SECRET='bad-secret'; const { exchange } = await import('./backend/src/services/exchange.js'); console.log(Boolean(exchange.binanceSpot.apiKey), Boolean(exchange.binanceFutures.apiKey), Boolean(exchange.binanceSpotPrivate.apiKey), Boolean(exchange.binanceFuturesPrivate.apiKey));"
```

Observacao:

- Teste real de `initExchange()` com chave invalida nao retornou `-2015`; retornou `fetch failed` para `exchangeInfo`, indicando problema de conectividade/bloqueio externo na chamada HTTP, nao uso indevido da API key.

## 2026-08-13 - Rate limit dedicado para analises

- Rotas de analise que ja possuem `analysisLimiter` nao sao contadas novamente pelo `apiLimiter` global.
- A regra usa o caminho completo da requisicao e cobre analise manual, scan e analise por screenshot/fundamental.
- O `analysisLimiter` continua ativo por usuario + IP; esta mudanca remove somente a contagem duplicada por IP global.
