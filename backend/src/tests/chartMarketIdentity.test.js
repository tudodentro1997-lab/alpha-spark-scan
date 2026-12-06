import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveChartExchange, resolveChartSymbol } from '../services/quant/chartMarketIdentity.js';

test('chart source is explicit and restricted to the selected market', () => {
  assert.equal(resolveChartExchange(undefined, 'spot'), null);
  assert.equal(resolveChartExchange('bybit', 'spot'), 'bybit');
  assert.equal(resolveChartExchange('yahoo', 'stock'), 'yahoo');
  for (const [value, market] of [['yahoo', 'spot'], ['binance', 'stock'], ['http://localhost', 'spot'], [{}, 'spot']]) {
    assert.throws(() => resolveChartExchange(value, market), /INVALID_CHART_EXCHANGE/);
  }
});
test('chart preserves a fully specified futures contract and rejects ambiguous forms', () => {
  const normalize = value => value;
  assert.equal(resolveChartSymbol('BTC-USDT:BTC', 'futures', normalize), 'BTC/USDT:BTC');
  assert.equal(resolveChartSymbol('BTC/USDT:USDT-2501', 'futures', normalize), 'BTC/USDT:USDT-2501');
  assert.equal(resolveChartSymbol('ETH-BTC', 'spot', normalize), 'ETH/BTC');
  assert.throws(() => resolveChartSymbol('BTC-USDT:BTC', 'spot', normalize), /INVALID_CHART_SYMBOL/);
  assert.throws(() => resolveChartSymbol('BTCUSDT:BTC', 'futures', normalize), /INVALID_CHART_SYMBOL/);
});
