import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateFrozenPlan } from '../services/sharedEvaluator.js';
import { TradeSimulator } from '../backtest/tradeSimulator.js';
import { buildReplayInput } from '../backtest/replayInputBuilder.js';
import { evaluateRejectedTrades } from '../backtest/rejectedTradesAnalyzer.js';

const plan = { side: 'LONG', entry: 100, stopLoss: 90, takeProfits: [110, 120, 130] };
const bar = (open, high, low, close, openTime = 1) => ({ open, high, low, close, openTime });
const simulator = options => new TradeSimulator({ feeRate: 0, defaultSlippage: 0, entryFillPolicy: 'assume_filled', ...options });
const submit = (sim, overrides = {}) => sim.openTrade({ timestamp: 1, symbol: 'BTC/USDT', ...plan, ...overrides });

test('default frozen evaluation never presumes an unobserved entry fill', () => {
  const result = evaluateFrozenPlan({ ...plan, futureCandles: [bar(105, 140, 104, 135)] });
  assert.equal(result.entryFilled, false);
  assert.equal(result.targetHit, false);
  assert.equal(result.realizedPnlR, null);
});

for (const takeProfits of [[95], [110, 105], [110, 110], [110, NaN]]) {
  test(`frozen evaluation rejects invalid target geometry ${takeProfits}`, () => {
    assert.equal(evaluateFrozenPlan({ ...plan, takeProfits }).result, 'INVALID_PROTECTION');
  });
}

test('a target path is not realized partial PnL without an execution model', () => {
  const result = evaluateFrozenPlan({ ...plan, futureCandles: [
    bar(101, 103, 99, 102), bar(102, 111, 101, 109, 2), bar(109, 109, 89, 91, 3)
  ] });
  assert.equal(result.result, 'WIN_TP1_THEN_SL');
  assert.equal(result.targetHit, true);
  assert.equal(result.realizedPnlR, null);
  assert.equal(result.pnlR, null);
  assert.equal(result.pathReturnR, 1);
});

test('strict evaluation invalidates a target reached before the first fill', () => {
  const result = evaluateFrozenPlan({ ...plan, futureCandles: [bar(105, 111, 104, 110), bar(102, 103, 99, 101, 2)] });
  assert.equal(result.result, 'INVALIDATED_BEFORE_FILL');
  assert.equal(result.entryFilled, false);
});

for (const side of ['LONG', 'SHORT']) {
  test(`simulator ${side} charges adverse gap before exit slippage`, () => {
    const sim = simulator({ defaultSlippage: 0.001 });
    submit(sim, side === 'LONG' ? {} : { side, stopLoss: 110, takeProfits: [90, 80, 70] });
    sim.onCandle('BTC/USDT', side === 'LONG' ? bar(80, 82, 75, 78) : bar(120, 125, 118, 122), 2);
    assert.equal(sim.closedTrades[0].exitPrice, side === 'LONG' ? 80 * 0.999 : 120 * 1.001);
    assert.ok(Math.abs(sim.capital - sim.initialCapital - sim.closedTrades[0].netPnl) < 1e-10);
  });
}

test('simulator refuses missing, wrong-side or unordered targets', () => {
  for (const takeProfits of [[], [95], [110, 105], [110, NaN]]) {
    assert.equal(submit(simulator(), { takeProfits }).opened, false);
  }
});

test('pending orders reserve capacity even when openTrade is called directly', () => {
  const sim = simulator({ maxSimultaneous: 1, entryFillPolicy: 'limit_touch_strict' });
  assert.equal(submit(sim).opened, true);
  assert.equal(sim.canOpen({ symbol: 'ETH/USDT', timestamp: 1 }).allowed, false);
  assert.equal(submit(sim, { symbol: 'ETH/USDT' }).opened, false);
  sim.onCandle('BTC/USDT', bar(101, 103, 99, 102), 2);
  assert.equal(sim.openTrades.length, 1);
});

test('pending orders recheck risk blocks at fill time', () => {
  const sim = simulator({ entryFillPolicy: 'limit_touch_strict' });
  submit(sim);
  sim.getDailyState(2).stopped = true;
  sim.onCandle('BTC/USDT', bar(101, 103, 99, 102), 2);
  assert.equal(sim.openTrades.length, 0);
  assert.equal(sim.pendingOrders.length, 0);
});

