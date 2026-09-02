import test from 'node:test';
import assert from 'node:assert';
import { detectPatterns } from '../services/analysis/patternEngine.js';

function makePath(points, options = {}) {
  const {
    n = 90,
    wick = 0.25,
    body = 0.08,
    wave = 0.03,
    volume = 1000,
  } = options;

  const candles = [];
  for (let i = 0; i < n; i++) {
    let prev = points[0];
    let next = points[points.length - 1];

    for (let k = 1; k < points.length; k++) {
      if (points[k].i >= i) {
        next = points[k];
        prev = points[k - 1];
        break;
      }
    }

    const t = next.i === prev.i ? 0 : (i - prev.i) / (next.i - prev.i);
    const close = prev.p + (next.p - prev.p) * t;
    candles.push({
      open: close - body / 2,
      high: close + wick,
      low: close - wick,
      close: close + Math.sin(i * 0.7) * wave,
      volume,
      time: i * 60000,
    });
  }

  for (const point of points) {
    candles[point.i] = {
      open: point.p - body,
      high: point.high ?? point.p + wick,
      low: point.low ?? point.p - wick,
      close: point.p,
      volume: volume * 1.2,
      time: point.i * 60000,
    };
  }

  return candles;
}

function makeCandlesFromCloses(closes, options = {}) {
  const {
    wick = 0.35,
    volume = 1000,
    volumeFn = null,
  } = options;

  return closes.map((close, i) => {
    const open = i ? closes[i - 1] : close;
    return {
      open,
      high: Math.max(open, close) + wick,
      low: Math.min(open, close) - wick,
      close,
      volume: volumeFn ? volumeFn(i) : volume,
      time: i * 60000,
    };
  });
}

test('detectPatterns prioritizes OCO over overlapping double-bottom neckline valleys', () => {
  const candles = makePath([
    { i: 0, p: 100 },
    { i: 14, p: 106, high: 106.4, low: 105.4 },
    { i: 22, p: 101, high: 101.4, low: 100.6 },
    { i: 34, p: 112, high: 112.4, low: 111.4 },
    { i: 46, p: 101.2, high: 101.7, low: 100.8 },
    { i: 58, p: 106.2, high: 106.55, low: 105.5 },
    { i: 72, p: 99.2, high: 99.6, low: 98.9 },
    { i: 89, p: 98.8 },
  ]);

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  assert.strictEqual(patterns[0]?.name, 'Head & Shoulders (OCO)');
  assert.strictEqual(patterns[0]?.confirmed, true);
  assert.ok(!patterns.some(pattern => pattern.name === 'Double Bottom'));
  assert.ok(!patterns.some(pattern => pattern.name === 'Double Top'));
});

test('detectPatterns marks OCO in formation as visual-only, not tradable', () => {
  const candles = makePath([
    { i: 0, p: 100 },
    { i: 14, p: 106, high: 106.4, low: 105.4 },
    { i: 22, p: 101, high: 101.4, low: 100.6 },
    { i: 34, p: 112, high: 112.4, low: 111.4 },
    { i: 46, p: 101.2, high: 101.7, low: 100.8 },
    { i: 58, p: 106.2, high: 106.55, low: 105.5 },
    { i: 72, p: 102.1, high: 102.4, low: 101.7 },
    { i: 89, p: 102.4 },
  ]);

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  const oco = patterns.find(pattern => pattern.name === 'Head & Shoulders (OCO)');
  assert.ok(oco);
  assert.strictEqual(oco.confirmed, false);
  assert.strictEqual(oco.tradable, false);
  assert.strictEqual(oco.visualOnly, true);
  assert.strictEqual(oco.lifecycle.state, 'FORMING');
  assert.strictEqual(oco.lifecycle.requiresBreak, true);
});

