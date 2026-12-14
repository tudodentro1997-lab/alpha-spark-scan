import assert from 'node:assert/strict';
import test from 'node:test';
import { calcADX, calcRSI, calcStochasticRSI, INDICATOR_VERSIONS } from './indicators.js';

function referenceAdx(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length < period * 2 + 1) return null;
  const tr = [];
  const plus = [];
  const minus = [];
  for (let i = 1; i < candles.length; i += 1) {
    const current = candles[i];
    const previous = candles[i - 1];
    tr.push(Math.max(current.high - current.low, Math.abs(current.high - previous.close), Math.abs(current.low - previous.close)));
    const up = current.high - previous.high;
    const down = previous.low - current.low;
    plus.push(up > down && up > 0 ? up : 0);
    minus.push(down > up && down > 0 ? down : 0);
  }
  let smoothTr = tr.slice(0, period).reduce((sum, value) => sum + value, 0);
  let smoothPlus = plus.slice(0, period).reduce((sum, value) => sum + value, 0);
  let smoothMinus = minus.slice(0, period).reduce((sum, value) => sum + value, 0);
  const dx = [];
  const addDx = () => {
    const plusDi = smoothTr > 0 ? smoothPlus / smoothTr * 100 : 0;
    const minusDi = smoothTr > 0 ? smoothMinus / smoothTr * 100 : 0;
    dx.push(plusDi + minusDi > 0 ? Math.abs(plusDi - minusDi) / (plusDi + minusDi) * 100 : 0);
  };
  addDx();
  for (let i = period; i < tr.length; i += 1) {
    smoothTr = smoothTr - smoothTr / period + tr[i];
    smoothPlus = smoothPlus - smoothPlus / period + plus[i];
    smoothMinus = smoothMinus - smoothMinus / period + minus[i];
    addDx();
  }
  if (dx.length < period) return null;
  let adx = dx.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  const values = [adx];
  for (let i = period; i < dx.length; i += 1) {
    adx = (adx * (period - 1) + dx[i]) / period;
    values.push(adx);
  }
  return { value: values.at(-1), prevValue: values.at(-2) ?? values.at(-1) };
}

function series(kind, count = 80) {
  const candles = [];
  let close = 100;
  for (let i = 0; i < count; i += 1) {
    const delta = kind === 'up' ? 1 + (i % 4) * 0.1
      : kind === 'down' ? -1 - (i % 3) * 0.1
        : kind === 'flat' ? 0
          : kind === 'sideways' ? Math.sin(i * 1.7) * 0.35
            : i % 11 === 0 ? 4 : (i % 2 ? -0.7 : 0.9);
    const open = close;
    close = Math.max(1, close + delta);
    const gap = kind === 'gaps' && i % 11 === 0 ? 2 : 0;
    candles.push({
      open: open + gap,
      high: Math.max(open + gap, close) + (kind === 'flat' ? 0 : 0.6),
      low: Math.min(open + gap, close) - (kind === 'flat' ? 0 : 0.5),
      close,
      volume: 100 + i
    });
  }
  return candles;
}

for (const kind of ['up', 'down', 'sideways', 'flat', 'gaps']) {
  test(`ADX Wilder matches independent reference for ${kind}`, () => {
    const actual = calcADX(series(kind));
    const expected = referenceAdx(series(kind));
    assert.ok(actual);
    assert.ok(expected);
    assert.ok(Math.abs(actual.value - expected.value) < 1e-10);
    assert.ok(Math.abs(actual.prevValue - expected.prevValue) < 1e-10);
  });
}

test('ADX returns null for an insufficient sample and identifies its version', () => {
  assert.equal(calcADX(series('up', 28)), null);
  assert.equal(INDICATOR_VERSIONS.adx, 'WILDER_V2');
});

test('flat prices are neutral in RSI and stochastic RSI', () => {
  const closes = Array.from({ length: 80 }, () => 100);
  assert.equal(calcRSI(closes), 50);
  assert.equal(calcStochasticRSI(closes).k, 50);
  assert.equal(calcStochasticRSI(closes).d, 50);
  assert.equal(INDICATOR_VERSIONS.rsi, 'WILDER_FLAT_NEUTRAL_V2');
  assert.equal(INDICATOR_VERSIONS.stochasticRsi, 'FLAT_NEUTRAL_V2');
});

