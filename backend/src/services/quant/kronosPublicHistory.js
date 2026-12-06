import ccxt from 'ccxt';
import { normalizeOhlcvCandle } from '../exchange.js';
import { registerCollectorCandles } from '../analysis/candleProvenance.js';

// The shared exchange clients are pruned to USDT markets. Non-USDT requests
// use credential-free CCXT clients without changing the operational clients.
export function needsKronosPublicHistory(symbol) {
  const [pair, settlement] = String(symbol || '').split(':');
  const quote = pair.split('/')[1];
  return Boolean(quote && (quote !== 'USDT' || settlement && settlement !== 'USDT'));
}

export function createKronosPublicHistory({ makeClient, clock = Date.now } = {}) {
  const clients = new Map();
  const create = makeClient || ((name, market) => new ccxt[name]({ enableRateLimit: true, timeout: 20_000,
    options: { defaultType: market === 'spot' ? 'spot' : name === 'binance' ? 'future' : 'swap',
      ...(name === 'binance' ? { fetchMarkets: { types: [market === 'spot' ? 'spot' : 'linear'] } } : {}) } }));
  async function clientFor(symbol, exchange, market) {
    if (!['binance', 'bybit'].includes(exchange) || !['spot', 'futures'].includes(market) ||
        typeof symbol !== 'string' || !/^[A-Z0-9][A-Z0-9/_.:-]{1,39}$/.test(symbol)) throw new Error('INVALID_HISTORY_REQUEST');
    const key = `${exchange}:${market}`;
    let clientState = clients.get(key);
    if (!clientState) {
      const client = create(exchange, market);
      clientState = { client, ready: client.loadMarkets() };
      clients.set(key, clientState);
    }
    try { await clientState.ready; } catch (error) { if (clients.get(key) === clientState) clients.delete(key); throw error; }
    const instrument = clientState.client.markets?.[symbol];
    if (!instrument || instrument.symbol !== symbol || instrument.active === false ||
        (market === 'spot' ? instrument.spot !== true : instrument.contract !== true)) throw new Error('INSTRUMENT_NOT_AVAILABLE');
    return clientState.client;
  }
  return {
    async fetchTicker(symbol, exchange, market) {
      const client = await clientFor(symbol, exchange, market);
      const ticker = await client.fetchTicker(symbol);
      if (!ticker || ticker.symbol !== symbol || !Number.isFinite(ticker.last) || ticker.last <= 0) throw new Error('TICKER_IDENTITY_UNVERIFIED');
      return ticker;
    },
    async fetchOrderBook(symbol, exchange, market) {
      const client = await clientFor(symbol, exchange, market);
      const book = await client.fetchOrderBook(symbol, 100);
      if (!book || book.symbol !== symbol) throw new Error('ORDERBOOK_IDENTITY_UNVERIFIED');
      return book;
    },
    async fetchOHLCV(symbol, timeframe, limit, exchange, market) {
      if (!['binance', 'bybit'].includes(exchange) || !['spot', 'futures'].includes(market) ||
          typeof symbol !== 'string' || !/^[A-Z0-9][A-Z0-9/_.:-]{1,39}$/.test(symbol) ||
          !['1m', '5m', '15m', '1h', '4h', '1d', '1w'].includes(timeframe) || !Number.isInteger(limit) || limit < 1 || limit > 513) throw new Error('INVALID_HISTORY_REQUEST');
      const client = await clientFor(symbol, exchange, market);
      const requestedAt = clock();
      const raw = await client.fetchOHLCV(symbol, timeframe, undefined, limit);
      const receivedAt = clock();
      if (!Array.isArray(raw) || raw.length > limit || receivedAt < requestedAt) throw new Error('INVALID_HISTORY_RESPONSE');
      const result = raw.map(candle => normalizeOhlcvCandle(candle, timeframe, receivedAt));
      return registerCollectorCandles(result, { requestedAt, receivedAt,
        exchange, marketType: market, symbol, timeframe, requestedLimit: limit, transport: 'isolated_public_ccxt' });
    }
  };
}

export const kronosPublicHistory = createKronosPublicHistory();
