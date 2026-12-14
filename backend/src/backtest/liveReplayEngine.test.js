import assert from 'node:assert/strict';
import test from 'node:test';
import { invokeReplayAnalysis } from './replayClock.js';
import { buildReplayDerivatives } from './replayDerivatives.js';
import { resolveReplayEntry, resolveReplayTradeSide, shouldRunIntermediateWatcher } from './liveReplayEngine.js';
import { TF_MS, validateReplayInput } from './noLookaheadValidator.js';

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

test('allowed hybrid direction wins over observational NO_TRADE only after approval', () => {
  const analysis = { rawSignal: 'NO_TRADE', direction: 'NO_TRADE' };
  assert.equal(resolveReplayTradeSide(analysis, { allowed: true, signal: 'LONG' }), 'LONG');
  assert.equal(resolveReplayTradeSide(analysis, { allowed: false, signal: 'LONG' }), 'NO_TRADE');
});

test('pullback uses planned entry while continuation uses current entry', () => {
  const analysis = {
    entryPrice: 100,
    tradeStrategy: { plannedEntry: 95 }
  };
  assert.equal(resolveReplayEntry(analysis, 'PULLBACK_LONG'), 95);
  assert.equal(resolveReplayEntry(analysis, 'BULLISH_CONTINUATION'), 100);
});

test('persistent watcher never evaluates a stale thesis on a decision tick', () => {
  assert.equal(shouldRunIntermediateWatcher({ shouldAnalyze: false }), true);
  assert.equal(shouldRunIntermediateWatcher({ shouldAnalyze: true }), false);
});

test('anti-lookahead validates real 1m and 1w candle boundaries', () => {
  assert.equal(TF_MS['1m'], 60_000);
  assert.equal(TF_MS['1w'], 7 * 24 * 60 * 60 * 1000);
  const decisionTime = Date.parse('2025-01-13T00:00:00.000Z');
  const valid = validateReplayInput({
    decisionTime,
    closedByTimeframe: {
      '1m': [{ openTime: decisionTime - TF_MS['1m'] }],
      '1w': [{ openTime: decisionTime - TF_MS['1w'] }]
    }
  });
  assert.equal(valid.pass, true);

  const futureWeek = validateReplayInput({
    decisionTime,
    closedByTimeframe: { '1w': [{ openTime: decisionTime - TF_MS['1w'] + 1 }] }
  });
  assert.equal(futureWeek.pass, false);
});
