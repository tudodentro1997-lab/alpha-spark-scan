import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSnapshot } from '../services/quant/snapshot.js';
import { candleContentHash, createKronosJobs } from '../services/quant/kronosJobs.js';

const step = 300_000, close = 1_800_000_000_000;
const request = { symbol: 'BTC/USDT', market: 'spot', exchange: 'binance', timeframe: '5m' };
const candles = Array.from({ length: 512 }, (_, i) => ({ time: close - (512 - i) * step, open: 100, high: 102, low: 99, close: 101, volume: 10 }));
const envelope = buildSnapshot({ ...request, source: 'binance:ohlcv', asOf: close + 1, candles });
const pause = () => new Promise(resolve => setTimeout(resolve, 5));
async function finished(jobs, owner, id) {
  for (let i = 0; i < 100; i++) { const value = jobs.get(owner, id); if (!['PENDING','PROCESSING'].includes(value.status)) return value; await pause(); }
  throw new Error('TEST_TIMEOUT');
}
function fixture(options = {}) {
  let now = close + 1, calls = 0, writes = 0;
  const jobs = createKronosJobs({ clock: () => now,
    collect: async () => ({ envelope, collectedAt: close + 1 }),
    analyze: async () => ({ direction: 'LONG', inputContentHash: candleContentHash(candles), contextHash: 'context' }),
    infer: async ({ requestId }) => { calls++; return { requestId, snapshotId: envelope.snapshotId, inputContentHash: candleContentHash(candles),
      lastClosedAt: close, validUntil: close + step, generatedAt: now, mode: 'LIVE_OBSERVER', input: { count: 512 },
      sampling: { paths: 100, horizon: 24 }, identity: { ...request, source: 'binance:ohlcv' }, paths: Array.from({ length: 100 }, () => Array(24).fill(102)) }; },
    persist: async () => { writes++; }, ...options });
  return { jobs, setNow: value => { now = value; }, getCalls: () => calls, getWrites: () => writes };
}

