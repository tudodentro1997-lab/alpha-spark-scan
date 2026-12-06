import { validateTradeNoLookahead } from './noLookaheadValidator.js';
import { getEntryTimeRiskBlock } from '../services/operationalRiskPolicy.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function dateKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeSide(side) {
  const upper = String(side || '').toUpperCase();
  return upper === 'LONG' || upper === 'SHORT' ? upper : 'NO_TRADE';
}

function normalizeEntryFillPolicy(policy = 'limit_touch_strict') {
  return String(policy || '').trim().toLowerCase() === 'assume_filled'
    ? 'assume_filled'
    : 'limit_touch_strict';
}

function feeFor(notional, feeRate) {
  return Math.abs(Number(notional || 0)) * feeRate;
}

export class TradeSimulator {
  constructor(options = {}) {
    for (const key of ['feeRate', 'defaultSlippage', 'spreadRate', 'highSlippageMin', 'highSlippageMax']) {
      const value = options[key];
      if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value >= 1)) {
        throw new RangeError(`Invalid replay cost: ${key}`);
      }
    }
    this.initialCapital = num(options.initialCapital, 100);
    this.capital = this.initialCapital;
    this.feeRate = num(options.feeRate, 0.0004);
    this.defaultSlippage = num(options.defaultSlippage, 0.0003);
    this.spreadRate = num(options.spreadRate, 0);
    this.marketType = options.marketType || 'futures';
    this.highSlipSymbols = new Set(options.highSlipSymbols || ['PEPE/USDT', 'SHIB/USDT', '1000PEPE/USDT', '1000SHIB/USDT']);
    this.highSlippageMin = num(options.highSlippageMin, 0.0005);
    this.highSlippageMax = num(options.highSlippageMax, 0.0010);
    this.riskPct = num(options.riskPct, 0.01);
    this.maxSimultaneous = Math.max(1, Math.round(num(options.maxSimultaneous, 2)));
    this.maxTradesPerDay = Math.max(1, Math.round(num(options.maxTradesPerDay, 5)));
    this.blockedUtcHours = Array.isArray(options.blockedUtcHours)
      ? [...new Set(options.blockedUtcHours.map(hour => Number(hour)).filter(hour => Number.isInteger(hour) && hour >= 0 && hour <= 23))]
      : [];
    this.dailyStopPct = num(options.dailyStopPct, 0.03);
    this.dailyProfitProtectPct = num(options.dailyProfitProtectPct, 0.05);
    this.cooldownAfterLosses = Math.max(1, Math.round(num(options.cooldownAfterLosses, 2)));
    this.cooldownMs = num(options.cooldownMs, 4 * 60 * 60 * 1000);
    this.maxLeverage = this.marketType === 'spot' ? 1 : num(options.maxLeverage, 5);
    this.entryFillPolicy = normalizeEntryFillPolicy(options.entryFillPolicy);
    this.openTrades = [];
    this.pendingOrders = [];
    this.orderEvents = [];
    this.closedTrades = [];
    this.daily = new Map();
    this.consecutiveLosses = 0;
    this.cooldownUntil = 0;
    this.equityCurve = [{ timestamp: 0, equity: this.initialCapital }];
    this.totalFees = 0;
    this.totalSlippageCost = 0;
    this.totalSpreadCost = 0;
    this.lastMarks = new Map();
  }

  getRiskConfig() {
    return {
      initialCapital: this.initialCapital,
      feeRate: this.feeRate,
      defaultSlippage: this.defaultSlippage,
      spreadRate: this.spreadRate,
      marketType: this.marketType,
      highSlipSymbols: [...this.highSlipSymbols],
      highSlippageMin: this.highSlippageMin,
      highSlippageMax: this.highSlippageMax,
      riskPct: this.riskPct,
      maxSimultaneous: this.maxSimultaneous,
      maxTradesPerDay: this.maxTradesPerDay,
      blockedUtcHours: this.blockedUtcHours,
      dailyStopPct: this.dailyStopPct,
      dailyProfitProtectPct: this.dailyProfitProtectPct,
      cooldownAfterLosses: this.cooldownAfterLosses,
      cooldownMs: this.cooldownMs,
      maxLeverage: this.maxLeverage,
      entryFillPolicy: this.entryFillPolicy
    };
  }

  recordOrderEvent(order, status, timestamp, reason) {
    this.orderEvents.push({
      id: order.id,
      symbol: order.symbol,
      side: order.side,
      setup: order.setup,
      entryFillPolicy: order.entryFillPolicy,
      status,
      timestamp,
      reason
    });
  }

  getOrderMetrics() {
    const events = this.orderEvents;
    const submitted = events.filter(event => event.status === 'PENDING_SUBMITTED').length;
    const filled = events.filter(event => event.status === 'FILLED').length;
    const expired = events.filter(event => event.status === 'EXPIRED_NOT_FILLED').length;
    const invalidatedBeforeFill = events.filter(event => event.status === 'INVALIDATED_BEFORE_FILL').length;
    const ambiguous = events.filter(event => event.status === 'ENTRY_AMBIGUOUS_SAME_CANDLE').length;
    return {
      submitted,
      filled,
      fillRatePct: submitted > 0 ? (filled / submitted) * 100 : null,
      expired,
      invalidatedBeforeFill,
      ambiguous,
      pendingAtEnd: this.pendingOrders.length
    };
  }

  getDailyState(timestamp) {
    const key = dateKey(timestamp);
    if (!this.daily.has(key)) {
      this.daily.set(key, {
        key,
        startCapital: this.capital,
        trades: 0,
        realizedPnl: 0,
        stopped: false,
        profitProtected: false
      });
    }
    return this.daily.get(key);
  }

  getSector(symbol) {
    if (!symbol) return 'GENERAL';
    const clean = symbol.toUpperCase().split('/')[0].replace(/[^A-Z0-9]/g, '');
    const sectorMap = {
      'MEMES': ['PEPE', 'FLOKI', 'SHIB', 'DOGE', 'WIF', 'BONK', 'BOME', 'PEOPLE', '1000PEPE', '1000SHIB'],
      'IA': ['RENDER', 'FET', 'AGIX', 'WLD', 'NEAR', 'FIL', 'GRT', 'IO'],
      'L1_L2': ['SOL', 'AVAX', 'ADA', 'MATIC', 'ARB', 'OP', 'SUI', 'APT', 'INJ', 'FTM', 'BNB'],
      'DEFI': ['LINK', 'UNI', 'AAVE', 'CRV', 'MKR', 'SNX']
    };
    for (const [sec, coins] of Object.entries(sectorMap)) {
      if (coins.includes(clean)) return sec;
    }
    return 'GENERAL';
  }

  hasOpenSymbol(symbol) {
    return this.openTrades.some(trade => trade.symbol === symbol) ||
           this.pendingOrders.some(order => order.symbol === symbol);
  }

  canOpen({ symbol, timestamp, btcUnstable = false, excludeOrderId = null } = {}) {
    const daily = this.getDailyState(timestamp);
    const reservations = this.pendingOrders.filter(order => order.id !== excludeOrderId);
    const positions = [...this.openTrades, ...reservations];
    const timeBlock = getEntryTimeRiskBlock(timestamp, { blockedUtcHours: this.blockedUtcHours });
    if (timeBlock) {
      return { allowed: false, reason: timeBlock.code };
    }
    if (btcUnstable && symbol !== 'BTC/USDT') {
      return { allowed: false, reason: 'BTC_EXTREMAMENTE_INSTAVEL' };
    }
    if (positions.length >= this.maxSimultaneous) {
      return { allowed: false, reason: 'MAX_TRADES_SIMULTANEOS' };
    }
    if (positions.some(position => position.symbol === symbol)) {
      return { allowed: false, reason: 'JA_EXISTE_TRADE_NESSA_MOEDA' };
    }
    const sigSector = this.getSector(symbol);
    if (sigSector !== 'GENERAL') {
      const alreadyHasSector = positions.some(trade => this.getSector(trade.symbol) === sigSector);
      if (alreadyHasSector) {
        return { allowed: false, reason: 'CORRELATION_GUARD_ACTIVE' };
      }
    }
    if (daily.trades >= this.maxTradesPerDay) {
      return { allowed: false, reason: 'LIMITE_DIARIO_DE_TRADES' };
    }
    if (daily.stopped) {
      return { allowed: false, reason: 'STOP_DIARIO_ATINGIDO' };
    }
    if (daily.profitProtected) {
      return { allowed: false, reason: 'META_DIARIA_PROTEGIDA' };
    }
    if (timestamp < this.cooldownUntil) {
      return { allowed: false, reason: 'COOLDOWN_APOS_LOSSES' };
    }
    return { allowed: true, reason: 'OK' };
  }

  slippageRate(symbol) {
    if (!this.highSlipSymbols.has(symbol)) return this.defaultSlippage;
    return (this.highSlippageMin + this.highSlippageMax) / 2;
  }

  getAvailableCash(excludeOrderId = null) {
    if (this.marketType !== 'spot') return this.capital;
    const invested = this.openTrades.reduce((sum, trade) => sum + trade.entryFill * trade.remainingQty, 0);
    const reserved = this.pendingOrders.filter(order => order.id !== excludeOrderId).reduce((sum, order) =>
      sum + order.entryPrice * (1 + order.slippageRate + order.spreadRate / 2) * order.qty * (1 + this.feeRate), 0);
    return Math.max(0, this.capital - invested - reserved);
  }

  recordCashChange(amount, timestamp) {
    const daily = this.getDailyState(timestamp);
    this.capital += amount;
    daily.realizedPnl += amount;
    const dayReturn = daily.startCapital > 0 ? daily.realizedPnl / daily.startCapital : 0;
    if (dayReturn <= -this.dailyStopPct) daily.stopped = true;
    if (dayReturn >= this.dailyProfitProtectPct) daily.profitProtected = true;
  }

  openTrade({ timestamp, symbol, side, entry, stopLoss, takeProfits = [], analysis = {}, mode = 'conservative', executionMode = 'FULL', sizeMultiplier = 1, setup = 'UNKNOWN', reason = '', analysisCandlesMaxTimestamp = 0, managementStrategy = null, replayAudit = null, entryFillPolicy = this.entryFillPolicy }) {
    const direction = normalizeSide(side);
    if (this.marketType === 'spot' && direction === 'SHORT') return { opened: false, reason: 'SPOT_SHORT_UNSUPPORTED' };
    const rawEntry = typeof entry === 'boolean' ? 0 : num(entry);
    const stop = typeof stopLoss === 'boolean' ? 0 : num(stopLoss);
    if (direction === 'NO_TRADE' || !(rawEntry > 0) || !(stop > 0)) {
      return { opened: false, reason: 'PLANO_INVALIDO' };
    }
    if (direction === 'LONG' && stop >= rawEntry) return { opened: false, reason: 'STOP_INVALIDO_LONG' };
    if (direction === 'SHORT' && stop <= rawEntry) return { opened: false, reason: 'STOP_INVALIDO_SHORT' };
    const permission = this.canOpen({ symbol, timestamp });
    if (!permission.allowed) return { opened: false, reason: permission.reason };
    const targets = normalizeTargets({ side: direction, entry: rawEntry, takeProfits, managementStrategy });
    if (!targets.length) return { opened: false, reason: 'TARGETS_INVALID_OR_MISSING' };

    const slip = this.slippageRate(symbol);
    const entryFriction = slip + this.spreadRate / 2;
    const entryFill = direction === 'LONG' ? rawEntry * (1 + entryFriction) : rawEntry * (1 - entryFriction);
    const riskDistance = Math.abs(entryFill - stop);
    if (!(riskDistance > 0)) return { opened: false, reason: 'RISCO_ZERO' };

    const riskBudget = this.capital * this.riskPct * clamp(sizeMultiplier, 0.1, 1);
    const riskQty = riskBudget / riskDistance;
    const maxNotional = this.capital * this.maxLeverage * clamp(sizeMultiplier, 0.1, 1);
    const cashQty = this.marketType === 'spot' ? this.getAvailableCash() / (entryFill * (1 + this.feeRate)) : Infinity;
    const qty = Math.max(0, Math.min(riskQty, maxNotional / entryFill, cashQty));
    if (!(qty > 0)) return { opened: false, reason: 'QTD_INVALIDA' };

    const normalizedEntryFillPolicy = normalizeEntryFillPolicy(entryFillPolicy);
    const requiresEntryTouch = normalizedEntryFillPolicy === 'limit_touch_strict';
    if (requiresEntryTouch || /pullback/i.test(setup)) {
      const normalizedTargetsForLimit = targets;
      const targetWeight = normalizedTargetsForLimit.reduce((sum, target) => sum + num(target.weight), 0);
      const pendingOrder = {
        id: `${mode}-${symbol}-${timestamp}-${this.closedTrades.length + this.openTrades.length + this.pendingOrders.length + 1}`,
        mode,
        symbol,
        side: direction,
        setup,
        reason,
        executionMode,
        sizeMultiplier: clamp(sizeMultiplier, 0.1, 1),
        entryTimestamp: timestamp,
        entryPrice: rawEntry,
        entryFillPolicy: normalizedEntryFillPolicy,
        requiresEntryTouch,
        slippageRate: slip,
        spreadRate: this.spreadRate,
        stopLoss: stop,
        currentStop: stop,
        takeProfits: normalizedTargetsForLimit,
        managementStrategy,
        runnerEnabled: targetWeight < 0.99,
        runnerActivated: false,
        qty,
        remainingQty: qty,
        riskDistance,
        initialRiskUsd: riskDistance * qty,
        entryFee: 0,
        fees: 0,
        slippageCost: 0,
        spreadCost: 0,
        analysisCandlesMaxTimestamp,
        stopLossDefinedAt: timestamp,
        takeProfitDefinedAt: timestamp,
        analysisSnapshot: analysis,
        replayAudit,
        partials: [],
        status: 'PENDING',
        expirationTime: timestamp + 4 * 60 * 60 * 1000 // 4 hours limit order validity
      };
      this.pendingOrders.push(pendingOrder);
      this.recordOrderEvent(pendingOrder, 'PENDING_SUBMITTED', timestamp, requiresEntryTouch ? 'LIMIT_TOUCH_STRICT' : 'PULLBACK_LIMIT');
      return { opened: true, trade: pendingOrder, status: 'PENDING' };
    }

    const notional = qty * entryFill;
    const entryFee = feeFor(notional, this.feeRate);
    const slippageCost = rawEntry * slip * qty;
    const spreadCost = rawEntry * this.spreadRate / 2 * qty;
    this.totalFees += entryFee;
    this.totalSlippageCost += slippageCost;
    this.totalSpreadCost += spreadCost;
    this.recordCashChange(-entryFee, timestamp);
    this.lastMarks.set(symbol, rawEntry);

    const normalizedTargets = targets;
    const targetWeight = normalizedTargets.reduce((sum, target) => sum + num(target.weight), 0);
    const trade = {
      id: `${mode}-${symbol}-${timestamp}-${this.closedTrades.length + this.openTrades.length + 1}`,
      mode,
      symbol,
      side: direction,
      setup,
      reason,
      executionMode,
      sizeMultiplier: clamp(sizeMultiplier, 0.1, 1),
      slippageRate: slip,
      spreadRate: this.spreadRate,
      entryTimestamp: timestamp,
      entry,
      entryFill,
      stopLoss: stop,
      currentStop: stop,
      takeProfits: normalizedTargets,
      managementStrategy,
      runnerEnabled: targetWeight < 0.99,
      runnerActivated: false,
      qty,
      remainingQty: qty,
      riskDistance,
      initialRiskUsd: riskDistance * qty,
      entryFee,
      fees: entryFee,
      slippageCost,
      spreadCost,
      analysisCandlesMaxTimestamp,
      stopLossDefinedAt: timestamp,
      takeProfitDefinedAt: timestamp,
      analysisSnapshot: analysis,
      replayAudit,
      partials: [],
      status: 'OPEN',
      maxFavorableR: 0,
      maxAdverseR: 0
    };
    this.openTrades.push(trade);
    const daily = this.getDailyState(timestamp);
    daily.trades += 1;
    this.markEquity(timestamp);
    return { opened: true, trade };
  }

  onCandle(symbol, candle, timestamp) {
    const closed = [];
    const high = num(candle.high);
    const low = num(candle.low);
    if (num(candle.close) > 0) this.lastMarks.set(symbol, num(candle.close));

    // Process pending limit orders
    for (let i = this.pendingOrders.length - 1; i >= 0; i--) {
      const order = this.pendingOrders[i];
      if (order.symbol !== symbol) continue;
      if (timestamp <= order.entryTimestamp) continue;
      if (Number.isFinite(candle.openTime) && candle.openTime < order.entryTimestamp) continue;

      // Check expiration
      if (timestamp > order.expirationTime) {
        this.recordOrderEvent(order, 'EXPIRED_NOT_FILLED', timestamp, 'ENTRY_NOT_TOUCHED_BEFORE_EXPIRY');
        this.pendingOrders.splice(i, 1);
        continue;
      }

      const strictTouch = order.requiresEntryTouch === true;
      const entryTouched = low <= order.entryPrice && high >= order.entryPrice;
      if (strictTouch && entryTouched) {
        const stopTouched = order.side === 'LONG' ? low <= order.stopLoss : high >= order.stopLoss;
        const firstTarget = order.takeProfits[0]?.price;
        const targetTouched = firstTarget && (order.side === 'LONG' ? high >= firstTarget : low <= firstTarget);
        if (stopTouched || targetTouched) {
          this.recordOrderEvent(order, 'ENTRY_AMBIGUOUS_SAME_CANDLE', timestamp, 'ENTRY_AND_EXIT_TOUCHED_SAME_CANDLE');
          this.pendingOrders.splice(i, 1);
          continue;
        }
      }

      // Check invalidation: price reaches stop loss before fill
      const stopHit = order.side === 'LONG' ? low <= order.stopLoss : high >= order.stopLoss;
      if (stopHit) {
        this.recordOrderEvent(order, 'INVALIDATED_BEFORE_FILL', timestamp, 'STOP_TOUCHED_BEFORE_FILL');
        this.pendingOrders.splice(i, 1);
        continue;
      }

      // Check invalidation: price reaches TP1 before fill
      const firstTp = order.takeProfits[0]?.price;
      const tpHit = firstTp && (order.side === 'LONG' ? high >= firstTp : low <= firstTp);
      if (tpHit) {
        this.recordOrderEvent(order, 'INVALIDATED_BEFORE_FILL', timestamp, 'TARGET_TOUCHED_BEFORE_FILL');
        this.pendingOrders.splice(i, 1);
        continue;
      }

      // Check fill condition
      const filled = strictTouch ? entryTouched : (order.side === 'LONG' ? low <= order.entryPrice : high >= order.entryPrice);
      if (filled) {
        const daily = this.getDailyState(timestamp);
        const permission = this.canOpen({ symbol, timestamp, excludeOrderId: order.id });
        if (!permission.allowed) {
          this.recordOrderEvent(order, 'EXPIRED_NOT_FILLED', timestamp, permission.reason === 'LIMITE_DIARIO_DE_TRADES' ? 'DAILY_FILLED_TRADE_LIMIT_REACHED' : permission.reason);
          this.pendingOrders.splice(i, 1);
          continue;
        }
        const friction = order.slippageRate + order.spreadRate / 2;
        const fillPrice = order.side === 'LONG'
          ? order.entryPrice * (1 + friction)
          : order.entryPrice * (1 - friction);
        if (this.marketType === 'spot') {
          const currentRiskQty = this.capital * this.riskPct * order.sizeMultiplier / Math.abs(fillPrice - order.stopLoss);
          order.qty = Math.min(order.qty, currentRiskQty, this.getAvailableCash(order.id) / (fillPrice * (1 + this.feeRate)));
          order.remainingQty = order.qty;
          if (!(order.qty > 1e-12)) {
            this.recordOrderEvent(order, 'EXPIRED_NOT_FILLED', timestamp, 'INSUFFICIENT_SPOT_CASH');
            this.pendingOrders.splice(i, 1);
            continue;
          }
        }
        const notional = order.qty * fillPrice;
        const entryFee = feeFor(notional, this.feeRate);
        const slippageCost = order.entryPrice * order.slippageRate * order.qty;
        const spreadCost = order.entryPrice * order.spreadRate / 2 * order.qty;
        this.totalFees += entryFee;
        this.totalSlippageCost += slippageCost;
        this.totalSpreadCost += spreadCost;
        this.recordCashChange(-entryFee, timestamp);

        const filledTrade = {
          ...order,
          entryTimestamp: timestamp,
          entryFill: fillPrice,
          riskDistance: Math.abs(fillPrice - order.stopLoss),
          initialRiskUsd: Math.abs(fillPrice - order.stopLoss) * order.qty,
          fees: entryFee,
          entryFee,
          slippageCost,
          spreadCost,
          status: 'OPEN',
          partials: [],
          maxFavorableR: 0,
          maxAdverseR: 0
        };

        this.openTrades.push(filledTrade);
        daily.trades += 1;
        this.recordOrderEvent(order, 'FILLED', timestamp, 'ENTRY_TOUCHED');
        this.pendingOrders.splice(i, 1);
        this.markEquity(timestamp);
      }
    }

    for (const trade of [...this.openTrades]) {
      if (trade.symbol !== symbol || timestamp <= trade.entryTimestamp) continue;
      const exit = this.evaluateExit(trade, candle, timestamp);
      this.updateMfeMae(trade, candle, exit);
      if (exit) {
        closed.push(this.closeTrade(trade, exit));
      } else {
        this.updateRunnerStopAfterClose(trade, candle);
      }
    }
    this.markEquity(timestamp);
    return closed;
  }

  updateMfeMae(trade, candle, exit = null) {
    const open = num(candle.open, trade.entryFill);
    let high = num(candle.high);
    let low = num(candle.low);
    if (exit) {
      const exitPrice = num(exit.price, trade.entryFill);
      const stopLike = /STOP|SL_|BREAKEVEN|TRAILING/i.test(String(exit.reason || ''));
      const reached = trade.partials.filter(partial => partial.timestamp === exit.timestamp)
        .map(partial => partial.requestedPrice);
      if (trade.side === 'LONG') {
        high = stopLike
          ? Math.min(high, Math.max(open, trade.entryFill, exitPrice, ...reached))
          : Math.min(high, exitPrice);
        low = stopLike
          ? Math.max(low, exitPrice)
          : Math.max(low, Math.min(open, trade.entryFill, exitPrice));
      } else {
        low = stopLike
          ? Math.max(low, Math.min(open, trade.entryFill, exitPrice, ...reached))
          : Math.max(low, exitPrice);
        high = stopLike
          ? Math.min(high, exitPrice)
          : Math.min(high, Math.max(open, trade.entryFill, exitPrice));
      }
    }
    const favorable = trade.side === 'LONG'
      ? high - trade.entryFill
      : trade.entryFill - low;
    const adverse = trade.side === 'LONG'
      ? trade.entryFill - low
      : high - trade.entryFill;
    trade.maxFavorableR = Math.max(trade.maxFavorableR, favorable / trade.riskDistance);
    trade.maxAdverseR = Math.max(trade.maxAdverseR, adverse / trade.riskDistance);
    trade.excursionResolution = exit ? 'CAPPED_AT_CAUSAL_EXIT' : 'FULL_SURVIVING_CANDLE';
  }

  evaluateExit(trade, candle, timestamp) {
    const high = num(candle.high);
    const low = num(candle.low);
    const stopHit = trade.side === 'LONG' ? low <= trade.currentStop : high >= trade.currentStop;
    let nextTarget = trade.takeProfits.find(target => !target.hit);
    const targetHit = nextTarget && (trade.side === 'LONG' ? high >= nextTarget.price : low <= nextTarget.price);
    const open = num(candle.open, trade.currentStop);
    const stopFill = trade.side === 'LONG' ? Math.min(open, trade.currentStop) : Math.max(open, trade.currentStop);

    if (stopHit && targetHit) {
      return { timestamp, price: stopFill, reason: 'SL_CONSERVADOR_MESMO_CANDLE' };
    }
    if (stopHit) {
      const reason = trade.currentStop === trade.entryFill
        ? 'BREAKEVEN'
        : trade.runnerActivated
          ? 'TRAILING_RUNNER'
          : 'STOP_LOSS';
      return { timestamp, price: stopFill, reason };
    }
    while (nextTarget && (trade.side === 'LONG' ? high >= nextTarget.price : low <= nextTarget.price)) {
      const partialFillPrice = this.closePartial(trade, nextTarget, timestamp);
      if (trade.remainingQty <= trade.qty * 0.001) {
        return { timestamp, price: nextTarget.price, fillPrice: partialFillPrice, reason: nextTarget.label || 'TP_FINAL' };
      }
      if (nextTarget.label === 'TP1') trade.currentStop = trade.entryFill;
      if (nextTarget.label === 'TP2') trade.currentStop = trade.takeProfits[0]?.price || trade.entryFill;
      if (nextTarget.label === 'TP3') {
        if (trade.runnerEnabled) {
          trade.runnerActivated = true;
          trade.currentStop = trade.takeProfits[1]?.price || trade.entryFill;
          return null;
        }
        return { timestamp, price: nextTarget.price, reason: nextTarget.label || 'TP_FINAL' };
      }
      // With no known tick path, a new stop touched in this bar wins over a later target.
      // Targets already crossed at the open precede subsequent intrabar fluctuations.
      const followingTarget = trade.takeProfits.find(target => !target.hit);
      const followingAtOpen = followingTarget && (trade.side === 'LONG' ? open >= followingTarget.price : open <= followingTarget.price);
      const updatedStopHit = trade.side === 'LONG' ? low <= trade.currentStop : high >= trade.currentStop;
      if (updatedStopHit && !followingAtOpen) {
        return { timestamp, price: trade.currentStop, reason: 'INTRABAR_NEW_STOP_CONSERVATIVE' };
      }
      nextTarget = followingTarget;
    }
    return null;
  }

  updateRunnerStopAfterClose(trade, candle) {
    if (!trade.runnerActivated) return;
    const close = num(candle.close);
    const tp2 = num(trade.takeProfits[1]?.price, trade.entryFill);
    const trailDistance = trade.riskDistance * 1.25;
    if (!(close > 0) || !(trailDistance > 0)) return;

    if (trade.side === 'LONG') {
      const nextStop = Math.max(trade.currentStop, tp2, close - trailDistance);
      if (nextStop > trade.currentStop && nextStop < close) trade.currentStop = nextStop;
      return;
    }

    const nextStop = Math.min(trade.currentStop, tp2, close + trailDistance);
    if (nextStop < trade.currentStop && nextStop > close) trade.currentStop = nextStop;
  }

  exitFillPrice(trade, requestedPrice) {
    const price = num(requestedPrice);
    const slip = num(trade.slippageRate, this.slippageRate(trade.symbol));
    const friction = slip + num(trade.spreadRate) / 2;
    if (!(price > 0)) return price;
    return trade.side === 'LONG' ? price * (1 - friction) : price * (1 + friction);
  }

  closePartial(trade, target, timestamp) {
    const qty = Math.min(trade.remainingQty, trade.qty * target.weight);
    if (!(qty > 0)) return null;
    const exitFill = this.exitFillPrice(trade, target.price);
    const pnl = trade.side === 'LONG'
      ? (exitFill - trade.entryFill) * qty
      : (trade.entryFill - exitFill) * qty;
    const exitFee = feeFor(qty * exitFill, this.feeRate);
    const slippageCost = target.price * trade.slippageRate * qty;
    const spreadCost = target.price * trade.spreadRate / 2 * qty;
    trade.remainingQty -= qty;
    trade.fees += exitFee;
    trade.slippageCost += slippageCost;
    trade.spreadCost += spreadCost;
    this.totalFees += exitFee;
    this.totalSlippageCost += slippageCost;
    this.totalSpreadCost += spreadCost;
    this.recordCashChange(pnl - exitFee, timestamp);
    target.hit = true;
    trade.partials.push({ timestamp, label: target.label, requestedPrice: target.price, price: exitFill, qty, pnl, fee: exitFee, slippageCost, spreadCost });
    return exitFill;
  }

  closeTrade(trade, exit) {
    const qty = trade.remainingQty;
    const requestedExitPrice = num(exit.price);
    const exitPrice = exit.fillPrice ?? this.exitFillPrice(trade, requestedExitPrice);
    let pnl = 0;
    let exitFee = 0;
    if (qty > 0) {
      pnl = trade.side === 'LONG'
        ? (exitPrice - trade.entryFill) * qty
        : (trade.entryFill - exitPrice) * qty;
      exitFee = feeFor(qty * exitPrice, this.feeRate);
      const exitSlippageCost = requestedExitPrice * trade.slippageRate * qty;
      const exitSpreadCost = requestedExitPrice * trade.spreadRate / 2 * qty;
      trade.fees += exitFee;
      trade.slippageCost += exitSlippageCost;
      trade.spreadCost += exitSpreadCost;
      this.totalFees += exitFee;
      this.totalSlippageCost += exitSlippageCost;
      this.totalSpreadCost += exitSpreadCost;
      this.recordCashChange(pnl - exitFee, exit.timestamp);
    }

    const partialPnl = trade.partials.reduce((sum, partial) => sum + partial.pnl - partial.fee, 0);
    const netPnl = partialPnl + pnl - exitFee - trade.entryFee;
    const grossPnl = trade.partials.reduce((sum, partial) => sum + partial.pnl, 0) + pnl;
    const resultR = trade.initialRiskUsd > 0 ? netPnl / trade.initialRiskUsd : 0;
    const closed = {
      ...trade,
      measurementVersion: 'trade-simulator-v3',
      measurementKind: 'SIMULATED_EXECUTION',
      entryFillPolicy: trade.entryFillPolicy || 'assume_filled',
      pnlUnit: String(trade.symbol || '').split('/')[1]?.split(':')[0] || null,
      costModel: { feeRate: this.feeRate, slippageRate: trade.slippageRate, spreadRate: trade.spreadRate,
        source: 'CONFIGURED_ASSUMPTIONS_NOT_ACCOUNT_RECEIPTS', funding: this.marketType === 'spot' ? 'NOT_APPLICABLE_SPOT' : 'NOT_MODELED' },
      remainingQty: 0,
      status: 'CLOSED',
      exitTimestamp: exit.timestamp,
      requestedExitPrice,
      exitPrice,
      closeReason: exit.reason,
      grossPnl,
      netPnl,
      resultR,
      pnlQuote: netPnl,
      pnlR: resultR,
      capitalAfter: this.capital,
      lookahead: validateTradeNoLookahead({ ...trade, exitTimestamp: exit.timestamp }),
      intrabarExcursionPolicy: 'CONSERVATIVE_EXIT_FIRST_CAUSAL_CAP'
    };

    this.openTrades = this.openTrades.filter(item => item.id !== trade.id);
    this.closedTrades.push(closed);
    this.updateRiskState(closed);
    return closed;
  }

  updateRiskState(trade) {
    if (trade.netPnl < 0) this.consecutiveLosses += 1;
    else this.consecutiveLosses = 0;
    if (this.consecutiveLosses >= this.cooldownAfterLosses) {
      this.cooldownUntil = trade.exitTimestamp + this.cooldownMs;
      this.consecutiveLosses = 0;
    }
  }

  markEquity(timestamp) {
    const unrealized = this.openTrades.reduce((sum, trade) => {
      const mark = this.lastMarks.get(trade.symbol) ?? trade.entryFill;
      return sum + (trade.side === 'LONG' ? mark - trade.entryFill : trade.entryFill - mark) * trade.remainingQty;
    }, 0);
    const point = { timestamp, equity: this.capital + unrealized, realizedEquity: this.capital };
    if (this.equityCurve.at(-1)?.timestamp === timestamp) this.equityCurve[this.equityCurve.length - 1] = point;
    else this.equityCurve.push(point);
  }

  closeAllOpen(priceBySymbol = {}, timestamp, reason = 'FIM_DO_REPLAY') {
    const closed = [];
    for (const trade of [...this.openTrades]) {
      const price = num(priceBySymbol[trade.symbol]);
      if (!(price > 0)) continue;
      closed.push(this.closeTrade(trade, { timestamp, price, reason }));
    }
    if (closed.length > 0) this.markEquity(timestamp);
    for (const order of this.pendingOrders) {
      this.recordOrderEvent(order, 'EXPIRED_NOT_FILLED', timestamp, reason);
    }
    this.pendingOrders = [];
    return closed;
  }
}

