import { BaseExchangeAdapter } from './BaseExchangeAdapter.js';
import logger from '../../utils/logger.js';

export class BybitAdapter extends BaseExchangeAdapter {
  constructor(apiKey, secret) {
    super('bybit', apiKey, secret, null, {
      defaultType: 'swap'
    });
  }

  async createMarketOrder(symbol, side, amount, clientOrderId, extraParams = {}) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      const precisionAmount = this.ccxt.amountToPrecision(normalized, amount);
      const params = { ...extraParams };
      if (clientOrderId) {
        // Bybit V5 mapeia clientOrderId
        params.clientOrderId = clientOrderId;
      }

      const order = await this.ccxt.createOrder(normalized, 'market', side, precisionAmount, null, params);
      const filled = Number(order.filled ?? order.info?.cumExecQty);
      const price = Number(order.average ?? order.info?.avgPrice);
      return {
        success: true, orderId: order.id, clientOrderId: order.clientOrderId || clientOrderId || null,
        filled: Number.isFinite(filled) && filled >= 0 ? filled : null,
        price: Number.isFinite(price) && price > 0 ? price : null,
        status: order.status || null, raw: order
      };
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
        stopPrice: precisionStop, // Dupla redundância para CCXT traduzir
        reduceOnly: true,
        closePosition: isClosePosition === true,
        triggerBy: 'MarkPrice'
      };

      if (isClosePosition) {
        stopParams.closePosition = true;
      }

      if (clientOrderId) {
        stopParams.clientOrderId = clientOrderId;
      }

      // Na Bybit, ordens condicionais de Stop Market
      const order = await this.ccxt.createOrder(
        normalized,
        'stopMarket', // CCXT mapeia 'stopMarket' para Bybit linear conditional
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
        closePosition: false,
        triggerBy: 'MarkPrice'
      };

      if (clientOrderId) {
        params.clientOrderId = clientOrderId;
      }

      // Bybit usa stopMarket / conditional orders para Take Profit Market
      const order = await this.ccxt.createOrder(
        normalized,
        'stopMarket',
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
      // Bybit não possui fapiPrivateGetIncome. Buscamos trades diretos
      const fills = await this.fetchMyTradesNormalized(symbol, since);
      const relevantFills = fills.filter(f => f.timestamp >= startTime - 30000);

      let pnl = 0;
      let fees = 0;
      let usedExchangePnl = false;
      const entryPrice = parseFloat(trade.actualEntryPrice || trade.entryPrice || 0);

      for (const fill of relevantFills) {
        const realized = parseFloat(fill.raw?.info?.closedPnl || fill.raw?.info?.realizedPnl);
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
          source: usedExchangePnl ? 'BYBIT_TRADES_CLOSED_PNL' : 'BOT_FILL_RECONSTRUCTION',
          reliable: usedExchangePnl
        };
      }

      // Fallback final: Preço estimado
      if (fallbackPrice > 0 && trade.amount > 0 && entryPrice > 0) {
        const estimatedPnl = trade.type === 'LONG'
          ? (fallbackPrice - entryPrice) * trade.amount
          : (entryPrice - fallbackPrice) * trade.amount;
        return { pnl: estimatedPnl, fees: 0, source: 'BOT_PRICE_ESTIMATE', reliable: false };
      }

      return { pnl: 0, fees: 0, source: 'UNRESOLVED_ZERO', reliable: false };
    } catch (error) {
      logger.error(`[BybitAdapter] Erro ao resolver PnL de ${symbol}: ${error.message}`);
      return { pnl: 0, fees: 0, source: 'RECONCILIATION_ERROR', reliable: false };
    }
  }
}
