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
}
