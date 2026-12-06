import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Radar } from '../models/Radar.js';
import { persistRadarMovement } from '../services/scanner/radarMovementObservation.js';
import { persistRadarStageObservation } from '../services/scanner/radarStageObservation.js';
import { disposableMongo } from './securityPrelaunch20261025/mongo.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let db, Model;
before(async () => { db = await disposableMongo(); Model = db.connection.model('Radar', Radar.schema); });
after(async () => { if (db) await db.close(); });

test('Mongo isolado: checkpoint sobrevive a releitura e rejeita atualizacao com base antiga', async () => {
    const step = 900000, start = Date.UTC(2026, 0, 1);
    const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', timeframe: '15m' };
    const thesis = { opportunityId: 'local-o1', snapshotId: 'local-s1', detectedAt: new Date(start + 1000), price: 100,
      direction: 'LONG', priceSource: 'CLOSED_ANALYSIS_CANDLE', priceAsOf: start, priceTimeframe: '15m', identity };
    const doc = await Model.create({ ...identity, base: 'BTC', reason: 'isolated test', opportunityId: 'local-o1',
      initialThesis: thesis, expiresAt: new Date('2030-01-01T00:00:00Z') });
    const candle = n => ({ time: start + n * step, closeTime: start + (n + 1) * step,
      open: 100, high: 110, low: 99, close: 100 + n / 10, volume: 10, isClosed: true });
    const update = async (entry, n) => {
      const rows = Array.from({ length: Math.min(n - 1, 56) }, (_, i) => candle(n - Math.min(n - 1, 56) + i));
      const now = start + n * step;
      Object.defineProperty(rows, 'collection', { value: { ...identity, receivedAt: now } });
      return persistRadarMovement({ entry, candles: rows, symbol: identity.symbol, marketType: 'spot', model: Model,
        requestStartedAt: now, asOf: now, incremental: true });
    };
    for (let n = 4; n <= 63; n++) {
      const entry = await Model.findById(doc._id).lean();
      assert.equal((await update(entry, n)).status, 'MOVEMENT_FAVORABLE', `n=${n}`);
    }
    const old = await Model.findById(doc._id).lean();
    assert.equal(old.movementObservation.closedCandlesSinceDetection, 62);
    assert.equal((await update(old, 64)).stored, true);
    assert.equal((await update(old, 65)).status, 'SUPERSEDED');
    const resumed = await Model.findById(doc._id).lean();
    assert.equal(resumed.movementObservation.closedCandlesSinceDetection, 63);
    assert.equal((await update(resumed, 65)).stored, true);
    assert.equal((await Model.findById(doc._id).lean()).movementObservation.closedCandlesSinceDetection, 64);
});

test('processo reiniciado apos escrita confirmada retoma sem duplicar candles', async () => {
    const start = Date.UTC(2026, 0, 1);
    const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', timeframe: '15m' };
    const thesis = { opportunityId: 'local-restart', snapshotId: 'local-s1', detectedAt: new Date(start + 1000), price: 100,
      direction: 'LONG', priceSource: 'CLOSED_ANALYSIS_CANDLE', priceAsOf: start, priceTimeframe: '15m', identity };
    const initial = { ...identity, base: 'BTC', reason: 'isolated test', opportunityId: 'local-restart',
      initialThesis: thesis, expiresAt: new Date('2030-01-01T00:00:00Z') };
    const continuous = await Model.create(initial), interrupted = await Model.create(initial);
    const script = fileURLToPath(new URL('./helpers/radarCheckpointProcess.fixture.mjs', import.meta.url));
    const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP };
    const run = (doc, first, last, mode) => spawnSync(process.execPath, [script, db.uri, String(doc._id), String(first), String(last), mode],
      { encoding: 'utf8', env, timeout: 30000 });
    let child = run(continuous, 4, 70, 'normal');
    assert.equal(child.status, 0, child.stderr);
    child = run(interrupted, 4, 36, 'crash-after-ack');
    assert.equal(child.status, 73, child.stderr);
    child = run(interrupted, 37, 70, 'normal');
    assert.equal(child.status, 0, child.stderr);
    const a = await Model.findById(continuous._id).lean(), b = await Model.findById(interrupted._id).lean();
    assert.deepEqual(b.movementObservation, a.movementObservation);
    assert.deepEqual(b.movementObservationCheckpoint, a.movementObservationCheckpoint);
    assert.equal(b.movementObservation.closedCandlesSinceDetection, 69);
    assert.equal(b.movementObservation.operational, false);
});

