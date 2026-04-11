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

  /**
   * Get 24h Tickers and calculate Top Movers
   */
  async getTopMovers() {
    const binance = this.adapters['binance'];
    if (!binance) {
      return { gainers: [], losers: [] };
    }

    try {
      // Fetch 24h tickers from public API if authenticated or using a safe method
      // For this implementation, we'll try to fetch top movers from binance
      const tickers = await binance.exchange.fetchTickers();
      const list = Object.values(tickers)
        .filter(t => t.symbol.endsWith('/USDT'))
        .sort((a, b) => b.percentage - a.percentage);

      return {
        gainers: list.slice(0, 5).map(t => ({ symbol: t.symbol.split('/')[0], change: t.percentage })),
        losers: list.slice(-5).reverse().map(t => ({ symbol: t.symbol.split('/')[0], change: t.percentage }))
      };
    } catch (error) {
      console.error('❌ Erro ao buscar Top Movers:', error.message);
      return { gainers: [], losers: [] };
    }
  }
}

export const exchangeManager = new ExchangeManager();
