import { BaseAdapter } from './BaseAdapter.js';

export class BinanceAdapter extends BaseAdapter {
  constructor(apiKey, secret) {
    super('binance', apiKey, secret);
  }

  // Binance specific overrides if needed
  async getFuturesPrice(symbol) {
    this.exchange.options['defaultType'] = 'future';
    try {
      const ticker = await this.exchange.fetchTicker(symbol);
      return this.formatResponse(symbol, ticker.last, 'futures');
    } finally {
      this.exchange.options['defaultType'] = 'spot';
    }
  }

  async getAccountBalance() {
    return await this.exchange.fetchBalance();
  }

  /**
   * Fetch Market Analysis Ticker (Price + Change)
   */
  async fetchTickerNormalized(symbol) {
    const ticker = await this.exchange.fetchTicker(symbol);
    return {
      ...this.formatResponse(symbol, ticker.last),
      change24h: ticker.percentage,
      volume: ticker.quoteVolume, // Volume em USDT
      high: ticker.high,
      low: ticker.low
    };
  }

  /**
   * Fetch Derivatives Data Normalized
   */
  async fetchDerivativesNormalized(symbol) {
    const [funding, oi] = await Promise.all([
      this.exchange.fetchFundingRate(symbol),
      this.exchange.fetchOpenInterest(symbol)
    ]);

    return {
      fundingRate: funding.fundingRate * 100, // 0.0001 -> 0.01%
      openInterest: oi.baseUnits,             // BTC units
      openInterestUsd: oi.quoteUnits,        // USD units
      timestamp: Date.now()
    };
  }

  /**
   * Fetch All Tickers Normalized
   */
  async fetchTickersNormalized() {
    const tickers = await this.exchange.fetchTickers();
    const normalized = {};
    for (const [symbol, t] of Object.entries(tickers)) {
      normalized[symbol] = {
        symbol: t.symbol,
        change24h: t.percentage,
        volume: t.quoteVolume,
        source: 'binance'
      };
    }
    return normalized;
  }
}
