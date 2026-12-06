import test from 'node:test';
import assert from 'node:assert/strict';
import { researchReplayRuntime } from '../../scripts/lib/researchReplayRuntime.mjs';

test('feed preserves freshly proven data and revokes restored or tampered evidence', async () => {
  const at = Date.UTC(2026, 10, 30, 12, 5), duration = 900000, end = Math.floor(at / duration) * duration;
  let stored = null, notifications = 0;
  const Settings = {
    findOne: () => ({ lean: async () => stored ? { value: structuredClone(stored) } : null }),
    findOneAndUpdate: async (_filter, update) => { stored = JSON.parse(JSON.stringify(update.value)); }
  };
  const safeFs = { existsSync: () => false, mkdirSync() {}, writeFileSync() {} };
  const overrides = { 'backend/src/models/Settings.js': { Settings },
    'backend/src/services/nautilus/nautilusTelegramAlerts.js': { notifyExecutableSignalComparison: async () => { notifications++; } } };
  const makeRuntime = () => researchReplayRuntime({ sourceRoot: process.cwd(), safeFs, realm: 'context', clock: () => at,
    timers: { setTimeout, clearTimeout, setInterval, clearInterval }, overrides });
  const runtime = makeRuntime();
  try {
    const { registerCollectorCandles } = await runtime.import('backend/src/services/analysis/candleProvenance.js');
    const { hasLiveInputProvenance } = await runtime.import('backend/src/services/analysis/marketDataContract.js');
    const { analyzeAsset } = await runtime.import('backend/src/services/analysis/index.js');
    const { prepareAutoscanTimeframeAnalysis } = await runtime.import('backend/src/services/scanner/autoSignalTimeframePolicy.js');
    const { buildTradePlanContract, buildFinalExecutionDecision } = await runtime.import('backend/src/services/analysis/executionDecision.js');
    const { publishAutoSignalFeed, getAutoSignalFeed } = await runtime.import('backend/src/services/autoSignalFeedService.js');
    const data = { ticker: { lastPrice: 120, quoteVolume: 100000 }, replayDecisionTime: at, klines1w: [] };
    for (const [tf, ms] of Object.entries({ '5m': 300000, '15m': duration, '1h': 3600000, '4h': 14400000, '1d': 86400000 })) {
      const closeAt = Math.floor(at / ms) * ms;
      const candles = Array.from({ length: 206 }, (_, i) => {
        const close = 100 + i / 10 + Math.sin(i / 3);
        return { time: closeAt - (206 - i) * ms, openTime: closeAt - (206 - i) * ms,
          closeTime: closeAt - (205 - i) * ms, isClosed: true, open: close - 0.1,
          high: close + 0.4, low: close - 0.4, close, volume: 10 + i % 5 };
      });
      registerCollectorCandles(candles, { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', timeframe: tf,
        source: 'controlled_fixture', requestedAt: at - 1, receivedAt: at });
      data[`klines${tf}`] = candles;
    }
    const official = await analyzeAsset('BTC/USDT', data, 'binance', 'spot', '15m', { backtestMode: true, skipAI: true,
      skipAutoLearner: true, skipDnaProfile: true, disableNexusAgentsShadow: true, btcBias: { trend1h: 'neutral', trend4h: 'neutral', change24h: 0 } });
    const quality = official.inputDataQuality;
    assert.equal(hasLiveInputProvenance(quality, at), true, 'official engine keeps the evidence for the live publication boundary');
    const adapted = prepareAutoscanTimeframeAnalysis(official, { timeframe: '15m', mode: 'off', evaluationTime: at });
    assert.equal(adapted.inputDataQuality, quality, 'scanner adaptation preserves the original quality object');
    assert.equal(hasLiveInputProvenance(adapted.inputDataQuality, at), true);
    const tradePlan = buildTradePlanContract({ signal: 'LONG', plan: { entry: 100, stopLoss: 90,
      takeProfit1: 120, takeProfit2: 130, takeProfit3: 140, hasStructuralTP: true } });
    const dataQualityGate = { executionAllowed: true };
    const finalExecutionDecision = buildFinalExecutionDecision({ dataQuality: dataQualityGate, directionalDecision: { signal: 'LONG' },
      tradePlan, score: 82, requiredMinScore: 70, requestedMode: 'SCOUT', scoutConfirmed: true });
    const signal = { symbol: 'BTC/USDT', marketType: 'spot', rawSignal: 'LONG', signalStage: 'ENTRY',
      analysisIdentity: official.analysisIdentity, inputDataQuality: adapted.inputDataQuality,
      dataQualityGate, finalExecutionDecision, tradePlan, executionMode: 'SCOUT', confidenceScore: 82,
      entryPrice: 100, stopLoss: 90, takeProfit1: 120, takeProfit2: 130, takeProfit3: 140,
      timeframe: '15m', riskReward: 2, detectedAt: new Date(at).toISOString() };
    await publishAutoSignalFeed({ market: 'spot', scanResult: { results: [signal] }, now: new Date(at) });
    const fresh = await getAutoSignalFeed({ market: 'spot', now: new Date(at) });
    assert.equal(fresh.signals.length, 1);
    assert.equal(fresh.signals[0].readyToTrade, true);
    assert.equal(notifications, 1);

    const original = structuredClone(stored);
    stored.signals[0].entry = 101;
    const tampered = await getAutoSignalFeed({ market: 'spot', now: new Date(at) });
    assert.equal(tampered.signals.length, 0);
    assert.equal(tampered.watchlist[0].readyToTrade, false);
    stored = original;

    dataQualityGate.executionAllowed = false;
    const revoked = await getAutoSignalFeed({ market: 'spot', now: new Date(at) });
    assert.equal(revoked.signals.length, 0);
    dataQualityGate.executionAllowed = true;

    for (const [label, altered] of [
      ['copied quality', { ...signal, inputDataQuality: structuredClone(quality) }],
      ['wrong identity', { ...signal, analysisIdentity: { ...signal.analysisIdentity, symbol: 'ETH/USDT' } }],
      ['wrong displayed symbol', { ...signal, symbol: 'ETH/USDT' }],
      ['blocked quality gate', { ...signal, dataQualityGate: { executionAllowed: false } }]
    ]) {
      stored = null;
      await publishAutoSignalFeed({ market: 'spot', scanResult: { results: [altered] }, now: new Date(at) });
      const rejected = await getAutoSignalFeed({ market: 'spot', now: new Date(at) });
      assert.equal(rejected.signals.length, 0, label);
      assert.equal(rejected.watchlist[0].readyToTrade, false, label);
      assert.equal(notifications, 1, label);
    }
    stored = original;

    const restarted = makeRuntime();
    try {
      const read = (await restarted.import('backend/src/services/autoSignalFeedService.js')).getAutoSignalFeed;
      const recovered = await read({ market: 'spot', now: new Date(at) });
      assert.equal(recovered.signals.length, 0);
      assert.equal(recovered.watchlist[0].readyToTrade, false);
      assert.equal(recovered.watchlist[0].technicalEligibility, 'NOT_CONFIRMED');
    } finally { restarted.dispose(); }
  } finally { runtime.dispose(); }
});
