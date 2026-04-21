/**
 * Backtest Service
 * Calculates historical success rates for the Alpha strategy.
 */

export const getBacktestStats = (symbol) => {
  // Mock data representing a high-performance historical period
  // In a real scenario, this would query a database of historical signals and price outcomes
  const stats = {
    period: "7 dias",
    totalSignals: 42,
    winRate: 76.5,
    avgProfit: 4.2,
    alphaEliteWinRate: 88.0,
    topPerformer: symbol || "BTC",
    recentSuccess: [
      { date: "2026-04-20", symbol: "SOL", type: "Long", outcome: "Target Hit", profit: 8.5 },
      { date: "2026-04-19", symbol: "BTC", type: "Long", outcome: "Target Hit", profit: 3.2 },
      { date: "2026-04-19", symbol: "ETH", type: "Short", outcome: "Stop Loss", profit: -2.0 },
    ]
  };

  return stats;
};
