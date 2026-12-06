import test from 'node:test';
import assert from 'node:assert/strict';
import { registerCollectorCandles } from '../analysis/candleProvenance.js';
import { captureExperimentalAtr, isExperimentalAtr } from './radarExperimentalAtr.js';

const interval = 900000, at = Date.UTC(2026, 0, 1, 12);
const id = { symbol: 'BTC/USDT', exchange: 'binance', market: 'spot' };
function collected() {
  const rows = Array.from({ length: 20 }, (_, i) => ({ openTime: at - (20 - i) * interval, closeTime: at - (19 - i) * interval,
    open: 100 + i, high: 102 + i, low: 99 + i, close: 101 + i, volume: 10, isClosed: true }));
  return registerCollectorCandles(rows, { symbol: id.symbol, exchange: id.exchange, marketType: id.market,
    timeframe: '15m', requestedAt: at, receivedAt: at });
}
test('complementary ATR uses verified closed source before detection', () => {
  const evidence = captureExperimentalAtr({ candles: collected(), ...id, asOf: at });
  assert.ok(isExperimentalAtr(evidence)); assert.ok(evidence.value > 0); assert.equal(evidence.timeframe, '15m');
  assert.equal(evidence.lastClosedAt, at);
});
test('missing provenance, wrong market, changed or future source are rejected', () => {
  assert.equal(captureExperimentalAtr({ candles: [], ...id, asOf: at }), null);
  assert.equal(captureExperimentalAtr({ candles: collected(), ...id, market: 'futures', asOf: at }), null);
  const altered = collected(); altered[0].close += 1;
  assert.equal(captureExperimentalAtr({ candles: altered, ...id, asOf: at }), null);
  assert.equal(captureExperimentalAtr({ candles: collected(), ...id, asOf: at - 1 }), null);
  const hostile = new Proxy([], { get() { throw new Error('bad source'); } });
  assert.equal(captureExperimentalAtr({ candles: hostile, ...id, asOf: at }), null);
});
