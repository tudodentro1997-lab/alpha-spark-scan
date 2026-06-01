import { BaseExchangeAdapter } from './BaseExchangeAdapter.js';
import logger from '../../utils/logger.js';

export class OkxAdapter extends BaseExchangeAdapter {
  constructor(apiKey, secret, password) {
    // A OKX requer apiKey, secret e password (que é a passphrase)
    super('okx', apiKey, secret, password, {
      defaultType: 'swap'
    });
  }

  async createMarketOrder(symbol, side, amount, clientOrderId, extraParams = {}) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      const precisionAmount = this.ccxt.amountToPrecision(normalized, amount);
      const params = { ...extraParams };
      if (clientOrderId) {
        // OKX V5 usa clOrdId
        params.clOrdId = clientOrderId;
      }

      const order = await this.ccxt.createOrder(normalized, 'market', side, precisionAmount, null, params);
      return { success: true, orderId: order.id, filled: parseFloat(order.filled || amount), raw: order };
    } catch (error) {
      return this.handleCcxtError(error, symbol, 'createMarketOrder');
    }
  }

  async createConditionalStopOrder(symbol, side, stopPrice, amount, clientOrderId, isClosePosition) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      const precisionStop = this.ccxt.priceToPrecision(normalized, stopPrice);
      const precisionAmount = amount ? this.ccxt.amountToPrecision(normalized, amount) : null;
      
      const stopParams = {
        triggerPrice: precisionStop,
        stopPrice: precisionStop, // CCXT Redundância
        reduceOnly: true,
        triggerBy: 'mark' // Mark Price trigger
      };

      if (isClosePosition) {
        // OKX suporta closePosition de forma estrita
        stopParams.closePosition = true;
      }

      if (clientOrderId) {
        stopParams.clOrdId = clientOrderId;
      }

      // Na OKX perpétuo swap, Stop Loss condicional
      const order = await this.ccxt.createOrder(
        normalized,
        'stop', // CCXT mapeia 'stop' para condicional de disparo de preço OKX
        side,
        isClosePosition ? undefined : precisionAmount,
        null,
        stopParams
      );
      return { success: true, orderId: order.id, raw: order };
    } catch (error) {
      return this.handleCcxtError(error, symbol, 'createConditionalStopOrder');
    }
  }

  async createConditionalLimitOrder(symbol, side, price, amount, clientOrderId) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      const precisionPrice = this.ccxt.priceToPrecision(normalized, price);
      const precisionAmount = this.ccxt.amountToPrecision(normalized, amount);
      
      const params = {
        triggerPrice: precisionPrice,
        stopPrice: precisionPrice, // CCXT Redundância
        reduceOnly: true,
        triggerBy: 'mark'
      };

      if (clientOrderId) {
        params.clOrdId = clientOrderId;
      }

      // OKX TP condicional
      const order = await this.ccxt.createOrder(
        normalized,
        'stop',
        side,
        precisionAmount,
        null,
        params
      );
      return { success: true, orderId: order.id, raw: order };
    } catch (error) {
      return this.handleCcxtError(error, symbol, 'createConditionalLimitOrder');
    }
  }

  async fetchClosedTradePnl(symbol, trade, since, fallbackPrice) {
    const normalized = this.normalizeSymbol(symbol);
    const startTime = since ? new Date(since).getTime() : Date.now() - 24 * 60 * 60 * 1000;
    
    try {
      const fills = await this.fetchMyTradesNormalized(symbol, since);
      const relevantFills = fills.filter(f => f.timestamp >= startTime - 30000);

      let pnl = 0;
      let fees = 0;
      let usedExchangePnl = false;
      const entryPrice = parseFloat(trade.actualEntryPrice || trade.entryPrice || 0);

      for (const fill of relevantFills) {
        // Na OKX, o P&L realizado vem mapeado no fill da CCXT dependendo do adapter, senão reconstrói
        const realized = parseFloat(fill.raw?.info?.pnl || fill.raw?.info?.realizedPnl);
        const fee = parseFloat(fill.fee || 0);
        fees += Math.abs(fee);
        
        if (Number.isFinite(realized)) {
          pnl += realized;
          usedExchangePnl = true;
        } else if (entryPrice > 0 && fill.price > 0 && fill.amount > 0) {
          pnl += trade.type === 'LONG'
            ? (fill.price - entryPrice) * fill.amount
            : (entryPrice - fill.price) * fill.amount;
        }
      }

      if (relevantFills.length > 0) {
        if (!usedExchangePnl && fees > 0) pnl -= fees;
        return {
          pnl,
          fees,
          source: usedExchangePnl ? 'OKX_TRADES_CLOSED_PNL' : 'BOT_FILL_RECONSTRUCTION',
          reliable: usedExchangePnl
        };
      }

      // Fallback final
      if (fallbackPrice > 0 && trade.amount > 0 && entryPrice > 0) {
        const estimatedPnl = trade.type === 'LONG'
          ? (fallbackPrice - entryPrice) * trade.amount
          : (entryPrice - fallbackPrice) * trade.amount;
        return { pnl: estimatedPnl, fees: 0, source: 'BOT_PRICE_ESTIMATE', reliable: false };
      }

      return { pnl: 0, fees: 0, source: 'UNRESOLVED_ZERO', reliable: false };
    } catch (error) {
      logger.error(`[OkxAdapter] Erro ao resolver PnL de ${symbol}: ${error.message}`);
      return { pnl: 0, fees: 0, source: 'RECONCILIATION_ERROR', reliable: false };
    }
  }
}
