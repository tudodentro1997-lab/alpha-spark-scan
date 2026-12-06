import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FUTURES_ANALYSIS_TIMEFRAME,
  FUTURES_TRIGGER_TIMEFRAME,
  isFuturesMarket,
  requiresFuturesRadarTrigger,
  isFutures15m5mShadowOnlyEnabled
} from './futuresExecutionPolicy.js';

test('Futures execution policy fixes analysis at 15m and trigger at 5m', () => {
  assert.equal(FUTURES_ANALYSIS_TIMEFRAME, '15m');
  assert.equal(FUTURES_TRIGGER_TIMEFRAME, '5m');
});

test('only Futures requires the Radar 5m trigger', () => {
  assert.equal(isFuturesMarket('futures'), true);
  assert.equal(isFuturesMarket('FUTURES'), true);
  assert.equal(isFuturesMarket('spot'), false);
  assert.equal(requiresFuturesRadarTrigger('futures'), true);
  assert.equal(requiresFuturesRadarTrigger('spot'), false);
});

test('live shadow flag requires explicit opt-in', () => {
  assert.equal(isFutures15m5mShadowOnlyEnabled({}), false);
  assert.equal(isFutures15m5mShadowOnlyEnabled({ NEXUS_FUTURES_15M_5M_SHADOW_ONLY: 'false' }), false);
  assert.equal(isFutures15m5mShadowOnlyEnabled({ NEXUS_FUTURES_15M_5M_SHADOW_ONLY: 'true' }), true);
});