function normalizeTargets({ side, entry, takeProfits = [], managementStrategy = null }) {
  if (!Array.isArray(takeProfits) || !takeProfits.length || takeProfits.length > 3) return [];
  const targets = takeProfits.map((price, index) => ({ price: Number(price), label: `TP${index + 1}` }));
  if (targets.some((target, index) => {
    const previous = index === 0 ? entry : targets[index - 1].price;
    return !Number.isFinite(target.price) || target.price <= 0 || typeof takeProfits[index] === 'boolean' ||
      (side === 'LONG' ? target.price <= previous : target.price >= previous);
  })) return [];
  const weights = [
    num(managementStrategy?.tp1_weight, 0.5),
    num(managementStrategy?.tp2_weight, 0.3),
    num(managementStrategy?.tp3_weight, 0.2)
  ];
  if (['tp1_weight', 'tp2_weight', 'tp3_weight'].some(key => managementStrategy?.[key] !== undefined &&
    (managementStrategy[key] === null || typeof managementStrategy[key] === 'boolean' || !Number.isFinite(Number(managementStrategy[key]))))) return [];
  if (weights.some(weight => weight < 0 || weight > 1) || weights.reduce((sum, weight) => sum + weight, 0) > 1.00000001) return [];
  return targets.slice(0, 3).map((target, index) => ({
    ...target,
    weight: weights[index] || 0,
    hit: false
  }));
}
