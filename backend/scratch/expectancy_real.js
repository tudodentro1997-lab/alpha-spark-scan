import fs from 'fs';

try {
  const data = JSON.parse(fs.readFileSync('audit_report_bebel_final.json', 'utf8'));
  let allTrades = [];
  data.forEach(assetResult => {
      if (assetResult.trades) allTrades = allTrades.concat(assetResult.trades);
  });

  function calcMetrics(subset) {
    if (subset.length === 0) return { count: 0 };
    const wins = subset.filter(r => r.netPnl > 0);
    const losses = subset.filter(r => r.netPnl <= 0);
    const grossProfit = wins.reduce((sum, r) => sum + r.netPnl, 0);
    const grossLoss = Math.abs(losses.reduce((sum, r) => sum + r.netPnl, 0));
    
    return {
      count: subset.length,
      winRate: (wins.length / subset.length * 100).toFixed(2) + '%',
      expectancy: (subset.reduce((sum, r) => sum + r.netPnl, 0) / subset.length).toFixed(4),
      profitFactor: grossLoss > 0 ? (grossProfit / grossLoss).toFixed(2) : (grossProfit > 0 ? 'Inf' : '0'),
      avgWin: wins.length ? (grossProfit / wins.length).toFixed(4) : 0,
      avgLoss: losses.length ? (grossLoss / losses.length).toFixed(4) : 0,
      avgDurationH: (subset.reduce((sum, r) => sum + (r.duration || 0), 0) / subset.length).toFixed(1)
    };
  }

  console.log("=== GLOBAL EXPECTANCY ===");
  console.log(calcMetrics(allTrades));

  console.log("\n=== LONG VS SHORT ===");
  console.log("LONG:", calcMetrics(allTrades.filter(t => t.direction === 'LONG')));
  console.log("SHORT:", calcMetrics(allTrades.filter(t => t.direction === 'SHORT')));

  console.log("\n=== SCORE BUCKETS ===");
  ['95-100', '85-95', '75-85', '65-75', '50-65'].forEach(b => {
      const [min, max] = b.split('-').map(Number);
      console.log(b, calcMetrics(allTrades.filter(t => t.score >= min && t.score < max || (b === '95-100' && t.score === 100))));
  });

  console.log("\n=== EXIT REASONS ===");
  const reasons = [...new Set(allTrades.map(t => t.reason))];
  reasons.forEach(r => {
      console.log(r, calcMetrics(allTrades.filter(t => t.reason === r)));
  });

} catch (e) {
  console.error(e);
}
