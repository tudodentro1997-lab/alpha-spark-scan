import test from 'node:test';
import assert from 'node:assert/strict';
import { assessRadarPlanAtQuote } from '../services/scanner/radarPlanQuoteDiagnostic.js';
import { observeRadarTrigger } from '../services/scanner/radarTriggerObservation.js';
import { persistRadarMovement } from '../services/scanner/radarMovementObservation.js';
import { buildFinalExecutionDecision, buildTradePlanContract } from '../services/analysis/executionDecision.js';

const now = Date.now();
const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' };
const entry = { _id: 'r1', ...identity, opportunityId: 'o1', initialThesis: { snapshotId: 'd1', direction: 'LONG', price: 100, levels: { takeProfit1: 115 } } };
const movement = { status: 'MOVEMENT_FAVORABLE', operational: false, direction: 'LONG', confirmation: 'NOT_EVALUATED', entryStatus: 'NOT_EVALUATED', opportunityId: 'o1', detectionSnapshotId: 'd1', snapshotId: 'm1', identity,
  highestFullClosedCandle: 105, lowestFullClosedCandle: 98, initialPartialCandleExcluded: false, validUntil: now + 60_000 };
const trigger = { status: 'TECHNICAL_TRIGGER_OBSERVED', operational: false, entryStatus: 'NOT_EVALUATED', opportunityId: 'o1',
  detectionSnapshotId: 'd1', movementSnapshotId: 'm1', identity, direction: 'LONG', mode: 'FULL', triggerClosedAt: now - 5000, validUntil: now + 60_000 };
const quote = { version: 'radar-quote-observation-v1', status: 'QUOTE_OBSERVED', operational: false, entryStatus: 'NOT_EVALUATED',
  opportunityId: 'o1', detectionSnapshotId: 'd1', movementSnapshotId: 'm1', identity,
  bid: 100.1, ask: 100.2, eventAt: now - 500, receivedAt: now - 200, validUntil: now + 10_000 };
const hybridDecision = { allowed: true, signal: 'LONG', marketType: 'spot', phase: 'trigger', executionMode: 'FULL', alphaEntryScore: 85 };
const initialPlan = buildTradePlanContract({ signal:'LONG', plan:{ entry:100, stopLoss:95, takeProfit1:110, hasStructuralTP:true } });
const analysis = { analysisIdentity: identity, marketType: 'spot', rawSignal: 'LONG', entryPrice: 100, stopLoss: 95, takeProfit1: 110,
  confidenceScore: 90, executionBlockers: [], dataQualityGate: { executionAllowed: true },
  inputDataQuality: { requiredTimeframes: ['5m'], timeframes: { '5m': { lastClosedAt: now - 5000 } } },
  setupReadiness: { canEvaluateSetup: true }, entryTiming: { action: 'ENTRY_READY', blocked: false },
  finalExecutionDecision: buildFinalExecutionDecision({ dataQuality:{ executionAllowed:true }, directionalDecision:{ signal:'LONG' },
    entryTiming:{ action:'WAIT' }, tradePlan:initialPlan, score:90, requiredMinScore:85 }),
  tradeStrategy: { entryZone: { bottom: 99, top: 101 }, hasStructuralTP1: true } };
const input = { entry, movement, trigger, quote, hybridDecision, analysis, executionPlan: {}, asOf: now };

test('calcula RR bruto no ask apenas como diagnostico nao operacional', () => {
  const result = assessRadarPlanAtQuote(input);
  assert.equal(result.status, 'DIAGNOSTIC_AVAILABLE');
  assert.ok(Math.abs(result.riskRewardAtAsk - (9.8 / 5.2)) < 1e-10);
  assert.equal(result.operational, false);
  assert.equal(result.entryStatus, 'NOT_EVALUATED');
  assert.equal(result.feesIncluded, false);
});

test('dados velhos, identidades erradas e bloqueios nao viram diagnostico', () => {
  for (const override of [
    { quote: { ...quote, validUntil: now } }, { quote: { ...quote, identity: { ...identity, symbol: 'ETH/USDT' } } },
    { analysis: { ...analysis, analysisIdentity: { ...identity, marketType: 'futures' } } },
    { analysis: { ...analysis, executionBlockers: ['RISK_GUARD_BLOCKED'] } },
    { hybridDecision: { ...hybridDecision, allowed: false } },
    { trigger: { ...trigger, movementSnapshotId: 'outro' } },
    { trigger: { ...trigger, triggerClosedAt: undefined } }, { trigger: { ...trigger, triggerClosedAt: now + 1 } },
    { trigger: { ...trigger, validUntil: now + 1_000_000 } }, { movement: { ...movement, validUntil: now } },
    { movement: { ...movement, direction: 'SHORT' } },
  ]) assert.notEqual(assessRadarPlanAtQuote({ ...input, ...override }).status, 'DIAGNOSTIC_AVAILABLE');
});

