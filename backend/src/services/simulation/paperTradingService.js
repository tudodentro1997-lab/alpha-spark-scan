/**
 * Paper Trading Service
 * Manages simulated trades for users.
 */

const activeSimulations = new Map();

export const openSimulatedTrade = (userId, tradeData) => {
  const simulationId = `sim_${Date.now()}`;
  const simulation = {
    id: simulationId,
    userId,
    ...tradeData,
    status: "OPEN",
    openPrice: tradeData.price,
    timestamp: Date.now(),
    pnl: 0,
    pnlPercentage: 0
  };

  activeSimulations.set(simulationId, simulation);
  return simulation;
};

export const getSimulatedTrades = (userId) => {
  return Array.from(activeSimulations.values()).filter(s => s.userId === userId);
};

export const updateSimulatedTrades = (currentPrices) => {
  // Update PnL for all active simulations
  activeSimulations.forEach((sim, id) => {
    const currentPrice = currentPrices[sim.symbol];
    if (currentPrice) {
      const pnl = sim.type === "Long" 
        ? currentPrice - sim.openPrice 
        : sim.openPrice - currentPrice;
      
      sim.pnl = pnl;
      sim.pnlPercentage = (pnl / sim.openPrice) * 100;
      
      // Auto-close check
      if (sim.takeProfit && currentPrice >= sim.takeProfit && sim.type === "Long") sim.status = "CLOSED_TP";
      if (sim.stopLoss && currentPrice <= sim.stopLoss && sim.type === "Long") sim.status = "CLOSED_SL";
      // ... vice versa for short
    }
  });
};
