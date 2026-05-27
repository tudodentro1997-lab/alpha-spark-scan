import fs from 'fs';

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
      allTrades.push({
        ...t,
        symbol: assetObj.symbol
      });
    });
  }
});

// Sort by entry time
allTrades.sort((a,b) => a.entryTime - b.entryTime);

// 1. GLOBAL METRICS
const wins = allTrades.filter(t => t.netPnl > 0);
const losses = allTrades.filter(t => t.netPnl < 0);
const totalTrades = allTrades.length;
const winRate = (wins.length / totalTrades) * 100;
const grossWin = wins.reduce((sum, t) => sum + t.netPnl, 0);
const grossLoss = losses.reduce((sum, t) => sum + Math.abs(t.netPnl), 0);
const profitFactor = grossWin / grossLoss;
const netProfit = grossWin - grossLoss;
const averagePnl = netProfit / totalTrades;
const avgWin = grossWin / wins.length;
const avgLoss = grossLoss / losses.length;
const payoff = avgWin / avgLoss;

// Drawdown and streaks
let balance = 1000;
let peak = 1000;
let maxDD = 0;
let maxWinStreak = 0;
let maxLossStreak = 0;
let curWinStreak = 0;
let curLossStreak = 0;

allTrades.forEach(t => {
  balance += t.netPnl;
  if (balance > peak) peak = balance;
  const dd = ((peak - balance) / peak) * 100;
  if (dd > maxDD) maxDD = dd;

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

// 2. CHECK IF FEW TRADES MASK LOSSES (CONCENTRATION ANALYSIS)
const sortedPnlDesc = [...allTrades].sort((a,b) => b.netPnl - a.netPnl);
const top5Trades = sortedPnlDesc.slice(0, 5);
const top5Pnl = top5Trades.reduce((sum, t) => sum + t.netPnl, 0);
const top5Pct = (top5Pnl / netProfit) * 100;

const top10Trades = sortedPnlDesc.slice(0, 10);
const top10Pnl = top10Trades.reduce((sum, t) => sum + t.netPnl, 0);
const top10Pct = (top10Pnl / netProfit) * 100;

// Gini coefficient of positive trades (wins)
const winPnlSorted = wins.map(t => t.netPnl).sort((a,b) => a - b);
const nWins = winPnlSorted.length;
let numSum = 0;
for (let i = 0; i < nWins; i++) {
  numSum += (i + 1) * winPnlSorted[i];
}
const denSum = winPnlSorted.reduce((sum, x) => sum + x, 0);
const giniWins = (2 * numSum) / (nWins * denSum) - (nWins + 1) / nWins;

// 3. SEGMENTATION BY VOLATILITY PROXY (Beta vs Alpha, high vs low standard deviation assets)
// Let's calculate standard deviation of returns per asset to classify high vs low volatility.
const assetVolatility = {};
const byAsset = {};
allTrades.forEach(t => {
  if (!byAsset[t.symbol]) byAsset[t.symbol] = [];
  byAsset[t.symbol].push(t);
});

Object.entries(byAsset).forEach(([symbol, list]) => {
  const pnlList = list.map(t => t.netPnl);
  const mean = pnlList.reduce((sum, x) => sum + x, 0) / pnlList.length;
  const variance = pnlList.reduce((sum, x) => sum + Math.pow(x - mean, 2), 0) / pnlList.length;
  const stdDev = Math.sqrt(variance);
  assetVolatility[symbol] = stdDev;
});

// Segment trades into High Volatility Assets (stdDev > mean stdDev) vs Low Volatility Assets
const stdDevs = Object.values(assetVolatility);
const avgStdDev = stdDevs.reduce((sum, x) => sum + x, 0) / stdDevs.length;

const highVolTrades = allTrades.filter(t => assetVolatility[t.symbol] >= avgStdDev);
const lowVolTrades = allTrades.filter(t => assetVolatility[t.symbol] < avgStdDev);

function computeSimpleMetrics(list) {
  const ws = list.filter(t => t.netPnl > 0);
  const ls = list.filter(t => t.netPnl < 0);
  const wr = (ws.length / list.length) * 100;
  const gw = ws.reduce((sum, t) => sum + t.netPnl, 0);
  const gl = ls.reduce((sum, t) => sum + Math.abs(t.netPnl), 0);
  const pf = gl > 0 ? gw / gl : Infinity;
  const net = gw - gl;
  return { total: list.length, wr, pf, net };
}

const highVolMetrics = computeSimpleMetrics(highVolTrades);
const lowVolMetrics = computeSimpleMetrics(lowVolTrades);

// 4. SEGMENTATION BY HOUR OF DAY (UTC)
const hourlyPnl = Array.from({ length: 24 }, () => []);
allTrades.forEach(t => {
  const date = new Date(t.entryTime);
  const hour = date.getUTCHours();
  hourlyPnl[hour].push(t);
});

const hourlySummary = hourlyPnl.map((list, hour) => {
  if (list.length === 0) return { hour, total: 0, wr: 0, pf: 0, net: 0 };
  const m = computeSimpleMetrics(list);
  return { hour, ...m };
});

// Output all compiled findings to a JSON file so that we can structure them beautifully
const output = {
  global: {
    totalTrades,
    wins: wins.length,
    losses: losses.length,
    winRate,
    profitFactor,
    netProfit,
    averagePnl,
    avgWin,
    avgLoss,
    payoff,
    maxWinStreak,
    maxLossStreak,
    maxDD,
    finalBalance: balance
  },
  concentration: {
    top5Pnl,
    top5Pct,
    top10Pnl,
    top10Pct,
    giniWins
  },
  volatility: {
    assetVolatility,
    highVol: highVolMetrics,
    lowVol: lowVolMetrics
  },
  hourly: hourlySummary
};

fs.writeFileSync('quantitative_audit_results.json', JSON.stringify(output, null, 2));
console.log("Quantitative audit complete. Results saved in quantitative_audit_results.json");
console.log(`Top 5 trades contribution: ${top5Pct.toFixed(2)}% | Net: $${top5Pnl.toFixed(2)}`);
console.log(`Top 10 trades contribution: ${top10Pct.toFixed(2)}% | Net: $${top10Pnl.toFixed(2)}`);
console.log(`Gini Coefficient of Wins: ${giniWins.toFixed(4)} (close to 0 = distributed, close to 1 = concentrated)`);
console.log(`High Volatility Assets Metrics (stdDev >= ${avgStdDev.toFixed(2)}): Trades: ${highVolMetrics.total}, Net Pnl: $${highVolMetrics.net.toFixed(2)}, PF: ${highVolMetrics.pf.toFixed(2)}, WR: ${highVolMetrics.wr.toFixed(1)}%`);
console.log(`Low Volatility Assets Metrics (stdDev < ${avgStdDev.toFixed(2)}): Trades: ${lowVolMetrics.total}, Net Pnl: $${lowVolMetrics.net.toFixed(2)}, PF: ${lowVolMetrics.pf.toFixed(2)}, WR: ${lowVolMetrics.wr.toFixed(1)}%`);
