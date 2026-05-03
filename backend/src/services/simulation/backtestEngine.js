import { backtestDataService } from './backtestDataService.js';
import logger from '../../utils/logger.js';
import { fp } from '../../utils/formatter.js';
import { analyze as sniperAnalyze } from '../analysis/smartMoney.js';

export class BacktestEngine {
  constructor(options = {}) {
    this.initialBalance = options.initialBalance || 1000;
    this.balance = this.initialBalance;
    this.riskPerTrade = options.riskPerTrade || 0.01; // 1%
    this.feeRate = options.feeRate || 0.0006; // 0.06%
    this.slippage = options.slippage || 0.0005; // 0.05%
    
    this.history = [];
    this.equityCurve = [];
    this.currentPosition = null;
  }

  async run(symbol, startStr, endStr) {
    const startTime = new Date(startStr).getTime();
    const endTime = new Date(endStr).getTime();

    logger.info(`🚀 [BACKTEST] Starting simulation for ${symbol}`);
    await backtestDataService.init();
    
    const [h4, h1, m15, m5, m1] = await Promise.all([
      backtestDataService.fetchFullHistory(symbol, '4h', startTime - (200 * 4 * 3600000), endTime),
      backtestDataService.fetchFullHistory(symbol, '1h', startTime - (200 * 3600000), endTime),
      backtestDataService.fetchFullHistory(symbol, '15m', startTime - (200 * 15 * 60000), endTime),
      backtestDataService.fetchFullHistory(symbol, '5m', startTime - (200 * 5 * 60000), endTime),
      backtestDataService.fetchFullHistory(symbol, '1m', startTime, endTime)
    ]);

    let ptr1m = 0;

    for (let i = 100; i < h1.length; i++) {
      const currentH1 = h1[i];
      const currentTime = currentH1.time;
      if (currentTime > endTime) break;

      const h1Slice = h1.slice(0, i + 1);
      
      // 1. Run Sniper Analysis
      const analysis = await sniperAnalyze(h1Slice);

      // 2. Signal Logic (Threshold 6.0 para Alta Qualidade)
      if (analysis.confidenceScore >= 6.0 && !this.currentPosition) {
        this.openTrade(analysis, currentH1);
      }

      // 3. Update Position (Minute-by-Minute)
      const nextH1Time = currentTime + 3600000;
      const m1Slice = [];
      while (ptr1m < m1.length && m1[ptr1m].time < nextH1Time) {
        m1Slice.push(m1[ptr1m]);
        ptr1m++;
      }

      if (this.currentPosition && m1Slice.length > 0) {
        this.updatePosition(this.currentPosition, m1Slice);
      }

      this.equityCurve.push({ 
        time: currentTime, 
        equity: this.balance + (this.currentPosition ? (this.currentPosition.unrealizedPnl || 0) : 0) 
      });
    }

    return this.generateReport(symbol);
  }

  openTrade(analysis, candle) {
    const direction = analysis.signal === 'Long' ? 'LONG' : 'SHORT';
    const entryPrice = candle.open * (direction === 'LONG' ? (1 + this.slippage) : (1 - this.slippage));
    
    const atr = analysis.indicators?.atr || (entryPrice * 0.005);
    const riskPerUnit = atr * 1.5;
    const stopLoss = direction === 'LONG' ? entryPrice - riskPerUnit : entryPrice + riskPerUnit;
    const takeProfit = direction === 'LONG' ? entryPrice + (riskPerUnit * 3) : entryPrice - (riskPerUnit * 3);

    const amountToRisk = this.balance * this.riskPerTrade;
    const quantity = amountToRisk / riskPerUnit;

    this.currentPosition = {
      symbol: analysis.symbol,
      direction,
      entryPrice,
      quantity,
      stopLoss,
      takeProfit,
      entryTime: candle.time,
      status: 'OPEN',
      unrealizedPnl: 0
    };
  }

  updatePosition(pos, m1Slice) {
    for (const m1 of m1Slice) {
      const hitSL = pos.direction === 'LONG' ? m1.low <= pos.stopLoss : m1.high >= pos.stopLoss;
      const hitTP = pos.direction === 'LONG' ? m1.high >= pos.takeProfit : m1.low <= pos.takeProfit;

      if (hitSL) {
        this.closeTrade(pos, pos.stopLoss, m1.time, 'SL');
        return;
      }
      if (hitTP) {
        this.closeTrade(pos, pos.takeProfit, m1.time, 'TP');
        return;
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
    this.history.push({ ...pos, exitPrice, exitTime: time, reason, netPnl, balanceAfter: this.balance });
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

    // Calculate Drawdown
    let maxEquity = this.initialBalance;
    let maxDrawdown = 0;
    for (const entry of this.equityCurve) {
      if (entry.equity > maxEquity) maxEquity = entry.equity;
      const dd = (maxEquity - entry.equity) / maxEquity * 100;
      if (dd > maxDrawdown) maxDrawdown = dd;
    }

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
        profitFactor
      },
      trades: this.history,
      equityCurve: this.equityCurve
    };
  }
}
