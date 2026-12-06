import logger from '../../utils/logger.js';

const positive = value => (typeof value === 'number' || typeof value === 'string') &&
  Number.isFinite(Number(value)) && Number(value) > 0;
const opposite = side => side === 'buy' ? 'sell' : 'buy';
const copyOrder = order => ({ ...order, ...(order.fee ? { fee: { ...order.fee } } : {}) });

/**
 * ═══════════════════════════════════════════════════════
 *   PAPER EXCHANGE ADAPTER (DECORATOR) — Nexus
 *   Emulação de execução física por exchange em modo simulado
 * ═══════════════════════════════════════════════════════
 */
export class PaperExchangeAdapter {
  constructor(realAdapter, { researchTransport = null } = {}) {
    this.realAdapter = realAdapter;
    this.exchangeId = realAdapter.exchangeId;
    this.isPaper = true;
    if (researchTransport && (researchTransport.isPaper !== true || researchTransport.marketType !== 'futures-linear-usdt-oneway')) throw new Error('PAPER_RESEARCH_TRANSPORT_INVALID');
    this.researchTransport = researchTransport;
    this.positions = new Map();
    this.orders = new Map();
    this.clientOrderIds = new Map();
    this.paperSequence = 0;
    this.paperSession = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
    this.ccxt = researchTransport ? this.createResearchCcxtFacade(researchTransport) : this.createPaperCcxtFacade(realAdapter?.ccxt);
  }

  createResearchCcxtFacade(transport) {
    const toOrder = o => ({ id: o.id, clientOrderId: o.request.clientOrderId, symbol: o.request.symbol, side: o.request.side,
      type: o.request.type, amount: o.request.amount, filled: o.filled, remaining: o.remaining, average: o.average ?? null, status: o.status,
      price: o.request.price, triggerPrice: o.request.type === 'stop' ? o.request.price : undefined, reduceOnly: o.request.role !== 'ENTRY' });
    return { id: this.exchangeId, has: { fetchOrder: true }, amountToPrecision: (_s, n) => String(n), priceToPrecision: (_s, n) => String(n),
      fetchOrder: async id => toOrder(transport.fetchOrder(id)), cancelOrder: async id => toOrder(transport.cancel(id)),
      fetchOpenOrders: async symbol => transport.fetchOpenOrders(symbol).map(toOrder),
      fetchPositions: async symbols => (symbols || []).map(symbol => { const n = transport.position(symbol); return { symbol, contracts: Math.abs(n), side: n >= 0 ? 'long' : 'short', info: { positionSide: 'BOTH' } }; }),
      fetchBalance: async () => { throw new Error('RESEARCH_BALANCE_NOT_MODELLED'); },
      fetchTicker: async () => { throw new Error('RESEARCH_MARKET_DATA_NOT_INJECTED'); },
      fetchOrderBook: async () => { throw new Error('RESEARCH_MARKET_DATA_NOT_INJECTED'); } };
  }

