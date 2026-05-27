import fs from 'fs';
import path from 'path';

const filepath = './backend/backtest_results.json';
const raw = fs.readFileSync(filepath, 'utf8');
const parsed = JSON.parse(raw);

const btc = parsed.find(a => a.symbol === 'BTC/USDT');
if (btc && btc.trades && btc.trades.length > 0) {
  console.log("BTC Trades sample keys:", Object.keys(btc.trades[0]));
  console.log("BTC Trade 1 details:", JSON.stringify(btc.trades[0], null, 2));
  console.log("BTC Trade 2 details:", JSON.stringify(btc.trades[1], null, 2));
  
  // check if there are any setups or timeframes
  const timeframes = new Set();
  const setups = new Set();
  const reasons = new Set();
  btc.trades.forEach(t => {
    if (t.timeframe) timeframes.add(t.timeframe);
    if (t.setup) setups.add(t.setup);
    if (t.reason) reasons.add(t.reason);
  });
  console.log("Found timeframes in BTC:", Array.from(timeframes));
  console.log("Found setups in BTC:", Array.from(setups));
  console.log("Found reasons in BTC:", Array.from(reasons));
}
