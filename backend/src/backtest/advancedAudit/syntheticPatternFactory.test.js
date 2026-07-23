import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CONTROLLED_CANDLESTICKS,
  CONTROLLED_CHART_PATTERNS,
  aliasMatches,
  generateControlledCandlestick,
  generateControlledChartPattern
} from './syntheticPatternFactory.js';

test('all required chart patterns produce deterministic multi-timeframe input', () => {
  for (const pattern of CONTROLLED_CHART_PATTERNS) {
    const first = generateControlledChartPattern({ pattern, targetTimeframe: '15m', seed: 11 });
    const second = generateControlledChartPattern({ pattern, targetTimeframe: '15m', seed: 11 });
    assert.equal(first.pattern, pattern);
    assert.deepEqual(first.input.klines15m.slice(-3), second.input.klines15m.slice(-3));
    assert.ok(first.input.klines5m.length > first.input.klines15m.length);
    assert.equal(first.input.derivatives.available, false);
  }
});

test('all required candlesticks are placed at the end of controlled scenarios', () => {
  for (const candlestick of CONTROLLED_CANDLESTICKS) {
    const scenario = generateControlledCandlestick({ candlestick, targetTimeframe: '1h', seed: 19 });
    assert.equal(scenario.candlestick, candlestick);
    assert.ok(scenario.input.klines1h.length >= 100);
    assert.ok(scenario.groundTruth.aliases.length > 0);
  }
});

test('alias matching tolerates punctuation and localized names', () => {
  assert.equal(aliasMatches('Head & Shoulders (OCO)', ['HEAD AND SHOULDERS', 'OCO']), true);
  assert.equal(aliasMatches('Cunha Descendente', ['FALLING WEDGE', 'CUNHA DESCENDENTE']), true);
  assert.equal(aliasMatches('Morning Star', ['EVENING STAR']), false);
});

test('fake breakouts are ground-truth non-tradable traps', () => {
  const up = generateControlledChartPattern({ pattern: 'FAKE_BREAKOUT_UP', targetTimeframe: '15m' });
  const down = generateControlledChartPattern({ pattern: 'FAKE_BREAKOUT_DOWN', targetTimeframe: '15m' });
  assert.equal(up.groundTruth.fakeout, true);
  assert.equal(up.groundTruth.tradableExpected, false);
  assert.equal(down.groundTruth.fakeout, true);
});
