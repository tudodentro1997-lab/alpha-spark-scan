import test from 'node:test';
import assert from 'node:assert/strict';

import { replayConfigHash, replayOptionsFromConfig, validateReplayRunConfig } from '../backtest/replayRunConfig.js';

function validConfig() {
  return {
    schemaVersion: 1,
    id: 'test_replay_v1',
    frozen: true,
    marketType: 'spot',
    symbols: [{ display: 'BTC/USDT', alternatives: ['BTCUSDT'] }],
    modes: ['conservative', 'hunter'],
    window: { days: 7, warmupDays: 30, endTime: '2026-07-31T00:00:00.000Z' },
    clocks: { decisionTimeframe: '5m', analysisTargetTimeframe: '15m', executionTimeframe: '5m', decisionSampleStep: 1 },
    integrity: { closedCandlesOnly: true, noLookahead: true, derivativesMode: 'disabled' },
    risk: { riskPct: 0.01, feeRate: 0.001, defaultSlippage: 0.0005, maxSimultaneous: 3, maxTradesPerDay: 5 }
  };
}

test('frozen replay config produces stable options and hash', () => {
  const input = {
    ...validConfig(),
    features: { opportunityEntryFillPolicy: 'limit_touch_strict' }
  };
  const config = validateReplayRunConfig(input);
  const options = replayOptionsFromConfig(config, { root: '/repo', outputDir: '/repo/out', cacheDir: '/repo/cache' });

  assert.equal(config.configHash, replayConfigHash(input));
  assert.equal(options.endTime, Date.parse(input.window.endTime));
  assert.equal(options.decisionSampleStep, 1);
  assert.equal(options.executionTimeframe, '5m');
  assert.equal(options.analysisTargetTimeframe, '15m');
  assert.equal(options.signal15m5mShadow, false);
  assert.equal(options.signal15m5mTtlMinutes, 60);
  assert.equal(options.opportunityEntryFillPolicy, 'limit_touch_strict');
  assert.equal(options.replayConfig.integrity.derivativesMode, 'disabled');
});

test('validation rejects a moving end time, skipped decisions and synthetic derivatives', () => {
  assert.throws(() => validateReplayRunConfig({ ...validConfig(), window: { ...validConfig().window, endTime: 'agora' } }), /endTime/);
  assert.throws(() => validateReplayRunConfig({ ...validConfig(), clocks: { ...validConfig().clocks, decisionSampleStep: 3 } }), /decisionSampleStep/);
  assert.throws(() => validateReplayRunConfig({ ...validConfig(), integrity: { ...validConfig().integrity, derivativesMode: 'synthetic-ablation' } }), /derivativesMode/);
  assert.throws(() => validateReplayRunConfig({ ...validConfig(), features: { opportunityEntryFillPolicy: 'market_fill' } }), /opportunityEntryFillPolicy/);
});

test('historical-real requires an explicit dataset while disabled remains valid', () => {
  assert.throws(() => validateReplayRunConfig({
    ...validConfig(),
    integrity: { ...validConfig().integrity, derivativesMode: 'historical-real' }
  }), /datasetPath/);

  const historical = validateReplayRunConfig({
    ...validConfig(),
    integrity: { ...validConfig().integrity, derivativesMode: 'historical-real' },
    historicalData: { datasetPath: 'backend/backtest/data/futures_fixture.json', source: 'binance_public_archive' }
  });
  assert.equal(historical.integrity.derivativesMode, 'historical-real');
});
