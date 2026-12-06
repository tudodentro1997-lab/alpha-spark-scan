import { createHash } from 'node:crypto';
import { z } from 'zod';

const text = z.string().max(1000);
const items = z.array(text).max(8);
const opinionSchema = z.object({ version: z.literal(1), status: z.literal('AVAILABLE'), operational: z.literal(false),
  snapshotId: z.string(), marketSnapshotId: z.string(), asOf: z.number().finite(), validUntil: z.number().finite(),
  verdict: z.enum(['FAVORABLE', 'NEUTRAL', 'CAUTION']), favorable: items, contrary: items, risks: items,
  contradictions: items, missingData: items, invalidations: items, evidenceRefs: items,
  framework: text, model: text, durationMs: z.number().finite().nonnegative(),
  usage: z.object({ calls: z.number().int().min(0).max(2), tokens: z.number().int().nonnegative(), cost: z.number().nonnegative().nullable(), reservedCostUpperBound: z.number().finite().nonnegative().nullable().optional() }).strict() }).strict();

export function buildAdvisoryRequest(analysis, chart) {
  const last = Object.fromEntries(Object.entries(chart.series).map(([key, values]) => [key, values.at(-1)]));
  const asOf = Math.floor(chart.asOf / 60000) * 60000;
  const plan = analysis.tradePlan || {}, levels = analysis.executionPlan?.levels || {};
  const price = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
  const payload = JSON.stringify({ marketSnapshotId: chart.snapshotId,
    identity: { symbol: chart.symbol, exchange: chart.exchange, market: chart.market, timeframe: chart.timeframe, source: chart.source },
    asOf, validUntil: asOf + 120000, candles: chart.candles.slice(-500),
    indicators: { provider: 'talib', engineVersion: chart.engineVersion, historyCandles: chart.candles.length, values: last },
    technical: { direction: analysis.rawSignal ?? null, score: analysis.score100 ?? analysis.confidenceScore ?? null,
      regime: analysis.marketRegime?.dominantRegime ?? null, setup: analysis.setupType ?? null,
      blockers: analysis.executionBlockers || [], stage: analysis.signalStage ?? null,
      plan: { entry: price(plan.entry?.price ?? levels.entry), stopLoss: price(plan.stop?.price ?? levels.stopLoss),
        targets: (plan.targets || []).slice(0, 3).map(target => ({ level: target.level, price: price(target.price), source: String(target.source || 'UNKNOWN').slice(0, 80) })),
        executionApproved: plan.planExecutionApproved === true } } });
  return { version: 1, snapshotId: createHash('sha256').update(payload).digest('hex'), payload };
}

export function validateAdvisory(raw, request, now = Date.now()) {
  const result = opinionSchema.parse(raw), input = JSON.parse(request.payload);
  if (result.snapshotId !== request.snapshotId || result.marketSnapshotId !== input.marketSnapshotId ||
      result.asOf !== input.asOf || result.validUntil !== input.validUntil || now > result.validUntil || now < result.asOf ||
      !result.evidenceRefs.length || result.evidenceRefs.some(ref => !['technical', 'indicators', 'candles', 'identity'].includes(ref))) throw new Error('ADVISORY_IDENTITY_OR_VALIDITY_MISMATCH');
  return result;
}

export function createAdvisoryClient({ fetchImpl = fetch } = {}) {
  const cache = new Map(), pending = new Map();
  return async function review(analysis, chart, env = process.env) {
    const unavailable = reason => ({ version: 1, status: 'UNAVAILABLE', operational: false, marketSnapshotId: chart?.snapshotId ?? null, reason });
    if (env.TRADINGAGENTS_ENABLED !== 'true') return unavailable('DISABLED');
    if (!chart || chart.provider !== 'talib') return unavailable('OFFICIAL_TALIB_SNAPSHOT_REQUIRED');
    if (chart.confirmed !== true) return unavailable('UNCONFIRMED_SNAPSHOT');
    if (Date.now() > chart.asOf + 120000 || Date.now() < chart.asOf) return unavailable('SNAPSHOT_EXPIRED_OR_HISTORICAL');
    const token = env.TRADINGAGENTS_INTERNAL_TOKEN || '', port = Number(env.TRADINGAGENTS_PORT || 8093);
    if (token.length < 32 || !Number.isInteger(port) || port < 1024 || port > 65535) return unavailable('INTERNAL_SERVICE_NOT_CONFIGURED');
    const request = buildAdvisoryRequest(analysis, chart), key = request.snapshotId;
    if (cache.has(key)) return structuredClone(cache.get(key));
    if (pending.has(key)) return structuredClone(await pending.get(key));
    if (pending.size >= 1) return unavailable('BUSY');
    const task = (async () => {
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 22000);
      try {
        const response = await fetchImpl(`http://127.0.0.1:${port}/v1/advisory`, { method: 'POST', redirect: 'error',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(request), signal: controller.signal });
        if (!response.ok) return unavailable('SERVICE_UNAVAILABLE');
        let bytes = 0; const chunks = [];
        for await (const chunk of response.body) { bytes += chunk.length; if (bytes > 32000) { controller.abort(); return unavailable('INVALID_RESPONSE'); } chunks.push(Buffer.from(chunk)); }
        const raw = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (raw.status !== 'AVAILABLE') return unavailable('REVIEW_UNAVAILABLE');
        const result = validateAdvisory(raw, request);
        cache.set(key, result); while (cache.size > 64) cache.delete(cache.keys().next().value);
        return result;
      } catch { return unavailable('REVIEW_TIMEOUT_OR_INVALID'); }
      finally { clearTimeout(timer); }
    })();
    pending.set(key, task);
    try { return structuredClone(await task); } finally { pending.delete(key); }
  };
}

export const reviewSignalSnapshot = createAdvisoryClient();
