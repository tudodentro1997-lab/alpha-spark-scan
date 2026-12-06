import ccxt from 'ccxt';
import logger from '../../utils/logger.js';
import { protectObservationClient } from './observationExecutionLock.js';

/**
 * ═══════════════════════════════════════════════════════
 *   BASE EXCHANGE ADAPTER — NEXUS
 *   Interface unificada para Market Data e Execução Física
 * ═══════════════════════════════════════════════════════
 */
export class BaseExchangeAdapter {
  constructor(exchangeId, apiKey, secret, password = null, options = {}) {
    this.exchangeId = exchangeId;
    this.apiKey = apiKey;
    this.secret = secret;
    this.password = password;
    this.isPaper = false;
    const requestedMarket = String(options.marketType || options.defaultType || 'swap').toLowerCase();
    this.marketType = requestedMarket === 'spot' ? 'spot' : 'futures';

    const commonConfig = {
      apiKey,
      secret,
      password,
      enableRateLimit: true,
      timeout: 15000,
      options: {
        defaultType: options.defaultType || (this.marketType === 'spot' ? 'spot' : 'swap'),
        ...options.additionalOptions
      }
    };

    if (process.env.PROXY_URL) {
      commonConfig.proxy = process.env.PROXY_URL;
    }

    // Instanciação segura do cliente CCXT
    this.ccxt = protectObservationClient(new ccxt[exchangeId](commonConfig));
  }

  /**
   * Inicialização e carregamento de mercados da exchange
   */
  async initialize() {
    try {
      await this.ccxt.loadMarkets();
      // Filtragem interna para carregar apenas USDT na memória para otimização de RAM
      if (this.ccxt.markets) {
        const allSymbols = Object.keys(this.ccxt.markets);
        allSymbols.forEach(s => {
          if (!s.includes('USDT')) {
            delete this.ccxt.markets[s];
            const symIdx = this.ccxt.symbols.indexOf(s);
            if (symIdx > -1) this.ccxt.symbols.splice(symIdx, 1);
          }
        });
      }
      logger.info(`✅ [EXCHANGE-ADAPTER] ${this.exchangeId.toUpperCase()} carregado com sucesso.`);
      return true;
    } catch (error) {
      logger.error(`❌ [EXCHANGE-ADAPTER] Falha ao inicializar ${this.exchangeId}: ${error.message}`);
      throw error;
    }
  }

  /**
   * Normalização robusta de símbolos para o padrão unificado da CCXT.
   * Spot usa BTC/USDT; futuros perpétuos usam BTC/USDT:USDT.
   */
  normalizeSymbol(symbol, marketType = this.marketType) {
    if (!symbol) return null;
    let normalized = symbol.toUpperCase().trim().replace(/\s+/g, '').replace(/[-_]/g, '/');
    normalized = normalized.split(':')[0]; // Remove resíduos de pares antigos

    const quotes = ['USDT', 'USDC', 'BUSD'];
    const hasQuote = quotes.some(q => normalized.endsWith(q) && normalized.length > q.length);
    
    if (!normalized.includes('/') && !hasQuote) {
      normalized = `${normalized}/USDT`;
    }

    if (!normalized.includes('/')) {
      for (const q of quotes) {
        if (normalized.endsWith(q) && normalized.length > q.length) {
          normalized = normalized.replace(new RegExp(`${q}$`), `/${q}`);
          break;
        }
      }
    }

    const [base, quote = 'USDT'] = normalized.split('/');
    const isFutures = marketType === 'futures' || marketType === 'future' || marketType === 'swap';

    if (isFutures && !normalized.includes(':')) {
      return `${base}/${quote}:${quote}`;
    }

    return `${base}/${quote}`;
  }

  formatResponse(symbol, price, type = this.marketType) {
    return {
      source: this.exchangeId,
      symbol: this.normalizeSymbol(symbol),
      price: parseFloat(price),
      timestamp: Date.now(),
      type: type,
      fallbackActive: false 
    };
  }

