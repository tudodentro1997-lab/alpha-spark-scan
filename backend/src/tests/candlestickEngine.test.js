import test from 'node:test';
import assert from 'node:assert';
import { detectCandlestickPatterns } from '../services/analysis/candlestickEngine.js';
import { analyzeMarketRegime } from '../services/analysis/marketRegimeEngine.js';

function makeTrend(count, start = 110, step = -0.8) {
  const candles = [];
  for (let i = 0; i < count; i += 1) {
    const close = start + step * i;
    const open = close - step * 0.35;
    candles.push({
      open,
      high: Math.max(open, close) + 0.35,
      low: Math.min(open, close) - 0.35,
      close,
      volume: 1000 + i * 8,
      time: i * 60000
    });
  }
  return candles;
}

test('detectCandlestickPatterns identifies bullish engulfing only in reversal context', () => {
  const candles = makeTrend(24, 112, -0.55);
  candles.push({ open: 99.9, high: 100.2, low: 98.9, close: 99.2, volume: 1200, time: 24 * 60000 });
  candles.push({ open: 99.0, high: 101.7, low: 98.8, close: 101.4, volume: 1800, time: 25 * 60000 });

  const patterns = detectCandlestickPatterns(candles, { timeframe: '1h' });
  const engulfing = patterns.find(pattern => pattern.name.includes('Bullish Engulfing'));

  assert.ok(engulfing);
  assert.strictEqual(engulfing.direction, 'LONG');
  assert.strictEqual(engulfing.confirmed, true);
  assert.ok(engulfing.confidence >= 6.5);
});

test('detectCandlestickPatterns marks hammer confirmed only after follow-through candle', () => {
  const candles = makeTrend(24, 112, -0.6);
  candles.push({ open: 96.2, high: 96.5, low: 94.8, close: 96.4, volume: 1600, time: 24 * 60000 });
  candles.push({ open: 96.45, high: 97.4, low: 96.35, close: 97.1, volume: 1750, time: 25 * 60000 });

  const patterns = detectCandlestickPatterns(candles, { timeframe: '1h' });
  const hammer = patterns.find(pattern => pattern.name.includes('Hammer'));

  assert.ok(hammer);
  assert.strictEqual(hammer.direction, 'LONG');
  assert.strictEqual(hammer.confirmed, true);
});

test('detectCandlestickPatterns identifies morning and evening star formations', () => {
  const morning = makeTrend(22, 112, -0.6);
  morning.push({ open: 99.8, high: 100.2, low: 96.4, close: 96.8, volume: 1300, time: 22 * 60000 });
  morning.push({ open: 96.6, high: 97.0, low: 96.1, close: 96.85, volume: 900, time: 23 * 60000 });
  morning.push({ open: 96.9, high: 99.6, low: 96.7, close: 99.2, volume: 1700, time: 24 * 60000 });

  const evening = makeTrend(22, 88, 0.6);
  evening.push({ open: 100.2, high: 103.8, low: 99.9, close: 103.2, volume: 1300, time: 22 * 60000 });
  evening.push({ open: 103.3, high: 103.9, low: 103.0, close: 103.35, volume: 900, time: 23 * 60000 });
  evening.push({ open: 103.2, high: 103.4, low: 100.4, close: 100.8, volume: 1700, time: 24 * 60000 });

  assert.ok(detectCandlestickPatterns(morning, { timeframe: '1h' }).some(pattern => pattern.name.includes('Morning Star')));
  assert.ok(detectCandlestickPatterns(evening, { timeframe: '1h' }).some(pattern => pattern.name.includes('Evening Star')));
});

test('detectCandlestickPatterns identifies falling three methods as bearish continuation', () => {
  const candles = makeTrend(20, 114, -0.45);
  candles.push({ open: 104.2, high: 104.5, low: 99.7, close: 100.1, volume: 1600, time: 20 * 60000 });
  candles.push({ open: 100.4, high: 101.3, low: 100.0, close: 101.0, volume: 850, time: 21 * 60000 });
  candles.push({ open: 101.0, high: 102.0, low: 100.4, close: 101.5, volume: 830, time: 22 * 60000 });
  candles.push({ open: 101.4, high: 102.2, low: 100.8, close: 101.9, volume: 820, time: 23 * 60000 });
  candles.push({ open: 101.6, high: 101.9, low: 98.8, close: 99.2, volume: 1700, time: 24 * 60000 });

  const patterns = detectCandlestickPatterns(candles, { timeframe: '1h' });
  const fallingThree = patterns.find(pattern => pattern.name === 'Falling Three Methods');

  assert.ok(fallingThree);
  assert.strictEqual(fallingThree.type, 'continuation');
  assert.strictEqual(fallingThree.direction, 'SHORT');
  assert.strictEqual(fallingThree.confirmed, true);
});

test('market regime treats candlestick reversal as context, not automatic execution', () => {
  const candles = makeTrend(40, 121, -0.45);
  candles.push({ open: 103.4, high: 103.8, low: 101.2, close: 103.6, volume: 1900, time: 40 * 60000 });
  candles.push({ open: 103.7, high: 104.6, low: 103.5, close: 104.4, volume: 2000, time: 41 * 60000 });
  const candlestickPatterns = detectCandlestickPatterns(candles, { timeframe: '1h' });

  const regime = analyzeMarketRegime({
    symbol: 'TESTUSDT',
    klines: candles,
    currentPrice: 104.4,
    rsi: 38,
    stage1: { trend: 'bearish', phase: 'reversal_warning', bos: false, choch: false },
    stage2: { sweeps: [] },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    stage4: { volumeSpike: false, oiConfirmation: 'OI_PRESENT' },
    stage5: { patterns: [], candlestickPatterns },
    stage6: { divergenceType: 'none' },
    multiTimeframeComposite: { direction: 'NEUTRAL', agreement: 'mixed', opposingPct: 0 }
  });

  const candleFilter = regime.modules.reversal.filters.find(filter => filter.name === 'candlestick_reversal');

  assert.strictEqual(candleFilter.passed, true);
  assert.notStrictEqual(regime.modules.reversal.status, 'VALID');
  assert.ok(regime.modules.reversal.invalidations.includes('STRONG_TREND_WITHOUT_CHOCH'));
});
