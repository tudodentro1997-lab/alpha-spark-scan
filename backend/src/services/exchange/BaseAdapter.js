import ccxt from 'ccxt';
import logger from '../../utils/logger.js';

export class BaseAdapter {
  constructor(exchangeId, apiKey, secret, password = null) {
    this.exchangeId = exchangeId;
    this.exchange = new ccxt[exchangeId]({
      apiKey,
      secret,
      password,
      enableRateLimit: true,
      options: {
        defaultType: 'spot' 
      }
    });
  }

  async initialize() {
    try {
      await this.exchange.loadMarkets();
      logger.info(`✅ [EXCHANGE] ${this.exchangeId.toUpperCase()} inicializada.`);
    } catch (error) {
      logger.error(`❌ [EXCHANGE] Erro ao inicializar ${this.exchangeId}: ${error.message}`);
    }
  }

  normalizeSymbol(symbol) {
    if (!symbol.includes('/')) {
      if (symbol.endsWith('USDT')) {
        return symbol.replace('USDT', '/USDT');
      }
    }
    return symbol;
  }

  formatResponse(symbol, price, type = 'spot') {
    return {
      source: this.exchangeId,
      symbol: this.normalizeSymbol(symbol),
      price: parseFloat(price),
      timestamp: Date.now(),
      type: type,
      fallbackActive: false 
    };
  }

  async getPrice(symbol) {
    try {
      const ticker = await this.exchange.fetchTicker(symbol);
      return this.formatResponse(symbol, ticker.last);
    } catch (error) {
      logger.warn(`⚠️ [${this.exchangeId}] Erro ao buscar preço de ${symbol}: ${error.message}`);
      throw error;
    }
  }

  async getCandles(symbol, timeframe = '1h', limit = 100) {
    try {
      const candles = await this.exchange.fetchOHLCV(symbol, timeframe, undefined, limit);
      return candles.map(c => ({
        openTime: c[0],
        open: parseFloat(c[1]),
        high: parseFloat(c[2]),
        low: parseFloat(c[3]),
        close: parseFloat(c[4]),
        volume: parseFloat(c[5])
      }));
    } catch (error) {
      logger.warn(`⚠️ [${this.exchangeId}] Erro ao buscar candles: ${error.message}`);
      throw error;
    }
  }
}
