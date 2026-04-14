import { BaseAdapter } from './BaseAdapter.js';

export class BinanceAdapter extends BaseAdapter {
  constructor(apiKey, secret) {
    super('binance', apiKey, secret);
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
      fundingRate: funding.fundingRate * 100, 
      openInterest: oi.baseUnits,             
      openInterestUsd: oi.quoteUnits,        
      timestamp: Date.now()
    };
  }
}
