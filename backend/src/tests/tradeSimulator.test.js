import test from 'node:test';
import assert from 'node:assert';
import { TradeSimulator } from '../backtest/tradeSimulator.js';
import { buildDecisionAuditTrail, compactAuditTrail } from '../backtest/replayAuditTrail.js';

function simulator() {
  return new TradeSimulator({
    initialCapital: 100,
    feeRate: 0,
    defaultSlippage: 0,
    entryFillPolicy: 'assume_filled',
    riskPct: 0.01
  });
}

function feedTargets(sim) {
  sim.onCandle('BTC/USDT', { open: 105, high: 111, low: 104, close: 110, volume: 1 }, 2);
  sim.onCandle('BTC/USDT', { open: 112, high: 121, low: 111, close: 120, volume: 1 }, 3);
  sim.onCandle('BTC/USDT', { open: 122, high: 131, low: 121, close: 130, volume: 1 }, 4);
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

test('TradeSimulator mirrors configured production UTC entry blocks', () => {
  const sim = new TradeSimulator({
    initialCapital: 100,
    blockedUtcHours: [11, 12, 23]
  });

  assert.strictEqual(sim.canOpen({
    symbol: 'BTC/USDT',
    timestamp: Date.UTC(2026, 5, 14, 11, 30)
  }).reason, 'RISK_BLOCKED_UTC_11_13');
  assert.strictEqual(sim.canOpen({
    symbol: 'BTC/USDT',
    timestamp: Date.UTC(2026, 5, 14, 23, 30)
  }).reason, 'RISK_BLOCKED_UTC_23_24');
  assert.strictEqual(sim.canOpen({
    symbol: 'BTC/USDT',
    timestamp: Date.UTC(2026, 5, 14, 15, 30)
  }).allowed, true);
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

test('Replay audit trail records closed-candle proof and is stored on simulated trade', () => {
  const sim = simulator();
  const base = Date.UTC(2026, 0, 1, 0, 0, 0);
  const candles5m = Array.from({ length: 60 }, (_, index) => {
    const open = 100 + index * 0.2;
    return {
      openTime: base + index * 5 * 60 * 1000,
      open,
      high: open + 1,
      low: open - 0.5,
      close: open + 0.4,
      volume: 1000 + index
    };
  });
  const decisionTime = base + 60 * 5 * 60 * 1000;
  const replay = {
    closedByTimeframe: { '5m': candles5m },
    validation: { pass: true, failures: [] },
    analysisCandlesMaxTimestamp: decisionTime
  };
  const audit = compactAuditTrail(buildDecisionAuditTrail({
    symbol: 'BTC/USDT',
    decisionTime,
    replay,
    analysis: {
      rawSignal: 'LONG',
      score100: 80,
      tradeStrategy: { plannedEntry: 112, stopLoss: 110, takeProfit: 116 }
    },
    plan: { state: 'EXECUTABLE', direction: 'LONG', readyToExecute: true },
    riskConfig: sim.getRiskConfig()
  }));

  assert.strictEqual(audit.lookaheadPass, true);
  assert.ok(audit.proofHash);
  assert.strictEqual(audit.candlesUsed['5m'], 60);
  assert.ok(audit.indicators['5m'].rsi14 != null);

  const opened = sim.openTrade({
    timestamp: decisionTime,
    symbol: 'BTC/USDT',
    side: 'LONG',
    entry: 112,
    stopLoss: 110,
    takeProfits: [116],
    replayAudit: audit
  });

  assert.strictEqual(opened.opened, true);
  assert.strictEqual(sim.openTrades[0].replayAudit.proofHash, audit.proofHash);
});

test('TradeSimulator strict entry policy waits for touch and records an unfilled expiration', () => {
  const sim = simulator();
  const opened = sim.openTrade({
    timestamp: 1,
    symbol: 'BTC/USDT',
    side: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits: [110],
    entryFillPolicy: 'limit_touch_strict'
  });

  assert.equal(opened.status, 'PENDING');
  assert.equal(sim.openTrades.length, 0);
  sim.onCandle('BTC/USDT', { open: 105, high: 108, low: 103, close: 106 }, 2);
  assert.equal(sim.pendingOrders.length, 1);
  sim.onCandle('BTC/USDT', { open: 105, high: 108, low: 103, close: 106 }, 5 * 60 * 60 * 1000);

  const metrics = sim.getOrderMetrics();
  assert.equal(metrics.submitted, 1);
  assert.equal(metrics.filled, 0);
  assert.equal(metrics.expired, 1);
});

test('TradeSimulator strict entry policy fills only after a clean touch', () => {
  const sim = simulator();
  sim.openTrade({
    timestamp: 1,
    symbol: 'BTC/USDT',
    side: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits: [110],
    entryFillPolicy: 'limit_touch_strict'
  });

  sim.onCandle('BTC/USDT', { open: 104, high: 104, low: 99, close: 102 }, 2);

  assert.equal(sim.pendingOrders.length, 0);
  assert.equal(sim.openTrades.length, 1);
  assert.equal(sim.getOrderMetrics().filled, 1);
});

test('TradeSimulator strict entry policy rejects an ambiguous entry candle', () => {
  const sim = simulator();
  sim.openTrade({
    timestamp: 1,
    symbol: 'BTC/USDT',
    side: 'LONG',
    entry: 100,
    stopLoss: 90,
    takeProfits: [110],
    entryFillPolicy: 'limit_touch_strict'
  });

  sim.onCandle('BTC/USDT', { open: 104, high: 112, low: 89, close: 101 }, 2);

  const metrics = sim.getOrderMetrics();
  assert.equal(sim.openTrades.length, 0);
  assert.equal(sim.pendingOrders.length, 0);
  assert.equal(metrics.ambiguous, 1);
});
