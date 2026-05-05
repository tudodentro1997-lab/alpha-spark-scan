import { backtestDataService } from './backtestDataService.js';
import logger from '../../utils/logger.js';
import { analyze as sniperAnalyze, calculateFinalScore, detectStructure } from '../analysis/smartMoney.js';

export class BacktestEngine {
  constructor(options = {}) {
    this.initialBalance = options.initialBalance || 1000;
    this.balance = this.initialBalance;
    this.riskPerTrade = options.riskPerTrade || 0.01; // 1%
    this.feeRate = options.feeRate || 0.0005; // 0.05% (Taker Fee realística)
    this.slippage = options.slippage || 0.0015; // 0.15% (Slippage realística para Altcoins)
    
    this.history = [];
    this.equityCurve = [];
    this.currentPosition = null;
  }

  async run(symbol, startStr, endStr) {
    const startTime = new Date(startStr).getTime();
    const endTime = new Date(endStr).getTime();

    logger.info(`🚀 [BACKTEST] Running institutional simulation for ${symbol}`);
    await backtestDataService.init();
    
    // Multi-TF Data Fetching
    const [h4, h1, m1] = await Promise.all([
      backtestDataService.fetchFullHistory(symbol, '4h', startTime - (200 * 4 * 3600000), endTime),
      backtestDataService.fetchFullHistory(symbol, '1h', startTime - (200 * 3600000), endTime),
      backtestDataService.fetchFullHistory(symbol, '1m', startTime, endTime)
    ]);

    let ptr1m = 0;
    let ptr4h = 0;

    for (let i = 50; i < h1.length; i++) {
      const currentH1 = h1[i];
      const currentTime = currentH1.time;
      if (currentTime > endTime) break;

      // Update 4H Pointer
      while (ptr4h < h4.length - 1 && h4[ptr4h + 1].time <= currentTime) {
        ptr4h++;
      }

      // 1. Analyze multi-TF context
      const h1Slice = h1.slice(0, i + 1);
      const h4Slice = h4.slice(0, ptr4h + 1);
      
      const stage1_1h = detectStructure(h1Slice, '1h');
      const stage1_4h = detectStructure(h4Slice, '4h');
      
      const stages = { stage1: stage1_1h };
      const htfBias = { stage1_4h };
      
      const scoreObj = calculateFinalScore(stages, h1Slice, htfBias);
      const analysis = await sniperAnalyze(h1Slice);

      // Overwrite score with our multi-TF aligned score
      analysis.confidenceScore = scoreObj.rawScore;

      // 2. Entry Logic (Score >= 8.0 for Bebel-like Elite signals)
      if (analysis.confidenceScore >= 8.0 && !this.currentPosition) {
        this.openTrade(analysis, currentH1, stage1_1h.trend);
      }

      // 3. Execution Simulation (1-minute resolution)
      const nextH1Time = currentTime + 3600000;
      const m1Slice = [];
      while (ptr1m < m1.length && m1[ptr1m].time < nextH1Time) {
        m1Slice.push(m1[ptr1m]);
        ptr1m++;
      }

      if (this.currentPosition && m1Slice.length > 0) {
        this.updatePosition(this.currentPosition, m1Slice);
      }

      // Track Equity (Compounding)
      this.equityCurve.push({ 
        time: currentTime, 
        equity: this.balance + (this.currentPosition ? this.getUnrealizedPnl(this.currentPosition, currentH1.close) : 0) 
      });
    }

    return this.generateReport(symbol);
  }

  getUnrealizedPnl(pos, currentPrice) {
    const raw = pos.direction === 'LONG' 
      ? (currentPrice - pos.entryPrice) * pos.quantity 
      : (pos.entryPrice - currentPrice) * pos.quantity;
    return raw;
  }

  openTrade(analysis, candle, trend) {
    const direction = trend === 'bullish' ? 'LONG' : 'SHORT';
    const entryPrice = candle.open * (direction === 'LONG' ? (1 + this.slippage) : (1 - this.slippage));
    
    // ATR-based management
    const atr = analysis.indicators?.atr || (entryPrice * 0.005);
    const riskPerUnit = atr * 2.0; 
    
    const stopLoss = direction === 'LONG' ? entryPrice - riskPerUnit : entryPrice + riskPerUnit;
    const takeProfit = direction === 'LONG' ? entryPrice + (riskPerUnit * 3.5) : entryPrice - (riskPerUnit * 3.5);

    const amountToRisk = this.balance * this.riskPerTrade;
    const quantity = amountToRisk / riskPerUnit;

    this.currentPosition = {
      symbol: analysis.symbol,
      direction,
      entryPrice,
      quantity,
      stopLoss,
      takeProfit,
      initialStop: stopLoss,
      entryTime: candle.time,
      status: 'OPEN',
      breakevenApplied: false,
      risk: riskPerUnit
    };
  }

