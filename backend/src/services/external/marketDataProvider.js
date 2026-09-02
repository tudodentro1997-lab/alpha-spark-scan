import { providerMetrics } from '../observability/providerMetrics.js';

const COINPAPRIKA_BASE = 'https://api.coinpaprika.com/v1';

const firstNumber = (...values) => {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
};

const firstString = (...values) => values.find((value) => typeof value === 'string' && value.trim()) || null;

const validateSearchPayload = (payload) => Array.isArray(payload?.coins) ? payload.coins : null;

export class CoinPaprikaProvider {
  constructor({ fetchJson, baseUrl = COINPAPRIKA_BASE, cacheTtlMs = 30 * 60 * 1000, metrics = providerMetrics } = {}) {
    this.fetchJson = fetchJson;
    this.baseUrl = String(baseUrl || COINPAPRIKA_BASE).replace(/\/+$/, '');
    this.cacheTtlMs = cacheTtlMs;
    this.metrics = metrics;
    this.searchCache = new Map();
    this.detailCache = new Map();
  }

  async resolve(query) {
    if (typeof this.fetchJson !== 'function') return null;
    const normalized = String(query || '').trim();
    if (!normalized) return null;
    const key = normalized.toLowerCase();
    const cached = this.searchCache.get(key);
    if (cached && Date.now() - cached.timestamp < this.cacheTtlMs) {
      this.metrics.recordCacheHit('coinpaprika');
      return cached.data;
    }
    this.metrics.recordCacheMiss('coinpaprika');

    const payload = await this.fetchJson(`${this.baseUrl}/search?q=${encodeURIComponent(normalized)}&c=currencies&limit=10`);
    const coins = validateSearchPayload(payload);
    if (!coins?.length) return null;
    const exactName = coins.filter((coin) => String(coin.name || '').trim().toLowerCase() === key);
    const exactSymbol = coins.filter((coin) => String(coin.symbol || '').trim().toLowerCase() === key);
    const found = exactName.length === 1 ? exactName[0]
      : exactSymbol.length === 1 ? exactSymbol[0]
        : coins.length === 1 ? coins[0] : null;
    if (!found?.id || !found.symbol || !found.name) return null;
    const result = {
      id: String(found.id),
      symbol: String(found.symbol).toLowerCase(),
      name: String(found.name),
      market_cap_rank: Number.isFinite(Number(found.rank)) ? Number(found.rank) : null,
      resolution: 'coinpaprika_exact_match',
      provider: 'coinpaprika',
      source: 'CoinPaprika',
      fallbackUsed: true,
      isEstimated: true,
    };
    this.searchCache.set(key, { timestamp: Date.now(), data: result });
    return result;
  }

  async fetchDetail(ref = {}) {
    if (typeof this.fetchJson !== 'function' || !ref?.id) return null;
    const key = String(ref.id);
    const cached = this.detailCache.get(key);
    if (cached && Date.now() - cached.timestamp < this.cacheTtlMs) {
      this.metrics.recordCacheHit('coinpaprika');
      return cached.data;
    }
    this.metrics.recordCacheMiss('coinpaprika');
    const [coin, ticker] = await Promise.all([
      this.fetchJson(`${this.baseUrl}/coins/${encodeURIComponent(key)}`),
      this.fetchJson(`${this.baseUrl}/tickers/${encodeURIComponent(key)}?quotes=USD`),
    ]);
    if (!coin?.id || !ticker?.id) return null;
    const quote = ticker.quotes?.USD || {};
    const website = firstString(coin.links?.website?.[0], coin.links?.website);
    const sourceCode = Array.isArray(coin.links?.source_code) ? coin.links.source_code : [];
    const detail = {
      id: String(coin.id),
      symbol: String(coin.symbol || ref.symbol || '').toLowerCase(),
      name: String(coin.name || ref.name || ''),
      description: { en: String(coin.description || '') },
      categories: Array.isArray(coin.tags) ? coin.tags.map((tag) => tag?.name || tag).filter(Boolean).slice(0, 10) : [],
      image: { small: coin.logo || null },
      links: {
        homepage: website ? [website] : [],
        whitepaper: [],
        repos_url: { github: sourceCode },
      },
      platforms: {},
      genesis_date: null,
      market_data: {
        current_price: { usd: firstNumber(quote.price) },
        market_cap: { usd: firstNumber(quote.market_cap) },
        fully_diluted_valuation: { usd: firstNumber(quote.market_cap, ticker.max_supply && quote.price ? Number(ticker.max_supply) * Number(quote.price) : null) },
        circulating_supply: firstNumber(ticker.circulating_supply),
        total_supply: firstNumber(ticker.total_supply),
        max_supply: firstNumber(ticker.max_supply),
        total_volume: { usd: firstNumber(quote.volume_24h) },
        price_change_percentage_24h: firstNumber(quote.percent_change_24h),
        price_change_percentage_7d: firstNumber(quote.percent_change_7d),
        price_change_percentage_30d: firstNumber(quote.percent_change_30d),
        ath: { usd: null },
        ath_change_percentage: { usd: null },
        ath_date: { usd: null },
      },
      community_data: {},
      developer_data: null,
      tickers: [],
      _providerMeta: {
        provider: 'coinpaprika',
        source: 'CoinPaprika',
        fallbackUsed: true,
        isEstimated: true,
        timestamp: Date.now(),
      },
    };
    this.detailCache.set(key, { timestamp: Date.now(), data: detail });
    return detail;
  }
}

export { COINPAPRIKA_BASE };
