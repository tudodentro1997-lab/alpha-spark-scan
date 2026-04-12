import { BaseAdapter } from './BaseAdapter.js';

export class BybitAdapter extends BaseAdapter {
  constructor(apiKey, secret) {
    super('bybit', apiKey, secret);
  }

  async getAccountBalance() {
    return await this.exchange.fetchBalance();
  }

  /**
   * Fetch Market Analysis Ticker (Price + Change)
   * NORMALIZAÇÃO: Bybit usa 'lastPrice' e 'turnover24h'
   */
  async fetchTickerNormalized(symbol) {
    const ticker = await this.exchange.fetchTicker(symbol);
    return {
      ...this.formatResponse(symbol, ticker.last),
      change24h: ticker.percentage,
      volume: ticker.quoteVolume, // CCXT já mapeia quoteVolume para turnover24h na Bybit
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
      fundingRate: (funding.info?.funding_rate ? parseFloat(funding.info.funding_rate) * 100 : funding.fundingRate * 100),
      openInterest: oi.baseUnits || parseFloat(oi.info?.open_interest || 0),
      openInterestUsd: oi.quoteUnits || (parseFloat(oi.info?.open_interest || 0) * (oi.info?.last_price || 0)),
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
        volume: t.quoteVolume, // CCXT já traz quoteVolume (turnover)
        source: 'bybit'
      };
    }
    return normalized;
  }
}