test('geometria, zona e preco nao podem ser fabricados', () => {
  for (const changed of [
    { ...analysis, stopLoss: 101 }, { ...analysis, takeProfit1: 99 },
    { ...analysis, tradeStrategy: { hasStructuralTP1: true } },
    { ...analysis, tradeStrategy: { hasStructuralTP1: true, entryZone: { bottom: 101, top: 99 } } },
  ]) assert.notEqual(assessRadarPlanAtQuote({ ...input, analysis: changed }).status, 'DIAGNOSTIC_AVAILABLE');
  assert.equal(assessRadarPlanAtQuote({ ...input, quote: { ...quote, ask: 102 } }).status, 'PRICE_OUTSIDE_ZONE');
  assert.equal(assessRadarPlanAtQuote({ ...input, quote: { ...quote, bid: 109.9, ask: 110 } }).status, 'TARGET_REACHED');
  assert.equal(assessRadarPlanAtQuote({ ...input, quote: { ...quote, bid: 94.9, ask: 95 } }).status, 'STOP_LEVEL_REACHED');
});

test('a faixa precisa incluir a referencia e ficar entre stop e TP1 mesmo com ask dentro', () => {
  for (const entryZone of [{ bottom:94, top:101 }, { bottom:99, top:111 }, { bottom:95, top:101 },
    { bottom:99, top:110 }, { bottom:100.15, top:101 }]) {
    const changed = { ...analysis, tradeStrategy:{ ...analysis.tradeStrategy, entryZone } };
    const diagnostic = assessRadarPlanAtQuote({ ...input, analysis:changed });
    assert.equal(diagnostic.status, 'PLAN_UNAVAILABLE');
    assert.equal(diagnostic.riskRewardAtAsk, undefined);
  }
});

test('Radar nao calcula RR se a autoridade anterior falta ou a reversao segue pendente', () => {
  for (const change of [{ finalExecutionDecision:undefined }, { entryTiming:{ action:'WAIT_CONFIRMATION', blocked:false } }]) {
    assert.equal(assessRadarPlanAtQuote({ ...input, analysis:{ ...analysis, ...change } }).status, 'PLAN_NOT_AUTHORIZED');
  }
});

test('toque do alvo original e lacuna inicial nao viram entrada aprovada', () => {
  assert.equal(assessRadarPlanAtQuote({ ...input, movement: { ...movement, highestFullClosedCandle: 116 } }).status, 'ORIGINAL_TARGET_TOUCHED');
  assert.equal(assessRadarPlanAtQuote({ ...input, movement: { ...movement, initialPartialCandleExcluded: true } }).status, 'HISTORY_INCOMPLETE');
  assert.equal(assessRadarPlanAtQuote({ ...input, entry: { ...entry, initialThesis: { ...entry.initialThesis, levels: {} } } }).status, 'HISTORY_INCOMPLETE');
});

test('candles, gatilho simulado, cotacao e plano produzem diagnostico vinculado sem executor', async () => {
  const asOf = Date.now(), five = 300_000, quarter = 900_000;
  const last5 = Math.floor(asOf / five) * five, last15 = Math.floor(asOf / quarter) * quarter;
  const detectedAt = last15 - 4 * quarter;
  const original = { ...entry, initialThesis: { ...entry.initialThesis, opportunityId: 'o1', detectedAt: new Date(detectedAt).toISOString(),
    identity, priceSource: 'CLOSED_ANALYSIS_CANDLE', priceAsOf: detectedAt, priceTimeframe: '15m', operational: false } };
  const candles = (count, interval, lastClose) => Array.from({ length: count }, (_, i) => ({
    time: lastClose - (count - i) * interval, closeTime: lastClose - (count - i - 1) * interval,
    open: 100, high: 102, low: 99, close: 101, volume: 10, isClosed: true }));
  const m15 = candles(4, quarter, last15), m5 = candles(20, five, last5);
  Object.defineProperty(m15, 'collection', { value: { ...identity, timeframe: '15m', receivedAt: asOf } });
  Object.defineProperty(m5, 'collection', { value: { ...identity, timeframe: '5m', receivedAt: asOf } });
  const saved = {};
  const model = { updateOne: async (_filter, update) => { Object.assign(saved, update.$set); return { modifiedCount: 1 }; } };
  assert.equal((await persistRadarMovement({ entry: original, candles: m15, symbol: identity.symbol,
    marketType: identity.marketType, model, requestStartedAt: asOf - 100, asOf })).status, 'MOVEMENT_FAVORABLE');
  const currentAnalysis = { ...analysis, inputDataQuality: { executionAllowed: true, requiredTimeframes: ['5m'],
    timeframes: { '5m': { lastClosedAt: last5, integritySafe: true, identityValid: true, absoluteFresh: true } } } };
  await observeRadarTrigger({ entry: original, symbol: identity.symbol, marketType: identity.marketType, phase: 'trigger',
    klines5m: m5, klines15m: m15, ticker: { bid: 100.1, ask: 100.2, timestamp: asOf },
    scannerDataQuality: { timings: { '5m': { requestedAt: asOf - 100 }, ticker: { ...identity, requestedAt: asOf - 100, receivedAt: asOf } } },
    hybridDecision, qualityAllowed: true, analysis: currentAnalysis, executionPlan: {}, model, asOf });
  assert.equal(saved.triggerObservation.status, 'TECHNICAL_TRIGGER_OBSERVED');
  assert.equal(saved.triggerObservation.movementSnapshotId, saved.movementObservation.snapshotId);
  assert.equal(saved.triggerObservation.quote.status, 'QUOTE_OBSERVED');
  assert.equal(saved.triggerObservation.planDiagnostic.status, 'DIAGNOSTIC_AVAILABLE');
  assert.equal(saved.triggerObservation.planDiagnostic.operational, false);
  assert.equal(saved.triggerObservation.planDiagnostic.entryStatus, 'NOT_EVALUATED');
});