test('pending order cannot fill using a candle preceding submission', () => {
  const sim = simulator({ entryFillPolicy: 'limit_touch_strict' });
  submit(sim, { timestamp: 10 });
  sim.onCandle('BTC/USDT', bar(101, 103, 99, 102), 9);
  assert.equal(sim.openTrades.length, 0);
});

test('partials, entry/exit fees and slippage reconcile to capital without using MFE', () => {
  const sim = simulator({ feeRate: 0.001, defaultSlippage: 0.0005 });
  submit(sim);
  sim.onCandle('BTC/USDT', bar(105, 111, 104, 110), 2);
  sim.onCandle('BTC/USDT', bar(100, 101, 89, 90), 3);
  const closed = sim.closedTrades[0];
  assert.equal(closed.partials.length, 1);
  assert.ok(Math.abs(sim.capital - 100 - closed.netPnl) < 1e-10);
  assert.ok(Math.abs(closed.grossPnl - closed.fees - closed.netPnl) < 1e-10);
});

function market(count = 400) {
  const byTimeframe = Object.fromEntries(Object.entries({ '1m': 60000, '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000 }).map(([tf, ms]) => [tf,
    Array.from({ length: count }, (_, i) => ({ ...bar(99, 101, 98, 100), openTime: 1e12 - (count - i) * ms, volume: 1, quoteVolume: 123 }))
  ]));
  return { byTimeframe };
}

test('ticker uses a full closed 24h independently of the 49-bar analysis prefix', () => {
  const data = market();
  data.byTimeframe['5m'].push({ ...bar(100, 10000, 100, 10000), openTime: 1e12, volume: 1e9 });
  const replay = buildReplayInput(data, 1e12);
  assert.equal(replay.closedByTimeframe['5m'].length, 49);
  assert.equal(replay.input.ticker.quoteVolume, 288 * 123);
  assert.equal(replay.input.ticker.coverage24h.available, true);
  assert.equal(replay.input.ticker.priceChangePercent, (100 - 99) / 99 * 100);
});

test('incomplete or gapped ticker history stays unavailable rather than a fake 24h', () => {
  for (const data of [market(49), market()]) {
    if (data.byTimeframe['5m'].length > 49) data.byTimeframe['5m'].splice(200, 1);
    const ticker = buildReplayInput(data, 1e12).input.ticker;
    assert.equal(ticker.coverage24h.available, false);
    assert.equal(ticker.quoteVolume, null);
    assert.equal(ticker.priceChangePercent, null);
  }
});

test('simulator default policy waits for touch rather than assuming a fill', () => {
  const sim = new TradeSimulator({ feeRate: 0, defaultSlippage: 0 });
  assert.equal(submit(sim).status, 'PENDING');
  assert.equal(sim.openTrades.length, 0);
});

test('rejected trade audit does not turn an ambiguous entry bar into a win, even on retry', () => {
  const record = { timestampMs: 1, symbol: 'BTC/USDT', sideCandidate: 'LONG',
    wouldHaveWon: true, wasCorrectBlock: false, frozenPlan: { entry: 100, stopLoss: 90, takeProfit: 110 } };
  const [result] = evaluateRejectedTrades([record], { 'BTC/USDT': { '5m': [bar(101, 111, 99, 110)] } });
  assert.equal(result.evaluationStatus, 'ENTRY_AMBIGUOUS_SAME_CANDLE');
  assert.equal(result.wouldHaveWon, false);
  assert.equal(result.wasCorrectBlock, null);
});

test('invalid or reversed candle timestamps cannot create a target observation', () => {
  for (const futureCandles of [[bar(100, NaN, 99, 101)], [bar(100, 104, 99, 102, 2), bar(102, 130, 101, 120, 1)]]) {
    const result = evaluateFrozenPlan({ ...plan, futureCandles });
    assert.equal(result.result, 'INVALID_DATA');
    assert.equal(result.realizedPnlR, null);
  }
});