test('available result is persisted before publication and contains real path counts', async () => {
  const f = fixture(), job = f.jobs.enqueue('a', request), value = await finished(f.jobs, 'a', job.id);
  assert.equal(value.status, 'AVAILABLE'); assert.equal(f.getWrites(), 1); assert.equal(value.result.summary.counts.up, 100);
  assert.equal(value.result.convergence, 'ALIGNED'); assert.equal(value.result.operational, false);
});
test('freezes the B plan before inference and persists the same plan hash', async () => {
  let stage = 'start', saved;
  const f = fixture({ analyze: async () => { stage = 'analyzed'; return { direction: 'LONG', inputContentHash: candleContentHash(candles), contextHash: 'context',
    plan: { entry: 101, stop: 95, targets: [110], score: 70 }, engineVersion: 'engine' }; },
    infer: async ({ requestId }) => { assert.equal(stage, 'analyzed'); stage = 'inferred'; return { requestId, snapshotId: envelope.snapshotId,
      inputContentHash: candleContentHash(candles), lastClosedAt: close, validUntil: close + step, generatedAt: close + 2,
      mode: 'LIVE_OBSERVER', input: { count: 512 }, sampling: { paths: 100, horizon: 24 },
      identity: { ...request, source: 'binance:ohlcv' }, paths: Array.from({ length: 100 }, () => Array(24).fill(102)) }; },
    persist: async value => { stage = 'persisted'; saved = value; } });
  f.setNow(close + 2);
  const value = await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id);
  assert.equal(stage, 'persisted'); assert.equal(value.status, 'AVAILABLE');
  assert.equal(value.result.plan.entry, 101); assert.equal(value.result.plan.stop, 95);
  assert.match(value.result.planHash, /^[a-f0-9]{64}$/); assert.equal(saved.planHash, value.result.planHash);
  assert.equal(value.result.closeComparison.intrabarOutcomes, 'UNAVAILABLE_CLOSE_ONLY');
  assert.equal(value.result.analysis.kronos.planHash, value.result.planHash);
  assert.equal(value.result.analysis.kronos.analysisId, value.result.analysis.analysisId);
  assert.equal(value.result.analysis.kronos.status, 'AVAILABLE');
  assert.equal(value.result.analysis.operational, false);
  assert.equal(value.result.pathInterpretation.status, 'AVAILABLE');
  assert.equal(saved.pathInterpretation.up.denominator, 100);
  assert.deepEqual(value.result.analysis.kronos.pathInterpretation, value.result.pathInterpretation);
});
test('plan changes prevent reuse of a cached comparison', async () => {
  let stop = 95;
  const f = fixture({ analyze: async () => ({ direction: 'LONG', inputContentHash: candleContentHash(candles), contextHash: 'context',
    plan: { entry: 101, stop, targets: [110] } }) });
  const first = await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id);
  stop = 94;
  const second = await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id);
  assert.notEqual(first.result.planHash, second.result.planHash); assert.equal(f.getCalls(), 2);
});
test('NO_TRADE never exposes a synthetic entry even when the engine returned incidental levels', async () => {
  const f = fixture({ analyze: async () => ({ direction: 'NO_TRADE', inputContentHash: candleContentHash(candles), contextHash: 'context',
    plan: { entry: 101, stop: 95, targets: [110] } }) });
  const value = await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id);
  assert.equal(value.result.plan.entry, null); assert.equal(value.result.comparison.plan.entry, null);
  assert.deepEqual(value.result.plan.targets, []); assert.equal(value.result.closeComparison.sameDirection, null);
  assert.equal(value.result.convergence, 'UNAVAILABLE');
});
test('job lookup enforces ownership', async () => {
  const f = fixture(), job = f.jobs.enqueue('a', request); await finished(f.jobs, 'a', job.id);
  assert.equal(f.jobs.get('b', job.id), null);
});
test('duplicate pending request shares the same job', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const f = fixture({ collect: async () => { await gate; return { envelope, collectedAt: close + 1 }; } });
  const a = f.jobs.enqueue('a', request), b = f.jobs.enqueue('a', request); assert.equal(a.id, b.id);
  release(); await finished(f.jobs, 'a', a.id);
});
test('different view contexts do not reuse a pending job for the same asset', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const f = fixture({ collect: async () => { await gate; return { envelope, collectedAt: close + 1 }; } });
  const a = f.jobs.enqueue('a', { ...request, viewContextId: 'a'.repeat(32) });
  const again = f.jobs.enqueue('a', { ...request, viewContextId: 'a'.repeat(32) });
  const b = f.jobs.enqueue('a', { ...request, viewContextId: 'b'.repeat(32) });
  assert.equal(a.id, again.id); assert.notEqual(a.id, b.id); assert.equal(b.viewContextId, 'b'.repeat(32));
  assert.throws(() => f.jobs.enqueue('a', { ...request, viewContextId: '../bad' }), /INVALID_REQUEST/);
  release(); await finished(f.jobs, 'a', a.id); await finished(f.jobs, 'a', b.id);
});
test('cache avoids resampling while fresh and hides expired result', async () => {
  const f = fixture(); await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id);
  const second = await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id);
  assert.equal(second.status, 'AVAILABLE'); assert.equal(f.getCalls(), 1); assert.equal(f.getWrites(), 1);
  f.setNow(close + step); assert.equal(f.jobs.get('a', second.id).status, 'EXPIRED'); assert.equal(f.jobs.get('a', second.id).result, null);
});
test('expired before inference never samples', async () => {
  const f = fixture(); f.setNow(close + step);
  const value = await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id);
  assert.equal(value.status, 'EXPIRED'); assert.equal(f.getCalls(), 0);
});
test('expired during inference is not persisted or shown', async () => {
  let f; f = fixture({ infer: async () => { f.setNow(close + step); return {}; } });
  const value = await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id);
  assert.equal(value.status, 'EXPIRED'); assert.equal(f.getWrites(), 0);
});
test('a valid forecast finishing late is retained as history but never published as current', async () => {
  let f, saved;
  f = fixture({ infer: async ({ requestId }) => { f.setNow(close + step + 1); return { requestId, snapshotId: envelope.snapshotId,
    inputContentHash: candleContentHash(candles), lastClosedAt: close, validUntil: close + step, generatedAt: close + step + 1,
    mode: 'LIVE_OBSERVER', input: { count: 512 }, sampling: { paths: 100, horizon: 24 },
    identity: { ...request, source: 'binance:ohlcv' }, paths: Array.from({ length: 100 }, () => Array(24).fill(102)) }; },
    persist: async value => { saved = value; } });
  const value = await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id);
  assert.equal(value.status, 'EXPIRED'); assert.equal(value.result, null);
  assert.equal(saved.prospectiveEligibility, 'EXPIRED_BEFORE_GENERATION'); assert.equal(saved.paths.length, 100);
  assert.equal(saved.analysis.kronos.status, 'EXPIRED');
});
test('rejects worker timings that claim inference started after it finished', async () => {
  const f = fixture({ infer: async ({ requestId }) => ({ requestId, snapshotId: envelope.snapshotId,
    inputContentHash: candleContentHash(candles), lastClosedAt: close, validUntil: close + step,
    inferenceStartedAt: close + 3, generatedAt: close + 2, mode: 'LIVE_OBSERVER', input: { count: 512 },
    sampling: { paths: 100, horizon: 24 }, identity: { ...request, source: 'binance:ohlcv' },
    paths: Array.from({ length: 100 }, () => Array(24).fill(102)) }) });
  f.setNow(close + 2);
  const value = await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id);
  assert.equal(value.status, 'ERROR'); assert.equal(f.getWrites(), 0);
});
test('mismatched analysis input is refused', async () => {
  const f = fixture({ analyze: async () => ({ direction: 'LONG', inputContentHash: 'bad', contextHash: 'a' }) });
  assert.equal((await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id)).status, 'ERROR'); assert.equal(f.getCalls(), 0);
});
test('worker mismatch is not persisted', async () => {
  const f = fixture({ infer: async () => ({ requestId: 'wrong' }) });
  assert.equal((await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id)).status, 'ERROR'); assert.equal(f.getWrites(), 0);
});
test('a model fingerprint mismatch is not persisted', async () => {
  const f = fixture({ runtimeIdentity: async () => ({ fingerprint: { modelSourceSha256: 'expected' }, settings: {} }) });
  assert.equal((await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id)).status, 'ERROR');
  assert.equal(f.getWrites(), 0);
});
test('changed runtime configuration cannot reuse an older cached result', async () => {
  let version = 'a', calls = 0;
  const f = fixture({ runtimeIdentity: async () => ({ fingerprint: { modelSourceSha256: version }, settings: {} }),
    infer: async ({ requestId }) => { calls++; return { requestId, snapshotId: envelope.snapshotId, inputContentHash: candleContentHash(candles),
      lastClosedAt: close, validUntil: close + step, generatedAt: close + 1, mode: 'LIVE_OBSERVER', input: { count: 512 },
      sampling: { paths: 100, horizon: 24 }, runtimeFingerprint: { modelSourceSha256: version }, identity: { ...request, source: 'binance:ohlcv' },
      paths: Array.from({ length: 100 }, () => Array(24).fill(102)) }; } });
  assert.equal((await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id)).status, 'AVAILABLE');
  version = 'b';
  assert.equal((await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id)).status, 'AVAILABLE');
  assert.equal(calls, 2);
});
test('runtime with unknown effective device disables cache reuse', async () => {
  const f = fixture({ runtimeIdentity: async () => ({ fingerprint: {}, cacheable: false }) });
  assert.equal((await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id)).status, 'AVAILABLE');
  assert.equal((await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id)).status, 'AVAILABLE');
  assert.equal(f.getCalls(), 2);
});
test('persist failure does not publish a result', async () => {
  const f = fixture({ persist: async () => { throw new Error('disk'); } });
  assert.equal((await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id)).status, 'ERROR');
});
test('persisted higher timeframe inputs exclude candles after the decision cutoff', async () => {
  let saved;
  const f = fixture({ collect: async () => ({ envelope, collectedAt: close + 1, contexts: { '1h': [
    { isClosed: true, closeTime: close - 1 }, { isClosed: true, closeTime: close + 1 }, { isClosed: false, closeTime: close - 1 }
  ] } }), persist: async value => { saved = value; } });
  assert.equal((await finished(f.jobs, 'a', f.jobs.enqueue('a', request).id)).status, 'AVAILABLE');
  assert.equal(saved.contextsUsed['1h'].length, 1);
  assert.equal(saved.contextsUsed['1h'][0].closeTime, close - 1);
});
test('rejects research mode and arbitrary client fields', () => {
  const f = fixture(); assert.throws(() => f.jobs.enqueue('a', { ...request, mode: 'RESEARCH' }), /INVALID_REQUEST/);
});
test('queue is bounded', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const f = fixture({ maxPending: 1, collect: async () => { await gate; return { envelope, collectedAt: close + 1 }; } });
  const first = f.jobs.enqueue('a', request); const second = f.jobs.enqueue('b', request);
  assert.throws(() => f.jobs.enqueue('c', request), /QUEUE_FULL/); release();
  await finished(f.jobs, 'a', first.id); await finished(f.jobs, 'b', second.id);
});
test('queued work that ages out never reaches the worker', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  let f; f = fixture({ analyze: async () => { await gate; return { direction: 'LONG', inputContentHash: candleContentHash(candles), contextHash: 'context' }; } });
  const first = f.jobs.enqueue('a', request), second = f.jobs.enqueue('b', request);
  await pause(); f.setNow(close + step); release();
  assert.equal((await finished(f.jobs, 'a', first.id)).status, 'EXPIRED');
  assert.equal((await finished(f.jobs, 'b', second.id)).status, 'EXPIRED');
  assert.equal(f.getCalls(), 0);
});
