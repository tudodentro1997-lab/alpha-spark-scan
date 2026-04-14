import { BaseAdapter } from './BaseAdapter.js';

export class BybitAdapter extends BaseAdapter {
  constructor(apiKey, secret) {
    super('bybit', apiKey, secret);
  }

  async fetchTickerNormalized(symbol) {
    const ticker = await this.exchange.fetchTicker(symbol);
    return {
      ...this.formatResponse(symbol, ticker.last),
      change24h: ticker.percentage,
      volume: ticker.quoteVolume, 
      high: ticker.high,
      low: ticker.low
    };
  }

  async fetchDerivativesNormalized(symbol) {
    const [funding, oi] = await Promise.all([
      this.exchange.fetchFundingRate(symbol),
      this.exchange.fetchOpenInterest(symbol)
    ]);

    return {
      fundingRate: (funding.info?.funding_rate ? parseFloat(funding.info.funding_rate) * 100 : funding.fundingRate * 100),
      openInterest: oi.baseUnits || parseFloat(oi.info?.open_interest || 0),
      openInterestUsd: oi.quoteUnits || (parseFloat(oi.info?.open_interest || 0) * (ticker.last || 0)),
      timestamp: Date.now()
    };
  }
}