test('Mongo isolado: analise antiga nao substitui fase nova ou invalidacao posterior', async () => {
  const identity = { exchange: 'binance', marketType: 'spot', symbol: 'ETH/USDT' };
  const entry = await Model.create({ ...identity, base: 'ETH', reason: 'isolated test', opportunityId: 'stage-o1',
    expiresAt: new Date('2030-01-01T00:00:00Z') });
  const make = (start, stage) => ({ opportunityId: 'stage-o1', analysisIdentity: identity,
    inputDataQuality: { analysisStartedAt: start, requiredTimeframes: ['15m'], timeframes: { '15m': { lastClosedAt: start } } },
    movementStageObservation: { version: 'movement-stage-observation-v1', stage, operational: false,
      executionPermission: 'NOT_EVALUATED', technicalConfirmation: 'NOT_EVALUATED', entryCondition: 'NOT_EVALUATED',
      decisionAt: start + 10, snapshotHash: 'a'.repeat(64), identity } });
  const newer = make(2000, 'EXTENDED_TREND'), older = make(1000, 'STARTED');
  assert.equal((await persistRadarStageObservation({ entry, analysis: newer, model: Model, asOf: 2100 })).status, 'STORED');
  assert.equal((await persistRadarStageObservation({ entry, analysis: older, model: Model, asOf: 2100 })).status, 'SUPERSEDED');
  assert.equal((await Model.findById(entry._id).lean()).stageObservation.stage, 'EXTENDED_TREND');
  const unavailable = { ...make(3000, 'STARTED'), movementStageObservation: null };
  assert.equal((await persistRadarStageObservation({ entry, analysis: unavailable, model: Model, asOf: 3100 })).status, 'STORED');
  assert.equal((await persistRadarStageObservation({ entry, analysis: newer, model: Model, asOf: 3100 })).status, 'SUPERSEDED');
  const saved = (await Model.findById(entry._id).lean()).stageObservation;
  assert.equal(saved.status, 'UNAVAILABLE');
  assert.equal(saved.stage, null);
  assert.equal(saved.operational, false);
});

test('analises conflitantes iniciadas no mesmo milissegundo ficam indisponiveis', async () => {
  const identity = { exchange: 'binance', marketType: 'spot', symbol: 'SOL/USDT' };
  const entry = await Model.create({ ...identity, base: 'SOL', reason: 'isolated test', opportunityId: 'tie-o1',
    expiresAt: new Date('2030-01-01T00:00:00Z') });
  const make = stage => ({ opportunityId: 'tie-o1', analysisIdentity: identity,
    inputDataQuality: { analysisStartedAt: 4000, requiredTimeframes: ['15m'], timeframes: { '15m': { lastClosedAt: 4000 } } },
    movementStageObservation: { version: 'movement-stage-observation-v1', stage, operational: false,
      executionPermission: 'NOT_EVALUATED', technicalConfirmation: 'NOT_EVALUATED', entryCondition: 'NOT_EVALUATED',
      decisionAt: 4010, snapshotHash: 'a'.repeat(64), identity } });
  assert.equal((await persistRadarStageObservation({ entry, analysis: make('STARTED'), model: Model, asOf: 4100 })).status, 'STORED');
  assert.equal((await persistRadarStageObservation({ entry, analysis: make('STARTED'), model: Model, asOf: 4100 })).status, 'SUPERSEDED');
  assert.equal((await Model.findById(entry._id).lean()).stageObservation.status, 'AVAILABLE');
  assert.equal((await persistRadarStageObservation({ entry, analysis: make('EXTENDED_TREND'), model: Model, asOf: 4100 })).status, 'AMBIGUOUS');
  const saved = (await Model.findById(entry._id).lean()).stageObservation;
  assert.equal(saved.status, 'UNAVAILABLE');
  assert.equal(saved.stage, null);
  assert.equal(saved.operational, false);
});
