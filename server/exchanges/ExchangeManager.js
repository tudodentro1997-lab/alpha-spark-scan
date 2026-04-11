import { BinanceAdapter } from './adapters/BinanceAdapter.js';
import { BybitAdapter } from './adapters/BybitAdapter.js';
import { OKXAdapter } from './adapters/OKXAdapter.js';
import { KrakenAdapter } from './adapters/KrakenAdapter.js';
import { CoinbaseAdapter } from './adapters/CoinbaseAdapter.js';
import { db } from '../db/DatabaseManager.js';

class ExchangeManager {
  constructor() {
    this.adapters = {}; // { exchangeId: adapterInstance }
    this.priorityList = ['binance', 'bybit', 'okx', 'kraken', 'coinbase'];
  }

  async initialize() {
    console.log('🚀 Inicializando Exchange Manager...');
    const savedExchanges = await db.getAllExchanges();
    
    for (const exchangeId of savedExchanges) {
      const creds = await db.getExchangeCredentials(exchangeId);
      if (creds) {
        try {
          let adapter;
          switch (exchangeId) {
            case 'binance':
              adapter = new BinanceAdapter(creds.apiKey, creds.secret);
              break;
            case 'bybit':
              adapter = new BybitAdapter(creds.apiKey, creds.secret);
              break;
            case 'okx':
              adapter = new OKXAdapter(creds.apiKey, creds.secret, creds.password);
              break;
            case 'kraken':
              adapter = new KrakenAdapter(creds.apiKey, creds.secret);
              break;
            case 'coinbase':
              adapter = new CoinbaseAdapter(creds.apiKey, creds.secret);
              break;
            default:
              console.warn(`⚠️ Adaptador para ${exchangeId} não suportado.`);
              continue;
          }

          await adapter.initialize();
          this.adapters[exchangeId] = adapter;
        } catch (error) {
          console.error(`❌ Falha ao carregar ${exchangeId}:`, error.message);
        }
      }
    }
  }

  /**
   * Universal Price Fetcher with Fallback
   */
  async getPrice(symbol) {
    let lastError = null;

    // Try in order of priority
    for (const exchangeId of this.priorityList) {
      const adapter = this.adapters[exchangeId];
      if (!adapter) continue;

      try {
        console.log(`🔍 Buscando preço de ${symbol} na ${exchangeId}...`);
        return await adapter.getPrice(symbol);
      } catch (error) {
        lastError = error;
        console.warn(`⚠️ Falha na ${exchangeId}, tentando próxima...`);
      }
    }

    throw new Error(`Não foi possível obter o preço de ${symbol} em nenhuma corretora disponível. Ultimo erro: ${lastError?.message}`);
  }

  getAdapter(exchangeId) {
    return this.adapters[exchangeId];
  }

  /**
   * Add a new exchange dynamically
   */
  async addExchange(exchangeId, apiKey, secret, password = null) {
    await db.setExchangeCredentials(exchangeId, { apiKey, secret, password });
    // Re-initialize this specific adapter
    // (Simplified for now, in a real app you'd call a specific init method)
    await this.initialize();
  }
}

export const exchangeManager = new ExchangeManager();