  updatePosition(pos, m1Slice) {
    for (const m1 of m1Slice) {
      const currentPrice = m1.close;
      const move = pos.direction === 'LONG' ? (currentPrice - pos.entryPrice) : (pos.entryPrice - currentPrice);

      // --- EXIT CONDITIONS ---
      const hitSL = pos.direction === 'LONG' ? m1.low <= pos.stopLoss : m1.high >= pos.stopLoss;
      const hitTP = pos.direction === 'LONG' ? m1.high >= pos.takeProfit : m1.low <= pos.takeProfit;

      if (hitSL && hitTP) {
        // Ambiguidade intrabar: sem dados de ticks, aplica regra conservadora baseada
        // no preço de abertura do candle (evento mais próximo primeiro).
        const distToSL = Math.abs(m1.open - pos.stopLoss);
        const distToTP = Math.abs(m1.open - pos.takeProfit);
        if (distToSL <= distToTP) {
          this.closeTrade(pos, pos.stopLoss, m1.time, 'SL');
        } else {
          this.closeTrade(pos, pos.takeProfit, m1.time, 'TP');
        }
        return;
      }

      if (hitSL) {
        this.closeTrade(pos, pos.stopLoss, m1.time, 'SL');
        return;
      }
      if (hitTP) {
        this.closeTrade(pos, pos.takeProfit, m1.time, 'TP');
        return;
      }

      // --- MANAGEMENT (Breakeven & Trailing) ---
      // Breakeven @ 1.5R
      if (!pos.breakevenApplied && move > (pos.risk * 1.5)) {
        pos.stopLoss = pos.entryPrice;
        pos.breakevenApplied = true;
      }

      // Trailing @ 2.5R
      if (pos.breakevenApplied && move > (pos.risk * 2.5)) {
        const newStop = pos.direction === 'LONG' ? currentPrice - pos.risk : currentPrice + pos.risk;
        const improved = pos.direction === 'LONG' ? newStop > pos.stopLoss : newStop < pos.stopLoss;
        if (improved) pos.stopLoss = newStop;
      }
    }
  }

  closeTrade(pos, price, time, reason) {
    const exitPrice = price * (pos.direction === 'LONG' ? (1 - this.slippage) : (1 + this.slippage));
    const rawPnl = pos.direction === 'LONG' 
      ? (exitPrice - pos.entryPrice) * pos.quantity 
      : (pos.entryPrice - exitPrice) * pos.quantity;
    
    const fees = (pos.entryPrice * pos.quantity * this.feeRate) + (exitPrice * pos.quantity * this.feeRate);
    const netPnl = rawPnl - fees;

    this.balance += netPnl;
    this.history.push({ 
      ...pos, 
      exitPrice, 
      exitTime: time, 
      reason, 
      netPnl, 
      balanceAfter: this.balance,
      duration: (time - pos.entryTime) / 3600000 // hours
    });
    this.currentPosition = null;
  }

  generateReport(symbol) {
    const totalTrades = this.history.length;
    const wins = this.history.filter(t => t.netPnl > 0).length;
    const totalNetProfit = this.balance - this.initialBalance;
    const netProfitPct = (totalNetProfit / this.initialBalance) * 100;
    
    const grossProfit = this.history.filter(t => t.netPnl > 0).reduce((acc, t) => acc + t.netPnl, 0);
    const grossLoss = Math.abs(this.history.filter(t => t.netPnl <= 0).reduce((acc, t) => acc + t.netPnl, 0));
    const profitFactor = grossLoss === 0 ? grossProfit : grossProfit / grossLoss;

    let maxEquity = this.initialBalance;
    let maxDrawdown = 0;
    for (const entry of this.equityCurve) {
      if (entry.equity > maxEquity) maxEquity = entry.equity;
      const dd = (maxEquity - entry.equity) / maxEquity * 100;
      if (dd > maxDrawdown) maxDrawdown = dd;
    }

    // Expectancy per trade
    const expectancy = totalTrades > 0 ? totalNetProfit / totalTrades : 0;

    return {
      symbol,
      summary: {
        totalTrades,
        wins,
        winRate: (wins / (totalTrades || 1)) * 100,
        initialBalance: this.initialBalance,
        finalBalance: this.balance,
        netProfit: totalNetProfit,
        netProfitPct,
        maxDrawdown,
        profitFactor,
        expectancy
      },
      trades: this.history,
      equityCurve: this.equityCurve
    };
  }
}
