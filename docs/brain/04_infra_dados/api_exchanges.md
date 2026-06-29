# API Exchanges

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
