import test from 'node:test';
import assert from 'node:assert/strict';
import { TradeSimulator } from '../backtest/tradeSimulator.js';
import { buildIndicatorAuditSnapshot } from '../backtest/replayAuditTrail.js';
import { buildOperationalResearchTimeline, replayAnalysisEvents } from '../backtest/replayClock.js';

const at = Date.UTC(2026, 5, 1, 1);
const base = { initialCapital: 100, feeRate: 0, defaultSlippage: 0, spreadRate: 0,
  entryFillPolicy: 'assume_filled', marketType: 'spot', blockedUtcHours: [] };
const order = extra => ({ timestamp: at, symbol: 'BTC/USDT', side: 'LONG', entry: 100, stopLoss: 90,
  takeProfits: [110, 120, 130], managementStrategy: { tp1_weight: 0.5, tp2_weight: 0.25, tp3_weight: 0.25 }, ...extra });

test('all targets crossed without a stop conflict fill in the same bar', () => {
  const sim = new TradeSimulator(base); sim.openTrade(order());
  sim.onCandle('BTC/USDT', { open: 112, high: 131, low: 111, close: 130 }, at + 60000);
  assert.equal(sim.closedTrades.length, 1);
  assert.equal(sim.closedTrades[0].partials.length, 3);
  assert.equal(sim.closedTrades[0].remainingQty, 0);
});

test('new BE reached in the partial bar closes conservatively rather than staying open', () => {
  const sim = new TradeSimulator(base); sim.openTrade(order());
  sim.onCandle('BTC/USDT', { open: 101, high: 111, low: 98, close: 99 }, at + 60000);
  assert.equal(sim.openTrades.length, 0);
  assert.equal(sim.closedTrades[0].requestedExitPrice, 100);
  assert.match(sim.closedTrades[0].closeReason, /INTRABAR/);
  assert.ok(sim.closedTrades[0].maxFavorableR >= 1, 'the realized TP1 proves a favorable 1R excursion');
});

test('SHORT futures use mirrored targets and new-stop logic', () => {
  const sim = new TradeSimulator({ ...base, marketType: 'futures' });
  sim.openTrade(order({ side: 'SHORT', stopLoss: 110, takeProfits: [90, 80, 70] }));
  sim.onCandle('BTC/USDT', { open: 88, high: 89, low: 69, close: 70 }, at + 60000);
  assert.equal(sim.closedTrades.length, 1);
  assert.equal(sim.closedTrades[0].partials.length, 3);
});

test('Spot never borrows cash, including fees and pending reservations', () => {
  const sim = new TradeSimulator({ ...base, feeRate: 0.001, riskPct: 0.1, maxSimultaneous: 3 });
  sim.openTrade(order({ stopLoss: 99.99, entryFillPolicy: 'limit_touch_strict' }));
  sim.openTrade(order({ symbol: 'ETH/USDT', stopLoss: 99.99, entryFillPolicy: 'limit_touch_strict' }));
  const reserved = sim.pendingOrders.reduce((sum, p) => sum + p.qty * p.entryPrice * 1.001, 0);
  assert.ok(reserved <= 100 + 1e-9);
  assert.ok(sim.getAvailableCash() >= -1e-9);
});

test('Spot rejects naked SHORT while Futures preserve it', () => {
  const sim = new TradeSimulator(base);
  assert.equal(sim.openTrade(order({ side: 'SHORT', stopLoss: 110, takeProfits: [90] })).opened, false);
});

test('unfilled expired orders release reservations and never incur fees', () => {
  const sim = new TradeSimulator({ ...base, feeRate: 0.001, riskPct: 0.1, entryFillPolicy: 'limit_touch_strict' });
  sim.openTrade(order({ stopLoss: 99.99 }));
  assert.ok(sim.getAvailableCash() < 0.01);
  sim.onCandle('BTC/USDT', { open: 101, high: 102, low: 101, close: 101 }, at + 5 * 3600000);
  assert.equal(sim.pendingOrders.length, 0);
  assert.equal(sim.capital, 100);
  assert.equal(sim.totalFees, 0);
  assert.equal(sim.getAvailableCash(), 100);
});

test('Spot cash is released progressively by partial and final exits', () => {
  const sim = new TradeSimulator(base); sim.openTrade(order());
  const before = sim.getAvailableCash();
  sim.onCandle('BTC/USDT', { open: 111, high: 111.5, low: 110.5, close: 111 }, at + 60000);
  assert.ok(sim.getAvailableCash() > before);
  sim.closeAllOpen({ 'BTC/USDT': 111 }, at + 120000);
  assert.equal(sim.getAvailableCash(), sim.capital);
  assert.ok(Math.abs(sim.capital - 100 - sim.closedTrades[0].netPnl) < 1e-10);
});

