import { BaseAdapter } from './BaseAdapter.js';

export class CoinbaseAdapter extends BaseAdapter {
  constructor(apiKey, secret) {
    super('coinbase', apiKey, secret);
  }

  async getAccountBalance() {
    return await this.exchange.fetchBalance();
  }
}