test('detectPatterns keeps broken OCO visual-only until retest or direct acceptance', () => {
  const candles = makePath([
    { i: 0, p: 100 },
    { i: 14, p: 106, high: 106.4, low: 105.4 },
    { i: 22, p: 101, high: 101.4, low: 100.6 },
    { i: 34, p: 112, high: 112.4, low: 111.4 },
    { i: 46, p: 101.2, high: 101.7, low: 100.8 },
    { i: 58, p: 106.2, high: 106.55, low: 105.5 },
    { i: 72, p: 99.2, high: 99.6, low: 98.9 },
    { i: 89, p: 98.8 },
  ]);

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  const oco = patterns.find(pattern => pattern.name === 'Head & Shoulders (OCO)');
  assert.ok(oco);
  assert.strictEqual(oco.confirmed, true);
  assert.strictEqual(oco.tradable, false);
  assert.strictEqual(oco.visualOnly, true);
  assert.strictEqual(oco.lifecycle.state, 'BREAK_CONFIRMED');
  assert.strictEqual(oco.lifecycle.requiresRetestOrAcceptance, true);
});

test('detectPatterns promotes OCO to tradable only with retest or direct acceptance', () => {
  const candles = makePath([
    { i: 0, p: 100 },
    { i: 14, p: 106, high: 106.4, low: 105.4 },
    { i: 22, p: 101, high: 101.4, low: 100.6 },
    { i: 34, p: 112, high: 112.4, low: 111.4 },
    { i: 46, p: 101.2, high: 101.7, low: 100.8 },
    { i: 58, p: 106.2, high: 106.55, low: 105.5 },
    { i: 72, p: 99.2, high: 99.6, low: 98.9 },
    { i: 89, p: 98.8 },
  ]);
  candles[candles.length - 1] = {
    open: 101.25,
    high: 101.55,
    low: 98.25,
    close: 98.55,
    volume: 1900,
    time: 89 * 60000,
  };

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  const oco = patterns.find(pattern => pattern.name === 'Head & Shoulders (OCO)');
  assert.ok(oco);
  assert.strictEqual(oco.confirmed, true);
  assert.strictEqual(oco.tradable, true);
  assert.strictEqual(oco.visualOnly, false);
  assert.ok(['RETEST_CONFIRMED', 'DIRECT_ACCEPTANCE'].includes(oco.lifecycle.state));
  assert.ok(oco.lifecycle.retestConfirmed || oco.lifecycle.directAcceptance);
});

test('detectPatterns prioritizes OCOI over overlapping double-top neckline peaks', () => {
  const candles = makePath([
    { i: 0, p: 110 },
    { i: 14, p: 104, high: 104.7, low: 103.6 },
    { i: 22, p: 109, high: 109.4, low: 108.6 },
    { i: 34, p: 98, high: 98.6, low: 97.6 },
    { i: 46, p: 108.8, high: 109.2, low: 108.4 },
    { i: 58, p: 104.1, high: 104.8, low: 103.55 },
    { i: 72, p: 111.3, high: 111.6, low: 111.0 },
    { i: 89, p: 111.7 },
  ]);

  const patterns = detectPatterns(candles, { trend: 'bearish' }, '1h');
  assert.strictEqual(patterns[0]?.name, 'Inverse Head & Shoulders (OCOI)');
  assert.strictEqual(patterns[0]?.confirmed, true);
  assert.ok(!patterns.some(pattern => pattern.name === 'Double Top'));
  assert.ok(!patterns.some(pattern => pattern.name === 'Double Bottom'));
});

test('detectPatterns still accepts a real confirmed double top', () => {
  const candles = makePath([
    { i: 0, p: 100 },
    { i: 18, p: 108, high: 108.25, low: 107.4 },
    { i: 34, p: 100, high: 100.5, low: 99.7 },
    { i: 52, p: 108.15, high: 108.35, low: 107.6 },
    { i: 70, p: 98.8, high: 99.2, low: 98.4 },
    { i: 89, p: 98.4 },
  ]);

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  assert.strictEqual(patterns[0]?.name, 'Double Top');
  assert.strictEqual(patterns[0]?.confirmed, true);
  assert.ok(patterns[0]?.details?.necklineDepthAtr >= 0.8);
});

