import test from 'node:test';
import assert from 'node:assert/strict';
import { calcSMA } from '../services/analysis/indicators.js';
import {
  buildMovingAverageContext,
  buildMultiTimeframeMAContext
} from '../services/analysis/movingAverageContext.js';
import { MultiTimeframeBiasAgent } from '../services/nexusAgents/index.js';

function candle(index, close, options = {}) {
  const open = options.open ?? close;
  const high = options.high ?? Math.max(open, close) + Math.max(close * 0.002, 0.2);
  const low = options.low ?? Math.min(open, close) - Math.max(close * 0.002, 0.2);
  return {
    time: 1_700_000_000_000 + index * 900_000,
    open,
    high,
    low,
    close,
    volume: options.volume ?? 1000
  };
}

function trendCandles({ count = 240, start = 100, step = 0.18 } = {}) {
  return Array.from({ length: count }, (_, i) => candle(i, start + i * step));
}

function trendDownCandles({ count = 240, start = 180, step = 0.18 } = {}) {
  return Array.from({ length: count }, (_, i) => candle(i, start - i * step));
}

test('calcSMA returns aligned array and null padding', () => {
  const result = calcSMA([1, 2, 3, 4, 5], 3);
  assert.deepEqual(result, [null, null, 2, 3, 4]);
});

test('calcSMA returns null with insufficient data', () => {
  assert.equal(calcSMA([1, 2], 3), null);
});

test('buildMovingAverageContext returns unavailable with insufficient data', () => {
  const ctx = buildMovingAverageContext(trendCandles({ count: 50 }), 'RADAR_PRE_MOVEMENT');
  assert.equal(ctx.available, false);
  assert.equal(ctx.values.ema200, null);
  assert.ok(ctx.warnings.includes('EMA200_INSUFFICIENT_DATA'));
});

test('buildMovingAverageContext detects bullish EMA stack', () => {
  const ctx = buildMovingAverageContext(trendCandles(), 'RADAR_PRE_MOVEMENT');
  assert.equal(ctx.available, true);
  assert.equal(ctx.stack.bullishTrend, true);
  assert.equal(ctx.state.trendDirection, 'BULLISH');
});

test('buildMovingAverageContext detects bearish EMA stack', () => {
  const ctx = buildMovingAverageContext(trendDownCandles(), 'RADAR_PRE_MOVEMENT');
  assert.equal(ctx.available, true);
  assert.equal(ctx.stack.bearishTrend, true);
  assert.equal(ctx.state.trendDirection, 'BEARISH');
});

test('buildMovingAverageContext flags price far from EMA21', () => {
  const candles = trendCandles();
  const lastIndex = candles.length - 1;
  candles[lastIndex] = candle(lastIndex, candles[lastIndex].close * 1.12);
  const ctx = buildMovingAverageContext(candles, 'CONTINUATION');
  assert.equal(ctx.state.isExtended, true);
  assert.ok(ctx.warnings.includes('PRICE_EXTENDED_FROM_EMA21'));
});

test('buildMovingAverageContext detects pullback near EMA21 value zone', () => {
  const candles = trendCandles();
  let ctx = buildMovingAverageContext(candles, 'PULLBACK');
  const lastIndex = candles.length - 1;
  candles[lastIndex] = candle(lastIndex, ctx.values.ema21 * 1.002);
  ctx = buildMovingAverageContext(candles, 'PULLBACK');
  assert.equal(ctx.state.isPullbackToValue, true);
  assert.equal(ctx.state.valueZone, 'AT_VALUE');
});

test('buildMovingAverageContext reads macro above and below SMA200', () => {
  const above = buildMovingAverageContext(trendCandles(), 'MACRO_BIAS');
  const below = buildMovingAverageContext(trendDownCandles(), 'MACRO_BIAS');
  assert.equal(above.pricePosition.aboveSma200, true);
  assert.equal(below.pricePosition.belowSma200, true);
});

test('buildMultiTimeframeMAContext detects aligned context', () => {
  const candles = trendCandles();
  const ctx = buildMultiTimeframeMAContext({
    closed5m: candles,
    closed15m: candles,
    closed1h: candles,
    closed4h: candles,
    closed1d: candles,
    selectedTimeframe: '15m',
    executionTimeframe: '1h'
  });
  assert.equal(ctx.available, true);
  assert.equal(ctx.alignment.aligned, true);
  assert.equal(ctx.alignment.direction, 'BULLISH');
});

test('buildMultiTimeframeMAContext detects conflicting context', () => {
  const up = trendCandles();
  const down = trendDownCandles();
  const ctx = buildMultiTimeframeMAContext({
    closed5m: up,
    closed15m: up,
    closed1h: up,
    closed4h: down,
    closed1d: down,
    selectedTimeframe: '15m',
    executionTimeframe: '1h'
  });
  assert.equal(ctx.available, true);
  assert.ok(ctx.alignment.conflicts.length >= 1);
  assert.ok(ctx.warnings.includes('MULTI_TIMEFRAME_MA_CONFLICT'));
});

test('buildMultiTimeframeMAContext keeps HTF direction mixed when HTF is unavailable', () => {
  const candles = trendCandles();
  const ctx = buildMultiTimeframeMAContext({
    closed1h: candles,
    executionTimeframe: '1h'
  });
  assert.equal(ctx.available, true);
  assert.equal(ctx.alignment.htfDirection, 'MIXED');
});

test('agent does not become executable from EMA context alone', () => {
  const candles = trendCandles({ count: 240, start: 100, step: 0.05 });
  const mtf = buildMultiTimeframeMAContext({
    closed1h: candles,
    closed4h: candles,
    closed1d: candles,
    executionTimeframe: '1h'
  });
  const result = new MultiTimeframeBiasAgent().analyze({
    symbol: 'BTCUSDT',
    timeframe: '1h',
    candles,
    direction: 'LONG',
    marketContext: { multiTimeframeMAContext: mtf },
    higherTimeframes: { '1h': candles, '4h': candles, '1d': candles }
  });
  assert.notEqual(result.status, 'EXECUTABLE');
  assert.equal(result.executionCandidate, false);
  assert.equal(result.sendToAutoSignals, false);
});

test('moving average context uses only closed candles provided by the pipeline', () => {
  const closed = trendCandles();
  const openCandleThatPipelineMustExclude = { ...candle(999, 10000), isClosed: false };
  const ctx = buildMovingAverageContext(closed, 'RADAR_PRE_MOVEMENT');
  const ctxWithOpenIfCallerIncludedIt = buildMovingAverageContext([...closed, openCandleThatPipelineMustExclude], 'RADAR_PRE_MOVEMENT');

  assert.equal(ctx.candleCount, closed.length);
  assert.equal(ctx.values.ema21, ctxWithOpenIfCallerIncludedIt.values.ema21);
});
