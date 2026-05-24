import test from 'node:test';
import assert from 'node:assert';
import { TradeSimulator } from '../backtest/tradeSimulator.js';

function simulator() {
  return new TradeSimulator({
    initialCapital: 100,
    feeRate: 0,
    defaultSlippage: 0,
    riskPct: 0.01
  });
}

function feedTargets(sim) {
  sim.onCandle('BTC/USDT', { open: 105, high: 111, low: 104, close: 110, volume: 1 }, 2);
  sim.onCandle('BTC/USDT', { open: 110, high: 121, low: 109, close: 120, volume: 1 }, 3);
  sim.onCandle('BTC/USDT', { open: 120, high: 131, low: 119, close: 130, volume: 1 }, 4);
}

test('TradeSimulator legacy management closes the whole position at TP3', () => {
  const sim = simulator();
  sim.openTrade({
    timestamp: 1,
    symbol: 'BTC/USDT',
    side: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits: [110, 120, 130]
  });

  feedTargets(sim);

  assert.strictEqual(sim.openTrades.length, 0);
  assert.strictEqual(sim.closedTrades[0].closeReason, 'TP3');
});

test('TradeSimulator runner keeps a remainder after TP3 and trails only on later candle', () => {
  const sim = simulator();
  sim.openTrade({
    timestamp: 1,
    symbol: 'BTC/USDT',
    side: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits: [110, 120, 130],
    managementStrategy: { tp1_weight: 0.2, tp2_weight: 0.2, tp3_weight: 0.2 }
  });

  feedTargets(sim);

  assert.strictEqual(sim.closedTrades.length, 0);
  assert.strictEqual(sim.openTrades[0].runnerActivated, true);
  assert.ok(sim.openTrades[0].remainingQty > 0);

  sim.onCandle('BTC/USDT', { open: 130, high: 131, low: 119, close: 120, volume: 1 }, 5);

  assert.strictEqual(sim.openTrades.length, 0);
  assert.strictEqual(sim.closedTrades[0].closeReason, 'TRAILING_RUNNER');
  assert.ok(sim.closedTrades[0].netPnl > 0);
});
