import { BaseAdapter } from './BaseAdapter.js';

export class KrakenAdapter extends BaseAdapter {
  constructor(apiKey, secret) {
    super('kraken', apiKey, secret);
  }

  async getAccountBalance() {
    return await this.exchange.fetchBalance();
  }
}
