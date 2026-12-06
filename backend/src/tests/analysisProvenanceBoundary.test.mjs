import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createIsolatedEngine, ISOLATED_OPTIONS } from '../../../tools/quant-lab/isolatedEngine.mjs';

const indexPath = 'backend/src/services/analysis/index.js';
const source = fs.readFileSync(indexPath, 'utf8');
const engine = await createIsolatedEngine({ overrides: { [indexPath]: `${source}\nexport { registerCollectorCandles } from './candleProvenance.js';\n` } });
const at = Date.UTC(2026, 9, 15, 18);
const durations = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };
function packet({ verified = true, late5m = false, omit5m = false, mode = 'verified', futurePrice = null, offset15m = 0 } = {}, targetEngine = engine) {
  const data = { ticker: { lastPrice: 120, quoteVolume: 100000 }, replayDecisionTime: at, klines1w: [] };
  for (const [tf, duration] of Object.entries(durations)) {
    const end = Math.floor(at / duration) * duration - (mode === 'stale' && tf === '15m' ? 3 * duration : 0);
    const bars = Array.from({ length: 206 }, (_, i) => {
      const close = 100 + i / 10 + Math.sin(i / 3) + (tf === '15m' ? offset15m : 0);
      return { time: end - (206 - i) * duration, openTime: end - (206 - i) * duration,
        closeTime: end - (205 - i) * duration, isClosed: true,
        open: close - 0.1, high: close + 0.4, low: close - 0.4, close, volume: 10 + i % 5 };
    });
    if ((mode === 'open' || mode === 'future') && tf === '15m') {
      const last = bars.at(-1), futureClose = futurePrice ?? last.close;
      bars.push({ ...last, time: end, openTime: end, closeTime: end + duration, isClosed: mode === 'future',
        close: futureClose, high: Math.max(last.high, futureClose + 0.4), low: Math.min(last.low, futureClose - 0.4) });
    }
    if (verified) targetEngine.registerCollectorCandles(bars, {
      exchange: mode === 'wrong_exchange' && tf === '15m' ? 'bybit' : 'binance',
      marketType: mode === 'wrong_market' && tf === '15m' ? 'spot' : 'futures',
      symbol: mode === 'wrong_symbol' && tf === '15m' ? 'ETH/USDT' : 'BTC/USDT',
      timeframe: mode === 'wrong_tf' && tf === '15m' ? '1h' : tf, source: 'test_fixture', requestedAt: at - 10,
      receivedAt: late5m && tf === '5m' || mode === 'late' && tf === '15m' ? at + 1 : at });
    data[`klines${tf}`] = tf === '5m' && (omit5m || mode === 'missing_optional') ? [] :
      mode === 'copy' ? [...bars] : mode === 'serialized' ? JSON.parse(JSON.stringify(bars)) : bars;
  }
  return data;
}
const analyze = data => engine.analyzeAsset('BTC/USDT', data, 'binance', 'futures', '15m', ISOLATED_OPTIONS);

test('a chart snapshot from unknown identity is never presented as confirmed', async () => {
  const result = await analyze(packet({ verified: false }));
  assert.equal(result.inputDataQuality.timeframes['15m'].identityStatus, 'UNKNOWN');
  assert.notEqual(result.chartIndicatorSnapshot?.confirmed, true);
  assert.equal(result.dataQualityGate.executionAllowed, false);
});

test('verified and timely chart snapshot remains confirmed', async () => {
  const result = await analyze(packet());
  assert.equal(result.inputDataQuality.timeframes['15m'].identityStatus, 'VERIFIED');
  assert.equal(result.chartIndicatorSnapshot?.confirmed, true);
});

test('declared, mismatched, future, late and stale selected data never yield a confirmed chart', async () => {
  for (const mode of ['copy', 'serialized', 'wrong_tf', 'wrong_exchange', 'wrong_market', 'wrong_symbol', 'future', 'late', 'stale']) {
    const result = await analyze(packet({ mode }));
    assert.notEqual(result.chartIndicatorSnapshot?.confirmed, true, mode);
  }
  const data = packet({ verified: false });
  for (const tf of Object.keys(durations)) Object.defineProperty(data[`klines${tf}`], 'collection', { value: {
    exchange: 'binance', marketType: 'futures', symbol: 'BTC/USDT', timeframe: tf, source: 'test_fixture', requestedAt: at - 1, receivedAt: at
  } });
  const declared = await analyze(data);
  assert.equal(declared.inputDataQuality.timeframes['15m'].identityStatus, 'DECLARED');
  assert.notEqual(declared.chartIndicatorSnapshot?.confirmed, true);
});

