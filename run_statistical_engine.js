import fs from 'fs';
import path from 'path';

const filepath = './backend/backtest_results.json';
if (!fs.existsSync(filepath)) {
  console.error("File not found:", filepath);
  process.exit(1);
}

const raw = fs.readFileSync(filepath, 'utf8');
const assets = JSON.parse(raw);

let allTrades = [];
assets.forEach(assetObj => {
  if (assetObj.trades) {
    assetObj.trades.forEach(t => {
      // Inject asset symbol since the JSON might have "ASSET" or missing symbol
      allTrades.push({
        ...t,
        symbol: assetObj.symbol
      });
    });
  }
});

console.log(`Loaded ${allTrades.length} trades from ${assets.length} assets.`);

// 1. GLOBAL METRICS
function computeMetrics(trades, initialBalance = 1000) {
  if (trades.length === 0) {
    return { total: 0, wins: 0, losses: 0, winRate: 0, profitFactor: 0, netProfit: 0, averagePnl: 0 };
  }
  
  const wins = trades.filter(t => t.netPnl > 0);
  const losses = trades.filter(t => t.netPnl < 0);
  const breakevens = trades.filter(t => t.netPnl === 0);
  
  const winRate = (wins.length / trades.length) * 100;
  
  const grossWin = wins.reduce((sum, t) => sum + t.netPnl, 0);
  const grossLoss = losses.reduce((sum, t) => sum + Math.abs(t.netPnl), 0);
  
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;
  const netProfit = grossWin - grossLoss;
  const averagePnl = netProfit / trades.length;
  
  const avgWin = wins.length > 0 ? grossWin / wins.length : 0;
  const avgLoss = losses.length > 0 ? grossLoss / losses.length : 0;
  const payoff = avgLoss > 0 ? avgWin / avgLoss : 0;
  
  // Risk calculations
  const avgRisk = trades.reduce((sum, t) => sum + (t.risk || 0), 0) / trades.length;
  
  // Streaks
  let maxWinStreak = 0;
  let maxLossStreak = 0;
  let curWinStreak = 0;
  let curLossStreak = 0;
  
  // Sort by entry time
  const sorted = [...trades].sort((a,b) => a.entryTime - b.entryTime);
  
  sorted.forEach(t => {
    if (t.netPnl > 0) {
      curWinStreak++;
      curLossStreak = 0;
      if (curWinStreak > maxWinStreak) maxWinStreak = curWinStreak;
    } else if (t.netPnl < 0) {
      curLossStreak++;
      curWinStreak = 0;
      if (curLossStreak > maxLossStreak) maxLossStreak = curLossStreak;
    } else {
      curWinStreak = 0;
      curLossStreak = 0;
    }
  });
  
  // Drawdown based on equity curve
  let balance = initialBalance;
  let peak = initialBalance;
  let maxDD = 0;
  
  sorted.forEach(t => {
    balance += t.netPnl;
    if (balance > peak) peak = balance;
    const dd = ((peak - balance) / peak) * 100;
    if (dd > maxDD) maxDD = dd;
  });
  
  return {
    total: trades.length,
    wins: wins.length,
    losses: losses.length,
    breakevens: breakevens.length,
    winRate,
    profitFactor,
    netProfit,
    averagePnl,
    avgWin,
    avgLoss,
    payoff,
    avgRisk,
    maxWinStreak,
    maxLossStreak,
    maxDD,
    finalBalance: balance
  };
}

const globalMetrics = computeMetrics(allTrades);
console.log("\n--- GLOBAL PERFORMANCE ---");
console.log(`Total Trades: ${globalMetrics.total}`);
console.log(`Wins: ${globalMetrics.wins} | Losses: ${globalMetrics.losses} | BE: ${globalMetrics.breakevens}`);
console.log(`Win Rate: ${globalMetrics.winRate.toFixed(2)}%`);
console.log(`Profit Factor: ${globalMetrics.profitFactor.toFixed(2)}`);
console.log(`Net Profit: $${globalMetrics.netProfit.toFixed(2)}`);
console.log(`Average Win: $${globalMetrics.avgWin.toFixed(2)} | Average Loss: $${globalMetrics.avgLoss.toFixed(2)}`);
console.log(`Payoff Ratio (Payoff Médio): ${globalMetrics.payoff.toFixed(2)}`);
console.log(`Average Risk: $${globalMetrics.avgRisk.toFixed(2)}`);
console.log(`Max Win Streak: ${globalMetrics.maxWinStreak} | Max Loss Streak: ${globalMetrics.maxLossStreak}`);
console.log(`Max Drawdown: ${globalMetrics.maxDD.toFixed(2)}%`);

// 2. SEGMENTATION BY ASSET
console.log("\n--- PERFORMANCE BY ASSET ---");
const byAsset = {};
allTrades.forEach(t => {
  if (!byAsset[t.symbol]) byAsset[t.symbol] = [];
  byAsset[t.symbol].push(t);
});

