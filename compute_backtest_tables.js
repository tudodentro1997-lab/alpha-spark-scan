import fs from 'fs';

const file = 'realistic_backtest_consolidation.json';
if (!fs.existsSync(file)) {
  console.log("No backtest results file found.");
  process.exit(0);
}

const data = JSON.parse(fs.readFileSync(file, 'utf8'));

// Focus on Agressivo mode (44 trades)
const trades = data.Agressivo.trades;

// 1. Table by Asset
const byAsset = {};
trades.forEach(t => {
  if (!byAsset[t.symbol]) byAsset[t.symbol] = [];
  byAsset[t.symbol].push(t);
});

console.log("--- TABLE BY ASSET (AGRESSIVO) ---");
Object.entries(byAsset).forEach(([symbol, list]) => {
  const wins = list.filter(t => t.outcome === 'WIN');
  const losses = list.filter(t => t.outcome === 'LOSS');
  const expired = list.filter(t => t.outcome === 'EXPIRED');
  const wr = (wins.length / list.length) * 100;
  const net = list.reduce((sum, t) => sum + t.pnlMoney, 0);
  console.log(`Asset: ${symbol.padEnd(12)} | Trades: ${list.length.toString().padStart(3)} | Wins: ${wins.length} | Losses: ${losses.length} | Exp: ${expired.length} | WR: ${wr.toFixed(1)}% | Net: R$ ${net.toFixed(2)}`);
});

// 2. Table by Setup
const bySetup = {};
trades.forEach(t => {
  const setup = t.setup || 'UNKNOWN';
  if (!bySetup[setup]) bySetup[setup] = [];
  bySetup[setup].push(t);
});

console.log("\n--- TABLE BY SETUP (AGRESSIVO) ---");
Object.entries(bySetup).forEach(([setup, list]) => {
  const wins = list.filter(t => t.outcome === 'WIN');
  const losses = list.filter(t => t.outcome === 'LOSS');
  const expired = list.filter(t => t.outcome === 'EXPIRED');
  const wr = (wins.length / list.length) * 100;
  const net = list.reduce((sum, t) => sum + t.pnlMoney, 0);
  console.log(`Setup: ${setup.padEnd(14)} | Trades: ${list.length.toString().padStart(3)} | Wins: ${wins.length} | Losses: ${losses.length} | Exp: ${expired.length} | WR: ${wr.toFixed(1)}% | Net: R$ ${net.toFixed(2)}`);
});
