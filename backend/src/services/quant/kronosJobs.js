import { createHash, randomUUID } from 'node:crypto';
import { validateKronosSnapshot, summarizeKronosPaths, compareKronosDirection, compareClosePathsToPlan, freezeKronosPlan, kronosHorizonMinutes, interpretKronosPaths } from './kronosScenarios.js';
import { calcATR } from '../analysis/indicators.js';

export function candleContentHash(candles) {
  const hash = createHash('sha256');
  for (const candle of candles) {
    const row = Buffer.alloc(48);
    row.writeBigInt64BE(BigInt(candle.time), 0);
    ['open', 'high', 'low', 'close', 'volume'].forEach((field, i) => row.writeDoubleBE(candle[field], 8 + i * 8));
    hash.update(row);
  }
  return hash.digest('hex');
}

// The queue is process-local and bounded. No job can authorize or execute a trade.
export function createKronosJobs({ collect, analyze, infer, persist, runtimeIdentity = async () => null, onRuntimeMismatch = () => {}, clock = Date.now, maxPending = 3, maxJobs = 100 }) {
  const jobs = new Map(), pendingByKey = new Map(), cache = new Map(), queue = [];
  let running = false;
  const publicJob = job => {
    const value = { id: job.id, status: job.status, createdAt: job.createdAt, symbol: job.symbol,
      market: job.market, exchange: job.exchange, timeframe: job.timeframe, error: job.error || null,
      viewContextId: job.viewContextId || null, result: job.result || null };
    if (value.status === 'AVAILABLE' && clock() >= job.validUntil) { value.status = 'EXPIRED'; value.result = null; }
    return value;
  };
  const keyFor = (owner, request) => JSON.stringify([owner, request.symbol, request.market, request.exchange, request.timeframe, request.viewContextId || null]);
  function enqueue(owner, request) {
    if (typeof owner !== 'string' || !owner || !request || !/^[A-Z0-9][A-Z0-9/_.:-]{1,39}$/.test(request.symbol) ||
        !['spot', 'futures'].includes(request.market) || !['binance', 'bybit'].includes(request.exchange) ||
        !['5m', '15m', '1h', '4h'].includes(request.timeframe) ||
        (request.viewContextId != null && (typeof request.viewContextId !== 'string' || !/^[a-f0-9]{32}$/.test(request.viewContextId))) ||
        Object.keys(request).some(k => !['symbol','market','exchange','timeframe','viewContextId'].includes(k))) throw new Error('INVALID_REQUEST');
    const key = keyFor(owner, request);
    const previous = pendingByKey.get(key);
    if (previous) return publicJob(previous);
    for (const [id, old] of jobs) {
      if (jobs.size < maxJobs) break;
      if (!['PENDING', 'PROCESSING'].includes(old.status)) jobs.delete(id);
    }
    if (queue.length >= maxPending || jobs.size >= maxJobs) throw new Error('QUEUE_FULL');
    const job = { id: randomUUID(), owner, key, ...request, status: 'PENDING', createdAt: clock() };
    jobs.set(job.id, job); pendingByKey.set(key, job); queue.push(job);
    void drain();
    return publicJob(job);
  }
  async function drain() {
    if (running) return;
    running = true;
    try {
      while (queue.length) {
        const job = queue.shift();
        job.status = 'PROCESSING';
        try {
          const history = await collect(job);
          const { snapshot, lastClosedAt, validUntil, referencePrice } = validateKronosSnapshot(history.envelope, { now: clock() });
          job.validUntil = validUntil;
          const contentHash = candleContentHash(snapshot.candles);
          const comparison = await analyze({ job, history, snapshot, contentHash });
          validateKronosSnapshot(history.envelope, { now: clock() });
          if (!comparison || comparison.inputContentHash !== contentHash || typeof comparison.contextHash !== 'string') throw new Error('ANDROS_IDENTITY_MISMATCH');
          const frozen = freezeKronosPlan({ ...comparison.plan, direction: comparison.direction, stage: comparison.stage },
            { analysisId: comparison.contextHash, snapshotId: history.envelope.snapshotId, asOf: lastClosedAt });
          const planFrozenAt = clock();
          const runtime = await runtimeIdentity();
          validateKronosSnapshot(history.envelope, { now: clock() });
          const cacheKey = `${history.envelope.snapshotId}:${comparison.contextHash}:${frozen.planHash}:${JSON.stringify(runtime)}:path-interpretation-v1`;
          let result = runtime?.cacheable === false ? null : cache.get(cacheKey);
          if (!result || clock() >= result.validUntil) {
            const output = await infer({ envelope: history.envelope, requestId: job.id });
            if (output.requestId !== job.id || output.snapshotId !== history.envelope.snapshotId ||
                output.inputContentHash !== contentHash || output.lastClosedAt !== lastClosedAt || output.validUntil !== validUntil ||
                output.mode !== 'LIVE_OBSERVER' || output.input?.count !== 512 || output.sampling?.paths !== 100 || output.sampling?.horizon !== 24 ||
                !Number.isFinite(output.generatedAt) || output.generatedAt < lastClosedAt || output.generatedAt > clock() ||
                (output.inferenceStartedAt != null && (!Number.isSafeInteger(output.inferenceStartedAt) || output.inferenceStartedAt < planFrozenAt || output.inferenceStartedAt > output.generatedAt || output.inferenceStartedAt >= validUntil)) ||
                ['symbol', 'market', 'exchange', 'timeframe', 'source'].some(k => output.identity?.[k] !== snapshot[k])) {
              throw new Error(clock() >= validUntil ? 'SNAPSHOT_EXPIRED' : 'WORKER_IDENTITY_MISMATCH');
            }
            if (runtime && Object.entries(runtime.fingerprint).some(([key, value]) => output.runtimeFingerprint?.[key] !== value)) {
              onRuntimeMismatch();
              throw new Error('WORKER_RUNTIME_MISMATCH');
            }
            const summary = summarizeKronosPaths(output.paths, { referencePrice, horizon: 24, requestedCount: 100 });
            let atr = null;
            try { atr = calcATR(snapshot.candles, 14); } catch { /* Interpretation remains unavailable; inference is unaffected. */ }
            const pathInterpretation = interpretKronosPaths(output.paths, summary, { referencePrice, atr, plan: frozen.plan });
            result = { version: 1, snapshotId: history.envelope.snapshotId, analysisId: comparison.contextHash, inputContentHash: contentHash,
              planHash: frozen.planHash, plan: frozen.plan, planFrozenAt, engineVersion: comparison.engineVersion || null,
              identity: output.identity, firstTime: snapshot.candles[0].time, lastTime: snapshot.candles.at(-1).time,
              lastClosedAt, collectedAt: history.collectedAt, generatedAt: output.generatedAt, inferenceStartedAt: output.inferenceStartedAt || null,
              validUntil, dataTransport: history.dataTransport || null,
              inputCount: 512, referencePrice, inputTransformations: output.input?.normalization || null,
              horizonMinutes: kronosHorizonMinutes(job.timeframe), summary,
              comparison: { ...comparison, plan: frozen.plan }, convergence: compareKronosDirection(comparison.direction, summary),
              closeComparison: compareClosePathsToPlan(output.paths, summary, frozen.plan, referencePrice),
              pathInterpretation,
              intrabarOutcomes: 'UNAVAILABLE_CLOSE_ONLY', sampling: output.sampling,
              runtime: output.runtime, model: output.model, runtimeFingerprint: output.runtimeFingerprint, inferenceTimings: output.timings || null,
              disclaimer: 'Distribuicao dos cenarios gerados; nao representa probabilidade de acerto.', outcome: null, operational: false,
              prospectiveEligibility: output.generatedAt >= validUntil ? 'EXPIRED_BEFORE_GENERATION' : 'UNVERIFIED' };
            result.analysis = { analysisId: result.analysisId, snapshotId: result.snapshotId, engineVersion: result.engineVersion,
              mode: 'ISOLATED_OBSERVER_REPLAY', direction: frozen.plan.direction, score: frozen.plan.score,
              planHash: frozen.planHash, plan: frozen.plan, operational: false,
              kronos: { status: output.generatedAt < validUntil && clock() < validUntil ? 'AVAILABLE' : 'EXPIRED', snapshotId: result.snapshotId, analysisId: result.analysisId, planHash: frozen.planHash,
                identity: result.identity, model: result.model, runtimeFingerprint: result.runtimeFingerprint, sampling: result.sampling,
                inputContentHash: result.inputContentHash, referencePrice: result.referencePrice, lastClosedAt, collectedAt: result.collectedAt,
                inferenceStartedAt: result.inferenceStartedAt, generatedAt: result.generatedAt, validUntil, horizonMinutes: result.horizonMinutes,
                summary: result.summary, closeComparison: result.closeComparison, pathInterpretation: result.pathInterpretation, convergence: result.convergence,
                intrabarOutcomes: result.intrabarOutcomes, inferenceTimings: result.inferenceTimings, operational: false } };
            const contextsUsed = Object.fromEntries(Object.entries(history.contexts || {}).map(([tf, rows]) =>
              [tf, rows.filter(c => c.isClosed === true && c.closeTime <= lastClosedAt)]));
            await persist({ mode: 'LIVE_OBSERVER', recordedAt: clock(), recordedJobId: job.id, snapshotEnvelope: history.envelope,
              contextsUsed, paths: output.paths, ...result });
            if (clock() >= validUntil) throw new Error('STALE_OR_FUTURE_SNAPSHOT');
            if (runtime?.cacheable !== false) cache.set(cacheKey, result);
            while (cache.size > maxJobs) cache.delete(cache.keys().next().value);
          }
          job.result = result; job.status = 'AVAILABLE';
        } catch (error) {
          job.status = /STALE|EXPIRED/.test(error?.message || '') ? 'EXPIRED' : 'ERROR';
          const allowedErrors = ['KRONOS_TIMEOUT', 'KRONOS_WORKER_EXITED', 'KRONOS_RUNTIME_UNAVAILABLE', 'ANDROS_OBSERVER_FAILED',
            'ANDROS_OBSERVER_TIMEOUT', 'HTF_SOURCE_UNVERIFIED', 'INSUFFICIENT_CLOSED_CANDLES', 'HISTORY_IDENTITY_UNVERIFIED', 'INSTRUMENT_NOT_AVAILABLE', 'WORKER_IDENTITY_MISMATCH', 'ANDROS_IDENTITY_MISMATCH'];
          job.error = job.status === 'EXPIRED' ? 'SNAPSHOT_EXPIRED' : allowedErrors.includes(error?.message) ? error.message : 'OBSERVER_UNAVAILABLE';
        } finally { pendingByKey.delete(job.key); }
      }
    } finally { running = false; }
  }
  function get(owner, id) {
    const job = jobs.get(id);
    return job && job.owner === owner ? publicJob(job) : null;
  }
  return { enqueue, get };
}