test('detectPatterns ignores shallow equal-high ranges as double top', () => {
  const candles = makePath([
    { i: 0, p: 100.7 },
    { i: 18, p: 100.86, high: 100.92, low: 100.82 },
    { i: 34, p: 100.72, high: 100.76, low: 100.68 },
    { i: 52, p: 100.87, high: 100.94, low: 100.83 },
    { i: 70, p: 100.72, high: 100.76, low: 100.68 },
    { i: 89, p: 100.7 },
  ], { wick: 0.04, body: 0.02, wave: 0.005 });

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  assert.ok(!patterns.some(pattern => pattern.name === 'Double Top'));
});

test('detectPatterns rejects OCO when shoulders are too close to the head', () => {
  const candles = makePath([
    { i: 0, p: 100 },
    { i: 20, p: 106, high: 106.4, low: 105.4 },
    { i: 24, p: 101, high: 101.4, low: 100.6 },
    { i: 28, p: 112, high: 112.4, low: 111.4 },
    { i: 32, p: 101.2, high: 101.7, low: 100.8 },
    { i: 36, p: 106.2, high: 106.55, low: 105.5 },
    { i: 60, p: 99.2, high: 99.6, low: 98.9 },
    { i: 89, p: 98.8 },
  ]);

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  assert.ok(!patterns.some(pattern => pattern.name === 'Head & Shoulders (OCO)'));
});

test('detectPatterns rejects double top when pivots are too far apart', () => {
  const candles = makePath([
    { i: 0, p: 100 },
    { i: 12, p: 108, high: 108.25, low: 107.4 },
    { i: 38, p: 100, high: 100.5, low: 99.7 },
    { i: 75, p: 108.1, high: 108.3, low: 107.6 },
    { i: 90, p: 98.8, high: 99.2, low: 98.4 },
    { i: 99, p: 98.4 },
  ], { n: 100 });

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  assert.ok(!patterns.some(pattern => pattern.name === 'Double Top'));
});

test('detectPatterns rejects double top when prices are not close enough', () => {
  const candles = makePath([
    { i: 0, p: 100 },
    { i: 18, p: 108, high: 108.25, low: 107.4 },
    { i: 34, p: 100, high: 100.5, low: 99.7 },
    { i: 52, p: 110.2, high: 110.35, low: 109.6 },
    { i: 70, p: 98.8, high: 99.2, low: 98.4 },
    { i: 89, p: 98.4 },
  ]);

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  assert.ok(!patterns.some(pattern => pattern.name === 'Double Top'));
});

test('detectPatterns rejects double bottom when pivots are too far apart', () => {
  const candles = makePath([
    { i: 0, p: 110 },
    { i: 12, p: 100, high: 100.4, low: 99.7 },
    { i: 38, p: 108, high: 108.4, low: 107.6 },
    { i: 75, p: 100.1, high: 100.5, low: 99.8 },
    { i: 90, p: 111.5, high: 111.8, low: 111.0 },
    { i: 99, p: 112 },
  ], { n: 100 });

  const patterns = detectPatterns(candles, { trend: 'bearish' }, '1h');
  assert.ok(!patterns.some(pattern => pattern.name === 'Double Bottom'));
});

test('detectPatterns detects rectangle breakout from horizontal support and resistance', () => {
  const candles = [];
  for (let i = 0; i < 59; i++) {
    const close = 100 + Math.sin(i / 2) * 1.0;
    candles.push({
      open: close - 0.05,
      high: i % 6 < 3 ? 105 : 104.8,
      low: i % 6 >= 3 ? 95 : 95.2,
      close,
      volume: 1000,
      time: i * 60000,
    });
  }
  candles.push({ open: 104.8, high: 107, low: 104.5, close: 106.4, volume: 1700, time: 59 * 60000 });

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  assert.strictEqual(patterns[0]?.name, 'Rectangle Breakout Up');
  assert.strictEqual(patterns[0]?.confirmed, true);
});

