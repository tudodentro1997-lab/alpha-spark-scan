import { BaseAdapter } from './BaseAdapter.js';

export class BybitAdapter extends BaseAdapter {
  constructor(apiKey, secret) {
    super('bybit', apiKey, secret);
  }

  async getAccountBalance() {
    return await this.exchange.fetchBalance();
  }
}
