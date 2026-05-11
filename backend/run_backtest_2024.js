
import { BacktestEngineReal } from './src/services/simulation/BacktestEngineReal.js';
import logger from './src/utils/logger.js';
import fs from 'fs';
import path from 'path';

async function run() {
  const assets = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'];
  const results = [];
  
  // Real Period: 2024 to May 2025
  const startStr = '2024-01-01T00:00:00Z';
  const endStr   = '2025-05-11T00:00:00Z';

  logger.info(`🔥 [BACKTEST-2024] Starting realistic backtest for ${assets.length} assets...`);
  logger.info(`📅 Period: ${startStr} to ${endStr}`);
  logger.info(`💰 Initial Capital: $200.00`);

  for (const asset of assets) {
    try {
      const engine = new BacktestEngineReal({
        initialBalance: 200,
        riskPerTrade: 0.10, // 10% de risco por trade (agressivo mas comum na Bebel)
        feeRate: 0.0005,   // Taxa realística
        slippage: 0.001    // 0.1% de slippage para realismo
      });

      const report = await engine.run(asset, startStr, endStr);
      results.push(report);
      
      logger.info(`✅ [BACKTEST-2024] ${asset}: WR ${report.summary.winRate.toFixed(1)}% | PF ${report.summary.profitFactor.toFixed(2)} | Net ${report.summary.netProfitPct.toFixed(2)}% | Final $${report.summary.finalBalance.toFixed(2)}`);
    } catch (err) {
      logger.error(`❌ [BACKTEST-2024] Failed for ${asset}: ${err.message}`);
      console.error(err);
    }
  }

  // Save full results to a JSON file
  const outputPath = path.resolve('backtest_results_real.json');
  fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
  
  logger.info(`📊 [BACKTEST-2024] All tests completed. Results saved to ${outputPath}`);
  
  // Print summary table
  console.log('\n' + '='.repeat(60));
  console.log('      ALPHA SPARK / BEBEL - REALISTIC BACKTEST REPORT');
  console.log('='.repeat(60));
  console.log('Asset      | WR %   | PF    | Net %     | Final $  | Trades');
  console.log('-'.repeat(60));
  results.forEach(r => {
    console.log(`${r.symbol.padEnd(10)} | ${r.summary.winRate.toFixed(1).padStart(6)} | ${r.summary.profitFactor.toFixed(2).padStart(5)} | ${r.summary.netProfitPct.toFixed(2).padStart(8)}% | ${r.summary.finalBalance.toFixed(2).padStart(8)} | ${r.summary.totalTrades}`);
  });
  console.log('='.repeat(60));
}

run().catch(console.error);
