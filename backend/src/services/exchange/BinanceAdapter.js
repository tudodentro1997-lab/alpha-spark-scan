import { BaseExchangeAdapter } from './BaseExchangeAdapter.js';
import logger from '../../utils/logger.js';

const amountValue = value => typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
const exchangeId = value => typeof value === 'string' && value.trim() === value && value
  ? value : Number.isSafeInteger(value) && value > 0 ? String(value) : null;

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

  async fetchClosedTradePnl(symbol, trade, _since, fallbackPrice, explicitReceipt = null) {
    const entryPrice = amountValue(trade.actualEntryPrice ?? trade.entryPrice);
    const initialAmount = amountValue(trade.actualEntryAmount ?? trade.amount);
    const closingSide = trade.type === 'LONG' ? 'sell' : trade.type === 'SHORT' ? 'buy' : null;
    const estimated = (fallbackPrice - entryPrice) * initialAmount * (closingSide === 'sell' ? 1 : -1);
    const fallback = closingSide && fallbackPrice > 0 && entryPrice > 0 && initialAmount > 0 && Number.isFinite(estimated)
      ? { pnl: estimated, fees: 0, source: 'BOT_PRICE_ESTIMATE', reliable: false }
      : { pnl: 0, fees: 0, source: 'UNRESOLVED_ZERO', reliable: false };
    const receipt = explicitReceipt ?? trade.monitor?.physicalExit;
    if (receipt && receipt.state !== 'CONFIRMED') return fallback;
    const orderId = exchangeId(receipt ? receipt.orderId : trade.exitOrderId);
    const expected = amountValue(receipt ? receipt.filled : trade.amount);
    const [quote, settlement] = String(symbol).split('/')[1]?.split(':') ?? [];
    const sameAmount = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= Math.max(a, b) * 1e-8;
    if (!orderId || !closingSide || !(expected > 0) || !sameAmount(expected, initialAmount) || quote !== 'USDT' ||
        (settlement && settlement !== quote) || trade.mode === 'TEST' || this.marketType === 'spot') return fallback;

    const normalized = this.normalizeSymbol(symbol);
    const marketIds = new Set([normalized, normalized.split(':')[0], normalized.split(':')[0].replace('/', '')]);
    try {
      // Binance userTrades supports symbol + orderId. Never use symbol-wide income for attribution.
      const fills = await this.fetchMyTradesNormalized(normalized, undefined, { orderId });
      if (!Array.isArray(fills) || !fills.length) return fallback;
      const unique = new Map();
      let quantity = 0, gross = 0, fees = 0;
      for (const fill of fills) {
        const raw = fill?.raw;
        const info = raw?.info;
        const fillOrderIds = [fill?.orderId, fill?.order, raw?.order, info?.orderId].filter(id => id != null).map(exchangeId);
        if (!fillOrderIds.includes(orderId)) continue;
        if (fillOrderIds.some(id => id !== orderId)) return fallback;
        const id = exchangeId(fill.id ?? raw?.id ?? info?.id);
        const size = amountValue(fill.amount);
        const pnl = amountValue(info?.realizedPnl ?? info?.realised_pnl);
        if (!id || !(size > 0) || !Number.isFinite(size) || !Number.isFinite(pnl) ||
            fill.side !== closingSide || (info?.side && info.side.toLowerCase() !== closingSide) ||
            [fill.symbol, raw?.symbol, info?.symbol].some(value => value != null && !marketIds.has(value)) ||
            (info?.positionSide && info.positionSide !== 'BOTH') || (info?.marginAsset && info.marginAsset !== quote)) return fallback;
        const feeCurrency = raw?.fee?.currency ?? info?.commissionAsset;
        const cost = amountValue(raw?.fee?.cost ?? info?.commission ?? fill.fee);
        const knownFee = feeCurrency === quote && Number.isFinite(cost) ? cost : 0;
        const fingerprint = JSON.stringify([size, pnl, feeCurrency, knownFee]);
        if (unique.has(id)) {
          if (unique.get(id) !== fingerprint) return fallback;
          continue;
        }
        unique.set(id, fingerprint);
        quantity += size;
        gross += pnl;
        fees += knownFee;
      }
      if (!sameAmount(quantity, expected) || !Number.isFinite(gross) || !Number.isFinite(fees)) return fallback;
      // Entry fees, funding and possible fee conversion are not part of this receipt.
      return { pnl: gross, fees, source: 'BINANCE_EXIT_FILL_GROSS', reliable: false };
    } catch {
      logger.warn('[BinanceAdapter] PnL por ordem indisponivel.');
      return fallback;
    }
  }
}
