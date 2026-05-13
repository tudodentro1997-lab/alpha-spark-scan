import { BacktestEngineReal } from './src/services/simulation/BacktestEngineReal.js';
import logger from './src/utils/logger.js';
import fs from 'fs';

async function runCachedAudit() {
  const assets = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'];
  const results = [];
  const startStr = '2024-01-01T00:00:00Z';
  const endStr = '2025-05-03T00:00:00Z';
  const progressLogPath = './audit_report_bebel_cached.progress.log';

  fs.writeFileSync(progressLogPath, `[${new Date().toISOString()}] CACHE AUDIT START\n`, 'utf8');

  console.log('\nINICIANDO AUDITORIA CACHE-LOCAL - MOTOR BEBEL');
  console.log(`Periodo: ${startStr} - ${endStr}`);
  console.log('Gestao: 1% risco | max 3 trades | slippage 0.05%\n');

  for (const asset of assets) {
    fs.appendFileSync(progressLogPath, `[${new Date().toISOString()}] ASSET_START ${asset}\n`, 'utf8');
    const engine = new BacktestEngineReal({ initialBalance: 200, progressLogPath });

    try {
      const result = await engine.run(asset, startStr, endStr);
      results.push(result);
      fs.appendFileSync(progressLogPath, `[${new Date().toISOString()}] ASSET_DONE ${asset} trades=${result.summary.totalTrades} pf=${result.summary.profitFactor.toFixed(2)} net=${result.summary.netProfitPct.toFixed(2)}\n`, 'utf8');

      console.log(`\nAtivo: ${asset}`);
      console.log(`Trades: ${result.summary.totalTrades}`);
      console.log(`Win Rate: ${result.summary.winRate.toFixed(1)}%`);
      console.log(`PF: ${result.summary.profitFactor.toFixed(2)}`);
      console.log(`Net %: ${result.summary.netProfitPct.toFixed(2)}%`);
    } catch (err) {
      fs.appendFileSync(progressLogPath, `[${new Date().toISOString()}] ASSET_ERROR ${asset} ${err.message}\n`, 'utf8');
      console.error(`Erro na auditoria cache-local de ${asset}:`, err);
    }
  }

  const finalPath = './audit_report_bebel_cached.json';
  fs.writeFileSync(finalPath, JSON.stringify(results, null, 2));
  fs.appendFileSync(progressLogPath, `[${new Date().toISOString()}] CACHE AUDIT DONE results=${results.length}\n`, 'utf8');

  logger.info(`[BACKTEST-CACHED] Relatorio salvo em ${finalPath}`);
  console.log('\nAUDITORIA CACHE-LOCAL FINALIZADA');
  console.log(`Relatorio salvo em: ${finalPath}\n`);
}

runCachedAudit().catch(console.error);
