import test from 'node:test';
import assert from 'node:assert';
import { exchange } from '../services/exchange.js';
import { binanceExecutor } from '../services/binanceExecutor.js';

function withMockFuturesClient(client, fn) {
  const previous = exchange.binanceFutures;
  exchange.binanceFutures = client;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      exchange.binanceFutures = previous;
    });
}

test('BinanceExecutor resolves closed trade PnL from Binance income events first', async () => {
  const now = Date.now();
  await withMockFuturesClient({
    has: { fetchIncome: true },
    fetchIncome: async () => [
      { symbol: 'XRP/USDT:USDT', amount: -3.25, timestamp: now },
      { symbol: 'BTC/USDT:USDT', amount: 1.1, timestamp: now }
    ]
  }, async () => {
    const result = await binanceExecutor.resolveClosedTradePnl('XRP/USDT:USDT', {
      type: 'LONG',
      timestamp: new Date(now - 1000),
      entryPrice: 1,
      amount: 10
    });

    assert.strictEqual(result.pnl, -3.25);
    assert.strictEqual(result.source, 'BINANCE_INCOME_REALIZED_PNL');
    assert.strictEqual(result.reliable, true);
  });
});

test('BinanceExecutor marks price-estimated PnL as not reliable', async () => {
  const now = Date.now();
  await withMockFuturesClient({
    has: { fetchIncome: false },
    fetchMyTrades: async () => []
  }, async () => {
    const result = await binanceExecutor.resolveClosedTradePnl('XRP/USDT:USDT', {
      type: 'LONG',
      timestamp: new Date(now - 1000),
      entryPrice: 1,
      amount: 10
    }, {
      currentPrice: 1.2,
      amount: 10
    });

    assert.ok(Math.abs(result.pnl - 2) < 1e-9);
    assert.strictEqual(result.source, 'BOT_PRICE_ESTIMATE');
    assert.strictEqual(result.reliable, false);
  });
});

test('BinanceExecutor realigns take-profit orders without canceling stop loss', async () => {
  const cancelled = [];
  const created = [];

  await withMockFuturesClient({
    fetchTicker: async () => ({ last: 1.1 }),
    fetchOpenOrders: async () => [
      { id: 'tp-sell', type: 'TAKE_PROFIT_MARKET', side: 'sell' },
      { id: 'sl-sell', type: 'STOP_MARKET', side: 'sell' },
      { id: 'tp-buy', type: 'TAKE_PROFIT_MARKET', side: 'buy' }
    ],
    cancelOrder: async id => {
      cancelled.push(id);
    },
    amountToPrecision: (_symbol, amount) => String(Number(amount).toFixed(3)),
    priceToPrecision: (_symbol, price) => String(Number(price).toFixed(2)),
    createOrder: async (_symbol, type, side, amount, _price, params) => {
      const id = `new-${created.length + 1}`;
      created.push({ id, type, side, amount, params });
      return { id };
    }
  }, async () => {
    const ids = await binanceExecutor.replaceTakeProfitOrders('XRP/USDT:USDT', 'buy', 10, [
      { price: 1.2, pct: 0.2, label: 'TP1' },
      { price: 1.3, pct: 0.15, label: 'TP2' }
    ]);

    assert.deepStrictEqual(cancelled, ['tp-sell']);
    assert.deepStrictEqual(ids, ['new-1', 'new-2']);
    assert.strictEqual(created[0].side, 'sell');
    assert.strictEqual(created[0].params.reduceOnly, true);
  });
});
