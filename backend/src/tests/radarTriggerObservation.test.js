import test from 'node:test';
import assert from 'node:assert/strict';
import { assessRadarTrigger, observeRadarTrigger, persistRadarTrigger } from '../services/scanner/radarTriggerObservation.js';
import { persistRadarMovement } from '../services/scanner/radarMovementObservation.js';

const interval = 300_000;
const now = Date.UTC(2026, 0, 1, 1, 0);
const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' };
const entry = { _id: 'r1', ...identity, opportunityId: 'o1', initialThesis: { snapshotId: 'd1', direction: 'LONG' } };
const movement = { version: 'radar-movement-observation-v1', opportunityId: 'o1', detectionSnapshotId: 'd1', snapshotId: 'm1', direction: 'LONG',
  status: 'MOVEMENT_FAVORABLE', operational: false, confirmation: 'NOT_EVALUATED', entryStatus: 'NOT_EVALUATED',
  lastClosedAt: now, priceChangePct: 1, directionalChangePct: 1, validUntil: now + interval, identity: { ...identity, timeframe: '15m' } };
const rows = Array.from({ length: 20 }, (_, i) => ({ time: now - (20 - i) * interval, closeTime: now - (19 - i) * interval,
  open: 100, high: 102, low: 99, close: 101, volume: 10, isClosed: true }));
Object.defineProperty(rows, 'collection', { value: { ...identity, timeframe: '5m', receivedAt: now } });
const base = { entry, movement, candles: rows, phase: 'trigger', asOf: now,
  hybridDecision: { allowed: true, signal: 'LONG', marketType: 'spot', phase: 'trigger', executionMode: 'FULL' },
  qualityAllowed: true, analysis: { rawSignal: 'LONG', dataQualityGate: { executionAllowed: true },
    inputDataQuality: { executionAllowed: true, requiredTimeframes: ['5m'], timeframes: { '5m': { integritySafe: true, identityValid: true, absoluteFresh: true, lastClosedAt: now } } } } };

test('gatilho confirmado e observacional, sem autorizar entrada', () => {
  const result = assessRadarTrigger(base);
  assert.equal(result.status, 'TECHNICAL_TRIGGER_OBSERVED');
  assert.equal(result.entryStatus, 'NOT_EVALUATED');
  assert.equal(result.operational, false);
  assert.equal(result.movementSnapshotId, 'm1');
  assert.equal(assessRadarTrigger({ ...base, hybridDecision: { ...base.hybridDecision, executionMode: 'SCOUT' } }).mode, 'SCOUT');
});

test('nao confirma gatilho sem fase, qualidade, direcao e movimento coerentes', () => {
  for (const override of [
    { phase: 'watcher' }, { qualityAllowed: false }, { hybridDecision: { ...base.hybridDecision, allowed: false } },
    { hybridDecision: { ...base.hybridDecision, signal: 'SHORT' } },
    { movement: { ...movement, status: 'MOVEMENT_ADVERSE' } },
    { analysis: { ...base.analysis, rawSignal: 'SHORT' } },
    { analysis: { ...base.analysis, dataQualityGate: { executionAllowed: false } } },
    { analysis: { ...base.analysis, inputDataQuality: { ...base.analysis.inputDataQuality, requiredTimeframes: ['5m', '4h'],
      timeframes: { ...base.analysis.inputDataQuality.timeframes, '4h': { lastClosedAt: now - 5 * 60 * 60_000 } } } } },
    { movement: { ...movement, directionalChangePct: 0 } },
    { movement: { ...movement, lastClosedAt: now + 1 } },
    { movement: { ...movement, validUntil: now + 10 * interval } },
    { entry: { ...entry, marketType: 'futures' } }
  ]) assert.notEqual(assessRadarTrigger({ ...base, ...override }).status, 'TECHNICAL_TRIGGER_OBSERVED');
});

test('nao confirma candle velho, aberto, invalido ou dado sem identidade', () => {
  assert.notEqual(assessRadarTrigger({ ...base, asOf: now + 2 * interval }).status, 'TECHNICAL_TRIGGER_OBSERVED');
  const openRows = rows.map(row => ({ ...row, isClosed: false }));
  Object.defineProperty(openRows, 'collection', { value: rows.collection });
  assert.notEqual(assessRadarTrigger({ ...base, candles: openRows }).status, 'TECHNICAL_TRIGGER_OBSERVED');
  assert.notEqual(assessRadarTrigger({ ...base, candles: [...rows] }).status, 'TECHNICAL_TRIGGER_OBSERVED');
  const bad = rows.map(row => ({ ...row }));
  bad[10].close = -1;
  Object.defineProperty(bad, 'collection', { value: rows.collection });
  assert.notEqual(assessRadarTrigger({ ...base, candles: bad }).status, 'TECHNICAL_TRIGGER_OBSERVED');
  const duplicated = [...rows, rows.at(-1)];
  Object.defineProperty(duplicated, 'collection', { value: rows.collection });
  assert.notEqual(assessRadarTrigger({ ...base, candles: duplicated }).status, 'TECHNICAL_TRIGGER_OBSERVED');
  const wrongSource = [...rows];
  Object.defineProperty(wrongSource, 'collection', { value: { ...rows.collection, symbol: 'ETH/USDT' } });
  assert.notEqual(assessRadarTrigger({ ...base, candles: wrongSource }).status, 'TECHNICAL_TRIGGER_OBSERVED');
  const older5m = rows.slice(0, -1);
  Object.defineProperty(older5m, 'collection', { value: rows.collection });
  const olderAnalysis = { ...base.analysis, inputDataQuality: { ...base.analysis.inputDataQuality,
    timeframes: { '5m': { ...base.analysis.inputDataQuality.timeframes['5m'], lastClosedAt: now - interval } } } };
  assert.notEqual(assessRadarTrigger({ ...base, candles: older5m, analysis: olderAnalysis }).status, 'TECHNICAL_TRIGGER_OBSERVED');
});

