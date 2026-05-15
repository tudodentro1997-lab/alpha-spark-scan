
import { BacktestEngineReal } from './BacktestEngineReal.js';
import logger from '../../utils/logger.js';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

async function runAudit() {
    const assets = ['BTC/USDT', 'ETH/USDT', 'SOL/USDT'];
    const start = '2024-01-01';
    const end = '2025-05-14'; // Data recente

    const auditResultsDir = path.resolve('audit_results');
    if (!fs.existsSync(auditResultsDir)) {
        fs.mkdirSync(auditResultsDir);
    }

    const overallSummary = {
        timestamp: new Date().toISOString(),
        assets: assets,
        period: { start, end },
        results: {}
    };

    for (const asset of assets) {
        try {
            const engine = new BacktestEngineReal({
                initialBalance: 1000,
                entryScoreThreshold: 85,
                progressLogPath: path.join(auditResultsDir, `${asset.replace('/', '_')}_progress.log`)
            });

            const report = await engine.run(asset, start, end);
            
            const reportPath = path.join(auditResultsDir, `${asset.replace('/', '_')}_report.json`);
            fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
            
            overallSummary.results[asset] = report.summary;
            logger.info(`✅ Audit for ${asset} completed. Net Profit: ${report.summary.netProfitPct.toFixed(2)}%`);
        } catch (err) {
            logger.error(`❌ Audit for ${asset} failed: ${err.message}`);
            console.error(err);
        }
    }

    const summaryPath = path.join(auditResultsDir, 'audit_summary.json');
    fs.writeFileSync(summaryPath, JSON.stringify(overallSummary, null, 2));
    
    logger.info('🏁 Institutional Audit Master completed.');
    console.table(Object.entries(overallSummary.results).map(([asset, summary]) => ({
        Asset: asset,
        Profit: `${summary.netProfitPct.toFixed(2)}%`,
        WinRate: `${summary.winRate.toFixed(1)}%`,
        PF: summary.profitFactor.toFixed(2),
        DD: `${summary.maxDrawdown.toFixed(1)}%`,
        Trades: summary.totalTrades
    })));
}

runAudit().catch(err => {
    logger.error(`Fatal Audit Error: ${err.message}`);
    process.exit(1);
});
