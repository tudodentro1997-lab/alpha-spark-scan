import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMovementLifecycle } from '../services/analysis/movementLifecycleEngine.js';
import { classifyEntryTiming } from '../services/analysis/entryTimingEngine.js';

function candle({ index, open, close, volume = 1000, wick = 0.001 }) {
  const high = Math.max(open, close) * (1 + wick);
  const low = Math.min(open, close) * (1 - wick);
  return {
    time: 1_700_000_000_000 + index * 60_000,
    open,
    high,
    low,
    close,
    volume
  };
}

function buildCompressionCandles(length = 90, start = 100) {
  const candles = [];
  let price = start;
  for (let i = 0; i < length; i += 1) {
    const amp = Math.max(0.012, 0.08 - i * 0.00075);
    const drift = i * 0.0009;
    const open = price;
    const close = start + drift + Math.sin(i / 2) * amp;
    price = close;
    candles.push(candle({ index: i, open, close, volume: 1000 - i * 3, wick: 0.00045 }));
  }
  return candles;
}

function buildIgnitionCandles(length = 90, start = 100) {
  const candles = buildCompressionCandles(length - 6, start);
  let price = candles.at(-1).close;
  for (let i = candles.length; i < length; i += 1) {
    const open = price;
    const close = open * (1 + 0.003 + (i % 2) * 0.0012);
    price = close;
    candles.push(candle({ index: i, open, close, volume: 2600 + i * 25, wick: 0.0008 }));
  }
  return candles;
}

function buildExtendedTrendCandles(length = 100, start = 100) {
  const candles = [];
  let price = start;
  for (let i = 0; i < length; i += 1) {
    const open = price;
    const step = i < length - 8 ? 0.004 : 0.007;
    const close = open * (1 + step);
    price = close;
    candles.push(candle({ index: i, open, close, volume: 1400 + i * 12, wick: 0.001 }));
  }
  return candles;
}

test('movement lifecycle keeps clean compression in radar instead of execution', () => {
  const klines = buildCompressionCandles();
  const lifecycle = analyzeMovementLifecycle({
    klines5m: klines,
    klines15m: klines,
    klines1h: klines,
    currentPrice: klines.at(-1).close,
    stage1: { trend: 'bullish' }
  });

  assert.equal(lifecycle.available, true);
  assert.equal(lifecycle.phase, 'COMPRESSION');
  assert.equal(lifecycle.shouldWatch, true);
  assert.equal(lifecycle.allowsScout, false);
  assert.equal(lifecycle.blocksChase, false);
});

test('movement lifecycle permits small scout when compression turns into ignition', () => {
  const klines = buildIgnitionCandles();
  const lifecycle = analyzeMovementLifecycle({
    klines5m: klines,
    klines15m: klines,
    klines1h: klines,
    currentPrice: klines.at(-1).close,
    stage1: { trend: 'bullish', bos: true },
    earlyMove: { available: true, direction: 'LONG', score: 78, scoutBias: true }
  });

  assert.equal(lifecycle.available, true);
  assert.match(lifecycle.phase, /IGNITION|EARLY_EXPANSION|CONTINUATION_ENTRY/);
  assert.equal(lifecycle.direction, 'LONG');
  assert.equal(lifecycle.shouldWatch, true);
  assert.equal(lifecycle.allowsScout, true);
  assert.equal(lifecycle.blocksChase, false);
});

test('movement lifecycle blocks chasing a move that is already stretched', () => {
  const klines = buildExtendedTrendCandles();
  const lifecycle = analyzeMovementLifecycle({
    klines5m: klines,
    klines15m: klines,
    klines1h: klines,
    currentPrice: klines.at(-1).close,
    stage1: { trend: 'bullish', bos: true },
    earlyMove: { available: true, direction: 'LONG', score: 78, scoutBias: false }
  });

  assert.equal(lifecycle.available, true);
  assert.equal(lifecycle.direction, 'LONG');
  assert.equal(lifecycle.blocksChase, true);

  const entryTiming = classifyEntryTiming({
    signal: 'LONG',
    stages: {
      stage1: { trend: 'bullish', bos: true },
      stage2: {},
      movementLifecycle: lifecycle
    },
    currentPrice: klines.at(-1).close,
    plannedEntry: klines.at(-12).close,
    stopLoss: klines.at(-20).low,
    atr: klines.at(-1).close * 0.004,
    directionalDecision: { setupType: 'CONTINUATION', signal: 'LONG' },
    tradeContext: { tradeType: 'LONG_CONTINUATION' },
    marketRegime: { dominantRegime: 'TREND', modules: {} }
  });

  assert.equal(entryTiming.blocked, true);
  assert.equal(entryTiming.action, 'WAIT_PULLBACK');
});
