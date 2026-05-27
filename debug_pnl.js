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

let zeroRisk = 0;
let extremelySmallRisk = 0;

allTrades.forEach((t, i) => {
  const risk = Number(t.risk);
  if (risk === 0) {
    zeroRisk++;
  } else if (Math.abs(risk) < 0.001) {
    extremelySmallRisk++;
  }
});

console.log(`Total trades: ${allTrades.length}`);
console.log(`Zero Risks: ${zeroRisk}`);
console.log(`Extremely Small Risks (<0.001): ${extremelySmallRisk}`);

// Find the maximum and minimum PnL and risk
const pnlValues = allTrades.map(t => Number(t.netPnl));
const riskValues = allTrades.map(t => Number(t.risk));

console.log(`Max PnL: ${Math.max(...pnlValues)}`);
console.log(`Min PnL: ${Math.min(...pnlValues)}`);
console.log(`Max Risk: ${Math.max(...riskValues)}`);
console.log(`Min Risk: ${Math.min(...riskValues)}`);
