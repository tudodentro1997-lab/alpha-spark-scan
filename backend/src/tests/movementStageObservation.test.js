import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMovementLifecycle, buildMovementStageObservation } from '../services/analysis/movementLifecycleEngine.js';
import { classifyEntryTiming } from '../services/analysis/entryTimingEngine.js';
import { calcATR } from '../services/analysis/indicators.js';

const valid = { executionAllowed: true, decisionAt: 1800000000000, hardBlockers: [], exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT',
  requiredTimeframes: ['15m'], timeframes: { '15m': { identityValid: true, absoluteFresh: true, integritySafe: true, lastClosedAt: 1799999999000 } } };
const collection = { '15m': { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', requestedAt: 1799999999000, receivedAt: 1799999999500 } };
const lifecycle = { available: true, phase: 'EXTENDED_MOVE', direction: 'LONG', blocksChase: true };
const timing = { available: true, phase: 'TOO_LATE_WAIT_PULLBACK', action: 'WAIT_PULLBACK', blocked: true };
const build = overrides => buildMovementStageObservation({ enabled: true, lifecycle, timing, dataQuality: valid, dataQualityGate: { executionAllowed: true }, collection, ...overrides });

test('flag desligada nao adiciona observacao', () => assert.equal(build({ enabled: false }), null));
test('movimento avancado e entrada atrasada sao dimensoes distintas e nao operacionais', () => {
  const out = build();
  assert.equal(out.stage, 'EXTENDED_TREND');
  assert.equal(out.trendDirection, 'LONG');
  assert.equal(out.entryCondition, 'WAIT_PULLBACK');
  assert.equal(out.technicalConfirmation, 'NOT_EVALUATED');
  assert.equal(out.operational, false);
});
test('continuacao legitima nao e bloqueada apenas por percentual', () => {
  const out = build({ lifecycle: { ...lifecycle, phase: 'CONTINUATION_ENTRY', blocksChase: false },
    timing: { available: true, phase: 'IDEAL_PULLBACK_ENTRY', action: 'FULL_ALLOWED', blocked: false }, displacementPct: 35.8 });
  assert.equal(out.stage, 'CONTINUATION');
  assert.equal(out.entryCondition, 'NOT_EVALUATED');
  assert.equal(out.operational, false);
});
test('dados insuficientes nunca viram fase afirmativa', () => {
  for (const quality of [null, {}, { ...valid, executionAllowed: false }, { ...valid, decisionAt: null }]) {
    assert.equal(build({ dataQuality: quality }).stage, 'INSUFFICIENT_DATA');
  }
  assert.equal(build({ dataQualityGate: { executionAllowed: false } }).stage, 'INSUFFICIENT_DATA');
  assert.equal(build({ dataQualityGate: null }).stage, 'INSUFFICIENT_DATA');
  assert.equal(build({ collection: null }).stage, 'INSUFFICIENT_DATA');
  assert.equal(build({ collection: { '15m': { ...collection['15m'], marketType: 'futures' } } }).stage, 'INSUFFICIENT_DATA');
  assert.equal(build({ collection: { '15m': { ...collection['15m'], receivedAt: valid.decisionAt + 1 } } }).stage, 'INSUFFICIENT_DATA');
});
test('sem lifecycle utilizavel fase permanece desconhecida', () => assert.equal(build({ lifecycle: null }).stage, 'UNKNOWN'));
test('queda avancada conserva SHORT', () => assert.equal(build({ lifecycle: { ...lifecycle, direction: 'SHORT' } }).trendDirection, 'SHORT'));
test('compressao nao e interpretada como rompimento', () => assert.equal(build({ lifecycle: { ...lifecycle, phase: 'COMPRESSION' } }).stage, 'PREPARATION'));
test('reversao candidata nao e confirmacao', () => assert.equal(build({ lifecycle: { ...lifecycle, phase: 'REVERSAL_WATCH' } }).stage, 'REVERSAL_CANDIDATE'));
test('fase nao reconhecida nao e fabricada', () => assert.equal(build({ lifecycle: { ...lifecycle, phase: 'UNKNOWN_NEW_VALUE' } }).stage, 'UNKNOWN'));
test('objetos de entrada nao sao alterados', () => {
  const before = JSON.stringify({ lifecycle, timing, valid }); build();
  assert.equal(JSON.stringify({ lifecycle, timing, valid }), before);
});

test('alta sintetica de 35,8% usa candles causais e nao fica inicial ao final', () => {
  const candles = [], base = Date.UTC(2026, 0, 1), five = 300000, warm = 720, steps = 72;
  for (let j = 0; j < warm + steps; j++) {
    const k = j - warm, open = k <= 0 ? 100 : 100 * (1 + 0.358 * k / steps);
    const close = k < 0 ? 100 : 100 * (1 + 0.358 * (k + 1) / steps);
    candles.push({ time: base + j * five, open, high: Math.max(open, close) * 1.001, low: Math.min(open, close) * 0.999, close, volume: 1000 });
  }
  const aggregate = (rows, n) => {
    const out = [];
    for (let i = 0; i + n <= rows.length; i += n) {
      const b = rows.slice(i, i + n);
      out.push({ time: b[0].time, open: b[0].open, high: Math.max(...b.map(x => x.high)),
        low: Math.min(...b.map(x => x.low)), close: b.at(-1).close, volume: b.reduce((s, x) => s + x.volume, 0) });
    }
    return out;
  };
  const all = candles.slice(0, warm + steps), price = all.at(-1).close;
  const stage1 = { trend: 'bullish', bos: true }, earlyMove = { available: true, direction: 'LONG', score: 78, scoutBias: false };
  const life = analyzeMovementLifecycle({ klines5m: all.slice(-206), klines15m: aggregate(all, 3).slice(-206),
    klines1h: aggregate(all, 12).slice(-206), currentPrice: price, stage1, earlyMove });
  const time = classifyEntryTiming({ signal: 'LONG', currentPrice: price, plannedEntry: 100, stopLoss: 98,
    atr: calcATR(all.slice(-56), 14), stages: { stage1, movementLifecycle: life, earlyMove },
    directionalDecision: { signal: 'LONG', setupType: 'CONTINUATION' }, tradeContext: { tradeType: 'LONG_CONTINUATION' }, marketRegime: { dominantRegime: 'TREND', modules: {} } });
  const out = build({ lifecycle: life, timing: time });
  assert.ok(Math.abs(price / 100 - 1.358) < 1e-10);
  assert.equal(out.stage, 'EXTENDED_TREND');
  assert.equal(out.entryCondition, 'WAIT_PULLBACK');
  assert.equal(out.operational, false);
});

test('motor oficial mantem decisao e plano ao ativar observador isolado', async () => {
  const { researchReplayRuntime } = await import('../../scripts/lib/researchReplayRuntime.mjs');
  const runtime = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs: {}, realm: 'main' });
  const now = 1800000000000;
  const make = (n, ms) => {
    const end = Math.floor(now / ms) * ms;
    return Array.from({ length: n }, (_, i) => {
      const openTime = end - (n - i) * ms;
      return { openTime, closeTime: openTime + ms, isClosed: true, open: 100, high: 102, low: 99, close: 101, volume: 1000 };
    });
  };
  const data = { replayDecisionTime: now, ticker: { lastPrice: 101, quoteVolume: 10000 },
    klines5m: make(55, 300000), klines15m: make(55, 900000), klines1h: make(205, 3600000),
    klines4h: make(205, 14400000), klines1d: make(205, 86400000), klines1w: [] };
  const opts = { backtestMode: true, skipAI: true, skipDnaProfile: true, skipAutoLearner: true, btcBias: 'NEUTRAL', skipOrderBookFetch: true };
  try {
    const { analyzeAsset } = await runtime.import('backend/src/services/analysis/index.js');
    const before = await analyzeAsset('BTC/USDT', data, 'binance', 'spot', '15m', opts);
    const after = await analyzeAsset('BTC/USDT', data, 'binance', 'spot', '15m', { ...opts, movementStageObserver: true });
    assert.equal(before.movementStageObservation, undefined);
    assert.ok(after.movementStageObservation);
    assert.equal(after.movementStageObservation.operational, false);
    for (const key of ['rawSignal', 'score100', 'isExecutable', 'executionBlockers', 'tradePlan']) {
      assert.deepEqual(after[key], before[key], key);
    }
  } finally { runtime.dispose(); }
});
