import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { disposableMongo } from './securityPrelaunch20261025/mongo.mjs';
import { buildRadarOriginalCapture, captureRadarOriginal, validateRadarOriginalCapture } from '../services/scanner/radarProgressiveCapture.js';
import { Radar } from '../models/Radar.js';

let db, connection;
const entry = { _id: 'radar-1', opportunityId: 'opp-1', lastSnapshotId: 'snapshot-1',
  firstDetectedAt: new Date('2026-01-01T00:00:00Z'), firstDetectedPrice: 100, firstDetectedScore: 70,
  symbol: 'BTC/USDT', exchange: 'binance', marketType: 'spot', timeframe: '15m', signal: 'LONG',
  initialThesis: { direction: 'LONG', atr: 999 }, executionPlan: { direction: 'LONG', levels: { entry: 100, stopLoss: 95, takeProfit1: 110 } } };

before(async () => { db = await disposableMongo(); connection = db.connection.useDb(`capture-test-${process.pid}`); });
after(async () => { if (db) await db.close(); });

test('disabled by default and never touches connection', async () => {
  assert.deepEqual(await captureRadarOriginal({ entry, connection: null }), { status: 'DISABLED' });
});
test('capture rejects unavailable database', async () => {
  await assert.rejects(captureRadarOriginal({ entry, enabled: true }), /RADAR_CAPTURE_DATABASE_UNAVAILABLE/);
});
test('capture rejects missing identity and timestamp', () => {
  assert.throws(() => buildRadarOriginalCapture({ ...entry, opportunityId: null }), /IDENTITY_REQUIRED/);
  assert.throws(() => buildRadarOriginalCapture({ ...entry, firstDetectedAt: 'bad' }), /TIME_REQUIRED/);
});
test('snapshot does not pretend detection price or unverified ATR is emission evidence', () => {
  const s = buildRadarOriginalCapture(entry);
  assert.equal(s.detectionPrice, 100);
  assert.equal(s.atr, null); assert.equal(s.emittedAt, null); assert.equal(s.emissionPrice, null);
  assert.equal(s.measurementEligibility, 'INSUFFICIENT_PROVENANCE');
});
test('captures original declared ATR candidate without treating it as verified or operational', () => {
  const at = entry.firstDetectedAt.getTime(), interval = 900000;
  const chart = { symbol: entry.symbol, exchange: entry.exchange, market: entry.marketType, timeframe: entry.timeframe,
    confirmed: true, snapshotId: 'indicator-snapshot', source: 'collector', provider: 'andros', engineVersion: 'fixture-v1',
    parameters: { profile: 'andros-classic-v1' }, asOf: at, lastClosedAt: at,
    candles: Array.from({ length: 20 }, (_, i) => ({ time: at - (20 - i) * interval })), series: { atr: Array(20).fill(2) } };
  const quality = { identityStatus: 'VERIFIED', integritySafe: true, absoluteFresh: true, receivedAt: at, lastClosedAt: at };
  const snapshot = buildRadarOriginalCapture(entry, { chart, quality });
  assert.equal(snapshot.atrCandidate, 2); assert.equal(snapshot.atrCandidatePeriod, 14);
  assert.equal(snapshot.atrCandidateTimeframe, '15m'); assert.equal(snapshot.atrCandidateAnalysisId, 'indicator-snapshot');
  assert.equal(snapshot.atrCandidateAsOf, at); assert.equal(snapshot.atrCandidateReceivedAt, at);
  assert.equal(snapshot.atr, null); assert.equal(snapshot.measurementEligibility, 'INSUFFICIENT_PROVENANCE');
  assert.equal(validateRadarOriginalCapture(snapshot), snapshot);
  assert.equal(buildRadarOriginalCapture(entry, { chart: { ...chart, market: 'futures' }, quality }).atrCandidate, null);
  assert.equal(buildRadarOriginalCapture(entry, { chart: { ...chart, asOf: at + 1 }, quality }).atrCandidate, null);
});
test('legacy capture schema remains readable without reconstruction', () => {
  const snapshot = buildRadarOriginalCapture(entry);
  const keys = ['version', 'radarId', 'opportunityId', 'snapshotId', 'symbol', 'exchange', 'market', 'timeframe', 'detectedAt',
    'detectionPrice', 'officialDirection', 'observedDirection', 'planDirection', 'score', 'setup', 'entry', 'stop', 'target1',
    'target2', 'target3', 'invalidation', 'atr', 'atrProvenance', 'emittedAt', 'emissionPrice', 'engineVersion', 'measurementEligibility'];
  const old = Object.fromEntries(keys.map(key => [key, snapshot[key]]));
  old.version = 'radar-original-detection-v1';
  assert.equal(validateRadarOriginalCapture(old), old);
  assert.equal(old.atr, null);
});
test('snapshot retains conflicting directions without choosing a winner', () => {
  const s = buildRadarOriginalCapture({ ...entry, executionPlan: { direction: 'SHORT' } });
  assert.equal(s.officialDirection, 'LONG'); assert.equal(s.planDirection, 'SHORT');
});
test('missing or malformed numerical fields remain unknown', () => {
  const s = buildRadarOriginalCapture({ ...entry, firstDetectedPrice: '100', firstDetectedScore: NaN, executionPlan: {} });
  assert.equal(s.detectionPrice, null); assert.equal(s.score, null); assert.equal(s.stop, null);
});
test('capture is durable, idempotent and immutable across adapters', async () => {
  assert.equal((await captureRadarOriginal({ entry, connection, enabled: true })).status, 'CAPTURED');
  assert.equal((await captureRadarOriginal({ entry, connection: db.connection.useDb(connection.name), enabled: true })).status, 'ALREADY_CAPTURED');
  await assert.rejects(captureRadarOriginal({ entry: { ...entry, firstDetectedPrice: 101 }, connection, enabled: true }), /IMMUTABLE_CONFLICT/);
});
test('concurrent writes for one signal insert only once', async () => {
  const item = { ...entry, _id: 'concurrent' };
  const outcomes = await Promise.all(Array.from({ length: 10 }, () => captureRadarOriginal({ entry: item, connection, enabled: true })));
  assert.equal(outcomes.filter(x => x.status === 'CAPTURED').length, 1);
  assert.equal(outcomes.filter(x => x.status === 'ALREADY_CAPTURED').length, 9);
});
test('different signal identifiers do not collide', async () => {
  assert.equal((await captureRadarOriginal({ entry: { ...entry, _id: 'other' }, connection, enabled: true })).status, 'CAPTURED');
});
test('snapshot does not persist arbitrary data or secrets in the analysis input', () => {
  const payload = JSON.stringify(buildRadarOriginalCapture({ ...entry, token: 'TEST_SECRET_DO_NOT_STORE' }));
  assert.doesNotMatch(payload, /TEST_SECRET_DO_NOT_STORE/);
});
test('Spot and Futures remain distinct snapshots', async () => {
  const spot = { ...entry, _id: 'identity-spot', marketType: 'spot' };
  const futures = { ...entry, _id: 'identity-futures', marketType: 'futures' };
  await captureRadarOriginal({ entry: spot, connection, enabled: true });
  await captureRadarOriginal({ entry: futures, connection, enabled: true });
  assert.equal(await connection.db.collection('radar_progressive_originals_v1').countDocuments({}), 5);
});
test('a damaged immutable record is never silently accepted as a retry', async () => {
  const item = { ...entry, _id: 'tamper' };
  await captureRadarOriginal({ entry: item, connection, enabled: true });
  const collection = connection.db.collection('radar_progressive_originals_v1');
  const row = (await collection.find({}).toArray()).find(x => JSON.parse(x.payload).radarId === 'tamper');
  await collection.updateOne({ _id: row._id }, { $set: { payloadHash: 'corrupted' } });
  await assert.rejects(captureRadarOriginal({ entry: item, connection, enabled: true }), /IMMUTABLE_CONFLICT/);
});
test('database write failure is surfaced to the caller', async () => {
  const disconnected = { readyState: 1, db: { collection: () => ({ insertOne: async () => { throw new Error('offline'); } }) } };
  await assert.rejects(captureRadarOriginal({ entry, connection: disconnected, enabled: true }), /offline/);
});
test('missing exchange or timeframe is not silently filled', () => {
  const s = buildRadarOriginalCapture({ ...entry, exchange: undefined, timeframe: undefined });
  assert.equal(s.exchange, null); assert.equal(s.timeframe, null);
});
test('original evidence survives updated Radar data and can be recovered after reconnect', async () => {
  const radar = connection.model('CaptureRadar', Radar.schema, 'capture_test_radar');
  const item = new radar({ ...entry, _id: undefined, base: 'BTC', reason: 'fixture', expiresAt: new Date('2030-01-01') });
  item.progressiveOriginalCapture = buildRadarOriginalCapture({ ...entry, _id: item._id });
  await item.save();
  await radar.updateOne({ _id: item._id }, { $set: { firstDetectedPrice: 101, executionPlan: { direction: 'SHORT' } } });
  const recovered = await connection.model('CaptureRadar').findById(item._id).lean();
  assert.equal(recovered.progressiveOriginalCapture.detectionPrice, 100);
  assert.equal(recovered.progressiveOriginalCapture.planDirection, 'LONG');
  assert.equal((await captureRadarOriginal({ snapshot: recovered.progressiveOriginalCapture, connection, enabled: true })).status, 'CAPTURED');
  assert.equal((await captureRadarOriginal({ snapshot: recovered.progressiveOriginalCapture, connection, enabled: true })).status, 'ALREADY_CAPTURED');
});
test('tampered embedded snapshots cannot introduce unapproved fields or fabricated ATR', async () => {
  const snapshot = buildRadarOriginalCapture(entry);
  await assert.rejects(captureRadarOriginal({ snapshot: { ...snapshot, token: 'private' }, connection, enabled: true }), /INVALID_SNAPSHOT/);
  await assert.rejects(captureRadarOriginal({ snapshot: { ...snapshot, atr: 2 }, connection, enabled: true }), /INVALID_SNAPSHOT/);
});
