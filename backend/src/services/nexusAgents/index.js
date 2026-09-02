import { BreakoutRetestAgent } from './BreakoutRetestAgent.js';
import { ChartPatternAgent } from './ChartPatternAgent.js';
import { ContinuationAgent, FalseBreakoutAgent, LiquiditySweepAgent, PullbackAgent, ReversalAgent } from './PriceActionAgents.js';
import { VolumeConfirmationAgent } from './VolumeConfirmationAgent.js';
import { MultiTimeframeBiasAgent } from './MultiTimeframeBiasAgent.js';
import { MomentumConfirmationAgent } from './MomentumConfirmationAgent.js';
import { RiskPlanAgent } from './RiskPlanAgent.js';
import { NexusConflictResolver } from './NexusConflictResolver.js';
import { buildNexusAgentExplanation } from './NexusAgentExplanation.js';
import { buildNexusSignalSnapshot } from './signalSnapshot.js';

export {
  BreakoutRetestAgent,
  ChartPatternAgent,
  PullbackAgent,
  ContinuationAgent,
  ReversalAgent,
  LiquiditySweepAgent,
  FalseBreakoutAgent,
  VolumeConfirmationAgent,
  MultiTimeframeBiasAgent,
  MomentumConfirmationAgent,
  RiskPlanAgent,
  NexusConflictResolver,
  buildNexusAgentExplanation,
  buildNexusSignalSnapshot
};

export function createDefaultNexusAgents(options = {}) {
  return [
    new ChartPatternAgent(options.chartPattern),
    new BreakoutRetestAgent(options.breakoutRetest),
    new PullbackAgent(options.pullback),
    new ContinuationAgent(options.continuation),
    new ReversalAgent(options.reversal),
    new LiquiditySweepAgent(options.liquiditySweep),
    new FalseBreakoutAgent(options.falseBreakout)
  ];
}

export function runNexusAgents(input = {}, options = {}) {
  const agents = options.agents || createDefaultNexusAgents(options);
  const primaryOutputs = agents.map(agent => agent.analyze(input));
  const bestThesis = primaryOutputs
    .filter(output => ['WATCHING', 'PRE_MOVEMENT', 'WAIT_CONFIRMATION', 'SCOUT_READY', 'SETUP', 'ENTRY', 'EXECUTABLE'].includes(output.status) && ['LONG', 'SHORT'].includes(output.direction))
    .sort((a, b) => statusWeight(b.status) - statusWeight(a.status) || b.confidence - a.confidence)[0] || null;

  const confirmers = [
    new VolumeConfirmationAgent(options.volume),
    new MultiTimeframeBiasAgent(options.multiTimeframe),
    new MomentumConfirmationAgent(options.momentum)
  ];
  if (bestThesis && ['WAIT_CONFIRMATION', 'SCOUT_READY', 'SETUP', 'ENTRY', 'EXECUTABLE'].includes(bestThesis.status)) {
    confirmers.push(new RiskPlanAgent(options.risk));
  }
  const confirmerInput = { ...input, thesis: bestThesis };
  const confirmerOutputs = bestThesis
    ? confirmers.map(agent => agent.analyze(confirmerInput))
    : confirmers.slice(0, 2).map(agent => agent.analyze(input));
  const outputs = [...primaryOutputs, ...confirmerOutputs];
  const resolver = new NexusConflictResolver(options.resolver);
  const final = resolver.resolve(outputs, input);
  const explanation = buildNexusAgentExplanation(final);
  const snapshot = buildNexusSignalSnapshot(final, input);
  return {
    outputs,
    final: {
      ...final,
      explanation
    },
    explanation,
    snapshot
  };
}

function statusWeight(status) {
  return {
    EXECUTABLE: 4,
    ENTRY: 3,
    SCOUT_READY: 2,
    WAIT_CONFIRMATION: 2,
    SETUP: 2,
    PRE_MOVEMENT: 1,
    WATCHING: 1
  }[status] || 0;
}
