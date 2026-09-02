import ccxt from 'ccxt';

export class BaseAdapter {
  constructor(exchangeId, apiKey, secret, password = null) {
    this.exchangeId = exchangeId;
    this.exchange = new ccxt[exchangeId]({
      apiKey,
      secret,
      password,
      enableRateLimit: true,
      options: {
        defaultType: 'spot' // Default to spot, can be overridden per call
      }
    });
  }

  async initialize() {
    try {
      await this.exchange.loadMarkets();
      console.log(`✅ ${this.exchangeId.toUpperCase()} inicializada e mercados carregados.`);
    } catch (error) {
      console.error(`❌ Erro ao inicializar ${this.exchangeId}:`, error.message);
    }
  }

  /**
   * Normalizes symbol (e.g., BTCUSDT -> BTC/USDT)
   */
  normalizeSymbol(symbol) {
    if (!symbol.includes('/')) {
      // Basic heuristic: check if it ends with USDT
      if (symbol.endsWith('USDT')) {
        return symbol.replace('USDT', '/USDT');
      }
    }
    return symbol;
  }

  /**
   * Standard output format
   */
  formatResponse(symbol, price, type = 'spot') {
    return {
      source: this.exchangeId, // Identificador único da exchange
      symbol: this.normalizeSymbol(symbol),
      price: parseFloat(price),
      timestamp: Date.now(),
      type: type,
      fallbackActive: false // Padrão é falso, será alterado pelo Gerenciador
    };
  }

  // --- Market Data ---

  async getPrice(symbol) {
    try {
      const ticker = await this.exchange.fetchTicker(symbol);
      return this.formatResponse(symbol, ticker.last);
    } catch (error) {
      console.warn(`⚠️ [${this.exchangeId}] Erro ao buscar preço de ${symbol}:`, error.message);
      throw error;
    }
  }

  async getOrderBook(symbol, limit = 20) {
    try {
      const ob = await this.exchange.fetchOrderBook(symbol, limit);
      return {
        ...this.formatResponse(symbol, 0),
        bids: ob.bids,
        asks: ob.asks
      };
    } catch (error) {
      console.warn(`⚠️ [${this.exchangeId}] Erro ao buscar orderbook:`, error.message);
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
      console.warn(`⚠️ [${this.exchangeId}] Erro ao buscar candles:`, error.message);
      throw error;
    }
  }

  // --- Trading ---

  async createOrder(symbol, type, side, amount, price = null, params = {}) {
    try {
      const order = await this.exchange.createOrder(symbol, type, side, amount, price, params);
      return order;
    } catch (error) {
      console.error(`❌ [${this.exchangeId}] Erro ao criar ordem:`, error.message);
      throw error;
    }
  }

  async cancelOrder(id, symbol = null) {
    try {
      return await this.exchange.cancelOrder(id, symbol);
    } catch (error) {
      console.error(`❌ [${this.exchangeId}] Erro ao cancelar ordem:`, error.message);
      throw error;
    }
  }

  // --- Futures ---

  async setLeverage(symbol, leverage) {
    try {
      return await this.exchange.setLeverage(leverage, symbol);
    } catch (error) {
      console.error(`❌ [${this.exchangeId}] Erro ao configurar alavancagem:`, error.message);
      throw error;
    }
  }

  async getPositions(symbols = null) {
    try {
      return await this.exchange.fetchPositions(symbols);
    } catch (error) {
      console.error(`❌ [${this.exchangeId}] Erro ao carregar posições:`, error.message);
      throw error;
    }
  }
}
