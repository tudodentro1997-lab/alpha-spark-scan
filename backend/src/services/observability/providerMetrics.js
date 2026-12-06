const makeCounters = () => ({
  requests: 0,
  success: 0,
  errors: 0,
  timeouts: 0,
  rateLimited: 0,
  latencyMsTotal: 0,
  cacheHit: 0,
  cacheMiss: 0,
  fallbackUsed: 0,
  lastErrorAt: null,
  lastSuccessAt: null,
});

class ProviderMetrics {
  constructor() {
    this.providers = new Map();
  }

  ensure(provider) {
    const key = String(provider || 'unknown').trim().toLowerCase() || 'unknown';
    if (!this.providers.has(key)) this.providers.set(key, makeCounters());
    return this.providers.get(key);
  }

  recordRequest(provider, { ok = false, latencyMs = 0, statusCode = null, timeout = false } = {}) {
    const item = this.ensure(provider);
    item.requests += 1;
    item.latencyMsTotal += Number.isFinite(Number(latencyMs)) ? Number(latencyMs) : 0;
    if (ok) {
      item.success += 1;
      item.lastSuccessAt = new Date().toISOString();
    } else {
      item.errors += 1;
      item.lastErrorAt = new Date().toISOString();
    }
    if (timeout) item.timeouts += 1;
    if (Number(statusCode) === 429) item.rateLimited += 1;
    androsMetrics.recordProvider({
      provider,
      operation: 'provider_adapter',
      market: 'unknown',
      result: ok ? 'success' : (timeout ? 'timeout' : (Number(statusCode) === 429 ? 'rate_limited' : 'error')),
      durationMs: latencyMs,
      statusCode,
      error: timeout ? new Error('timeout') : null
    });
  }

  recordCacheHit(provider) {
    this.ensure(provider).cacheHit += 1;
    androsMetrics.recordCache({ hit: true, operation: `provider:${provider}` });
  }
  recordCacheMiss(provider) {
    this.ensure(provider).cacheMiss += 1;
    androsMetrics.recordCache({ hit: false, operation: `provider:${provider}` });
  }
  recordFallback(provider) { this.ensure(provider).fallbackUsed += 1; }

  snapshot() {
    return Object.fromEntries([...this.providers.entries()].map(([provider, value]) => [provider, {
      ...value,
      averageLatencyMs: value.requests ? Math.round(value.latencyMsTotal / value.requests) : 0,
    }]));
  }

  reset() { this.providers.clear(); }
}

export const providerMetrics = new ProviderMetrics();
export { ProviderMetrics };
import { androsMetrics } from './metrics.js';
