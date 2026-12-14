import test from 'node:test';
import assert from 'node:assert';
import { TradeSimulator } from '../backtest/tradeSimulator.js';
import { buildDecisionAuditTrail, compactAuditTrail } from '../backtest/replayAuditTrail.js';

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
      scoreComponents: { flowConfirmation: 54 },
      entryTiming: { phase: 'IDEAL', action: 'ENTER', blocked: false, metrics: { operationalDistanceAtr: 0.2 } },
      hybridTrigger: {
        version: 'hybrid-trigger-v2',
        allowed: false,
        executionMode: 'WATCH',
        signal: 'LONG',
        triggerScore: 91,
        reason: 'EXECUTION_ENGINE_NOT_READY',
        fullBlockReason: 'EXECUTION_ENGINE_NOT_READY',
        scoutBlockReason: 'BTC_FLOW_CONFIRMATION_REQUIRED_55',
        blockers: ['BTC_FLOW_CONFIRMATION_REQUIRED_55'],
        checks: { flowScore: 54 },
        replayMicroTimeframe: '5m_proxy'
      },
      tradeStrategy: { plannedEntry: 112, stopLoss: 110, takeProfit: 116 }
    },
    plan: { state: 'EXECUTABLE', direction: 'LONG', readyToExecute: true },
    riskConfig: sim.getRiskConfig()
  }));

  assert.strictEqual(audit.lookaheadPass, true);
  assert.ok(audit.proofHash);
  assert.strictEqual(audit.candlesUsed['5m'], 60);
  assert.ok(audit.indicators['5m'].rsi14 != null);
  assert.strictEqual(audit.analysisSummary.flowConfirmation, 54);
  assert.strictEqual(audit.analysisSummary.hybridTrigger.scoutBlockReason, 'BTC_FLOW_CONFIRMATION_REQUIRED_55');
  assert.strictEqual(audit.analysisSummary.entryTimingMetrics.operationalDistanceAtr, 0.2);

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
