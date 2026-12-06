import test from 'node:test';
import assert from 'node:assert/strict';
import { researchReplayRuntime } from '../../scripts/lib/researchReplayRuntime.mjs';
import { analyzeMovementLifecycle } from '../services/analysis/movementLifecycleEngine.js';

test('official engine passes real closed 1h candles for each execution timeframe', async () => {
  const at = Date.parse('2026-10-15T12:00:00Z');
  const data = { ticker: { lastPrice: 101, quoteVolume: 1000000 }, derivatives: { available: false }, replayDecisionTime: at };
  for (const [tf, duration] of Object.entries({ '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000 })) {
    const n = ['5m', '15m'].includes(tf) ? 55 : tf === '1w' ? 52 : 205;
    const end = Math.floor(at / duration) * duration;
    data[`klines${tf}`] = Array.from({ length: n }, (_, i) => ({ time: end - (n - i) * duration, openTime: end - (n - i) * duration, closeTime: end - (n - i - 1) * duration - 1, open: 100 + i * .005, high: 100.4 + i * .005, low: 99.8 + i * .005, close: 100.1 + i * .005, volume: 1000 + i, isClosed: true }));
  }
  const runtime = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs: {}, realm: 'main' });
  let observed;
  runtime.mocks['backend/src/services/analysis/movementLifecycleEngine.js'] = { analyzeMovementLifecycle: args => { observed = args; return analyzeMovementLifecycle(args); } };
  try {
    const { analyzeAsset } = await runtime.import('backend/src/services/analysis/index.js');
    for (const tf of ['5m', '15m', '1h']) {
      observed = null;
      await analyzeAsset('BTC/USDT', structuredClone(data), 'binance', 'spot', tf, { backtestMode: true, skipAI: true, skipDnaProfile: true, skipAutoLearner: true, btcBias: 'NEUTRAL', skipOrderBookFetch: true });
      assert.ok(observed, `lifecycle called for ${tf}`);
      assert.equal(observed.klines1h.length, data.klines1h.length, tf);
      assert.equal(observed.klines1h[0].time, data.klines1h[0].time, tf);
    }
    const absent = { ...data, klines1h: [] };
    const result = await analyzeAsset('BTC/USDT', absent, 'binance', 'spot', '15m', { backtestMode: true, skipAI: true, skipDnaProfile: true, skipAutoLearner: true, btcBias: 'NEUTRAL', skipOrderBookFetch: true });
    assert.equal(result.isExecutable, false);
    assert.ok(JSON.stringify(result).includes('1h'), 'missing 1h must be explicit');
    const invalid = structuredClone(data);
    invalid.klines1h[10] = { ...invalid.klines1h[9] };
    observed = null;
    const rejected = await analyzeAsset('BTC/USDT', invalid, 'binance', 'spot', '15m', { backtestMode: true, skipAI: true, skipDnaProfile: true, skipAutoLearner: true, btcBias: 'NEUTRAL', skipOrderBookFetch: true });
    assert.equal(rejected.isExecutable, false, 'invalid 1h must block execution');
    if (observed) assert.equal(observed.klines1h.length, 0, 'invalid 1h cannot feed lifecycle');
  } finally { runtime.dispose(); }
});
