import { BacktestEngineReal } from './BacktestEngineReal.js';
import logger from '../../utils/logger.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../../..');

async function run() {
  const assets = ['BTC/USDT', 'ETH/USDT', 'DOGE/USDT', 'BASED/USDT', 'BNB/USDT', 'ARB/USDT', 'UNI/USDT'];
  const results = [];
  
  // Institutional Period: Jan 2025 to Jan 2026
  const startStr = '2025-01-01T00:00:00Z';
  const endStr   = '2026-01-31T23:59:59Z';

  logger.info(`🔥 [BACKTEST-TASK] Starting backtest for ${assets.length} assets...`);
  logger.info(`📅 Period: ${startStr} to ${endStr}`);

  for (const asset of assets) {
    try {
      const engine = new BacktestEngineReal({
        initialBalance: 1000,
        riskPerTrade: 0.02, // 2% risk
        feeRate: 0.0004,   // VIP 0 fees approx
        slippage: 0.0005,
        entryScoreThreshold: 85
      });

      const report = await engine.run(asset, startStr, endStr);
      results.push(report);
      
      logger.info(`✅ [BACKTEST-TASK] ${asset}: WR ${report.summary.winRate.toFixed(1)}% | PF ${report.summary.profitFactor.toFixed(2)} | Net ${report.summary.netProfitPct.toFixed(2)}%`);
    } catch (err) {
      logger.error(`❌ [BACKTEST-TASK] Failed for ${asset}: ${err.message}`);
    }
  }

  // Save full results to a JSON file
  const outputPath = path.join(BACKEND_ROOT, 'backtest_results_real.json');
  fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
  
  logger.info(`📊 [BACKTEST-TASK] All tests completed. Results saved to ${outputPath}`);
  
  // Print summary table
  console.log('\n--- BACKTEST SUMMARY TABLE ---');
  console.log('Asset      | WR %   | PF    | Net %  | Trades');
  console.log('-------------------------------------------');
  results.forEach(r => {
    console.log(`${r.symbol.padEnd(10)} | ${r.summary.winRate.toFixed(1).padStart(6)} | ${r.summary.profitFactor.toFixed(2).padStart(5)} | ${r.summary.netProfitPct.toFixed(2).padStart(6)}% | ${r.summary.totalTrades}`);
  });
  console.log('-------------------------------------------');
}

run().catch(console.error);
