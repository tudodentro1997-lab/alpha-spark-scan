import assert from 'node:assert/strict';
import test from 'node:test';
import { compareEngineRegimeToTruth, labelHistoricalRegime } from './historicalRegimeLabeler.js';

function series({ start = 100, drift = 0, volatility = 0, count = 96, volume = 100, shock = null } = {}) {
  const rows = [];
  let close = start;
  for (let index = 0; index < count; index += 1) {
    const open = close;
    let change = drift + Math.sin(index * 1.7) * volatility;
    if (shock && index === Math.floor(count / 3)) change += shock;
    close = Math.max(1, open * (1 + change));
    rows.push({
      time: index * 300000,
      open,
      high: Math.max(open, close) * 1.001,
      low: Math.min(open, close) * 0.999,
      close,
      volume
    });
  }
  return rows;
}

test('labels strong trend continuation independently from engine output', () => {
  const past = series({ drift: 0.0005, volatility: 0.0001 });
  const future = series({ start: past.at(-1).close, drift: 0.0007, volatility: 0.00015, volume: 160 });
  const truth = labelHistoricalRegime({ pastCandles: past, futureCandles: future });
  assert.equal(truth.available, true);
  assert.ok(truth.labels.includes('STRONG_UPTREND') || truth.labels.includes('TREND_CONTINUATION'));
  assert.equal(compareEngineRegimeToTruth('bullish trend', truth).correct, true);
});

test('labels bull trap when price breaks above and closes back below', () => {
  const past = series({ drift: 0, volatility: 0.0002 });
  const boundary = Math.max(...past.map(row => row.high));
  const future = series({ start: past.at(-1).close, drift: -0.0005, volatility: 0.0002, shock: 0.02, volume: 180 });
  future[32].high = Math.max(future[32].high, boundary * 1.02);
  future[future.length - 1].close = boundary * 0.99;
  const truth = labelHistoricalRegime({ pastCandles: past, futureCandles: future });
  assert.ok(truth.labels.includes('BULL_TRAP'));
  assert.equal(compareEngineRegimeToTruth('BREAKOUT', truth).correct, false);
});

test('insufficient data fails closed', () => {
  const truth = labelHistoricalRegime({ pastCandles: [], futureCandles: [] });
  assert.equal(truth.available, false);
  assert.equal(truth.primary, 'INSUFFICIENT_DATA');
});
