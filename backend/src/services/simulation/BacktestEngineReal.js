
import { backtestDataService } from './backtestDataService.js';
import logger from '../../utils/logger.js';
import { analyzeAsset } from '../analysis/index.js';

export class BacktestEngineReal {
  constructor(options = {}) {
    this.initialBalance = options.initialBalance || 200;
    this.balance = this.initialBalance;
    this.riskPerTrade = 0.01; // RIGOROSO: 1% fixo
    this.maxConcurrentTrades = 3; // RIGOROSO: Max 3 simultâneos
    this.feeRate = 0.0004; // Taker fee Binance Futures
    this.slippage = 0.0005; // 0.05% slippage
    this.entryScoreThreshold = options.entryScoreThreshold ?? 85;
    
    this.positions = [];
    this.history = [];
    this.auditLogs = [];
    this.equityCurve = [];
    this.metrics = {
        maxDrawdown: 0,
        winRate: 0,
        profitFactor: 0,
        totalTrades: 0,
        maxConsecutiveLosses: 0,
        currentConsecutiveLosses: 0
    };
  }

  async run(symbol, startStr, endStr) {
    const startTime = new Date(startStr).getTime();
    const endTime = new Date(endStr).getTime();

    logger.info(`🔥 [AUDIT-BEBEL] Iniciando auditoria real para ${symbol}`);
    await backtestDataService.init();
    
    const timeframes = ['1m', '5m', '15m', '1h', '4h', '1d'];
    const data = {};
    
    for (const tf of timeframes) {
        const offset = this.getOffsetMs(tf, 250);
        data[`klines${tf}`] = await backtestDataService.fetchFullHistory(symbol, tf, startTime - offset, endTime);
    }

    let btcData = null;
    if (!symbol.startsWith('BTC')) {
        btcData = {
            klines1h: await backtestDataService.fetchFullHistory('BTC/USDT', '1h', startTime - (250 * 3600000), endTime),
            klines4h: await backtestDataService.fetchFullHistory('BTC/USDT', '4h', startTime - (250 * 4 * 3600000), endTime)
        };
    }

    const funding = await backtestDataService.fetchFundingHistory(symbol, startTime, endTime);
    const oiHistory = await backtestDataService
      .fetchOpenInterestHistory(symbol, '1h', startTime - (250 * 3600000), endTime)
      .catch(() => []);

    const h1 = data.klines1h;
    const m1 = data.klines1m;
    let ptr1m = 0;
    
    let startIndex = h1.findIndex(k => k.time >= startTime);
    if (startIndex === -1) startIndex = 100;

    for (let i = startIndex; i < h1.length; i++) {
      const currentH1 = h1[i];
      const currentTime = currentH1.time;
      if (currentTime > endTime) break;

      const oiWindow = this.sliceData(oiHistory, currentTime).slice(-20);
      const oiValues = oiWindow
        .map(point => Number(point.openInterestUsd || point.openInterest || 0))
        .filter(value => Number.isFinite(value) && value > 0);
      const latestOI = oiValues[oiValues.length - 1] || 0;

      // 1. Preparar Janela Deslizante (Sliding Window)
      const simulationData = {
          ticker: { lastPrice: currentH1.close, priceChangePercent: 0, quoteVolume: currentH1.volume },
          klines1h: h1.slice(0, i + 1),
          klines4h: this.sliceData(data.klines4h, currentTime),
          klines1d: this.sliceData(data.klines1d, currentTime),
          klines15m: this.sliceData(data.klines15m, currentTime),
          klines5m: this.sliceData(data.klines5m, currentTime),
          derivatives: {
              fundingRate: this.getLatestFunding(funding, currentTime),
              openInterest: latestOI,
              openInterestUsd: latestOI,
              oiHistory: oiValues,
              oiChangePct: this.calculateOiChangePct(oiValues)
          }
      };

      // 2. BTC Bias Realista
      let btcBias = null;
      if (btcData) {
          const h1Btc = this.sliceData(btcData.klines1h, currentTime);
          const h4Btc = this.sliceData(btcData.klines4h, currentTime);
          btcBias = this.calculateRealBtcBias(h1Btc, h4Btc);
      }

      // 3. Chamar Motor REAL da Bebel
      const analysis = await analyzeAsset(symbol, simulationData, 'binance', 'futures', 'multi', { 
          skipAI: true,
          btcBias: btcBias,
          backtestMode: true
      });
      analysis.symbol = symbol;
      const signal = analysis.rawSignal || (analysis.signal === 'LONG' || analysis.signal === 'SHORT' ? analysis.signal : 'WAIT');
      const executionGate = this.getExecutionGate(analysis, signal);

      // 4. Auditoria de Sinais
      if (analysis.confidenceScore > 50) {
          this.auditLogs.push({
              time: currentTime,
              price: currentH1.close,
              score: analysis.confidenceScore,
              signal: signal,
              stage: analysis.signalStage,
              accepted: executionGate.allowed,
              rejectReason: executionGate.reason,
              blockers: analysis.executionBlockers || []
          });
      }

      // 5. Simulação granular (1-minute) e primeiro preço executável pós-análise
      const nextH1Time = (h1[i+1]?.time) || (currentTime + 3600000);
      const m1Slice = [];
      while (ptr1m < m1.length && m1[ptr1m].time < nextH1Time) {
        if (m1[ptr1m].time >= currentTime) m1Slice.push(m1[ptr1m]);
        ptr1m++;
      }

      // 6. Execução Trade-by-Trade: espelha o gate real da Bebel
      const isAlpha = executionGate.allowed;

      if (isAlpha && this.positions.length < this.maxConcurrentTrades && m1Slice.length > 0) {
        const alreadyIn = this.positions.some(p => p.symbol === symbol);
        if (!alreadyIn) {
            const entryCandle = m1Slice[0];
            const executionPrice = entryCandle.open ?? entryCandle.close;
            logger.info(`🚀 [AUDIT] Opening ${signal} at ${executionPrice} | Score: ${analysis.confidenceScore}`);
            this.openTrade(analysis, currentH1, signal, { price: executionPrice, time: entryCandle.time });
        }
      }

      if (this.positions.length > 0 && m1Slice.length > 0) {
        this.updatePositions(m1Slice);
      }

      // Track Equity
      const unrealized = this.positions.reduce((sum, p) => sum + this.getUnrealizedPnl(p, currentH1.close), 0);
      this.equityCurve.push({ time: currentTime, equity: this.balance + unrealized });

      if (i % 1000 === 0) {
        logger.info(`[AUDIT] ${symbol} | Progresso: ${((i/h1.length)*100).toFixed(1)}% | Saldo: $${this.balance.toFixed(2)} | Trades: ${this.history.length}`);
      }
    }

    return this.generateReport(symbol);
  }

