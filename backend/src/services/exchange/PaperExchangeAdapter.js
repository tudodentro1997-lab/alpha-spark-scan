import logger from '../../utils/logger.js';

/**
 * ═══════════════════════════════════════════════════════
 *   PAPER EXCHANGE ADAPTER (DECORATOR) — Alpha Spark
 *   Emulação de execução física por exchange em modo simulado
 * ═══════════════════════════════════════════════════════
 */
export class PaperExchangeAdapter {
  constructor(realAdapter) {
    this.realAdapter = realAdapter;
    this.exchangeId = realAdapter.exchangeId;
    this.isPaper = true;
  }

  // ── Delegadores de Conectividade & Market Data ──
  async initialize() {
    return await this.realAdapter.initialize();
  }

  normalizeSymbol(symbol) {
    return this.realAdapter.normalizeSymbol(symbol);
  }

  async getPrice(symbol) {
    return await this.realAdapter.getPrice(symbol);
  }

  async getCandles(symbol, timeframe = '1h', limit = 100) {
    return await this.realAdapter.getCandles(symbol, timeframe, limit);
  }

  /**
   * ── INTERCEPTORES E EMULAÇÃO DE EXECUÇÃO FÍSICA ──
   */
  async setMarginAndLeverage(symbol, marginMode, leverage) {
    const normalized = this.normalizeSymbol(symbol);
    logger.info(`[PAPER-TRADING] [${this.exchangeId.toUpperCase()}] Emulação: Margem ${marginMode} e Alavancagem ${leverage}x ajustadas em ${normalized}`);
    return true;
  }

  async createMarketOrder(symbol, side, amount, clientOrderId, extraParams = {}) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      const ticker = await this.realAdapter.getPrice(normalized);
      const entryPrice = ticker.price;
      const id = `PAPER_${Date.now().toString(36).toUpperCase()}_${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
      
      // Simulação realista de taxas por exchange
      let feeRate = 0.0004; // 0.04% padrão
      if (this.exchangeId === 'bybit') feeRate = 0.00055; // 0.055% Bybit swap taker
      if (this.exchangeId === 'okx') feeRate = 0.0005; // 0.05% OKX swap taker
      
      const feeCost = amount * entryPrice * feeRate;

      logger.info(`[PAPER-TRADING] [${this.exchangeId.toUpperCase()}] Ordem a Mercado Simulada preenchida: ${side.toUpperCase()} ${normalized} | Qtd: ${amount} @ $${entryPrice.toFixed(4)} (Fee: $${feeCost.toFixed(4)})`);

      return {
        success: true,
        orderId: id,
        filled: amount,
        price: entryPrice,
        raw: {
          id,
          symbol: normalized,
          type: 'market',
          side,
          price: entryPrice,
          amount,
          filled: amount,
          fee: { cost: feeCost, currency: 'USDT' },
          timestamp: Date.now()
        }
      };
    } catch (error) {
      logger.error(`[PAPER-TRADING] [${this.exchangeId.toUpperCase()}] Falha na simulação de ordem a mercado: ${error.message}`);
      return { success: false, error: 'SIMULATION_ERROR', reason: error.message };
    }
  }

  async createConditionalStopOrder(symbol, side, stopPrice, amount, clientOrderId, isClosePosition) {
    const normalized = this.normalizeSymbol(symbol);
    const id = `PAPER_SL_${Date.now().toString(36).toUpperCase()}`;
    logger.info(`[PAPER-TRADING] [${this.exchangeId.toUpperCase()}] Stop Loss virtual posicionado para ${normalized} em $${stopPrice.toFixed(4)} (Qtd: ${amount || 'FALSO_FECHAMENTO'})`);
    return {
      success: true,
      orderId: id,
      raw: { id, symbol: normalized, type: 'stop', side, stopPrice, amount }
    };
  }

  async createConditionalLimitOrder(symbol, side, price, amount, clientOrderId) {
    const normalized = this.normalizeSymbol(symbol);
    const id = `PAPER_TP_${Date.now().toString(36).toUpperCase()}`;
    logger.info(`[PAPER-TRADING] [${this.exchangeId.toUpperCase()}] Take Profit virtual posicionado para ${normalized} em $${price.toFixed(4)} (Qtd: ${amount})`);
    return {
      success: true,
      orderId: id,
      raw: { id, symbol: normalized, type: 'take_profit', side, price, amount }
    };
  }

  async cancelOrdersBySymbol(symbol, typeFilter) {
    const normalized = this.normalizeSymbol(symbol);
    logger.info(`[PAPER-TRADING] [${this.exchangeId.toUpperCase()}] Ordens virtuais (${typeFilter || 'ALL'}) limpas para ${normalized}`);
    return true;
  }

  async fetchPosition(symbol) {
    // Para modo paper, delega ao real para saber se o usuário tem alguma posição real aberta na exchange real
    return await this.realAdapter.fetchPosition(symbol);
  }

  async fetchMyTradesNormalized(symbol, since) {
    // Retorna vazio pois no modo Paper os trades virtuais são lidos do MongoDB local (tabela Trade)
    return [];
  }

  async fetchClosedTradePnl(symbol, trade, since, fallbackPrice) {
    const normalized = this.normalizeSymbol(symbol);
    const entryPrice = parseFloat(trade.actualEntryPrice || trade.entryPrice || 0);
    const stopPrice = parseFloat(trade.stopLoss || 0);
    const tpPrice = parseFloat(trade.takeProfit || 0);
    
    // Cálculo teórico de PNL para simulação
    if (fallbackPrice > 0 && trade.amount > 0 && entryPrice > 0) {
      const pnl = trade.type === 'LONG'
        ? (fallbackPrice - entryPrice) * trade.amount
        : (entryPrice - fallbackPrice) * trade.amount;
        
      let feeRate = 0.0004;
      if (this.exchangeId === 'bybit') feeRate = 0.00055;
      if (this.exchangeId === 'okx') feeRate = 0.0005;
      
      const entryFee = trade.amount * entryPrice * feeRate;
      const exitFee = trade.amount * fallbackPrice * feeRate;
      const totalFees = entryFee + exitFee;
      
      return {
        pnl: pnl - totalFees,
        fees: totalFees,
        source: 'PAPER_TRADING_ESTIMATE',
        reliable: true
      };
    }
    return { pnl: 0, fees: 0, source: 'PAPER_TRADING_ZERO', reliable: false };
  }
}
