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
    this.currentSource = 'binance'; // Controle de consistência
  }

  async initialize() {
    console.log('🚀 Inicializando Exchange Manager...');
    const savedExchanges = await db.getAllExchanges();
    
    // Lista de exchanges fundamentais que devem SEMPRE estar disponíveis para dados públicos
    const fallbackBases = ['binance', 'bybit']; 
    const allToInit = [...new Set([...fallbackBases, ...savedExchanges])];

    for (const exchangeId of allToInit) {
      const creds = await db.getExchangeCredentials(exchangeId);
      
      try {
        let adapter;
        switch (exchangeId) {
          case 'binance':
            adapter = new BinanceAdapter(creds?.apiKey || null, creds?.secret || null);
            break;
          case 'bybit':
            adapter = new BybitAdapter(creds?.apiKey || null, creds?.secret || null);
            break;
          case 'okx':
            adapter = new OKXAdapter(creds?.apiKey, creds?.secret, creds?.password);
            break;
          case 'kraken':
            adapter = new KrakenAdapter(creds?.apiKey, creds?.secret);
            break;
          case 'coinbase':
            adapter = new CoinbaseAdapter(creds?.apiKey, creds?.secret);
            break;
          default:
            console.warn(`⚠️ Adaptador para ${exchangeId} não suportado.`);
            continue;
        }

        await adapter.initialize();
        this.adapters[exchangeId] = adapter;
        
        if (!creds || !creds.apiKey) {
          console.info(`ℹ️ [${exchangeId.toUpperCase()}] Inicializada em modo PÚBLICO (sem chaves).`);
        }
      } catch (error) {
        console.error(`❌ Falha ao carregar ${exchangeId}:`, error.message);
      }
    }
  }


  /**
   * Smart Fetch with Automatic Fallback and Consistency
   * @param {string} method - Adapter method name (e.g., 'fetchTickerNormalized')
   * @param {string} symbol - Token symbol
   * @param {Array} args - Additional arguments
   */
  async smartFetch(method, symbol, ...args) {
    let lastError = null;
    
    // 1. Tentar fonte primária (Binance)
    const primaryId = 'binance';
    const primary = this.adapters[primaryId];
    if (primary) {
      try {
        const result = await primary[method](symbol, ...args);
        return { 
          data: result, 
          meta: { fallbackActive: false, source: primaryId } 
        };
      } catch (error) {
        lastError = error;
        console.warn(`⚠️ [${primaryId.toUpperCase()}] Falha técnica: ${error.message}. Acionando resiliência...`);
      }
    }

    // 2. Tentar Fallback (Bybit)
    const fallbackId = 'bybit';
    const fallback = this.adapters[fallbackId];
    if (fallback) {
      try {
        console.info(`✅ [FALLBACK] Servindo dados de ${symbol} via ${fallbackId.toUpperCase()}`);
        const result = await fallback[method](symbol, ...args);
        return { 
          data: result, 
          meta: { fallbackActive: true, source: fallbackId } 
        };
      } catch (error) {
        lastError = error;
        console.error(`❌ [${fallbackId.toUpperCase()}] Fallback também falhou.`);
      }
    }

    throw new Error(`Sistema de resiliência esgotado para ${symbol}. Erro: ${lastError?.message}`);
  }

  /**
   * Universal Price Fetcher with Fallback
   */
  async getPrice(symbol) {
    const response = await this.smartFetch('getPrice', symbol);
    return response.data; // Return raw data for internal backward compatibility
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
   * Get 24h Tickers and calculate Top Movers with Fallback
   */
  async getTopMovers() {
    try {
      // Usar a estrutura de fallback para buscar tickers
      const response = await this.smartFetch('fetchTickersNormalized', ''); // Symbol '' in CCXT usually fetches all
      const tickers = response.data;
      
      const list = Object.values(tickers)
        .filter(t => t.symbol && t.symbol.endsWith('/USDT'))
        .sort((a, b) => (b.change24h || 0) - (a.change24h || 0));

      return {
        gainers: list.slice(0, 5).map(t => ({ 
          symbol: t.symbol.split('/')[0], 
          change: t.change24h,
          source: t.source 
        })),
        losers: list.slice(-5).reverse().map(t => ({ 
          symbol: t.symbol.split('/')[0], 
          change: t.change24h,
          source: t.source
        })),
        fallbackActive: response.meta.fallbackActive,
        source: response.meta.source
      };
    } catch (error) {

      console.error('❌ Erro crítico ao buscar Top Movers:', error.message);
      return { gainers: [], losers: [], error: error.message };
    }
  }
}

export const exchangeManager = new ExchangeManager();