test('optional candles received after the decision are excluded from the analysis', async () => {
  const delayed = await analyze(packet({ late5m: true }));
  const omitted = await analyze(packet({ omit5m: true }));
  assert.ok(delayed.inputDataQuality.warnings.includes('DATA_RECEIVED_AFTER_DECISION_5m'));
  for (const field of ['rawSignal', 'signal', 'confidenceScore', 'tradePlan', 'directionalDecision']) {
    assert.deepEqual(delayed[field], omitted[field], field);
  }
});

test('future closed candle values cannot change the informational signal or plan', async () => {
  const low = await analyze(packet({ mode: 'future', futurePrice: 80 }));
  const high = await analyze(packet({ mode: 'future', futurePrice: 160 }));
  assert.equal(low.dataQualityGate.executionAllowed, false);
  assert.equal(high.dataQualityGate.executionAllowed, false);
  for (const field of ['rawSignal', 'confidenceScore', 'directionalDecision', 'tradePlan']) assert.deepEqual(low[field], high[field], field);
});

test('required candles received after the decision do not change the informational signal or plan', async () => {
  const low = await analyze(packet({ mode: 'late', offset15m: -10 }));
  const high = await analyze(packet({ mode: 'late', offset15m: 10 }));
  assert.ok(low.dataQualityGate, low.noTradeReason);
  assert.equal(low.dataQualityGate.executionAllowed, false);
  assert.equal(high.dataQualityGate.executionAllowed, false);
  for (const field of ['rawSignal', 'confidenceScore', 'directionalDecision', 'tradePlan']) assert.deepEqual(low[field], high[field], field);
});

test('native-provider fixture also excludes optional candles received after the decision', async () => {
  const clientPath = 'backend/src/services/quant/client.js';
  const client = `import { decodeSnapshot } from './snapshot.js';
    import { localSeries } from './analysisIntegration.js';
    export const getQuantConfig = () => ({ provider: 'talib' });
    export const quantClient = { calculate: async envelope => ({ engineVersion: 'native-fixture', series: localSeries(decodeSnapshot(envelope).candles) }) };`;
  const nativeEngine = await createIsolatedEngine({ overrides: {
    [indexPath]: `${source}\nexport { registerCollectorCandles } from './candleProvenance.js';\n`, [clientPath]: client
  } });
  const run = data => nativeEngine.analyzeAsset('BTC/USDT', data, 'binance', 'futures', '15m', ISOLATED_OPTIONS);
  const delayed = await run(packet({ late5m: true }, nativeEngine));
  const omitted = await run(packet({ omit5m: true }, nativeEngine));
  assert.equal(delayed.indicatorProvenance?.provider, 'talib');
  assert.ok(delayed.inputDataQuality.warnings.includes('DATA_RECEIVED_AFTER_DECISION_5m'));
  for (const field of ['rawSignal', 'signal', 'confidenceScore', 'tradePlan', 'directionalDecision']) {
    assert.deepEqual(delayed[field], omitted[field], field);
  }
});

test('automatic feed cannot mark the engine output ready when provenance blocks it', async () => {
  const { buildAutoSignalFeedItem, getAutoSignalExecutableContracts } = await import('../services/autoSignalFeedService.js');
  for (const mode of ['copy', 'serialized', 'wrong_tf', 'wrong_exchange', 'wrong_market', 'wrong_symbol', 'future', 'late', 'stale']) {
    const result = await analyze(packet({ mode }));
    assert.equal(result.dataQualityGate.executionAllowed, false, mode);
    assert.ok(result.executionBlockers.some(code => code.startsWith('DATA_')), mode);
    const fixture = { ...result, symbol: 'BTC/USDT', marketType: 'futures', rawSignal: 'LONG',
      signalStage: 'ENTRY', confidenceScore: 80, entryPrice: 100, stopLoss: 90, takeProfit1: 120, riskReward: 2 };
    const item = buildAutoSignalFeedItem(fixture);
    assert.ok(item, `fixture must reach feed formatting: ${mode}`);
    assert.equal(item.executionBlocked, true, mode);
    assert.equal(item.readyToTrade, false, mode);
    assert.equal(item.technicalEligibility, 'NOT_CONFIRMED', mode);
    assert.equal(getAutoSignalExecutableContracts([fixture], 'futures').contracts.length, 0, mode);
  }
});
