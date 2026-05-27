import fs from 'fs';
import path from 'path';

function summarizeFile(filename) {
  const filepath = path.join('./backend', filename);
  if (!fs.existsSync(filepath)) {
    console.log(`File not found: ${filepath}`);
    return;
  }
  const raw = fs.readFileSync(filepath, 'utf8');
  const parsed = JSON.parse(raw);
  
  console.log(`\n================ ${filename} ===============`);
  if (Array.isArray(parsed)) {
    console.log(`Array of ${parsed.length} assets`);
    let totalTrades = 0;
    parsed.forEach(assetObj => {
      const tradesCount = assetObj.trades ? assetObj.trades.length : 0;
      totalTrades += tradesCount;
      console.log(`- Asset: ${assetObj.symbol} | Trades: ${tradesCount} | Net Profit: ${assetObj.summary?.netProfitPct?.toFixed(2)}% | Win Rate: ${assetObj.summary?.winRate?.toFixed(2)}%`);
    });
    console.log(`Total Trades across all assets: ${totalTrades}`);
  } else if (typeof parsed === 'object') {
    const keys = Object.keys(parsed);
    console.log(`Object with keys: ${keys.join(', ')}`);
    if (Array.isArray(parsed.results)) {
      console.log(`Results array of ${parsed.results.length} elements`);
    }
  }
}

summarizeFile('audit_report_bebel_final.json');
summarizeFile('backtest_results_real.json');
summarizeFile('backtest_results.json');
