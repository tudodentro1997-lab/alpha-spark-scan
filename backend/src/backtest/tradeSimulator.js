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

function feeFor(notional, feeRate) {
  return Math.abs(Number(notional || 0)) * feeRate;
}

export class TradeSimulator {
  constructor(options = {}) {
    this.initialCapital = num(options.initialCapital, 100);
    this.capital = this.initialCapital;
    this.feeRate = num(options.feeRate, 0.0004);
    this.defaultSlippage = num(options.defaultSlippage, 0.0003);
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
    this.maxLeverage = num(options.maxLeverage, 5);
    this.executionCandleMs = Math.max(1, num(options.executionCandleMs, 5 * 60 * 1000));
    this.openTrades = [];
    this.pendingOrders = [];
    this.closedTrades = [];
    this.daily = new Map();
    this.consecutiveLosses = 0;
    this.cooldownUntil = 0;
    this.equityCurve = [{ timestamp: 0, equity: this.initialCapital }];
    this.totalFees = 0;
    this.totalSlippageCost = 0;
  }

  getRiskConfig() {
    return {
      initialCapital: this.initialCapital,
      feeRate: this.feeRate,
      defaultSlippage: this.defaultSlippage,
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
      maxLeverage: this.maxLeverage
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

  canOpen({ symbol, timestamp, btcUnstable = false } = {}) {
    const daily = this.getDailyState(timestamp);
    const timeBlock = getEntryTimeRiskBlock(timestamp, { blockedUtcHours: this.blockedUtcHours });
    if (timeBlock) {
      return { allowed: false, reason: timeBlock.code };
    }
    if (btcUnstable && symbol !== 'BTC/USDT') {
      return { allowed: false, reason: 'BTC_EXTREMAMENTE_INSTAVEL' };
    }
    if (this.openTrades.length >= this.maxSimultaneous) {
      return { allowed: false, reason: 'MAX_TRADES_SIMULTANEOS' };
    }
    if (this.hasOpenSymbol(symbol)) {
      return { allowed: false, reason: 'JA_EXISTE_TRADE_NESSA_MOEDA' };
    }
    const sigSector = this.getSector(symbol);
    if (sigSector !== 'GENERAL') {
      const alreadyHasSector = this.openTrades.some(trade => this.getSector(trade.symbol) === sigSector);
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

  openTrade({ eventId = null, timestamp, symbol, side, entry, stopLoss, takeProfits = [], analysis = {}, mode = 'conservative', executionMode = 'FULL', sizeMultiplier = 1, setup = 'UNKNOWN', reason = '', analysisCandlesMaxTimestamp = 0, managementStrategy = null, replayAudit = null }) {
    const direction = normalizeSide(side);
    const rawEntry = num(entry);
    const stop = num(stopLoss);
    if (direction === 'NO_TRADE' || !(rawEntry > 0) || !(stop > 0)) {
      return { opened: false, reason: 'PLANO_INVALIDO' };
    }
    if (direction === 'LONG' && stop >= rawEntry) return { opened: false, reason: 'STOP_INVALIDO_LONG' };
    if (direction === 'SHORT' && stop <= rawEntry) return { opened: false, reason: 'STOP_INVALIDO_SHORT' };

    const slip = this.slippageRate(symbol);
    const entryFill = direction === 'LONG' ? rawEntry * (1 + slip) : rawEntry * (1 - slip);
    const riskDistance = Math.abs(entryFill - stop);
    if (!(riskDistance > 0)) return { opened: false, reason: 'RISCO_ZERO' };

    const riskBudget = this.capital * this.riskPct * clamp(sizeMultiplier, 0.1, 1);
    const riskQty = riskBudget / riskDistance;
    const maxNotional = this.capital * this.maxLeverage * clamp(sizeMultiplier, 0.1, 1);
    const qty = Math.max(0, Math.min(riskQty, maxNotional / entryFill));
    if (!(qty > 0)) return { opened: false, reason: 'QTD_INVALIDA' };

    if (/pullback/i.test(setup)) {
      const normalizedTargetsForLimit = normalizeTargets({ side: direction, entry: rawEntry, stop, takeProfits, managementStrategy });
      const targetWeight = normalizedTargetsForLimit.reduce((sum, target) => sum + num(target.weight), 0);
      const pendingOrder = {
        id: `${mode}-${symbol}-${timestamp}-${this.closedTrades.length + this.openTrades.length + this.pendingOrders.length + 1}`,
        eventId,
        mode,
        symbol,
        side: direction,
        setup,
        reason,
        executionMode,
        sizeMultiplier: clamp(sizeMultiplier, 0.1, 1),
        signalTimestamp: timestamp,
        entryTimestamp: timestamp,
        entryPrice: rawEntry,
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
      const daily = this.getDailyState(timestamp);
      daily.trades += 1;
      return { opened: true, trade: pendingOrder, status: 'PENDING' };
    }

    const notional = qty * entryFill;
    const entryFee = feeFor(notional, this.feeRate);
    const slippageCost = Math.abs(entryFill - rawEntry) * qty;
    this.totalFees += entryFee;
    this.totalSlippageCost += slippageCost;
    this.capital -= entryFee;

    const normalizedTargets = normalizeTargets({ side: direction, entry: entryFill, stop, takeProfits, managementStrategy });
    const targetWeight = normalizedTargets.reduce((sum, target) => sum + num(target.weight), 0);
    const trade = {
      id: `${mode}-${symbol}-${timestamp}-${this.closedTrades.length + this.openTrades.length + 1}`,
      eventId,
      mode,
      symbol,
      side: direction,
      setup,
      reason,
      executionMode,
      sizeMultiplier: clamp(sizeMultiplier, 0.1, 1),
      signalTimestamp: timestamp,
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

    // Process pending limit orders
    for (let i = this.pendingOrders.length - 1; i >= 0; i--) {
      const order = this.pendingOrders[i];
      if (order.symbol !== symbol) continue;

      // Check expiration
      if (timestamp > order.expirationTime) {
        this.pendingOrders.splice(i, 1);
        continue;
      }

      // Check invalidation: price reaches stop loss before fill
      const stopHit = order.side === 'LONG' ? low <= order.stopLoss : high >= order.stopLoss;
      if (stopHit) {
        this.pendingOrders.splice(i, 1);
        continue;
      }

      // Check invalidation: price reaches TP1 before fill
      const firstTp = order.takeProfits[0]?.price;
      const tpHit = firstTp && (order.side === 'LONG' ? high >= firstTp : low <= firstTp);
      if (tpHit) {
        this.pendingOrders.splice(i, 1);
        continue;
      }

      // Check fill condition
      const filled = order.side === 'LONG' ? low <= order.entryPrice : high >= order.entryPrice;
      if (filled) {
        const fillPrice = order.entryPrice;
        const notional = order.qty * fillPrice;
        const entryFee = feeFor(notional, this.feeRate);
        this.totalFees += entryFee;
        this.capital -= entryFee;

        const filledTrade = {
          ...order,
          entryTimestamp: timestamp,
          entryFill: fillPrice,
          fees: entryFee,
          entryFee,
          status: 'OPEN',
          partials: [],
          maxFavorableR: 0,
          maxAdverseR: 0
        };

        this.openTrades.push(filledTrade);
        this.pendingOrders.splice(i, 1);
        this.markEquity(timestamp);
      }
    }

    for (const trade of [...this.openTrades]) {
      if (trade.symbol !== symbol || timestamp <= trade.entryTimestamp) continue;
      this.updateMfeMae(trade, candle);
      const exit = this.evaluateExit(trade, candle, timestamp);
      if (exit) {
        closed.push(this.closeTrade(trade, exit));
      } else {
        this.updateRunnerStopAfterClose(trade, candle);
      }
    }
    if (closed.length > 0) this.markEquity(timestamp);
    return closed;
  }

  updateMfeMae(trade, candle) {
    const favorable = trade.side === 'LONG'
      ? num(candle.high) - trade.entryFill
      : trade.entryFill - num(candle.low);
    const adverse = trade.side === 'LONG'
      ? trade.entryFill - num(candle.low)
      : num(candle.high) - trade.entryFill;
    trade.maxFavorableR = Math.max(trade.maxFavorableR, favorable / trade.riskDistance);
    trade.maxAdverseR = Math.max(trade.maxAdverseR, adverse / trade.riskDistance);
  }

  evaluateExit(trade, candle, timestamp) {
    const high = num(candle.high);
    const low = num(candle.low);
    const stopHit = trade.side === 'LONG' ? low <= trade.currentStop : high >= trade.currentStop;
    const nextTarget = trade.takeProfits.find(target => !target.hit);
    const targetHit = nextTarget && (trade.side === 'LONG' ? high >= nextTarget.price : low <= nextTarget.price);

    if (stopHit && targetHit) {
      return { timestamp, price: trade.currentStop, reason: 'SL_CONSERVADOR_MESMO_CANDLE' };
    }
    if (stopHit) {
      const reason = trade.currentStop === trade.entryFill
        ? 'BREAKEVEN'
        : trade.runnerActivated
          ? 'TRAILING_RUNNER'
          : 'STOP_LOSS';
      return { timestamp, price: trade.currentStop, reason };
    }
    if (targetHit) {
      this.closePartial(trade, nextTarget, timestamp);
      if (trade.remainingQty <= trade.qty * 0.001) {
        return { timestamp, price: nextTarget.price, reason: nextTarget.label || 'TP_FINAL' };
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

  closePartial(trade, target, timestamp) {
    const qty = Math.min(trade.remainingQty, trade.qty * target.weight);
    if (!(qty > 0)) return;
    const exitFill = target.price;
    const pnl = trade.side === 'LONG'
      ? (exitFill - trade.entryFill) * qty
      : (trade.entryFill - exitFill) * qty;
    const exitFee = feeFor(qty * exitFill, this.feeRate);
    trade.remainingQty -= qty;
    trade.fees += exitFee;
    this.totalFees += exitFee;
    this.capital += pnl - exitFee;
    target.hit = true;
    trade.partials.push({ timestamp, label: target.label, price: target.price, qty, pnl, fee: exitFee });
  }

  closeTrade(trade, exit) {
    const qty = trade.remainingQty;
    let pnl = 0;
    let exitFee = 0;
    if (qty > 0) {
      pnl = trade.side === 'LONG'
        ? (exit.price - trade.entryFill) * qty
        : (trade.entryFill - exit.price) * qty;
      exitFee = feeFor(qty * exit.price, this.feeRate);
      trade.fees += exitFee;
      this.totalFees += exitFee;
      this.capital += pnl - exitFee;
    }

    const partialPnl = trade.partials.reduce((sum, partial) => sum + partial.pnl - partial.fee, 0);
    const netPnl = partialPnl + pnl - exitFee - trade.entryFee;
    const grossPnl = trade.partials.reduce((sum, partial) => sum + partial.pnl, 0) + pnl;
    const resultR = trade.initialRiskUsd > 0 ? netPnl / trade.initialRiskUsd : 0;
    const closed = {
      ...trade,
      remainingQty: 0,
      status: 'CLOSED',
      exitTimestamp: exit.timestamp,
      exitPrice: exit.price,
      closeReason: exit.reason,
      grossPnl,
      netPnl,
      resultR,
      candlesHeld: Math.max(0, Math.round((exit.timestamp - trade.entryTimestamp) / this.executionCandleMs)),
      capitalAfter: this.capital,
      lookahead: validateTradeNoLookahead({ ...trade, exitTimestamp: exit.timestamp })
    };

    this.openTrades = this.openTrades.filter(item => item.id !== trade.id);
    this.closedTrades.push(closed);
    this.updateRiskState(closed);
    return closed;
  }

  updateRiskState(trade) {
    const daily = this.getDailyState(trade.exitTimestamp);
    daily.realizedPnl += trade.netPnl;
    const dayReturn = daily.startCapital > 0 ? daily.realizedPnl / daily.startCapital : 0;
    if (dayReturn <= -this.dailyStopPct) daily.stopped = true;
    if (dayReturn >= this.dailyProfitProtectPct) daily.profitProtected = true;
    if (trade.netPnl < 0) this.consecutiveLosses += 1;
    else this.consecutiveLosses = 0;
    if (this.consecutiveLosses >= this.cooldownAfterLosses) {
      this.cooldownUntil = trade.exitTimestamp + this.cooldownMs;
      this.consecutiveLosses = 0;
    }
  }

  markEquity(timestamp) {
    this.equityCurve.push({ timestamp, equity: this.capital });
  }

  closeAllOpen(priceBySymbol = {}, timestamp, reason = 'FIM_DO_REPLAY') {
    const closed = [];
    for (const trade of [...this.openTrades]) {
      // A position created at the final close has no elapsed market time to mark safely.
      if (timestamp <= trade.entryTimestamp) continue;
      const price = num(priceBySymbol[trade.symbol]);
      if (!(price > 0)) continue;
      closed.push(this.closeTrade(trade, { timestamp, price, reason }));
    }
    if (closed.length > 0) this.markEquity(timestamp);
    return closed;
  }
}

function normalizeTargets({ side, entry, stop, takeProfits = [], managementStrategy = null }) {
  const risk = Math.abs(entry - stop);
  const direction = side === 'LONG' ? 1 : -1;
  const raw = takeProfits
    .map((price, index) => ({ price: num(price), label: `TP${index + 1}` }))
    .filter(target => target.price > 0)
    .filter(target => side === 'LONG' ? target.price > entry : target.price < entry);

  const fallback = [1, 1.7, 2.5].map((multiple, index) => ({
    price: entry + direction * risk * multiple,
    label: `TP${index + 1}`
  }));
  const targets = raw.length > 0 ? raw : fallback;
  const weights = [
    num(managementStrategy?.tp1_weight, 0.5),
    num(managementStrategy?.tp2_weight, 0.3),
    num(managementStrategy?.tp3_weight, 0.2)
  ];
  return targets.slice(0, 3).map((target, index) => ({
    ...target,
    weight: weights[index] || 0,
    hit: false
  }));
}
