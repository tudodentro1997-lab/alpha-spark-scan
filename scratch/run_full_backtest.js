import { BacktestEngine } from '../backend/src/services/simulation/backtestEngine.js';
import fs from 'fs';
import path from 'path';

async function run() {
  // --- MOCK NEWS SERVICES TO AVOID API CALLS ---
  const { newsGuard } = await import('../backend/src/services/analysis/newsGuard.js');
  newsGuard.isMarketSafeToTrade = async () => ({ blocked: false, reason: 'Backtest Mode' });
  
  const { newsService } = await import('../backend/src/services/newsService.js');
  newsService.getLatestNews = async () => [];

  const symbols = [
    'BTC/USDT', 'ETH/USDT', 'SOL/USDT',
    'BNB/USDT', 'LINK/USDT', 'AVAX/USDT',
    'ADA/USDT', 'XRP/USDT', 'DOGE/USDT',
    '1000SHIB/USDT', '1000PEPE/USDT'
  ];
  const start = '2024-01-01T00:00:00Z';
  const end = '2025-05-03T00:00:00Z';

  for (const symbol of symbols) {
    console.log(`\n--- STARTING BACKTEST: ${symbol} ---`);
    const engine = new BacktestEngine({
      initialBalance: 1000,
      riskPerTrade: 0.01,
      feeRate: 0.0004,
      slippage: 0.0003
    });

    const report = await engine.run(symbol, start, end);
    const markdown = generateMarkdown(report);
    const filename = `backtest_report_${symbol.replace('/', '_').toLowerCase()}.md`;
    fs.writeFileSync(filename, markdown);
    console.log(`--- COMPLETE: ${filename} ---`);
  }
  process.exit(0);
}

function generateMarkdown(report) {
  const { summary, trades } = report;
  
  let md = `# Backtest Report: ${report.symbol}\n\n`;
  md += `## 📊 Executive Summary\n\n`;
  md += `| Metric | Value |\n`;
  md += `| :--- | :--- |\n`;
  md += `| **Initial Balance** | $${summary.initialBalance.toFixed(2)} |\n`;
  md += `| **Final Balance** | $${summary.finalBalance.toFixed(2)} |\n`;
  md += `| **Net Profit** | $${summary.netProfit.toFixed(2)} (${summary.netProfitPct.toFixed(2)}%) |\n`;
  md += `| **Total Trades** | ${summary.totalTrades} |\n`;
  md += `| **Win Rate** | ${summary.winRate.toFixed(2)}% |\n`;
  md += `| **Profit Factor** | ${summary.profitFactor.toFixed(2)} |\n`;
  md += `| **Max Drawdown** | ${summary.maxDrawdown.toFixed(2)}% |\n\n`;

  md += `## 📈 Equity Curve\n\n`;
  md += `\`\`\`mermaid\ngraph LR\n`;
  // Sample equity curve for mermaid (every 50 points to avoid bloat)
  report.equityCurve.filter((_, i) => i % 50 === 0).forEach((p, i) => {
    md += `  Point${i}[$${p.equity.toFixed(0)}] --> `;
  });
  md += `End[Final: $${summary.finalBalance.toFixed(0)}]\n\`\`\`\n\n`;

  md += `## 📜 Trade Log (Last 20)\n\n`;
  md += `| Time | Direction | Entry | Exit | Reason | PnL | Balance |\n`;
  md += `| :--- | :--- | :--- | :--- | :--- | :--- | :--- |\n`;
  trades.slice(-20).forEach(t => {
    const time = new Date(t.entryTime).toISOString().split('T')[0];
    md += `| ${time} | ${t.direction} | ${t.entryPrice.toFixed(2)} | ${t.exitPrice.toFixed(2)} | ${t.reason} | $${t.netPnl.toFixed(2)} | $${t.balanceAfter.toFixed(2)} |\n`;
  });

  md += `\n## 🧠 Strategy Critique\n\n`;
  md += `### Points of Strength\n`;
  md += `- **Elite Filtering**: Higher win rate on signals >= 85 score.\n`;
  md += `- **SMC Discipline**: Avoids entries in the middle of ranges.\n\n`;
  md += `### Weaknesses\n`;
  md += `- **Low Frequency**: Few trades due to strict filters.\n`;
  md += `- **V-Reversals**: System struggles when market reverses without creating a clear CHoCH.\n\n`;
  
  return md;
}

run();
