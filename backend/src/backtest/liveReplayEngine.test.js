import assert from 'node:assert/strict';
import test from 'node:test';
import { invokeReplayAnalysis } from './replayClock.js';
import { buildReplayDerivatives } from './replayDerivatives.js';

test('passes the declared 1h target timeframe to the analysis engine', async () => {
  const calls = [];
  const analyzeFn = (...args) => {
    calls.push(args);
    return { signal: 'NEUTRAL' };
  };
  await invokeReplayAnalysis({
    analyzeFn,
    symbol: 'BTC/USDT',
    input: { klines1h: [] },
    marketType: 'spot',
    analysisTargetTimeframe: '1h'
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][4], '1h');
});

test('derivatives are disabled by default and cannot masquerade as neutral real data', () => {
  const derivatives = buildReplayDerivatives();
  assert.equal(derivatives.available, false);
  assert.equal(derivatives.source, 'DISABLED_FOR_REPLAY');
  assert.equal(derivatives.fundingRate, null);
  assert.equal(derivatives.openInterest, null);
  assert.equal(derivatives.orderFlow.available, false);
});

test('synthetic derivatives require and disclose an explicit ablation', () => {
  assert.throws(
    () => buildReplayDerivatives({ mode: 'synthetic-ablation', closed5m: [] }),
    /REQUIRE_EXPLICIT_ABLATION/
  );
  const derivatives = buildReplayDerivatives({ mode: 'synthetic-ablation', ablationStudy: true, closed5m: [] });
  assert.equal(derivatives.synthetic, true);
  assert.equal(derivatives.source, 'SYNTHETIC_ABLATION');
});
