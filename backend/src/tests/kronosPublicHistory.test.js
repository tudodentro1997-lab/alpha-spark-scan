import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createKronosPublicHistory, needsKronosPublicHistory } from '../services/quant/kronosPublicHistory.js';
import { verifiedCollectorProvenance } from '../services/analysis/candleProvenance.js';

const now = 1_800_000_000_000;
function fixture() {
  const calls = [];
  const markets = {
    'ETH/BTC': { symbol: 'ETH/BTC', spot: true, active: true },
    'BTC/USDC': { symbol: 'BTC/USDC', spot: true, active: true },
    'BTC/USDT:BTC': { symbol: 'BTC/USDT:BTC', contract: true, active: true },
    'OLD/BTC': { symbol: 'OLD/BTC', spot: true, active: false },
    'BAD/BTC': { symbol: 'OTHER/BTC', spot: true, active: true }
  };
  const service = createKronosPublicHistory({ clock: () => now, makeClient: (exchange, market) => {
    calls.push(['create', exchange, market]);
    return { markets, async loadMarkets() { calls.push(['load']); },
      async fetchTicker(symbol) { calls.push(['ticker', symbol]); return { symbol, last: 100 }; },
      async fetchOrderBook(symbol) { calls.push(['book', symbol]); return { symbol, bids: [], asks: [] }; },
      async fetchOHLCV(symbol, timeframe, since, limit) { calls.push(['fetch', symbol, timeframe, since, limit]);
        return [[now - 300_000, 100, 102, 99, 101, 5]]; } };
  } });
  return { service, calls };
}

test('selects isolated public data only for a non-USDT quote or settlement', () => {
  assert.equal(needsKronosPublicHistory('BTC/USDT'), false);
  assert.equal(needsKronosPublicHistory('BTC/USDT:USDT'), false);
  assert.equal(needsKronosPublicHistory('BTC/USDT:BTC'), true);
  assert.equal(needsKronosPublicHistory('BTC/USDC'), true);
  assert.equal(needsKronosPublicHistory('ETH/BTC'), true);
});
test('returns closed OHLCV with requested exact source identity', async () => {
  const { service, calls } = fixture();
  const rows = await service.fetchOHLCV('ETH/BTC', '5m', 513, 'binance', 'spot');
  assert.equal(rows[0].isClosed, true); assert.equal(rows[0].close, 101);
  assert.deepEqual(rows.collection, { requestedAt: now, receivedAt: now, exchange: 'binance', marketType: 'spot',
    symbol: 'ETH/BTC', timeframe: '5m', requestedLimit: 513, transport: 'isolated_public_ccxt' });
  assert.equal(verifiedCollectorProvenance(rows)?.symbol, 'ETH/BTC');
  assert.deepEqual(calls.at(-1), ['fetch', 'ETH/BTC', '5m', undefined, 513]);
});
test('reuses one public market client across timeframes and concurrent requests', async () => {
  const { service, calls } = fixture();
  await Promise.all([service.fetchOHLCV('ETH/BTC', '5m', 20, 'binance', 'spot'), service.fetchOHLCV('ETH/BTC', '1h', 20, 'binance', 'spot')]);
  assert.equal(calls.filter(c => c[0] === 'create').length, 1); assert.equal(calls.filter(c => c[0] === 'load').length, 1);
});
test('never substitutes a different symbol, market or expired listing', async () => {
  const { service } = fixture();
  for (const [symbol, market] of [['BAD/BTC','spot'], ['OLD/BTC','spot'], ['UNKNOWN/BTC','spot'], ['ETH/BTC','futures'], ['BTC/USDT:BTC','spot']]) {
    await assert.rejects(service.fetchOHLCV(symbol, '5m', 20, 'binance', market), /INSTRUMENT_NOT_AVAILABLE/);
  }
});
test('does not accept arbitrary exchanges or unbounded requests', async () => {
  const { service } = fixture();
  for (const [exchange, timeframe, limit] of [['other','5m',20], ['binance','30m',20], ['binance','5m',514]]) {
    await assert.rejects(service.fetchOHLCV('ETH/BTC', timeframe, limit, exchange, 'spot'), /INVALID_HISTORY_REQUEST/);
  }
});
test('ticker and order book use the identical explicit market', async () => {
  const { service, calls } = fixture();
  assert.equal((await service.fetchTicker('ETH/BTC', 'binance', 'spot')).symbol, 'ETH/BTC');
  await service.fetchOrderBook('ETH/BTC', 'binance', 'spot');
  assert.deepEqual(calls.slice(-2), [['ticker','ETH/BTC'], ['book','ETH/BTC']]);
});
test('refuses ticker from another asset instead of trusting its price', async () => {
  const service = createKronosPublicHistory({ makeClient: () => ({ markets: { 'ETH/BTC': { symbol: 'ETH/BTC', spot: true, active: true } },
    async loadMarkets() {}, async fetchTicker() { return { symbol: 'ETH/USDT', last: 100 }; } }) });
  await assert.rejects(service.fetchTicker('ETH/BTC', 'binance', 'spot'), /TICKER_IDENTITY_UNVERIFIED/);
});
test('refuses order-book data explicitly attributed to another asset', async () => {
  const service = createKronosPublicHistory({ makeClient: () => ({ markets: { 'ETH/BTC': { symbol: 'ETH/BTC', spot: true, active: true } },
    async loadMarkets() {}, async fetchOrderBook() { return { symbol: 'ETH/USDT' }; } }) });
  await assert.rejects(service.fetchOrderBook('ETH/BTC', 'binance', 'spot'), /ORDERBOOK_IDENTITY_UNVERIFIED/);
});
test('a failed market-list refresh can be retried without retaining a failed client', async () => {
  let attempts = 0;
  const service = createKronosPublicHistory({ clock: () => now, makeClient: () => {
    attempts++;
    return { markets: { 'ETH/BTC': { symbol: 'ETH/BTC', spot: true, active: true } },
      async loadMarkets() { if (attempts === 1) throw new Error('provider unavailable'); },
      async fetchOHLCV() { return [[now - 300_000, 100, 102, 99, 101, 5]]; } };
  } });
  await assert.rejects(service.fetchOHLCV('ETH/BTC', '5m', 20, 'binance', 'spot'), /provider unavailable/);
  assert.equal((await service.fetchOHLCV('ETH/BTC', '5m', 20, 'binance', 'spot')).length, 1);
  assert.equal(attempts, 2);
});
test('preserves explicit futures settlement', async () => {
  const { service } = fixture();
  const rows = await service.fetchOHLCV('BTC/USDT:BTC', '5m', 20, 'bybit', 'futures');
  assert.equal(rows.collection.symbol, 'BTC/USDT:BTC'); assert.equal(rows.collection.exchange, 'bybit');
});
