import { BinanceAdapter } from './binance.js';
import { BybitAdapter } from './bybit.js';
import { Exchange } from '../../models/Exchange.js';
import { decrypt, encrypt } from '../../utils/encryption.js';
import logger from '../../utils/logger.js';

class ExchangeService {
  constructor() {
    this.adapters = {};
    this.priorityList = ['binance', 'bybit'];
  }

  async initialize() {
    logger.info('🚀 Inicializando Exchange Service...');
    
    // Fallback bases always initialized in public mode if no keys
    const mandatory = ['binance', 'bybit'];
    
    for (const exchangeId of mandatory) {
      try {
        const stored = await Exchange.findOne({ exchangeId });
        const apiKey = stored ? decrypt(stored.apiKey) : null;
        const secret = stored ? decrypt(stored.secret) : null;
        
        let adapter;
        if (exchangeId === 'binance') {
          adapter = new BinanceAdapter(apiKey, secret);
        } else {
          adapter = new BybitAdapter(apiKey, secret);
        }

        await adapter.initialize();
        this.adapters[exchangeId] = adapter;
        
        if (!apiKey) {
          logger.info(`ℹ️ [${exchangeId.toUpperCase()}] Modo PÚBLICO ativo.`);
        }
      } catch (error) {
        logger.error(`❌ Falha ao carregar ${exchangeId}: ${error.message}`);
      }
    }
  }

  /**
   * Smart Fetch with Auto Fallback (Binance -> Bybit)
   */
  async smartFetch(method, symbol, ...args) {
    let lastError = null;
    
    // 1. Primary (Binance)
    const primary = this.adapters['binance'];
    if (primary) {
      try {
        const result = await primary[method](symbol, ...args);
        return { data: result, meta: { source: 'binance', fallback: false } };
      } catch (error) {
        lastError = error;
        logger.warn(`⚠️ [BINANCE] Falha técnica em ${symbol}. Acionando Bybit...`);
      }
    }

    // 2. Fallback (Bybit)
    const fallback = this.adapters['bybit'];
    if (fallback) {
      try {
        const result = await fallback[method](symbol, ...args);
        return { data: result, meta: { source: 'bybit', fallback: true } };
      } catch (error) {
        lastError = error;
      }
    }

    throw new Error(`Resiliência esgotada para ${symbol}: ${lastError?.message}`);
  }

  async getPrice(symbol) {
    const res = await this.smartFetch('getPrice', symbol);
    return res.data;
  }

  async getTopMovers() {
    try {
      const response = await this.smartFetch('fetchTickersNormalized', '');
      const tickers = response.data;
      
      const list = Object.values(tickers)
        .filter(t => t.symbol && t.symbol.endsWith('/USDT'))
        .sort((a, b) => (b.change24h || 0) - (a.change24h || 0));

      return {
        gainers: list.slice(0, 5).map(t => ({ symbol: t.symbol.split('/')[0], change: t.change24h, source: t.source })),
        losers: list.slice(-5).reverse().map(t => ({ symbol: t.symbol.split('/')[0], change: t.change24h, source: t.source })),
        source: response.meta.source
      };
    } catch (error) {
      logger.error(`❌ Erro em Top Movers: ${error.message}`);
      return { gainers: [], losers: [], error: error.message };
    }
  }

  getAdapter(id) {
    return this.adapters[id];
  }
}

export const exchangeService = new ExchangeService();
