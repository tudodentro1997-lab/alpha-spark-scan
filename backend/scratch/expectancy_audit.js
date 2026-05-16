import fs from 'fs';
import path from 'path';

try {
  const file = path.resolve('./data/signal_journal.json');
  const raw = fs.readFileSync(file, 'utf8');
  const data = JSON.parse(raw);

  const terminalOutcomes = new Set(['TP', 'WIN', 'PROFIT', 'SL', 'LOSS']);
  const closed = data.filter(r => {
    const outcome = String(r.outcome || '').toUpperCase();
    const hasRealPnl = r.pnl !== null && r.pnl !== undefined && Number.isFinite(Number(r.pnl));
    return terminalOutcomes.has(outcome) || hasRealPnl;
  });

  function calcMetrics(subset) {
    if (subset.length === 0) return { count: 0 };
    const wins = subset.filter(r => r.pnl > 0 || ['TP', 'WIN', 'PROFIT'].includes(String(r.outcome).toUpperCase()));
    const losses = subset.filter(r => r.pnl < 0 || ['SL', 'LOSS'].includes(String(r.outcome).toUpperCase()));
    
    const grossProfit = wins.reduce((sum, r) => sum + Math.max(Number(r.pnl || 0), 0), 0);
    const grossLoss = Math.abs(losses.reduce((sum, r) => sum + Math.min(Number(r.pnl || 0), 0), 0));
    const totalPnl = subset.reduce((sum, r) => sum + Number(r.pnl || 0), 0);
    
    return {
      count: subset.length,
      winRate: (wins.length / subset.length * 100).toFixed(2) + '%',
      expectancy: (totalPnl / subset.length).toFixed(4),
      profitFactor: grossLoss > 0 ? (grossProfit / grossLoss).toFixed(2) : (grossProfit > 0 ? 'Inf' : '0'),
      avgWin: wins.length ? (grossProfit / wins.length).toFixed(4) : 0,
      avgLoss: losses.length ? (grossLoss / losses.length).toFixed(4) : 0,
    };
  }

  console.log("=== GLOBAL STATS ===");
  console.log(calcMetrics(closed));

  console.log("\n=== DIRECTION ===");
  console.log("LONG", calcMetrics(closed.filter(r => r.direction === 'LONG')));
  console.log("SHORT", calcMetrics(closed.filter(r => r.direction === 'SHORT')));

  console.log("\n=== SCORE BUCKETS ===");
  ['95-100', '85-95', '75-85', '65-75', '50-65', '0-50'].forEach(b => {
    console.log(b, calcMetrics(closed.filter(r => r.scoreBucket === b)));
  });

  console.log("\n=== SMC FEATURES ===");
  console.log("BOS", calcMetrics(closed.filter(r => r.features?.smc?.bos)));
  console.log("CHOCH", calcMetrics(closed.filter(r => r.features?.smc?.choch)));
  console.log("Order Blocks", calcMetrics(closed.filter(r => r.features?.smc?.orderBlocks > 0)));
  console.log("FVGs", calcMetrics(closed.filter(r => r.features?.smc?.fvgs > 0)));
  console.log("Liquidity Sweep", calcMetrics(closed.filter(r => r.features?.smc?.liquidityZones > 0)));

  console.log("\n=== COMBINATIONS ===");
  console.log("CHOCH + FVG", calcMetrics(closed.filter(r => r.features?.smc?.choch && r.features?.smc?.fvgs > 0)));
  console.log("CHOCH + OB", calcMetrics(closed.filter(r => r.features?.smc?.choch && r.features?.smc?.orderBlocks > 0)));
  console.log("Sweep + CHOCH", calcMetrics(closed.filter(r => r.features?.smc?.liquidityZones > 0 && r.features?.smc?.choch)));

  console.log("\n=== SETUP TYPES ===");
  const setupTypes = [...new Set(closed.map(r => r.features?.decision?.setupType).filter(Boolean))];
  setupTypes.forEach(t => {
    console.log(t, calcMetrics(closed.filter(r => r.features?.decision?.setupType === t)));
  });
  
  console.log("\n=== REASONS (Partial Text Match) ===");
  const reasonKeywords = ['Squeeze', 'ADX', 'MACD', 'RSI', 'Trend', 'Reversal', 'Breakout', 'Pullback'];
  reasonKeywords.forEach(kw => {
     const matches = closed.filter(r => (r.features?.reasons || []).some(reason => String(reason).toLowerCase().includes(kw.toLowerCase())));
     console.log(kw, calcMetrics(matches));
  });

} catch (error) {
  console.error("Error analyzing:", error);
}
