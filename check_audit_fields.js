import fs from 'fs';
import path from 'path';

const filepath = './backend/audit_report_bebel_final.json';
const raw = fs.readFileSync(filepath, 'utf8');
const parsed = JSON.parse(raw);

const btc = parsed.find(a => a.symbol === 'BTC/USDT');
if (btc && btc.trades && btc.trades.length > 0) {
  console.log("Audit Bebel Trades sample keys:", Object.keys(btc.trades[0]));
  console.log("Audit Bebel Trade 1 details:", JSON.stringify(btc.trades[0], null, 2));
  
  // check if there are any setups or timeframes
  const timeframes = new Set();
  const setups = new Set();
  const reasons = new Set();
  btc.trades.forEach(t => {
    if (t.timeframe) timeframes.add(t.timeframe);
    if (t.setup) setups.add(t.setup);
    if (t.reason) reasons.add(t.reason);
  });
  console.log("Found timeframes in Audit Bebel:", Array.from(timeframes));
  console.log("Found setups in Audit Bebel:", Array.from(setups));
  console.log("Found reasons in Audit Bebel:", Array.from(reasons));
}
