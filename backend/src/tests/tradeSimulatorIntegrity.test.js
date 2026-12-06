import test from 'node:test';
import assert from 'node:assert';
import { TradeSimulator } from '../backtest/tradeSimulator.js';

function simulator(options = {}) {
  return new TradeSimulator({
    initialCapital: 100,
    feeRate: 0,
    defaultSlippage: 0,
    entryFillPolicy: 'assume_filled',
    riskPct: 0.01,
    ...options
  });
}

test('TradeSimulator applies adverse slippage to exits as well as entries', () => {
  const sim = simulator({ defaultSlippage: 0.01 });
  sim.openTrade({ timestamp: 1, symbol: 'BTC/USDT', side: 'LONG', entry: 100, stopLoss: 90, takeProfits: [120] });
  sim.onCandle('BTC/USDT', { open: 100, high: 101, low: 89, close: 90 }, 2);

  const closed = sim.closedTrades[0];
  assert.ok(closed);
  assert.strictEqual(closed.requestedExitPrice, 90);
  assert.strictEqual(closed.exitPrice, 89.1);
  assert.ok(closed.slippageCost > 0);
  assert.ok(sim.totalSlippageCost > 0);
});

test('TradeSimulator does not use post-stop candle high in MFE', () => {
  const sim = simulator();
  sim.openTrade({ timestamp: 1, symbol: 'BTC/USDT', side: 'LONG', entry: 100, stopLoss: 90, takeProfits: [200] });
  sim.onCandle('BTC/USDT', { open: 100, high: 150, low: 89, close: 120 }, 2);

  const closed = sim.closedTrades[0];
  assert.strictEqual(closed.closeReason, 'STOP_LOSS');
  assert.strictEqual(closed.maxFavorableR, 0);
  assert.strictEqual(closed.intrabarExcursionPolicy, 'CONSERVATIVE_EXIT_FIRST_CAUSAL_CAP');
});

test('TradeSimulator counts the daily limit on fills, not pending submissions', () => {
  const sim = simulator({ maxTradesPerDay: 1, maxSimultaneous: 2 });
  for (const symbol of ['BTC/USDT', 'ETH/USDT']) {
    sim.openTrade({
      timestamp: 1,
      symbol,
      side: 'LONG',
      entry: 100,
      stopLoss: 90,
      takeProfits: [110],
      entryFillPolicy: 'limit_touch_strict'
    });
  }

  assert.strictEqual(sim.getDailyState(1).trades, 0);
  sim.onCandle('BTC/USDT', { open: 104, high: 104, low: 99, close: 102 }, 2);
  sim.onCandle('ETH/USDT', { open: 104, high: 104, low: 99, close: 102 }, 3);

  assert.strictEqual(sim.getDailyState(1).trades, 1);
  assert.strictEqual(sim.openTrades.length, 1);
  assert.strictEqual(sim.pendingOrders.length, 0);
  assert.ok(sim.orderEvents.some(event => event.reason === 'DAILY_FILLED_TRADE_LIMIT_REACHED'));
});
