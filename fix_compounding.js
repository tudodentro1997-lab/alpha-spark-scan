import fs from 'fs';

const raw = fs.readFileSync('./backend/backtest_results.json', 'utf8');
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

const sorted = [...allTrades].sort((a,b) => a.entryTime - b.entryTime);
const start = new Date(sorted[0].entryTime);
const end = new Date(sorted[sorted.length-1].entryTime);
const durationMonths = (end - start) / (1000 * 60 * 60 * 24 * 30);

// Compounding simulation
let compoundedBalance = 1000;
const riskFraction = 0.02; // 2% risk fraction per trade
let skippedCount = 0;
let largeRCount = 0;

sorted.forEach((t, i) => {
  let risk = Number(t.risk);
  let netPnl = Number(t.netPnl);
  
  if (!risk || isNaN(risk) || risk <= 0.1) {
    risk = 20; // fallback if risk is missing or too small
  }
  if (isNaN(netPnl)) {
    netPnl = 0;
  }
  
  let pnlInR = netPnl / risk;
  
  // Cap extreme anomalies. A normal R-multiple is between -1 and +10.
  // If we have an anomaly where risk was recorded near 0, cap it at -1R to +5R.
  if (pnlInR > 5) {
    pnlInR = 5;
    largeRCount++;
  } else if (pnlInR < -1.5) {
    pnlInR = -1.5;
    largeRCount++;
  }
  
  if (!isNaN(pnlInR) && isFinite(pnlInR)) {
    const tradePnl = compoundedBalance * riskFraction * pnlInR;
    compoundedBalance += tradePnl;
    if (isNaN(compoundedBalance) || !isFinite(compoundedBalance)) {
      console.log(`Failed at trade ${i}: symbol=${t.symbol}, pnl=${netPnl}, risk=${risk}, pnlInR=${pnlInR}, balance before=${compoundedBalance - tradePnl}`);
    }
  } else {
    skippedCount++;
  }
});

console.log(`Duration in Months: ${durationMonths.toFixed(2)}`);
console.log(`Compounded Final Balance: $${compoundedBalance.toFixed(2)}`);
const compoundedMonthlyRate = (Math.pow(compoundedBalance / 1000, 1 / durationMonths) - 1) * 100;
console.log(`Compounded Monthly Growth Rate: ${compoundedMonthlyRate.toFixed(2)}% per month`);
console.log(`Skipped trades due to NaN: ${skippedCount}`);
console.log(`Anomalously large R-multiples capped: ${largeRCount}`);

