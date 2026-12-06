class AnalysisCache {
  constructor(ttl = 60000) { // Default 1 minute
    this.cache = new Map();
    this.ttl = ttl;
  }

  get(key, { notBefore = null } = {}) {
    const cached = this.cache.get(key);
    if (!cached) return null;

    if (Date.now() > cached.expiry || (notBefore !== null && (!Number.isFinite(cached.createdAt) || cached.createdAt < notBefore))) {
      this.cache.delete(key);
      return null;
    }

    return cached.data;
  }

  set(key, data, { createdAt = Date.now() } = {}) {
    const current = this.cache.get(key);
    if (current && Number.isFinite(current.createdAt) && current.createdAt > createdAt) return;
    this.cache.set(key, {
      data,
      createdAt,
      expiry: Date.now() + this.ttl
    });
  }

  clear() {
    this.cache.clear();
  }
}

export function buildManualAnalysisCacheKey({ symbol, market, exchange, source }) {
  return JSON.stringify(['manual-v2', String(exchange || '').toLowerCase(), String(market || '').toLowerCase(), String(symbol || '').toUpperCase(), String(source || '')]);
}

export const analysisCache = new AnalysisCache();