  createPaperCcxtFacade(realClient = {}) {
    const paperBalance = Number(process.env.PAPER_BALANCE_USDT || process.env.TEST_BALANCE_USDT || 1000);

    const callReal = async (method, ...args) => {
      if (realClient && typeof realClient[method] === 'function') {
        return realClient[method](...args);
      }
      return null;
    };

    const precision = (method, symbol, value, decimals = 6) => {
      try {
        if (realClient && typeof realClient[method] === 'function') {
          return realClient[method](symbol, value);
        }
      } catch (error) {
        logger.warn(`[PAPER] Falha ao aplicar precisao ${method} em ${symbol}: ${error.message}`);
      }

      const n = Number(value);
      if (!Number.isFinite(n)) return String(value);
      return n.toFixed(decimals).replace(/\.?0+$/, '');
    };

    return {
      id: realClient?.id || this.exchangeId,
      has: { fetchOrder: true, cancelAllOrders: true },
      amountToPrecision: (symbol, amount) => precision('amountToPrecision', symbol, amount, 6),
      priceToPrecision: (symbol, price) => precision('priceToPrecision', symbol, price, 8),
      setMarginMode: async (marginMode, symbol) => {
        logger.info(`[PAPER] setMarginMode ignorado com seguranca: ${marginMode} ${symbol}`);
        return { success: true, mode: 'paper' };
      },
      setLeverage: async (leverage, symbol) => {
        logger.info(`[PAPER] setLeverage ignorado com seguranca: ${leverage}x ${symbol}`);
        return { success: true, mode: 'paper' };
      },
      fetchBalance: async () => ({
        total: { USDT: paperBalance },
        free: { USDT: paperBalance },
        used: { USDT: 0 },
        info: { mode: 'paper' }
      }),
      fetchPositions: async symbols => {
        const selected = symbols?.map(symbol => this.normalizeSymbol(symbol));
        return [...this.positions.values()].filter(pos => !selected || selected.includes(pos.symbol))
          .map(pos => this.paperPosition(pos.symbol));
      },
      fetchOpenOrders: async symbol => this.openPaperOrders(symbol).map(copyOrder),
      fetchOrder: async (id, symbol, params = {}) => copyOrder(this.findPaperOrder(id, symbol, params.clientOrderId ?? params.orderLinkId)),
      cancelOrder: async (id, symbol) => this.cancelPaperOrder(id, symbol),
      cancelAllOrders: async symbol => {
        if (!await this.cancelOrdersBySymbol(symbol)) throw new Error('PAPER_PROTECTION_REQUIRED');
      },
      fetchTicker: async (symbol) => {
        try {
          const ticker = await callReal('fetchTicker', symbol);
          if (ticker && (ticker.last || ticker.close || ticker.bid || ticker.ask)) {
            return ticker;
          }
        } catch (error) {
          logger.warn(`[PAPER] Falha ao buscar ticker real para ${symbol}: ${error.message}`);
        }

        const price = await this.realAdapter.getPrice(symbol);
        const last = Number(price?.price || price?.last || price || 0);
        return {
          symbol,
          last,
          close: last,
          bid: last * 0.9998,
          ask: last * 1.0002,
          percentage: 0,
          quoteVolume: 0,
          datetime: new Date().toISOString()
        };
      },
      fetchOrderBook: async (symbol, limit = 20) => {
        try {
          const orderBook = await callReal('fetchOrderBook', symbol, limit);
          if (orderBook?.bids?.length && orderBook?.asks?.length) {
            return orderBook;
          }
        } catch (error) {
          logger.warn(`[PAPER] Falha ao buscar order book real para ${symbol}: ${error.message}`);
        }

        const ticker = await this.ccxt.fetchTicker(symbol);
        const bid = Number(ticker.bid || ticker.last * 0.9998);
        const ask = Number(ticker.ask || ticker.last * 1.0002);
        return {
          symbol,
          bids: Array.from({ length: Math.max(1, limit) }, (_, index) => [bid * (1 - index * 0.0002), 1]),
          asks: Array.from({ length: Math.max(1, limit) }, (_, index) => [ask * (1 + index * 0.0002), 1]),
          timestamp: Date.now(),
          datetime: new Date().toISOString()
        };
      }
    };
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

  paperPosition(symbol) {
    const pos = this.positions.get(symbol);
    return { symbol, contracts: pos?.amount ?? 0, side: pos ? (pos.side === 'buy' ? 'long' : 'short') : null,
      entryPrice: pos?.price ?? null, hedged: false, info: { positionSide: 'BOTH', mode: 'paper' } };
  }

  openPaperOrders(symbol) {
    const market = symbol == null ? null : this.normalizeSymbol(symbol);
    return [...this.orders.values()].filter(order => order.status === 'open' && (market === null || order.symbol === market));
  }

  findPaperOrder(id, symbol, clientOrderId) {
    const order = this.orders.get(id ?? this.clientOrderIds.get(clientOrderId)?.id);
    if (!order || (symbol != null && order.symbol !== this.normalizeSymbol(symbol))) throw new Error('PAPER_ORDER_NOT_FOUND');
    return order;
  }

  cancelPaperOrder(id, symbol) {
    const order = this.findPaperOrder(id, symbol);
    const pos = this.positions.get(order.symbol);
    const covers = candidate => candidate.type === 'stop' && candidate.side === opposite(pos.side) &&
      (candidate.closePosition || candidate.remaining >= pos.amount);
    if (order.status === 'open') {
      if (pos && covers(order) && !this.openPaperOrders(order.symbol).some(candidate => candidate.id !== id && covers(candidate))) {
        throw new Error('PAPER_PROTECTION_REQUIRED');
      }
      order.status = 'canceled';
    }
    return copyOrder(order);
  }

  replayPaperOrder(clientOrderId, fingerprint) {
    if (clientOrderId == null) return null;
    if (typeof clientOrderId !== 'string' || !clientOrderId.trim()) throw new Error('PAPER_INVALID_CLIENT_ORDER_ID');
    const prior = this.clientOrderIds.get(clientOrderId);
    if (!prior) return null;
    if (prior.fingerprint !== fingerprint) throw new Error('PAPER_ORDER_ID_CONFLICT');
    return this.orders.get(prior.id);
  }

  recordPaperOrder(fields, fingerprint) {
    const id = `PAPER_${this.paperSession}_${++this.paperSequence}`;
    const order = { ...fields, id, timestamp: Date.now() };
    this.orders.set(id, order);
    if (order.clientOrderId != null) this.clientOrderIds.set(order.clientOrderId, { id, fingerprint });
    return this.paperAck(order);
  }

  paperAck(order) {
    return { success: true, orderId: order.id, filled: order.filled, price: order.average, status: order.status, raw: copyOrder(order) };
  }

  async createMarketOrder(symbol, side, amount, clientOrderId, extraParams = {}) {
    if (this.researchTransport) {
      const o = this.researchTransport.submit({ clientOrderId, symbol, side, amount: Number(amount), role: extraParams.reduceOnly === true ? 'EXIT' : 'ENTRY' });
      return { success: true, orderId: o.id, raw: await this.ccxt.fetchOrder(o.id) };
    }
    const normalized = this.normalizeSymbol(symbol);
    try {
      if (!normalized || !['buy', 'sell'].includes(side) || !positive(amount)) throw new Error('PAPER_INVALID_ORDER');
      amount = Number(amount);
      const reduceOnly = extraParams.reduceOnly === true;
      const fingerprint = JSON.stringify([normalized, side, amount, 'market', reduceOnly]);
      const prior = this.replayPaperOrder(clientOrderId, fingerprint);
      if (prior) return this.paperAck(prior);
      const ticker = await this.realAdapter.getPrice(normalized).catch(() => null);
      // Recheck identity and position after the only asynchronous boundary.
      const concurrent = this.replayPaperOrder(clientOrderId, fingerprint);
      if (concurrent) return this.paperAck(concurrent);
      if (!positive(ticker?.price)) throw new Error('PAPER_PRICE_UNAVAILABLE');
      const price = Number(ticker.price);
      const pos = this.positions.get(normalized);
      if (reduceOnly ? (!pos || side !== opposite(pos.side)) : pos) throw new Error('PAPER_POSITION_MISMATCH');
      const filled = reduceOnly ? Math.min(amount, pos.amount) : amount;
      const feeRate = this.exchangeId === 'bybit' ? 0.00055 : this.exchangeId === 'okx' ? 0.0005 : 0.0004;
      const feeCost = filled * price * feeRate;
      if (!Number.isFinite(feeCost)) throw new Error('PAPER_INVALID_NOTIONAL');
      if (reduceOnly) {
        if (filled === pos.amount) {
          this.positions.delete(normalized);
          for (const order of this.openPaperOrders(normalized)) order.status = 'canceled';
        } else this.positions.set(normalized, { ...pos, amount: pos.amount - filled });
      } else {
        this.positions.set(normalized, { symbol: normalized, side, amount: filled, price });
      }
      return this.recordPaperOrder({ symbol: normalized, side, clientOrderId, type: 'market', status: 'closed', reduceOnly, amount,
        filled, remaining: Math.max(0, amount - filled), price, average: price, fee: { cost: feeCost, currency: 'USDT' } }, fingerprint);
    } catch (error) {
      logger.error(`[PAPER-TRADING] [${this.exchangeId.toUpperCase()}] Falha na simulação de ordem a mercado: ${error.message}`);
      return { success: false, error: 'SIMULATION_ERROR', reason: error.message };
    }
  }

  async createPaperProtection(symbol, side, triggerPrice, amount, clientOrderId, type, closePosition = false) {
    const normalized = this.normalizeSymbol(symbol);
    try {
      if (!normalized || !['buy', 'sell'].includes(side) || !positive(triggerPrice) ||
          (!closePosition && !positive(amount))) throw new Error('PAPER_INVALID_ORDER');
      triggerPrice = Number(triggerPrice);
      const fingerprint = JSON.stringify([normalized, side, closePosition ? null : Number(amount), type, triggerPrice]);
      const prior = this.replayPaperOrder(clientOrderId, fingerprint);
      if (prior) return this.paperAck(prior);
      const pos = this.positions.get(normalized);
      if (!pos || side !== opposite(pos.side)) throw new Error('PAPER_POSITION_MISMATCH');
      amount = closePosition ? pos.amount : Number(amount);
      return this.recordPaperOrder({
        type, symbol: normalized, side, triggerPrice, amount, clientOrderId, status: 'open', filled: 0, remaining: amount,
        reduceOnly: true, closePosition, ...(type === 'stop' ? { stopPrice: triggerPrice } : { price: triggerPrice })
      }, fingerprint);
    } catch (error) {
      return { success: false, error: 'SIMULATION_ERROR', reason: error.message };
    }
  }

  async createConditionalStopOrder(symbol, side, stopPrice, amount, clientOrderId, isClosePosition) {
    if (this.researchTransport) {
      if (isClosePosition) throw new Error('RESEARCH_CLOSE_POSITION_UNSUPPORTED');
      const o = this.researchTransport.submit({ clientOrderId, symbol, side, amount: Number(amount), role: 'STOP', type: 'stop', price: Number(stopPrice) });
      return { success: true, orderId: o.id, raw: await this.ccxt.fetchOrder(o.id) };
    }
    return this.createPaperProtection(symbol, side, stopPrice, amount, clientOrderId, 'stop', isClosePosition === true);
  }

  async createConditionalLimitOrder(symbol, side, price, amount, clientOrderId) {
    if (this.researchTransport) {
      const o = this.researchTransport.submit({ clientOrderId, symbol, side, amount: Number(amount), role: 'TARGET', type: 'limit', price: Number(price) });
      return { success: true, orderId: o.id, raw: await this.ccxt.fetchOrder(o.id) };
    }
    return this.createPaperProtection(symbol, side, price, amount, clientOrderId, 'take_profit');
  }

  async cancelOrdersBySymbol(symbol, typeFilter) {
    if (this.researchTransport) {
      const orders = this.researchTransport.fetchOpenOrders(symbol);
      const role = typeFilter ? String(typeFilter).toUpperCase() : null;
      if (role && !['ENTRY', 'EXIT', 'STOP', 'TARGET'].includes(role)) throw new Error('RESEARCH_ORDER_FILTER_UNSUPPORTED');
      const selected = role ? orders.filter(o => o.request.role === role) : orders;
      for (const order of selected) this.researchTransport.cancel(order.id);
      return true;
    }
    if (!symbol) return false;
    const filter = String(typeFilter ?? '').toUpperCase();
    const type = filter === 'STOP' ? 'stop' : ['TARGET', 'TAKE_PROFIT'].includes(filter) ? 'take_profit' : null;
    if (typeFilter != null && !type) return false;
    const orders = this.openPaperOrders(symbol).filter(order => !type || order.type === type);
    let allCancelled = true;
    for (const order of orders) {
      try { this.cancelPaperOrder(order.id, symbol); }
      catch { allCancelled = false; }
    }
    return allCancelled;
  }

  async fetchPosition(symbol) {
    if (this.researchTransport) return (await this.ccxt.fetchPositions([symbol]))[0];
    return this.paperPosition(this.normalizeSymbol(symbol));
  }

  async fetchMyTradesNormalized(symbol, since) {
    if (this.researchTransport) return this.researchTransport.fetchFills(symbol).filter(f => since == null || f.executedAt >= since).map(f => ({
      id: f.id, orderId: f.orderId, symbol: f.symbol, side: f.side, amount: f.quantity, price: f.price,
      timestamp: f.executedAt, availableAt: f.availableAt, fee: { cost: f.feeAmount, currency: f.feeAsset }
    }));
    const normalized = this.normalizeSymbol(symbol);
    return [...this.orders.values()].filter(o => o.symbol === normalized && o.type === 'market' && (since == null || o.timestamp >= since)).map(o => ({
      id: o.id, orderId: o.id, symbol: o.symbol, side: o.side, amount: o.filled, price: o.average, timestamp: o.timestamp, fee: { ...o.fee }
    }));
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
        reliable: false
      };
    }
    return { pnl: 0, fees: 0, source: 'PAPER_TRADING_ZERO', reliable: false };
  }
}
