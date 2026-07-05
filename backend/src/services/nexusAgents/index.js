import { BreakoutRetestAgent } from './BreakoutRetestAgent.js';
import { ChartPatternAgent } from './ChartPatternAgent.js';
import { ContinuationAgent, FalseBreakoutAgent, LiquiditySweepAgent, PullbackAgent, ReversalAgent } from './PriceActionAgents.js';
import { VolumeConfirmationAgent } from './VolumeConfirmationAgent.js';
import { MultiTimeframeBiasAgent } from './MultiTimeframeBiasAgent.js';
import { RiskPlanAgent } from './RiskPlanAgent.js';
import { NexusConflictResolver } from './NexusConflictResolver.js';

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
  RiskPlanAgent,
  NexusConflictResolver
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
    .filter(output => ['WATCHING', 'SETUP', 'ENTRY', 'EXECUTABLE'].includes(output.status) && ['LONG', 'SHORT'].includes(output.direction))
    .sort((a, b) => statusWeight(b.status) - statusWeight(a.status) || b.confidence - a.confidence)[0] || null;

  const confirmers = [
    new VolumeConfirmationAgent(options.volume),
    new MultiTimeframeBiasAgent(options.multiTimeframe)
  ];
  if (bestThesis && ['SETUP', 'ENTRY', 'EXECUTABLE'].includes(bestThesis.status)) {
    confirmers.push(new RiskPlanAgent(options.risk));
  }
  const confirmerInput = { ...input, thesis: bestThesis };
  const confirmerOutputs = bestThesis
    ? confirmers.map(agent => agent.analyze(confirmerInput))
    : confirmers.slice(0, 2).map(agent => agent.analyze(input));
  const outputs = [...primaryOutputs, ...confirmerOutputs];
  const resolver = new NexusConflictResolver(options.resolver);
  return {
    outputs,
    final: resolver.resolve(outputs, input)
  };
}

function statusWeight(status) {
  return {
    EXECUTABLE: 4,
    ENTRY: 3,
    SETUP: 2,
    WATCHING: 1
  }[status] || 0;
}
