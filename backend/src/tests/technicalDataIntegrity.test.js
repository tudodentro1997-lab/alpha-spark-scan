import test from 'node:test';
import assert from 'node:assert/strict';
import { calcADX } from '../services/analysis/indicators.js';
import { prepareTraditionalTechnicalData } from '../services/analysis/traditionalTechnicalData.js';
import { usableCvdEvidence } from '../services/analysis/cvdEvidence.js';
import { generateCockpitData } from '../services/analysis/detailedReasoning.js';
import { createHistoricalMarketContextProvider } from '../backtest/historicalMarketContext.js';

// Independent candle-index recurrence v1. Convention reviewed against TA-Lib
// v0.6.4 ta_ADX.c; this is not a claim of executing its compiled binary.
function referenceADX(rows, p = 14) {
  const sum = [0, 0, 0], dx = [], series = Array(rows.length).fill(null), steps = [];
  let adx = null;
  for (let t = 1; t < rows.length; t++) {
    const a = rows[t - 1], b = rows[t];
    const up = b.high - a.high, down = a.low - b.low;
    const current = [Math.max(b.high - b.low, Math.abs(b.high - a.close), Math.abs(b.low - a.close)),
      up > 0 && up > down ? up : 0, down > 0 && down > up ? down : 0];
    for (let j = 0; j < 3; j++) sum[j] = t < p ? sum[j] + current[j] : (1 - 1 / p) * sum[j] + current[j];
    if (t < p) continue;
    const plusDI = sum[0] ? 100 * sum[1] / sum[0] : 0, minusDI = sum[0] ? 100 * sum[2] / sum[0] : 0;
    const d = plusDI + minusDI ? 100 * Math.abs(plusDI - minusDI) / (plusDI + minusDI) : 0;
    steps.push({ index: t, tr: current[0], smoothedTR: sum[0], plusDI, minusDI, dx: d }); dx.push(d);
    if (t === 2 * p - 1) adx = dx.reduce((a, b) => a + b, 0) / p;
    else if (t >= 2 * p) adx = adx * (1 - 1 / p) + d / p;
    series[t] = adx;
  }
  return { steps, series };
}
const makeRows = (n, drift, gap = false) => Array.from({ length: n }, (_, i) => {
  const close = 100 + drift * i + 2 * Math.sin(i / 2.7) + (gap && i >= 33 ? 12 : 0);
  return { open: close - .2, close, high: close + 1, low: close - 1, volume: 100, time: i * 60_000 };
});
const near = (a, b) => assert.ok(Math.abs(a - b) <= 1e-10, `${a} != ${b}`);
for (const [name, rows] of [['near threshold 20', makeRows(90, .12)], ['near threshold 40', makeRows(90, .25)],
  ['gaps', makeRows(90, -.1, true)], ['first valid', makeRows(28, .1)], ['short', makeRows(27, .1)],
  ['flat', Array.from({ length: 42 }, () => ({ open: 100, high: 100, low: 100, close: 100, volume: 0 }))]]) {
  test(`F02 reference v1: ${name}, all intermediate and aligned values`, () => {
    const actual = calcADX(rows, 14, { returnSeries: true });
    if (rows.length < 28) return assert.equal(actual, null);
    const reference = referenceADX(rows);
    assert.equal(actual.firstValidIndex, 27); assert.equal(actual.series.length, rows.length);
    assert.equal(actual.intermediate.length, rows.length - 14);
    reference.steps.forEach((step, i) => Object.keys(step).forEach(key => near(actual.intermediate[i][key], step[key])));
    reference.series.forEach((value, i) => value === null ? assert.equal(actual.series[i], null) : near(actual.series[i], value));
    near(actual.value, reference.series.at(-1));
    // Every historical prefix retains exactly the same causal value.
    for (let end = 28; end <= rows.length; end++) near(calcADX(rows.slice(0, end)).value, actual.series[end - 1]);
  });
}
test('F02 invalid values never yield a valid ADX', () => {
  for (const invalid of [null, NaN, Infinity, '', undefined]) {
    const rows = makeRows(42, .1); rows[20].high = invalid; assert.equal(calcADX(rows), null);
  }
});
test('F04 explicit session end, weekends and holidays are not crypto gaps', () => {
  const fridayClose = Date.parse('2026-10-09T20:00:00Z');
  const rows = makeRows(21, .1).map((r, i) => ({ ...r, time: fridayClose - (21 - i) * 86_400_000, sessionCloseTime: fridayClose - (20 - i) * 86_400_000 }));
  const mondayOpen = { open: 110, close: 300, high: 301, low: 109, volume: 1, isClosed: false };
  assert.equal(prepareTraditionalTechnicalData([...rows, mondayOpen], '1d', fridayClose).readiness.ready, true);
  assert.equal(prepareTraditionalTechnicalData(rows, '1d', fridayClose - 1).readiness.ready, false);
  const closed = prepareTraditionalTechnicalData([...rows, mondayOpen], '1d', fridayClose + 3 * 86_400_000);
  assert.equal(closed.candles.at(-1).close, rows.at(-1).close);
});
test('F04 absent closure evidence is not a closed candle; no zero EMA substitute', () => {
  const rows = makeRows(21, .1).map(({ time, ...row }) => row);
  assert.equal(prepareTraditionalTechnicalData(rows).readiness.ready, false);
  assert.deepEqual(prepareTraditionalTechnicalData(rows).candles, []);
});

