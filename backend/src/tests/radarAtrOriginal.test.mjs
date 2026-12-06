import test from 'node:test';
import assert from 'node:assert/strict';
import { registerCollectorCandles } from '../services/analysis/candleProvenance.js';
import { buildInputDataQuality } from '../services/analysis/marketDataContract.js';
import { captureOfficialAtr } from '../services/analysis/radarAtrOriginal.js';
import { calcATR } from '../services/analysis/indicators.js';
import { buildInitialRadarThesis } from '../services/scanner/radarIdentity.js';
import { buildRadarOriginalCapture, validateRadarOriginalCapture } from '../services/scanner/radarProgressiveCapture.js';
import { radarDetectionToEvent } from '../../../AUDITORIA_REANALISE_RADAR/shadowRadarDetectionBridge.mjs';
import { registerDetection } from '../../../AUDITORIA_REANALISE_RADAR/shadowScheduler.mjs';

const at = Date.UTC(2026, 11, 2, 12), step = 300000;
const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' };
const config = { confirmAtr: 1, partialAtr: 0.5, retracementAtr: 0.4, neutralPct: 0.05,
  immediateMinutes: 15, checkpoints: [5, 15, 30, 60, 120, 240], referenceMaxAgeMs: step, allowMissingAtr: true };

function fixture() {
  const candles = registerCollectorCandles(Array.from({ length: 30 }, (_, i) => ({ openTime: at - (30 - i) * step,
    closeTime: at - (29 - i) * step, open: 100, high: 102, low: 99, close: 101, volume: 5, isClosed: true })),
  { ...identity, timeframe: '5m', source: 'fixture', requestedAt: at - 1, receivedAt: at });
  const quality = buildInputDataQuality({ closedByTimeframe: { '5m': candles }, rawByTimeframe: { '5m': candles },
    requiredTimeframes: ['5m'], decisionTime: at, ...identity });
  const atr = calcATR(candles, 14, true).at(-1);
  const officialAtr = captureOfficialAtr({ quality, atr, timeframe: '5m', candles, calculation: calcATR, observedAt: at });
  const plan = { direction: 'LONG', levels: { invalidation: 90 } };
  const analysis = { analysisPrice: 101, executionTF: '5m', inputDataQuality: quality };
  const initialThesis = buildInitialRadarThesis({ opportunityId: 'opp', snapshotId: 'snap', detectedAt: new Date(at),
    price: 101, direction: 'LONG', officialDirection: 'LONG', timeframe: '5m', plan, analysis, identity });
  const entry = { _id: 'radar-atr', opportunityId: 'opp', lastSnapshotId: 'snap', firstDetectedAt: new Date(at),
    firstDetectedPrice: 101, ...identity, timeframe: '5m', progressivePriceTimeframe: '5m', signal: 'LONG', initialThesis, executionPlan: plan };
  return { candles, quality, atr, officialAtr, entry };
}

test('official ATR is captured with source metadata and reaches the scheduler', () => {
  const { quality, atr, officialAtr, entry } = fixture();
  assert.ok(officialAtr); assert.equal(officialAtr.value, atr); assert.equal(officialAtr.period, 14);
  const original = buildRadarOriginalCapture(entry, { officialAtr, sourceQuality: quality });
  assert.equal(validateRadarOriginalCapture(original).atr, atr);
  assert.match(original.atrSeriesHash, /^[a-f0-9]{64}$/); assert.match(original.atrCalculationVersion, /^sha256:/);
  const { event } = radarDetectionToEvent({ ...entry, progressiveOriginalCapture: original });
  let input;
  const result = registerDetection({ event, config, store: { saveDetection(_capture, snapshot) { input = snapshot; return {}; } } });
  assert.equal(result.status, 'SCHEDULED_RESEARCH_ONLY'); assert.equal(input.atr, atr);
});

test('unverified, forged, changed or stale ATR provenance is never promoted', () => {
  const { candles, quality, officialAtr, entry } = fixture();
  const forged = { ...officialAtr, value: 999 };
  assert.equal(buildRadarOriginalCapture(entry, { officialAtr: forged, sourceQuality: quality }).atr, null);
  assert.equal(buildRadarOriginalCapture(entry, { officialAtr, sourceQuality: structuredClone(quality) }).atr, null);
  assert.equal(captureOfficialAtr({ quality, atr: 2, timeframe: '5m', candles, calculation: calcATR, observedAt: at + 400000 }), null);
  candles[0].close = 100;
  assert.equal(buildRadarOriginalCapture(entry, { officialAtr, sourceQuality: quality }).atr, null);
});

test('different source ATR timeframe is preserved but not silently used for confirmation', () => {
  const { quality, officialAtr, entry } = fixture();
  const changed = { ...entry, timeframe: '15m', initialThesis: { ...entry.initialThesis, timeframe: '15m' } };
  const original = buildRadarOriginalCapture(changed, { officialAtr, sourceQuality: quality });
  assert.equal(original.atrTimeframe, '5m'); assert.equal(original.atr, officialAtr.value);
  const { event } = radarDetectionToEvent({ ...changed, progressiveOriginalCapture: original });
  let input;
  registerDetection({ event, config, store: { saveDetection(_capture, snapshot) { input = snapshot; return {}; } } });
  assert.equal(input.atr, null);
});
