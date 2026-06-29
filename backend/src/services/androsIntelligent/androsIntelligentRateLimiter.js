import logger from '../../utils/logger.js';

const DEFAULT_PROVIDER_LIMITS = {
  binance: { maxPerMinute: 240, minDelayMs: 120 },
  bybit: { maxPerMinute: 90, minDelayMs: 350 },
  yahoo: { maxPerMinute: 80, minDelayMs: 500 },
  default: { maxPerMinute: 60, minDelayMs: 750 }
};

export class AndrosIntelligentRateLimiter {
  constructor(providerLimits = DEFAULT_PROVIDER_LIMITS) {
    this.providerLimits = providerLimits;
    this.state = new Map();
  }

  getState(provider) {
    const key = String(provider || 'default').toLowerCase();
    if (!this.state.has(key)) {
      this.state.set(key, {
        requests: [],
        lastAt: 0,
        cooldownUntil: 0,
        consecutiveFailures: 0,
        status: 'healthy',
        lastError: null,
        backoffLevel: 0
      });
    }
    return this.state.get(key);
  }

  getLimits(provider) {
    const key = String(provider || 'default').toLowerCase();
    return this.providerLimits[key] || this.providerLimits.default;
  }

  async wait(provider) {
    const limits = this.getLimits(provider);
    const state = this.getState(provider);
    const now = Date.now();

    if (state.cooldownUntil > now) {
      const waitMs = state.cooldownUntil - now;
      logger.warn(`[ANDROS-IA-INTELIGENTE] Provider ${provider} em backoff por ${waitMs}ms.`);
      await sleep(waitMs);
    }

    while (true) {
      const current = Date.now();
      state.requests = state.requests.filter(t => current - t < 60_000);
      const elapsed = current - state.lastAt;
      if (state.requests.length < limits.maxPerMinute && elapsed >= limits.minDelayMs) break;
      await sleep(Math.max(25, Math.min(Math.max(0, limits.minDelayMs - elapsed), 500)));
    }

    state.requests.push(Date.now());
    state.lastAt = Date.now();
  }

  recordSuccess(provider) {
    const state = this.getState(provider);
    state.consecutiveFailures = 0;
    state.backoffLevel = 0;
    state.status = 'healthy';
    state.lastError = null;
  }

  recordFailure(provider, error) {
    const state = this.getState(provider);
    state.consecutiveFailures += 1;
    state.lastError = error?.message || String(error);
    const rateLimited = /429|rate limit|too many|ddos|ban|forbidden/i.test(state.lastError);
    if (rateLimited || state.consecutiveFailures >= 3) {
      state.backoffLevel = Math.min(6, state.backoffLevel + 1);
      state.cooldownUntil = Date.now() + (2 ** state.backoffLevel) * 5_000;
      state.status = 'limited';
    }
  }

  getHealth() {
    return Object.fromEntries([...this.state.entries()].map(([provider, state]) => [provider, {
      status: state.status,
      requestsLastMinute: state.requests.filter(t => Date.now() - t < 60_000).length,
      cooldownUntil: state.cooldownUntil,
      consecutiveFailures: state.consecutiveFailures,
      lastError: state.lastError,
      backoffLevel: state.backoffLevel
    }]));
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, Math.max(0, ms)));
}

export const androsIntelligentRateLimiter = new AndrosIntelligentRateLimiter();