Object.entries(byAsset).forEach(([symbol, list]) => {
  const m = computeMetrics(list);
  console.log(`Asset: ${symbol.padEnd(10)} | Total: ${m.total.toString().padStart(3)} | WR: ${m.winRate.toFixed(1)}% | PF: ${m.profitFactor.toFixed(2)} | Net Pnl: $${m.netProfit.toFixed(2)} | DD: ${m.maxDD.toFixed(1)}%`);
});

// 3. SEGMENTATION BY DIRECTION (LONG/SHORT)
console.log("\n--- PERFORMANCE BY DIRECTION ---");
const longs = allTrades.filter(t => t.direction === 'LONG');
const shorts = allTrades.filter(t => t.direction === 'SHORT');

const longM = computeMetrics(longs);
const shortM = computeMetrics(shorts);

console.log(`LONG  | Total: ${longM.total.toString().padStart(3)} | WR: ${longM.winRate.toFixed(1)}% | PF: ${longM.profitFactor.toFixed(2)} | Net Pnl: $${longM.netProfit.toFixed(2)}`);
console.log(`SHORT | Total: ${shortM.total.toString().padStart(3)} | WR: ${shortM.winRate.toFixed(1)}% | PF: ${shortM.profitFactor.toFixed(2)} | Net Pnl: $${shortM.netProfit.toFixed(2)}`);

// 4. SEGMENTATION BY HOUR OF DAY (ENTRY HOUR UTC)
console.log("\n--- PERFORMANCE BY HOUR OF DAY (UTC) ---");
const byHour = Array.from({ length: 24 }, () => []);
allTrades.forEach(t => {
  const date = new Date(t.entryTime);
  const hour = date.getUTCHours();
  byHour[hour].push(t);
});

byHour.forEach((list, hour) => {
  if (list.length > 0) {
    const m = computeMetrics(list);
    console.log(`Hour: ${hour.toString().padStart(2, '0')}h | Total: ${m.total.toString().padStart(3)} | WR: ${m.winRate.toFixed(1)}% | PF: ${m.profitFactor.toFixed(2)} | Net Pnl: $${m.netProfit.toFixed(2)}`);
  }
});

// 5. SEGMENTATION BY VOLATILITY (ADX proxy or risk size or asset volatility)
// Let's divide trades into high score vs low score
console.log("\n--- PERFORMANCE BY SCORE LEVEL ---");
const highScores = allTrades.filter(t => (t.score || 0) >= 80);
const lowScores = allTrades.filter(t => (t.score || 0) < 80);

const highM = computeMetrics(highScores);
const lowM = computeMetrics(lowScores);

console.log(`Score >= 80 | Total: ${highM.total.toString().padStart(3)} | WR: ${highM.winRate.toFixed(1)}% | PF: ${highM.profitFactor.toFixed(2)} | Net Pnl: $${highM.netProfit.toFixed(2)}`);
console.log(`Score <  80 | Total: ${lowM.total.toString().padStart(3)} | WR: ${lowM.winRate.toFixed(1)}% | PF: ${lowM.profitFactor.toFixed(2)} | Net Pnl: $${lowM.netProfit.toFixed(2)}`);

// 6. IS 30% MONTHLY GOAL REALISTIC?
// We need to see monthly net profit over the backtest timeline.
// Let's check timeline range of trades.
const sorted = [...allTrades].sort((a,b) => a.entryTime - b.entryTime);
const start = new Date(sorted[0].entryTime);
const end = new Date(sorted[sorted.length-1].entryTime);
const durationMonths = (end - start) / (1000 * 60 * 60 * 24 * 30);
console.log(`\nTimeline: ${start.toISOString().slice(0,10)} to ${end.toISOString().slice(0,10)} (${durationMonths.toFixed(1)} months)`);
const monthlyRate = (globalMetrics.netProfit / 1000) / durationMonths * 100;
console.log(`Average Monthly Return (based on initial $1000): ${monthlyRate.toFixed(2)}% per month`);

// Let's see cumulative compounding return if we actually compound
let compoundedBalance = 1000;
const riskFraction = 0.02; // 2% risk fraction
sorted.forEach(t => {
  // Let's assume trade PnL was originally calculated relative to the balance at that time.
  // In the backtest, netPnl was computed based on risk and quantity. Let's see if we can compound:
  // t.netPnl / t.balanceAfter is not correct. Let's estimate compounding:
  // If the trade won or lost in R terms, PnL in R is t.netPnl / risk. Let's estimate:
  const pnlInR = t.risk > 0 ? t.netPnl / t.risk : t.netPnl > 0 ? 1.5 : -1.0;
  const tradePnl = compoundedBalance * riskFraction * pnlInR;
  compoundedBalance += tradePnl;
});
console.log(`Compounded Final Balance from $1000: $${compoundedBalance.toFixed(2)}`);
const compoundedMonthlyRate = (Math.pow(compoundedBalance / 1000, 1 / durationMonths) - 1) * 100;
console.log(`Compounded Monthly Growth Rate: ${compoundedMonthlyRate.toFixed(2)}% per month`);