test('nova observacao de gatilho nao expoe futures ou SHORT enquanto acesso nao for validado', () => {
  const futures = { ...identity, marketType: 'futures' };
  const futuresRows = [...rows];
  Object.defineProperty(futuresRows, 'collection', { value: { ...futures, timeframe: '5m', receivedAt: now } });
  const shortEntry = { ...entry, ...futures, initialThesis: { snapshotId: 'd1', direction: 'SHORT' } };
  const shortMovement = { ...movement, identity: { ...futures, timeframe: '15m' }, direction: 'SHORT', priceChangePct: -1, directionalChangePct: 1 };
  const result = assessRadarTrigger({ ...base, entry: shortEntry, movement: shortMovement, candles: futuresRows,
    hybridDecision: { ...base.hybridDecision, marketType: 'futures', signal: 'SHORT' }, analysis: { ...base.analysis, rawSignal: 'SHORT' } });
  assert.notEqual(result.status, 'TECHNICAL_TRIGGER_OBSERVED');
  const spotEntry = { ...entry, initialThesis: { snapshotId: 'd1', direction: 'SHORT' } };
  assert.notEqual(assessRadarTrigger({ ...base, entry: spotEntry, movement: { ...shortMovement, identity: movement.identity },
    hybridDecision: { ...base.hybridDecision, signal: 'SHORT' }, analysis: { ...base.analysis, rawSignal: 'SHORT' } }).status, 'TECHNICAL_TRIGGER_OBSERVED');
});

test('recebimento anterior a requisicao nao produz confirmacao', async () => {
  let written;
  const futureRequest = now + 1;
  const outcome = await persistRadarTrigger({ ...base, asOf: futureRequest, requestStartedAt: futureRequest,
    model: { updateOne: async (_filter, payload) => { written = payload.$set.triggerObservation; return { modifiedCount: 1 }; } } });
  assert.equal(outcome.status, 'DATA_UNAVAILABLE');
  assert.equal(written.validUntil, 0);
});

test('persistencia usa comparacao atomica e nao cria autorizacao operacional', async () => {
  let update;
  const result = await persistRadarTrigger({ ...base, requestStartedAt: now - 1000, model: { updateOne: async (filter, payload) => {
    assert.equal(filter.opportunityId, 'o1');
    assert.equal(filter.status, 'MONITORING');
    assert.ok(filter.$or.some(part => part['triggerObservation.requestStartedAt']?.$lt === now - 1000));
    update = payload.$set.triggerObservation;
    return { modifiedCount: 1 };
  } } });
  assert.equal(result.stored, true);
  assert.equal(update.operational, false);
  assert.equal(update.entryStatus, 'NOT_EVALUATED');
  assert.equal((await persistRadarTrigger({ ...base, requestStartedAt: now - 1000, model: { updateOne: async () => ({ modifiedCount: 0 }) } })).status, 'SUPERSEDED');
});

test('candles de 15m e 5m geram snapshots vinculados sem chamar executor', async () => {
  const detectedAt = now - 60 * 60_000;
  const thesis = { opportunityId: 'o1', snapshotId: 'd1', detectedAt: new Date(detectedAt).toISOString(),
    price: 100, direction: 'LONG', operational: false, identity, priceSource: 'CLOSED_ANALYSIS_CANDLE',
    priceAsOf: detectedAt, priceTimeframe: '15m' };
  const subject = { ...entry, initialThesis: thesis };
  const quarter = 15 * 60_000;
  const klines15m = Array.from({ length: 4 }, (_, i) => ({ time: detectedAt + i * quarter,
    closeTime: detectedAt + (i + 1) * quarter, open: 100, high: 102, low: 99, close: 101, volume: 10, isClosed: true }));
  Object.defineProperty(klines15m, 'collection', { value: { ...identity, timeframe: '15m', receivedAt: now } });
  const saved = {};
  const model = { updateOne: async (_filter, update) => { Object.assign(saved, update.$set); return { modifiedCount: 1 }; } };
  const observed = await persistRadarMovement({ entry: subject, candles: klines15m, symbol: identity.symbol,
    marketType: identity.marketType, model, requestStartedAt: now - 1000, asOf: now });
  assert.equal(observed.status, 'MOVEMENT_FAVORABLE');
  const trigger = await observeRadarTrigger({ entry: subject, symbol: identity.symbol, marketType: identity.marketType,
    phase: 'trigger', klines5m: rows, klines15m, hybridDecision: base.hybridDecision, qualityAllowed: true,
    ticker: { bid: 100.9, ask: 101.1, timestamp: now + 500 }, analysis: base.analysis,
    scannerDataQuality: { timings: { '5m': { requestedAt: now - 1000 }, ticker: { ...identity, requestedAt: now, receivedAt: now + 800 } } }, model, asOf: now + 1000 });
  assert.equal(trigger.status, 'TECHNICAL_TRIGGER_OBSERVED');
  assert.equal(saved.triggerObservation.movementSnapshotId, saved.movementObservation.snapshotId);
  assert.equal(saved.triggerObservation.entryStatus, 'NOT_EVALUATED');
  assert.equal(saved.triggerObservation.operational, false);
  assert.equal(saved.triggerObservation.quote.status, 'QUOTE_OBSERVED');
  assert.equal(saved.triggerObservation.quote.entryStatus, 'NOT_EVALUATED');
});
