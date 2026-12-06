import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInputDataQuality } from '../services/analysis/marketDataContract.js';

const end = Date.UTC(2026, 9, 15, 18);
const candles = Array.from({ length: 55 }, (_, i) => ({
  openTime: end - (55 - i) * 300000, closeTime: end - (54 - i) * 300000,
  open: 100, high: 102, low: 99, close: 101, volume: 5, isClosed: true
}));
const identity = { exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT:USDT', timeframe: '5m' };
function evaluate(metadata, requiredTimeframes = ['5m']) {
  return buildInputDataQuality({ closedByTimeframe: { '5m': candles }, rawByTimeframe: { '5m': candles },
    requiredTimeframes, decisionTime: end, exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT',
    collection: metadata === undefined ? {} : { '5m': metadata } });
}

test('unknown provenance is explicitly unverified and cannot authorize execution', () => {
  const result = evaluate();
  assert.equal(result.executionAllowed, false);
  assert.equal(result.timeframes['5m'].identityStatus, 'UNKNOWN');
  assert.ok(result.hardBlockers.includes('DATA_IDENTITY_UNKNOWN_5m'));
  assert.equal(result.timeframes['5m'].count, 55);
});

test('mismatching timeframe is distinguished from missing identity', () => {
  const result = evaluate({ ...identity, timeframe: '1h' });
  assert.equal(result.executionAllowed, false);
  assert.equal(result.timeframes['5m'].identityStatus, 'MISMATCH');
  assert.ok(result.hardBlockers.includes('DATA_TIMEFRAME_MISMATCH_5m'));
});

test('matching labels without collector evidence remain declared', () => {
  const result = evaluate(identity);
  assert.equal(result.timeframes['5m'].identityStatus, 'DECLARED');
  assert.equal(result.executionAllowed, false);
});

test('mismatch has priority over missing provenance', () => {
  const result = evaluate({ symbol: 'ETH/USDT' });
  assert.equal(result.timeframes['5m'].identityStatus, 'MISMATCH');
  assert.ok(result.hardBlockers.includes('DATA_IDENTITY_5m'));
});

test('unknown optional data cannot be certified as verified', () => {
  const result = evaluate(undefined, []);
  assert.equal(result.timeframes['5m'].identityStatus, 'UNKNOWN');
  assert.ok(result.warnings.includes('DATA_IDENTITY_UNKNOWN_5m'));
});

test('a conflicting secondary provenance record cannot be ignored', () => {
  const raw = [...candles];
  Object.defineProperty(raw, 'collection', { value: identity });
  const result = buildInputDataQuality({ closedByTimeframe: { '5m': candles }, rawByTimeframe: { '5m': raw },
    requiredTimeframes: ['5m'], decisionTime: end, exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT',
    collection: { '5m': { ...identity, timeframe: '1h' } } });
  assert.equal(result.timeframes['5m'].identityStatus, 'MISMATCH');
  assert.equal(result.executionAllowed, false);
});

test('a delayed secondary provenance record blocks execution', () => {
  const raw = [...candles];
  Object.defineProperty(raw, 'collection', { value: identity });
  const result = buildInputDataQuality({ closedByTimeframe: { '5m': candles }, rawByTimeframe: { '5m': raw },
    requiredTimeframes: ['5m'], decisionTime: end, exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT',
    collection: { '5m': { ...identity, receivedAt: end + 1 } } });
  assert.ok(result.hardBlockers.includes('DATA_RECEIVED_AFTER_DECISION_5m'));
});

test('partial records cannot be combined into an invented complete identity', () => {
  const raw = [...candles];
  Object.defineProperty(raw, 'collection', { value: { exchange: 'binance', marketType: 'futures' } });
  const result = buildInputDataQuality({ closedByTimeframe: { '5m': candles }, rawByTimeframe: { '5m': raw },
    requiredTimeframes: ['5m'], decisionTime: end, exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT',
    collection: { '5m': { symbol: 'BTC/USDT', timeframe: '5m' } } });
  assert.equal(result.timeframes['5m'].identityStatus, 'UNKNOWN');
  assert.equal(result.executionAllowed, false);
});

test('wrong exchange, market and symbol are not accepted as verified', () => {
  for (const change of [{ exchange: 'bybit' }, { marketType: 'spot' }, { symbol: 'ETH/USDT' }]) {
    const result = evaluate({ ...identity, ...change });
    assert.equal(result.timeframes['5m'].identityStatus, 'MISMATCH');
    assert.equal(result.executionAllowed, false);
  }
});

test('empty identity fields remain unknown', () => {
  for (const field of ['exchange', 'marketType', 'symbol', 'timeframe']) {
    const result = evaluate({ ...identity, [field]: ' ' });
    assert.equal(result.timeframes['5m'].identityStatus, 'UNKNOWN');
    assert.equal(result.executionAllowed, false);
  }
});

test('conflicting optional data is reported as degraded instead of certified', () => {
  const result = evaluate({ ...identity, timeframe: '1h' }, []);
  assert.equal(result.status, 'DEGRADED');
  assert.equal(result.timeframes['5m'].identityStatus, 'MISMATCH');
  assert.ok(result.warnings.includes('DATA_TIMEFRAME_MISMATCH_5m'));
});