test('realized partial income triggers daily protection before full closure', () => {
  const sim = new TradeSimulator({ ...base, dailyProfitProtectPct: 0.004 });
  sim.openTrade(order());
  sim.onCandle('BTC/USDT', { open: 111, high: 111.5, low: 110.5, close: 111 }, at + 60000);
  assert.equal(sim.getDailyState(at).realizedPnl, 0.5);
  assert.equal(sim.getDailyState(at).profitProtected, true);
  assert.equal(sim.canOpen({ symbol: 'ETH/USDT', timestamp: at + 60000 }).allowed, false);
});

test('fees and partial income are assigned to their own UTC dates without double counting', () => {
  const sim = new TradeSimulator({ ...base, feeRate: 0.001 });
  sim.openTrade(order());
  const nextDay = at + 86400000;
  sim.onCandle('BTC/USDT', { open: 111, high: 111.5, low: 110.5, close: 111 }, nextDay);
  sim.closeAllOpen({ 'BTC/USDT': 111 }, nextDay + 60000);
  assert.ok(sim.getDailyState(at).realizedPnl < 0);
  const cashEvents = [...sim.daily.values()].reduce((sum, day) => sum + day.realizedPnl, 0);
  assert.ok(Math.abs(cashEvents - sim.closedTrades[0].netPnl) < 1e-9);
});

test('open position drawdown is marked, realized equity stays separate', () => {
  const sim = new TradeSimulator(base); sim.openTrade(order());
  sim.onCandle('BTC/USDT', { open: 100, high: 101, low: 91, close: 92 }, at + 60000);
  assert.ok(sim.equityCurve.at(-1).equity < 100);
  assert.equal(sim.equityCurve.at(-1).realizedEquity, 100);
});

test('missing EMA and RSI values remain null in diagnostic snapshots', () => {
  const candle = { openTime: at, open: 100, high: 101, low: 99, close: 100, volume: 1 };
  const snapshot = buildIndicatorAuditSnapshot({ '5m': [candle] })['5m'];
  assert.equal(snapshot.ema.ema200, null);
  assert.equal(snapshot.rsi14, null);
});

test('gap stop and intrabar old-stop conflict remain adverse', () => {
  const sim = new TradeSimulator(base); sim.openTrade(order());
  sim.onCandle('BTC/USDT', { open: 85, high: 111, low: 84, close: 90 }, at + 60000);
  assert.equal(sim.closedTrades[0].requestedExitPrice, 85);
  assert.equal(sim.closedTrades[0].partials.length, 0);
});

test('Spot operational clock preserves watcher 3.5m, trigger 5m and minute marks', () => {
  const timeline = buildOperationalResearchTimeline({ startTime: at, endTime: at + 900000, marketType: 'spot' });
  assert.ok(timeline.some(t => t.timestamp === at + 210000 && t.phases.includes('WATCHER')));
  assert.ok(timeline.some(t => t.timestamp === at + 300000 && t.phases.includes('TRIGGER')));
  assert.ok(timeline.some(t => t.timestamp === at + 60000 && !t.isDecisionTick));
  assert.deepEqual(replayAnalysisEvents(timeline.find(t => t.timestamp === at + 900000), { operationalCadence: true }),
    [{ phase: 'watcher', targetTimeframe: 'multi' }, { phase: 'trigger', targetTimeframe: '5m' }]);
});

test('historical BTC adapter uses the exact official structure calculation', async () => {
  const { researchReplayRuntime } = await import('../../scripts/lib/researchReplayRuntime.mjs');
  const runtime = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs: {}, realm: 'main' });
  try {
    const engine = await runtime.import('backend/src/backtest/liveReplayEngine.js');
    const { detectStructure } = await runtime.import('backend/src/services/analysis/smartMoney.js');
    const byTimeframe = {};
    for (const [tf, step] of [['1h', 3600000], ['4h', 14400000]]) byTimeframe[tf] = Array.from({ length: 59 }, (_, i) => ({
      openTime: at - (59 - i) * step, open: 100 + Math.sin(i) * 2, high: 104 + Math.sin(i) * 2,
      low: 96 + Math.sin(i) * 2, close: 100 + Math.sin(i) * 2, volume: 1
    }));
    const bias = engine.buildReplayBtcBias({ byTimeframe }, at);
    assert.equal(bias.trend1h, detectStructure(byTimeframe['1h'], '1h').trend);
    assert.equal(bias.trend4h, detectStructure(byTimeframe['4h'], '4h').trend);
    assert.match(bias.source, /official/);
  } finally { runtime.dispose(); }
});