  /**
   * ── MARKET DATA METHODS ──
   */
  async getPrice(symbol) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      const ticker = await this.ccxt.fetchTicker(normalized);
      return this.formatResponse(symbol, ticker.last);
    } catch (error) {
      logger.warn(`⚠️ [${this.exchangeId.toUpperCase()}] Erro ao buscar preço de ${symbol}: ${error.message}`);
      throw error;
    }
  }

  async getCandles(symbol, timeframe = '1h', limit = 100) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      const candles = await this.ccxt.fetchOHLCV(normalized, timeframe, undefined, limit);
      return candles.map(c => ({
        openTime: c[0],
        open: parseFloat(c[1]),
        high: parseFloat(c[2]),
        low: parseFloat(c[3]),
        close: parseFloat(c[4]),
        volume: parseFloat(c[5])
      }));
    } catch (error) {
      logger.warn(`⚠️ [${this.exchangeId.toUpperCase()}] Erro ao buscar candles de ${symbol}: ${error.message}`);
      throw error;
    }
  }

  /**
   * ── EXECUTION CONTRACTS (Métodos abstratos com comportamento padrão) ──
   */
  async setMarginAndLeverage(symbol, marginMode, leverage) {
    const normalized = this.normalizeSymbol(symbol);
    if (this.marketType === 'spot') {
      logger.info(`[${this.exchangeId.toUpperCase()}] Spot não usa margem/alavancagem para ${normalized}. Ignorando ajuste.`);
      return true;
    }
    try {
      try {
        await this.ccxt.setMarginMode(marginMode.toLowerCase() === 'crossed' ? 'cross' : 'isolated', normalized);
      } catch (e) {
        if (!e.message?.includes('No need to change margin type') && !e.message?.includes('already isolated')) {
          logger.warn(`[${this.exchangeId.toUpperCase()}] Não foi possível definir margem ${marginMode} em ${symbol}: ${e.message}`);
        }
      }
      await this.ccxt.setLeverage(leverage, normalized);
      logger.info(`[${this.exchangeId.toUpperCase()}] Margem (${marginMode}) e Alavancagem (${leverage}x) alinhadas para ${normalized}`);
      return true;
    } catch (error) {
      logger.warn(`[${this.exchangeId.toUpperCase()}] Erro ao definir margem/alavancagem em ${symbol}: ${error.message}`);
      return false;
    }
  }

  async createMarketOrder(symbol, side, amount, clientOrderId, extraParams = {}) {
    throw new Error('Método createMarketOrder deve ser implementado no adaptador concreto.');
  }

  async createConditionalStopOrder(symbol, side, stopPrice, amount, clientOrderId, isClosePosition) {
    throw new Error('Método createConditionalStopOrder deve ser implementado no adaptador concreto.');
  }

  async createConditionalLimitOrder(symbol, side, price, amount, clientOrderId) {
    throw new Error('Método createConditionalLimitOrder deve ser implementado no adaptador concreto.');
  }

  async cancelOrdersBySymbol(symbol, typeFilter) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      if (this.ccxt.has['cancelAllOrders']) {
        await this.ccxt.cancelAllOrders(normalized);
        logger.info(`[${this.exchangeId.toUpperCase()}] Todas as ordens canceladas para ${normalized}`);
        return true;
      } else {
        const orders = await this.ccxt.fetchOpenOrders(normalized);
        for (const order of orders) {
          await this.ccxt.cancelOrder(order.id, normalized).catch(() => null);
        }
        return true;
      }
    } catch (error) {
      logger.error(`[${this.exchangeId.toUpperCase()}] Erro ao cancelar ordens de ${symbol}: ${error.message}`);
      return false;
    }
  }

  async fetchPosition(symbol) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      const positions = await this.ccxt.fetchPositions([normalized]).catch(() => []);
      const pos = positions.find(p => p.symbol === normalized || p.info?.symbol === normalized.replace('/', '').replace(':USDT', ''));
      if (!pos) return { contracts: 0, entryPrice: 0, unrealizedPnl: 0 };
      
      const contracts = Math.abs(parseFloat(pos.contracts ?? pos.size ?? pos.info?.positionAmt ?? pos.info?.size ?? 0));
      const entryPrice = parseFloat(pos.entryPrice ?? pos.info?.entryPrice ?? pos.info?.entry_price ?? 0);
      const unrealizedPnl = parseFloat(pos.unrealizedPnl ?? pos.info?.unRealizedProfit ?? pos.info?.unrealised_pnl ?? 0);
      
      return { contracts, entryPrice, unrealizedPnl, raw: pos };
    } catch (error) {
      logger.warn(`[${this.exchangeId.toUpperCase()}] Erro ao buscar posição de ${symbol}: ${error.message}`);
      return { contracts: 0, entryPrice: 0, unrealizedPnl: 0 };
    }
  }

  async fetchMyTradesNormalized(symbol, since, params = {}) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      const trades = await this.ccxt.fetchMyTrades(normalized, since, params.orderId ? 1000 : 50, params);
      return trades.map(t => ({
        id: t.id,
        orderId: t.order ?? t.info?.orderId,
        symbol: t.symbol,
        timestamp: t.timestamp,
        price: parseFloat(t.price),
        amount: parseFloat(t.amount),
        side: t.side,
        fee: parseFloat(t.fee?.cost || t.info?.commission || 0),
        raw: t
      }));
    } catch (error) {
      logger.warn(`[${this.exchangeId.toUpperCase()}] Erro ao buscar fills de ${symbol}: ${error.message}`);
      return [];
    }
  }

  /**
   * Tratamento de Erros Padronizado do Nexus
   */
  handleCcxtError(error, symbol, operationContext = '') {
    const errMsg = error.message?.toLowerCase() || '';
    const orderSubmission = /^create/i.test(String(operationContext || ''));
    const ambiguousSubmission = orderSubmission && (
      error instanceof ccxt.RequestTimeout ||
      error instanceof ccxt.NetworkError ||
      error instanceof ccxt.ExchangeNotAvailable ||
      /timeout|timed out|econnreset|socket hang up|network error|fetch failed|status unknown|execution status unknown|http 5\d\d/.test(errMsg)
    );
    logger.error(`[${this.exchangeId.toUpperCase()}] Erro crítico em ${operationContext} para ${symbol}: ${error.message}`);
    
    if (ambiguousSubmission) {
      return {
        success: false,
        error: 'EXECUTION_STATUS_UNKNOWN',
        reason: 'A exchange nao confirmou se a ordem foi aceita. Reconciliacao obrigatoria antes de repetir.',
        ambiguous: true,
        retriable: false
      };
    }
    if (error instanceof ccxt.InsufficientFunds || errMsg.includes('insufficient balance') || errMsg.includes('margin_not_enough')) {
      return { success: false, error: 'INSUFFICIENT_MARGIN', reason: 'Margem disponível insuficiente na exchange.' };
    }
    if (error instanceof ccxt.DDoSProtection || errMsg.includes('too many requests') || errMsg.includes('429')) {
      return { success: false, error: 'RATE_LIMIT_EXCEEDED', reason: 'Limite de requisições excedido (HTTP 429).' };
    }
    if (error instanceof ccxt.InvalidOrder || errMsg.includes('order_price_out_of_range') || errMsg.includes('tick size')) {
      return { success: false, error: 'INVALID_PRICE_TICK', reason: 'Preço ou quantidade viola regras decimais de tick size.' };
    }
    if (error instanceof ccxt.AuthenticationError || errMsg.includes('api key') || errMsg.includes('invalid api')) {
      return { success: false, error: 'AUTHENTICATION_FAILED', reason: 'Chave API ou assinatura inválida/expirada.' };
    }
    return { success: false, error: 'EXCHANGE_ERROR', reason: error.message };
  }
}