  calculateRealBtcBias(h1, h4) {
      const getTrend = (klines) => {
          if (klines.length < 20) return 'neutral';
          const last = klines[klines.length - 1].close;
          const ema = klines.slice(-20).reduce((s, k) => s + k.close, 0) / 20;
          return last > ema ? 'bullish' : 'bearish';
      };
      return { trend1h: getTrend(h1), trend4h: getTrend(h4) };
  }

  getOffsetMs(tf, count) {
      const map = { '1m': 60000, '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };
      return (map[tf] || 3600000) * count;
  }

  sliceData(arr, time) {
      const idx = arr.findIndex(k => k.time > time);
      return idx === -1 ? arr : arr.slice(0, idx);
  }

  getLatestFunding(funding, time) {
      const entry = funding.filter(f => f.time <= time).pop();
      return entry ? entry.rate : 0;
  }

  calculateOiChangePct(values) {
      if (!Array.isArray(values) || values.length < 2) return 0;
      const current = values[values.length - 1];
      const previous = values.length >= 5 ? values[values.length - 5] : values[0];
      return previous > 0 ? ((current - previous) / previous) * 100 : 0;
  }

  getExecutionGate(analysis, signal) {
      const executionBlockers = analysis?.executionBlockers || [];
      const hasPureMathematicalTarget = analysis?.tradeStrategy?.tpSource === 'Mathematical RR 3:1'
        && analysis?.tradeStrategy?.hasStructuralTarget !== true;
      const directional = signal === 'LONG' || signal === 'SHORT';
      const allowed = directional
        && analysis?.confidenceScore >= this.entryScoreThreshold
        && analysis?.isExecutable === true
        && analysis?.signalStage === 'EXECUTABLE'
        && executionBlockers.length === 0
        && !hasPureMathematicalTarget;

      let reason = 'OK';
      if (!directional) reason = 'NO_DIRECTION';
      else if (analysis?.confidenceScore < this.entryScoreThreshold) reason = 'SCORE_BELOW_THRESHOLD';
      else if (analysis?.isExecutable !== true || analysis?.signalStage !== 'EXECUTABLE') reason = 'NOT_EXECUTABLE_STAGE';
      else if (executionBlockers.length > 0) reason = executionBlockers[0];
      else if (hasPureMathematicalTarget) reason = 'MATHEMATICAL_TP_NOT_EXECUTABLE';

      return { allowed, reason };
  }

  getScoreBucket(score = 0) {
      const s = Number(score) || 0;
      if (s >= 95) return '95-100';
      if (s >= 85) return '85-95';
      if (s >= 75) return '75-85';
      if (s >= 65) return '65-75';
      if (s >= 50) return '50-65';
      return '0-50';
  }

  buildScoreBuckets() {
      return this.history.reduce((acc, trade) => {
          const bucket = this.getScoreBucket(trade.score);
          if (!acc[bucket]) {
              acc[bucket] = { trades: 0, wins: 0, losses: 0, grossProfit: 0, grossLoss: 0, expectancy: 0, profitFactor: null };
          }
          const pnl = Number(trade.netPnl || 0);
          acc[bucket].trades++;
          if (pnl > 0) {
              acc[bucket].wins++;
              acc[bucket].grossProfit += pnl;
          } else {
              acc[bucket].losses++;
              acc[bucket].grossLoss += Math.abs(pnl);
          }
          return acc;
      }, {});
  }

  finalizeScoreBuckets(buckets) {
      for (const bucket of Object.values(buckets)) {
          const net = bucket.grossProfit - bucket.grossLoss;
          bucket.winRate = bucket.trades ? (bucket.wins / bucket.trades) * 100 : null;
          bucket.expectancy = bucket.trades ? net / bucket.trades : null;
          bucket.profitFactor = bucket.grossLoss > 0 ? bucket.grossProfit / bucket.grossLoss : (bucket.grossProfit > 0 ? Infinity : null);
      }
      return buckets;
  }

  calculateMaxDrawdown() {
      if (!this.equityCurve.length) return 0;
      let peak = this.initialBalance;
      let maxDrawdown = 0;
      for (const point of this.equityCurve) {
          const equity = Number(point.equity || 0);
          if (equity > peak) peak = equity;
          if (peak > 0) {
              const drawdown = ((peak - equity) / peak) * 100;
              maxDrawdown = Math.max(maxDrawdown, drawdown);
          }
      }
      return maxDrawdown;
  }

  getUnrealizedPnl(pos, price) {
      return pos.direction === 'LONG' ? (price - pos.entryPrice) * pos.quantity : (pos.entryPrice - price) * pos.quantity;
  }

  openTrade(analysis, candle, signal, execution = {}) {
    const { tradeStrategy } = analysis;
    const direction = signal;
    const price = Number(execution.price ?? analysis.price);
    if (!Number.isFinite(price) || price <= 0) return;
    const stopLoss = tradeStrategy.stopLoss;
    const tp1 = tradeStrategy.takeProfit;
    const tp2 = tradeStrategy.takeProfit2;
    const tp3 = tradeStrategy.takeProfit3;
    
    const entryPrice = direction === 'LONG' ? price * (1 + this.slippage) : price * (1 - this.slippage);
    const riskAmount = Math.abs(entryPrice - stopLoss);
    if (riskAmount === 0) return;
    if (direction === 'LONG' && stopLoss >= entryPrice) return;
    if (direction === 'SHORT' && stopLoss <= entryPrice) return;

    // Risco 1% Compounding
    const dollarRisk = this.balance * this.riskPerTrade;
    const quantity = dollarRisk / riskAmount;

    this.positions.push({
      symbol: analysis.symbol,
      direction,
      entryPrice,
      quantity,
      stopLoss,
      takeProfit1: tp1,
      takeProfit2: tp2,
      takeProfit3: tp3,
      initialStop: stopLoss,
      entryTime: execution.time ?? candle.time,
      score: analysis.confidenceScore,
      tp1Hit: false,
      tp2Hit: false,
      realizedPnl: 0
    });
  }

  updatePositions(m1Slice) {
    for (const m1 of m1Slice) {
      for (let i = this.positions.length - 1; i >= 0; i--) {
        const p = this.positions[i];
        
        const hitTP3 = p.direction === 'LONG' ? m1.high >= p.takeProfit3 : m1.low <= p.takeProfit3;
        const hitSL = p.direction === 'LONG' ? m1.low <= p.stopLoss : m1.high >= p.stopLoss;
        if (hitSL && hitTP3) {
            const distToSL = Math.abs(m1.open - p.stopLoss);
            const distToTP = Math.abs(m1.open - p.takeProfit3);
            const exitAtStop = distToSL <= distToTP;
            this.closePosition(i, exitAtStop ? p.stopLoss : p.takeProfit3, m1.time, exitAtStop ? 'SL' : 'TP3');
            continue;
        }

        if (hitSL) {
            this.closePosition(i, p.stopLoss, m1.time, 'SL');
            continue;
        }

        if (hitTP3) {
            this.closePosition(i, p.takeProfit3, m1.time, 'TP3');
            continue;
        }

        // --- CALIBRAGEM: SCALP TP (1:1 RR) ---
        const riskDist = Math.abs(p.entryPrice - p.initialStop);
        const scalpTP = p.direction === 'LONG' ? p.entryPrice + riskDist : p.entryPrice - riskDist;
        const beTrigger = p.direction === 'LONG' ? p.entryPrice + (riskDist * 0.5) : p.entryPrice - (riskDist * 0.5);

        if (!p.tp1Hit) {
            const hitScalp = p.direction === 'LONG' ? m1.high >= scalpTP : m1.low <= scalpTP;
            if (hitScalp) {
                p.tp1Hit = true;
                p.stopLoss = p.entryPrice; 
                const closedQty = p.quantity * 0.5;
                const exitPrice = p.direction === 'LONG'
                    ? scalpTP * (1 - this.slippage)
                    : scalpTP * (1 + this.slippage);
                const partialPnl = p.direction === 'LONG'
                    ? (exitPrice - p.entryPrice) * closedQty
                    : (p.entryPrice - exitPrice) * closedQty;
                const fees = (p.entryPrice * closedQty * this.feeRate) + (exitPrice * closedQty * this.feeRate);
                const netPartial = partialPnl - fees;
                p.quantity -= closedQty;
                p.realizedPnl = (p.realizedPnl || 0) + netPartial;
                this.balance += netPartial;
                logger.info(`💰 [SCALP] 50% Fechado em 1:1 RR | Novo Stop: BE`);
            }
        }

        // --- CALIBRAGEM: BREAKEVEN ANTECIPADO (0.5:1 RR) ---
        if (!p.tp1Hit && p.stopLoss !== p.entryPrice) {
            const hitBE = p.direction === 'LONG' ? m1.high >= beTrigger : m1.low <= beTrigger;
            if (hitBE) {
                p.stopLoss = p.entryPrice;
                logger.info(`🛡️ [BE] Stop movido para entrada (0.5:1 RR atingido)`);
            }
        }
      }
    }
  }

  closePosition(index, price, time, reason) {
    const p = this.positions[index];
    const exitPrice = p.direction === 'LONG' ? price * (1 - this.slippage) : price * (1 + this.slippage);
    const pnl = p.direction === 'LONG' ? (exitPrice - p.entryPrice) * p.quantity : (p.entryPrice - exitPrice) * p.quantity;
    const fees = (p.entryPrice * p.quantity * this.feeRate) + (exitPrice * p.quantity * this.feeRate);
    
    const closeNetPnl = pnl - fees;
    const netPnl = (p.realizedPnl || 0) + closeNetPnl;
    this.balance += closeNetPnl;

    this.history.push({
        ...p,
        exitPrice,
        exitTime: time,
        reason,
        closeNetPnl,
        netPnl,
        balanceAfter: this.balance,
        duration: (time - p.entryTime) / 3600000
    });

    if (netPnl < 0) {
        this.metrics.currentConsecutiveLosses++;
        this.metrics.maxConsecutiveLosses = Math.max(this.metrics.maxConsecutiveLosses, this.metrics.currentConsecutiveLosses);
    } else {
        this.metrics.currentConsecutiveLosses = 0;
    }

    this.positions.splice(index, 1);
  }

  generateReport(symbol) {
    const wins = this.history.filter(t => t.netPnl > 0);
    const losses = this.history.filter(t => t.netPnl <= 0);
    const grossProfit = wins.reduce((s, t) => s + t.netPnl, 0);
    const grossLoss = Math.abs(losses.reduce((s, t) => s + t.netPnl, 0));
    const acceptedSignals = this.auditLogs.filter(log => log.accepted);
    const rejectedSignals = this.auditLogs.filter(log => !log.accepted);
    const scoreBuckets = this.finalizeScoreBuckets(this.buildScoreBuckets());
    const rejectedByReason = rejectedSignals.reduce((acc, log) => {
        const key = log.rejectReason || 'UNKNOWN';
        acc[key] = (acc[key] || 0) + 1;
        return acc;
    }, {});
    
    return {
        symbol,
        summary: {
            initialBalance: this.initialBalance,
            finalBalance: this.balance,
            netProfit: this.balance - this.initialBalance,
            netProfitPct: ((this.balance - this.initialBalance) / this.initialBalance) * 100,
            winRate: (wins.length / (this.history.length || 1)) * 100,
            profitFactor: grossLoss === 0 ? grossProfit : grossProfit / grossLoss,
            totalTrades: this.history.length,
            maxDrawdown: this.calculateMaxDrawdown(),
            auditedSignals: this.auditLogs.length,
            acceptedSignals: acceptedSignals.length,
            rejectedSignals: rejectedSignals.length,
            rejectedByReason,
            scoreBuckets,
            maxConsecutiveLosses: this.metrics.maxConsecutiveLosses,
            avgDuration: this.history.reduce((s, t) => s + t.duration, 0) / (this.history.length || 1)
        },
        trades: this.history,
        auditLogs: this.auditLogs,
        equityCurve: this.equityCurve
    };
  }
}
