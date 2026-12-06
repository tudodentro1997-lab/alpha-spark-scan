import test from 'node:test';
import assert from 'node:assert/strict';
import { TradeSimulator } from '../backtest/tradeSimulator.js';
import { replayOptionsFromConfig, validateReplayRunConfig } from '../backtest/replayRunConfig.js';

for (const side of ['LONG', 'SHORT']) {
  test(`spread is charged once per side and reconciles with partials: ${side}`, () => {
    const sim = new TradeSimulator({ initialCapital: 100, feeRate: 0.001, defaultSlippage: 0.001,
      spreadRate: 0.002, entryFillPolicy: 'assume_filled', marketType: side === 'LONG' ? 'spot' : 'futures' });
    const opened = sim.openTrade({ timestamp: 1, symbol: 'BTC/USDT', side, entry: 100,
      stopLoss: side === 'LONG' ? 90 : 110, takeProfits: side === 'LONG' ? [110, 120, 130] : [90, 80, 70] });
    assert.equal(opened.trade.entryFill, side === 'LONG' ? 100.2 : 99.8);
    sim.onCandle('BTC/USDT', side === 'LONG' ? { open: 105, high: 111, low: 104, close: 110 }
      : { open: 95, high: 96, low: 89, close: 90 }, 2);
    sim.closeAllOpen({ 'BTC/USDT': 100 }, 3);
    const trade = sim.closedTrades[0];
    assert.ok(trade.spreadCost > 0);
    assert.ok(Math.abs(trade.netPnl - (sim.capital - sim.initialCapital)) < 1e-10);
    assert.ok(Math.abs(trade.grossPnl - trade.fees - trade.netPnl) < 1e-10);
    assert.ok(Math.abs(sim.totalSpreadCost - trade.spreadCost) < 1e-10);
    assert.equal(trade.costModel.spreadRate, 0.002);
    assert.equal(trade.costModel.funding, side === 'LONG' ? 'NOT_APPLICABLE_SPOT' : 'NOT_MODELED');
  });
}

test('pending fills preserve the same spread model and initial risk', () => {
  const sim = new TradeSimulator({ feeRate: 0, defaultSlippage: 0, spreadRate: 0.002 });
  sim.openTrade({ timestamp: 1, symbol: 'BTC/USDT', side: 'LONG', entry: 100, stopLoss: 90, takeProfits: [110] });
  sim.onCandle('BTC/USDT', { open: 102, high: 103, low: 99, close: 101 }, 2);
  assert.equal(sim.openTrades[0].entryFill, 100.1);
  sim.closeAllOpen({ 'BTC/USDT': 100 }, 3);
  assert.ok(sim.closedTrades[0].netPnl < 0);
  assert.ok(sim.closedTrades[0].spreadCost > 0);
});

test('invalid spread or negative fee assumptions cannot manufacture profitability', () => {
  for (const spreadRate of [null, '', [], '0.001', NaN, -0.1, Infinity, true]) {
    assert.throws(() => new TradeSimulator({ spreadRate }), /spreadRate/);
  }
  assert.throws(() => new TradeSimulator({ feeRate: -0.001 }), /feeRate/);
});

test('frozen replay configuration carries an explicit spread assumption', () => {
  const config = validateReplayRunConfig({ schemaVersion: 1, id: 'cost_test', frozen: true, marketType: 'spot',
    symbols: [{ display: 'BTC/USDT', alternatives: ['BTCUSDT'] }], modes: ['conservative'],
    window: { days: 30, warmupDays: 30, endTime: '2026-07-31T00:00:00Z' },
    clocks: { decisionTimeframe: '15m', analysisTargetTimeframe: '15m', executionTimeframe: '5m', decisionSampleStep: 1 },
    integrity: { closedCandlesOnly: true, noLookahead: true, derivativesMode: 'disabled' },
    risk: { riskPct: 0.01, feeRate: 0.001, defaultSlippage: 0.0005, spreadRate: 0.0005, maxSimultaneous: 3, maxTradesPerDay: 5 } });
  assert.equal(replayOptionsFromConfig(config).spreadRate, 0.0005);
  for (const managementTimeframe of ['15m', '1h', 'bad']) {
    assert.throws(() => validateReplayRunConfig({ ...config, features: { managementTimeframe } }), /managementTimeframe/);
  }
  for (const htfStartTime of ['invalid', '2026-07-31T00:00:00Z']) {
    assert.throws(() => validateReplayRunConfig({ ...config, historicalData: { htfStartTime } }), /htfStartTime/);
  }
  const corrected = validateReplayRunConfig({ ...config,
    features: { operationalCadence: true, managementTimeframe: '1m', captureDiagnostics: false, evaluateRejectedDiagnostics: false },
    historicalData: { htfStartTime: '2025-01-01T00:00:00Z' } });
  const options = replayOptionsFromConfig(corrected);
  assert.equal(options.operationalCadence, true);
  assert.equal(options.managementTimeframe, '1m');
  assert.equal(options.htfStartTime, Date.UTC(2025, 0, 1));
  assert.equal(options.captureDiagnostics, false);
  assert.equal(options.evaluateRejectedDiagnostics, false);
  assert.throws(() => validateReplayRunConfig({ ...config, risk: { ...config.risk, spreadRate: -1 } }), /spreadRate/);
  for (const key of ['feeRate', 'defaultSlippage', 'spreadRate', 'highSlippageMin', 'highSlippageMax']) {
    for (const value of [null, '', [], true, '0.001', NaN, Infinity, -1, 1]) {
      assert.throws(() => validateReplayRunConfig({ ...config, risk: { ...config.risk, [key]: value } }), new RegExp(key));
    }
  }
});
