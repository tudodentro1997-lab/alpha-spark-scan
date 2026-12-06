import test from 'node:test';
import assert from 'node:assert/strict';

import {
  aggregateContextualTimeframeStates,
  classifyContextualTimeframeState
} from '../services/analysis/mtfAdapter.js';

test('extreme RSI with healthy momentum is strength context, not automatic reversal', () => {
  const state = classifyContextualTimeframeState({
    direction: 'LONG',
    structure: { trend: 'bullish', bos: true },
    rsiExtreme: true,
    macdLosing: false,
    adxLosing: false,
    adxValue: 34,
    wickAgainst: false,
    extended: false,
    lowVolume: false,
    bodyEfficiency: 0.72
  });
  assert.equal(state.state, 'HEALTHY_TREND');
  assert.notEqual(state.state, 'REVERSAL_FORMING');
  assert.ok(state.trendStrength >= 65);
});

test('extreme RSI with momentum loss and rejection becomes exhaustion or reversal forming', () => {
  const state = classifyContextualTimeframeState({
    direction: 'LONG',
    structure: { trend: 'bullish', bos: false, choch: true },
    rsiExtreme: true,
    macdLosing: true,
    adxLosing: true,
    adxValue: 25,
    wickAgainst: true,
    extended: true
  });
  assert.ok(['EXHAUSTION', 'REVERSAL_FORMING'].includes(state.state));
  assert.ok(state.exhaustionRisk >= 65);
  assert.ok(state.evidence.includes('rejection_wick_against_trend'));
});

test('macro trend and micro reversal conflict returns wait, not opposite entry', () => {
  const result = aggregateContextualTimeframeStates([
    { available: true, timeframe: '4h', state: 'HEALTHY_TREND', direction: 'LONG' },
    { available: true, timeframe: '1h', state: 'EXTENDED_TREND', direction: 'LONG' },
    { available: true, timeframe: '15m', state: 'REVERSAL_FORMING', direction: 'SHORT' }
  ], 0.36, 'LONG');
  assert.equal(result.elevatedConflict, true);
  assert.equal(result.entryAction, 'WAIT');
  assert.equal(result.stateCounts.REVERSAL_FORMING, 1);
});