test('F04 duplicate/out-of-order timestamps cannot confirm a technical direction', () => {
  const rows = makeRows(21, .1).map(row => ({ ...row, isClosed: true }));
  rows[10].time = rows[9].time;
  assert.equal(prepareTraditionalTechnicalData(rows).readiness.status, 'INVALID');
  assert.equal(prepareTraditionalTechnicalData({}).readiness.status, 'INVALID');
  assert.equal(prepareTraditionalTechnicalData([null]).readiness.status, 'INVALID');
});

test('F10 cockpit preserves unknowns and does not fabricate score or liquidity', () => {
  const result = generateCockpitData({ symbol: 'AUDIT', price: 100, klines: makeRows(30, .1), smc: {},
    indicators: { rsi: null, macdHistogram: null }, scoreObj: {}, stage3: {}, stage2_exec: {}, aiResult: {} });
  assert.equal(result.indicators.rsi.value, 'N/D'); assert.equal(result.indicators.macd.status, 'Indisponivel');
  assert.equal(result.context.ema50Status, 'EMA50 indisponivel');
  assert.equal(result.tradePlan.riskRewardAverage, null);
  assert.equal(result.institutional.liquidityAbove, 'n/a');
  assert.doesNotMatch(JSON.stringify(result.scoreBreakdown), /\+2\.0|\+1\.5|\+1\.0|\+0\.5|-0\.7/);
});
test('F05 source, horizon, receipt, historical and asset are independently checked', () => {
  const now = 1_000_000;
  const evidence = { available: true, state: 'READY', windowStart: now - 300_000, windowEnd: now,
    lastEventAt: now, receivedAt: now, validUntil: now + 120_000, delta: 5, volume: 100,
    provenance: { exchange: 'binance', marketType: 'futures', symbol: 'BTCUSDT', historical: false } };
  const options = { now, exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT', historical: false };
  assert.equal(usableCvdEvidence(evidence, options), evidence);
  for (const patch of [{ now: now + 120_001 }, { marketType: 'spot' }, { symbol: 'ETH/USDT' }, { historical: true }, { exchange: 'bybit' }]) {
    assert.equal(usableCvdEvidence(evidence, { ...options, ...patch }), null);
  }
  for (const patch of [{ receivedAt: now + 1 }, { windowEnd: now + 1 }, { volume: null }, { state: 'WARMUP' }, { available: false }]) {
    assert.equal(usableCvdEvidence({ ...evidence, ...patch }, options), null);
  }
});

test('F05 historical invalid/other-symbol/future-received trade cannot refresh CVD', () => {
  const now = 3_600_000;
  const trade = (timestamp, extra = {}) => ({ timestamp, amount: 1, price: 100, side: 'buy', ...extra });
  const dataset = { exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT', aggressorTrades: [
    trade(0), trade(now - 180_000), trade(now, { side: 'unknown' }), trade(now, { symbol: 'ETHUSDT' }),
    trade(now, { exchange: 'bybit' }), trade(now, { marketType: 'spot' }), trade(now, { receivedAt: now + 1 })] };
  const stale = createHistoricalMarketContextProvider(dataset).getSnapshot(now).cvdSnapshot;
  assert.equal(stale.available, false); assert.equal(stale.lastEventAt, now - 180_000); assert.equal(stale.delta, null);
  dataset.aggressorTrades.push(trade(now));
  const ready = createHistoricalMarketContextProvider(dataset).getSnapshot(now).cvdSnapshot;
  assert.equal(ready.available, true); assert.equal(ready.receiptAssumedEventTime, true);
  const warm = createHistoricalMarketContextProvider({ ...dataset, aggressorTrades: [trade(now)] }).getSnapshot(now).cvdSnapshot;
  assert.equal(warm.available, false); assert.equal(warm.state, 'WARMUP');
});
