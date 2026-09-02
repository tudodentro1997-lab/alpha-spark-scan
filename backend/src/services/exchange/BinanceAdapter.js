import { BaseExchangeAdapter } from './BaseExchangeAdapter.js';
import logger from '../../utils/logger.js';

export class BinanceAdapter extends BaseExchangeAdapter {
  constructor(apiKey, secret, options = {}) {
    const marketType = options.marketType === 'spot' ? 'spot' : 'futures';
    super('binance', apiKey, secret, null, {
      marketType,
      defaultType: marketType === 'spot' ? 'spot' : 'future',
      additionalOptions: { fetchMarkets: { types: [marketType === 'spot' ? 'spot' : 'linear'] } }
    });
  }

  async createMarketOrder(symbol, side, amount, clientOrderId, extraParams = {}) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      const precisionAmount = this.ccxt.amountToPrecision(normalized, amount);
      const params = { newOrderRespType: 'RESULT', ...extraParams };
      if (clientOrderId) {
        params.newClientOrderId = clientOrderId;
      }
      
      const order = await this.ccxt.createOrder(normalized, 'market', side, precisionAmount, null, params);
      const filled = Number(order.filled ?? order.info?.executedQty ?? 0);
      const average = Number(order.average ?? order.price ?? order.info?.avgPrice ?? 0);
      return {
        success: true,
        orderId: order.id,
        clientOrderId: order.clientOrderId || order.info?.clientOrderId || clientOrderId || null,
        status: order.status || order.info?.status || null,
        filled: Number.isFinite(filled) && filled > 0 ? filled : null,
        price: Number.isFinite(average) && average > 0 ? average : null,
        raw: order
      };
    } catch (error) {
      return this.handleCcxtError(error, symbol, 'createMarketOrder');
    }
  }

  async createConditionalStopOrder(symbol, side, stopPrice, amount, clientOrderId, isClosePosition) {
    const normalized = this.normalizeSymbol(symbol);
    if (this.marketType === 'spot') {
      return {
        success: true,
        orderId: `virtual_spot_stop_${Date.now()}`,
        raw: { type: 'VIRTUAL_SPOT_STOP', symbol: normalized, side, stopPrice, amount }
      };
    }
    try {
      const precisionStop = this.ccxt.priceToPrecision(normalized, stopPrice);
      const precisionAmount = amount ? this.ccxt.amountToPrecision(normalized, amount) : null;
      
      const stopParams = {
        stopPrice: precisionStop,
        triggerPrice: precisionStop,
        closePosition: isClosePosition === true,
        workingType: 'MARK_PRICE'
      };

      if (!isClosePosition) {
        stopParams.reduceOnly = true;
        stopParams.closePosition = false;
      }

      if (clientOrderId) {
        stopParams.newClientOrderId = clientOrderId;
      }

      const order = await this.ccxt.createOrder(
        normalized,
        'STOP_MARKET',
        side,
        isClosePosition ? null : precisionAmount,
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
    if (this.marketType === 'spot') {
      return {
        success: true,
        orderId: `virtual_spot_tp_${Date.now()}`,
        raw: { type: 'VIRTUAL_SPOT_TP', symbol: normalized, side, price, amount }
      };
    }
    try {
      const precisionPrice = this.ccxt.priceToPrecision(normalized, price);
      const precisionAmount = this.ccxt.amountToPrecision(normalized, amount);
      
      const params = {
        stopPrice: precisionPrice,
        triggerPrice: precisionPrice,
        reduceOnly: true,
        closePosition: false,
        workingType: 'MARK_PRICE'
      };

      if (clientOrderId) {
        params.newClientOrderId = clientOrderId;
      }

      const order = await this.ccxt.createOrder(
        normalized,
        'TAKE_PROFIT_MARKET',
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

  // Native Spot protection. The older conditional helpers remain virtual for
  // legacy callers and must never be used by personal real execution.
  async createSpotOcoSellOrder(symbol, amount, { takeProfitPrice, stopPrice, stopLimitPrice, clientOrderId } = {}) {
    if (this.marketType !== 'spot') {
      return { success: false, error: 'SPOT_OCO_REQUIRES_SPOT_ACCOUNT' };
    }

    const normalized = this.normalizeSymbol(symbol, 'spot');
    try {
      const market = this.ccxt.market(normalized);
      const quantity = this.ccxt.amountToPrecision(normalized, amount);
      const abovePrice = this.ccxt.priceToPrecision(normalized, takeProfitPrice);
      const belowStopPrice = this.ccxt.priceToPrecision(normalized, stopPrice);
      const belowPrice = this.ccxt.priceToPrecision(normalized, stopLimitPrice);
      if (!(Number(quantity) > 0 && Number(abovePrice) > Number(belowStopPrice) && Number(belowStopPrice) > Number(belowPrice))) {
        return { success: false, error: 'INVALID_SPOT_OCO_GEOMETRY' };
      }

      const params = {
        symbol: market.id,
        side: 'SELL',
        quantity,
        aboveType: 'LIMIT_MAKER',
        abovePrice,
        belowType: 'STOP_LOSS_LIMIT',
        belowStopPrice,
        belowPrice,
        belowTimeInForce: 'GTC'
      };
      if (clientOrderId) params.listClientOrderId = clientOrderId;
      const raw = await this.ccxt.privatePostOrderListOco(params);
      const reports = Array.isArray(raw?.orderReports) ? raw.orderReports : [];
      const takeProfitOrder = reports.find(order => String(order.type || '').includes('LIMIT_MAKER'));
      const stopOrder = reports.find(order => String(order.type || '').includes('STOP_LOSS'));
      if (!takeProfitOrder?.orderId || !stopOrder?.orderId) {
        return {
          success: false,
          error: 'SPOT_OCO_CHILD_ORDERS_UNCONFIRMED',
          orderListId: raw?.orderListId ? String(raw.orderListId) : null,
          raw
        };
      }
      return {
        success: true,
        orderListId: String(raw?.orderListId || raw?.listClientOrderId || ''),
        takeProfitOrderId: String(takeProfitOrder.orderId),
        stopOrderId: String(stopOrder.orderId),
        raw
      };
    } catch (error) {
      return this.handleCcxtError(error, symbol, 'createSpotOcoSellOrder');
    }
  }

  async fetchClosedTradePnl(symbol, trade, since, fallbackPrice) {
    const normalized = this.normalizeSymbol(symbol);
    const compact = String(normalized).replace('/', '').replace(':USDT', '');
    const startTime = since ? new Date(since).getTime() : Date.now() - 24 * 60 * 60 * 1000;
    
    try {
      // 1. Tentar pegar por fetchIncome (REALIZED_PNL)
      let incomeEvents = [];
      try {
        if (this.ccxt.has['fetchIncome']) {
          incomeEvents = await this.ccxt.fetchIncome(undefined, startTime, 100, {
            incomeType: 'REALIZED_PNL',
            symbol: compact,
            startTime
          });
        } else if (this.ccxt.fapiPrivateGetIncome) {
          const raw = await this.ccxt.fapiPrivateGetIncome({
            symbol: compact,
            incomeType: 'REALIZED_PNL',
            startTime,
            limit: 100
          });
          incomeEvents = (raw || []).map(event => ({
            symbol: normalized,
            amount: parseFloat(event.income),
            timestamp: Number(event.time),
            id: event.tranId
          }));
        }
      } catch (incomeErr) {
        logger.warn(`[BinanceAdapter] Erro ao buscar fapiPrivateGetIncome: ${incomeErr.message}`);
      }

      const relevantIncome = incomeEvents.filter(e => {
        const eventSymbol = this.normalizeSymbol(e.symbol);
        const eventCompact = String(eventSymbol || '').replace('/', '').replace(':USDT', '');
        return eventCompact === compact && e.timestamp >= startTime - 30000;
      });

      if (relevantIncome.length > 0) {
        const pnl = relevantIncome.reduce((sum, e) => sum + e.amount, 0);
        return { pnl, fees: 0, source: 'BINANCE_INCOME_REALIZED_PNL', reliable: true };
      }

      // 2. Fallback: Fills de Trades
      const fills = await this.fetchMyTradesNormalized(symbol, since);
      const closingSide = trade.type === 'LONG' ? 'sell' : 'buy';
      const relevantFills = fills.filter(f => f.timestamp >= startTime - 30000);

      let pnl = 0;
      let fees = 0;
      let usedExchangePnl = false;
      const entryPrice = parseFloat(trade.actualEntryPrice || trade.entryPrice || 0);

      for (const fill of relevantFills) {
        const realized = parseFloat(fill.raw?.info?.realizedPnl || fill.raw?.info?.realised_pnl);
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
          source: usedExchangePnl ? 'BINANCE_FILLS_REALIZED_PNL' : 'BOT_FILL_RECONSTRUCTION',
          reliable: usedExchangePnl
        };
      }

      // 3. Fallback final: Estimativa de preço
      if (fallbackPrice > 0 && trade.amount > 0 && entryPrice > 0) {
        const estimatedPnl = trade.type === 'LONG'
          ? (fallbackPrice - entryPrice) * trade.amount
          : (entryPrice - fallbackPrice) * trade.amount;
        return { pnl: estimatedPnl, fees: 0, source: 'BOT_PRICE_ESTIMATE', reliable: false };
      }

      return { pnl: 0, fees: 0, source: 'UNRESOLVED_ZERO', reliable: false };
    } catch (error) {
      logger.error(`[BinanceAdapter] Falha ao resolver PnL real de fechamento em ${symbol}: ${error.message}`);
      return { pnl: 0, fees: 0, source: 'RECONCILIATION_ERROR', reliable: false };
    }
  }
}
