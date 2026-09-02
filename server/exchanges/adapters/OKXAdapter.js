import { BaseAdapter } from './BaseAdapter.js';

export class OKXAdapter extends BaseAdapter {
  constructor(apiKey, secret, password) {
    super('okx', apiKey, secret, password);
  }

  async getAccountBalance() {
    return await this.exchange.fetchBalance();
  }
}