test('detectPatterns detects cup and handle only after handle breakout', () => {
  const closes = [];
  for (let i = 0; i < 50; i++) {
    const x = (i - 25) / 25;
    closes.push(96 + x * x * 14);
  }
  for (let i = 0; i < 10; i++) closes.push(109.4 - i * 0.38);
  closes.push(111.8);

  const candles = makeCandlesFromCloses(closes, { volumeFn: i => i > 58 ? 1800 : 1000 });
  const patterns = detectPatterns(candles, { trend: 'bearish' }, '1h');
  assert.strictEqual(patterns[0]?.name, 'Cup and Handle (Xicara e Alca)');
  assert.strictEqual(patterns[0]?.confirmed, true);
});

test('detectPatterns detects rounded bottom without misclassifying it as cup and handle', () => {
  const closes = [];
  for (let i = 0; i < 72; i++) {
    const x = (i - 36) / 36;
    closes.push(96 + x * x * 14);
  }
  closes[71] = 111;

  const patterns = detectPatterns(makeCandlesFromCloses(closes), { trend: 'bearish' }, '1h');
  assert.strictEqual(patterns[0]?.name, 'Rounded Bottom');
  assert.strictEqual(patterns[0]?.confirmed, true);
  assert.ok(!patterns.some(pattern => pattern.name === 'Cup and Handle (Xicara e Alca)'));
});

test('detectPatterns identifies a rounded top as bearish reversal hypothesis before confirmation', () => {
  const closes = [];
  for (let i = 0; i < 72; i++) {
    const x = (i - 36) / 36;
    closes.push(114 - x * x * 14);
  }
  closes[71] = 106.2;

  const patterns = detectPatterns(makeCandlesFromCloses(closes), { trend: 'bullish' }, '1h');
  const roundedTop = patterns.find(pattern => pattern.name === 'Rounded Top (Topo Arredondado)');

  assert.ok(roundedTop);
  assert.strictEqual(roundedTop.direction, 'SHORT');
  assert.strictEqual(roundedTop.confirmed, false);
  assert.strictEqual(roundedTop.tradable, false);
  assert.strictEqual(roundedTop.lifecycle.state, 'FORMING');
});

test('detectPatterns confirms rounded top only after losing its base', () => {
  const closes = [];
  for (let i = 0; i < 72; i++) {
    const x = (i - 36) / 36;
    closes.push(114 - x * x * 14);
  }
  closes[71] = 98.7;

  const patterns = detectPatterns(makeCandlesFromCloses(closes, { volumeFn: i => i === 71 ? 1800 : 1000 }), { trend: 'bullish' }, '1h');
  const roundedTop = patterns.find(pattern => pattern.name === 'Rounded Top (Topo Arredondado)');

  assert.ok(roundedTop);
  assert.strictEqual(roundedTop.direction, 'SHORT');
  assert.strictEqual(roundedTop.confirmed, true);
  assert.ok(['BREAK_CONFIRMED', 'RETEST_CONFIRMED', 'DIRECT_ACCEPTANCE'].includes(roundedTop.lifecycle.state));
});

test('detectPatterns detects confirmed diamond top breakdown', () => {
  const candles = [];
  const n = 70;
  for (let i = 0; i < n; i++) {
    const phase = i - (n - 56);
    let high = 104;
    let low = 100;
    let close = 102;
    if (phase < 0) {
      high = 103; low = 101; close = 102;
    } else if (phase < 14) {
      high = 104; low = 100; close = 102 + Math.sin(i);
    } else if (phase < 28) {
      high = 113; low = 94; close = 103 + Math.sin(i) * 5;
    } else if (phase < 42) {
      high = 111; low = 96; close = 103 + Math.sin(i) * 3;
    } else if (phase < 55) {
      high = 105; low = 100; close = 102 + Math.sin(i);
    } else {
      high = 100.4; low = 97.5; close = 98.4;
    }
    candles.push({ open: close - 0.1, high, low, close, volume: 1000, time: i * 60000 });
  }

  const patterns = detectPatterns(candles, { trend: 'bullish' }, '1h');
  assert.strictEqual(patterns[0]?.name, 'Diamond Top');
  assert.strictEqual(patterns[0]?.confirmed, true);
});
