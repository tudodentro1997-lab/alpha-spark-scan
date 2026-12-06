import test from 'node:test';
import assert from 'node:assert';
import ccxt from 'ccxt';
import { BaseExchangeAdapter } from '../services/exchange/BaseExchangeAdapter.js';
import { BinanceAdapter } from '../services/exchange/BinanceAdapter.js';

test('BaseExchangeAdapter classifies an order-submission timeout as status unknown', () => {
  const adapter = Object.create(BaseExchangeAdapter.prototype);
  adapter.exchangeId = 'binance';

  const result = adapter.handleCcxtError(
    new ccxt.RequestTimeout('request timed out after submission'),
    'BTC/USDT:USDT',
    'createMarketOrder'
  );

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'EXECUTION_STATUS_UNKNOWN');
  assert.strictEqual(result.ambiguous, true);
  assert.strictEqual(result.retriable, false);
});

test('BinanceAdapter does not invent filled quantity when the exchange omits it', async () => {
  const adapter = Object.create(BinanceAdapter.prototype);
  adapter.marketType = 'futures';
  adapter.exchangeId = 'binance';
  adapter.ccxt = {
    amountToPrecision: (_symbol, amount) => String(amount),
    createOrder: async () => ({ id: 'entry-1', status: 'open' })
  };

  const result = await adapter.createMarketOrder('BTC/USDT:USDT', 'buy', 0.01, 'client-1');

  assert.strictEqual(result.success, true);
  assert.strictEqual(result.filled, null);
  assert.strictEqual(result.price, null);
  assert.strictEqual(result.status, 'open');
});
