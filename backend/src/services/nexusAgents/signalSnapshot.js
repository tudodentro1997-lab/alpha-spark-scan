import { stableSignalId } from './agentUtils.js';

export function buildNexusSignalSnapshot(finalResult = {}, context = {}) {
  const direction = finalResult.direction || finalResult.finalDirection || 'NEUTRAL';
  const status = finalResult.status || finalResult.finalStatus || 'NO_SIGNAL';
  const signalId = finalResult.decisionTrace?.stableId || stableSignalId({
    symbol: finalResult.symbol || context.symbol,
    timeframe: finalResult.timeframe || context.timeframe,
    direction,
    pattern: finalResult.winningPattern || finalResult.pattern || 'nexus_agents',
    phase: status,
    entryZone: finalResult.entryZone
  });

  return deepFreeze({
    signalId,
    symbol: finalResult.symbol || context.symbol || '',
    market: finalResult.market || context.market || 'crypto',
    createdAt: context.timestamp || new Date().toISOString(),
    timeframe: finalResult.timeframe || context.timeframe || '15m',
    status,
    signalType: finalResult.signalType || 'no_trade',
    direction,
    finalScore: Number(finalResult.finalScore ?? finalResult.finalConfidence ?? 0),
    confidence: Number(finalResult.confidence ?? finalResult.finalConfidence ?? 0),
    entryZone: finalResult.entryZone || null,
    stopLoss: finalResult.stopLoss ?? null,
    takeProfit: Array.isArray(finalResult.takeProfit) ? [...finalResult.takeProfit] : [],
    riskReward: finalResult.riskReward ?? null,
    agents: (finalResult.agents || finalResult.agentTrace || []).map(agent => ({ ...agent })),
    features: {
      blockers: [...(finalResult.blockers || [])],
      warnings: [...(finalResult.warnings || [])],
      confirmations: [...(finalResult.confirmations || [])],
      missingConfirmations: [...(finalResult.missingConfirmations || [])],
      decisionTrace: finalResult.decisionTrace || null
    },
    outcome: null
  });
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const item of Object.values(value)) {
    deepFreeze(item);
  }
  return value;
}
