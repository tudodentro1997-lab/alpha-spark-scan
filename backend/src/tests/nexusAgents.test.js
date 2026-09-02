import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BreakoutRetestAgent,
  ContinuationAgent,
  FalseBreakoutAgent,
  LiquiditySweepAgent,
  MomentumConfirmationAgent,
  NexusConflictResolver,
  PullbackAgent,
  ReversalAgent,
  RiskPlanAgent,
  runNexusAgents
} from '../services/nexusAgents/index.js';

function candle(i, close, options = {}) {
  const open = options.open ?? close - 0.2;
  return {
    time: 1_700_000_000_000 + i * 900_000,
    open,
    high: options.high ?? Math.max(open, close) + 0.35,
    low: options.low ?? Math.min(open, close) - 0.35,
    close,
    volume: options.volume ?? 1000
  };
}

function makeBaseCandles(count = 40, start = 96, step = 0.08) {
  return Array.from({ length: count }, (_, i) => candle(i, start + i * step));
}

test('BreakoutRetestAgent returns SETUP for closed breakout without retest', () => {
  const candles = makeBaseCandles(36, 96, 0.07);
  candles[candles.length - 2] = candle(34, 99.6, { high: 99.9, low: 98.9, volume: 1100 });
  candles[candles.length - 1] = candle(35, 101.2, { open: 99.7, high: 101.4, low: 99.65, volume: 1800 });

  const result = new BreakoutRetestAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles,
    levels: { resistance: [100], support: [96] }
  });

  assert.equal(result.status, 'SETUP');
  assert.equal(result.radarMode, 'CONFIRMATION_PENDING');
  assert.equal(result.confirmed, false);
  assert.equal(result.direction, 'LONG');
  assert.equal(result.phase, 'breakout');
  assert.ok(result.confirmations.includes('closed_candle_breakout'));
  assert.equal(result.sendToRadar, true);
  assert.equal(result.sendToAutoSignals, false);
  assert.ok(result.missingConfirmations.includes('RETEST'));
  assert.equal(result.confirmationPlan.retestRequired, true);
  assert.equal(result.earlyEntryPlan.risk, 'HIGH');
  assert.equal(result.radarOnly, true);
  assert.equal(result.executionCandidate, false);
});

test('MomentumConfirmationAgent does not generate signal without structural thesis', () => {
  const result = new MomentumConfirmationAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles: makeBaseCandles(60, 100, 0.1)
  });

  assert.equal(result.status, 'NO_SIGNAL');
  assert.equal(result.executionCandidate, false);
});

test('BreakoutRetestAgent watches pre-breakout before confirmation for Radar Nexus', () => {
  const candles = makeBaseCandles(40, 96.2, 0.08);
  candles[candles.length - 1] = candle(39, 99.45, { open: 99.25, high: 99.7, low: 99.1, volume: 1150 });

  const result = new BreakoutRetestAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles,
    levels: { resistance: [100], support: [96] }
  });

  assert.equal(result.status, 'PRE_MOVEMENT');
  assert.equal(result.radarMode, 'PRE_MOVEMENT');
  assert.equal(result.confirmed, false);
  assert.equal(result.direction, 'LONG');
  assert.equal(result.phase, 'pre_breakout');
  assert.equal(result.radarOnly, true);
  assert.equal(result.sendToRadar, true);
  assert.equal(result.sendToAutoSignals, false);
  assert.equal(result.executionCandidate, false);
  assert.ok(result.warnings.includes('WAIT_CLOSED_BREAKOUT'));
  assert.equal(result.confirmationPlan.triggerPrice, 100);
  assert.ok(result.missingConfirmations.includes('CLOSED_BREAKOUT'));
});

test('BreakoutRetestAgent returns executable candidate after breakout and retest', () => {
  const candles = makeBaseCandles(38, 96, 0.07);
  candles[candles.length - 4] = candle(34, 101.1, { open: 99.6, high: 101.35, low: 99.55, volume: 1900 });
  candles[candles.length - 3] = candle(35, 100.25, { open: 101.0, high: 101.1, low: 99.95, volume: 1300 });
  candles[candles.length - 2] = candle(36, 100.9, { open: 100.2, high: 101.0, low: 100.0, volume: 1400 });
  candles[candles.length - 1] = candle(37, 101.55, { open: 100.95, high: 101.75, low: 100.8, volume: 1900 });

  const result = new BreakoutRetestAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles,
    levels: { resistance: [100], support: [96] }
  });

  assert.ok(['ENTRY', 'EXECUTABLE'].includes(result.status));
  assert.equal(result.radarMode, 'CONFIRMED');
  assert.equal(result.confirmed, true);
  assert.equal(result.direction, 'LONG');
  assert.equal(result.phase, 'retest');
  assert.ok(result.confirmations.includes('retest_confirmed'));
  assert.ok(result.stopLoss < result.entryZone.midpoint);
  assert.ok(result.takeProfit[0] > result.entryZone.midpoint);
});

test('BreakoutRetestAgent does not mark mathematical-only target as EXECUTABLE', () => {
  const candles = makeBaseCandles(38, 96, 0.07);
  candles[candles.length - 4] = candle(34, 101.1, { open: 99.6, high: 101.35, low: 99.55, volume: 1900 });
  candles[candles.length - 3] = candle(35, 100.25, { open: 101.0, high: 101.1, low: 99.95, volume: 1300 });
  candles[candles.length - 2] = candle(36, 100.9, { open: 100.2, high: 101.0, low: 100.0, volume: 1400 });
  candles[candles.length - 1] = candle(37, 101.55, { open: 100.95, high: 101.75, low: 100.8, volume: 1900 });

  const result = new BreakoutRetestAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles,
    levels: { resistance: [100], support: [96] }
  });

  assert.equal(result.status, 'ENTRY');
  assert.ok(result.warnings.includes('MATHEMATICAL_TARGET_ONLY'));
  assert.equal(result.executionCandidate, false);
});

test('LiquiditySweepAgent detects sweep and reclaim without cloning reversal', () => {
  const candles = makeBaseCandles(40, 100, 0);
  candles[candles.length - 1] = candle(39, 99.55, { open: 98.9, high: 100.1, low: 96.8, volume: 1600 });

  const result = new LiquiditySweepAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles
  });

  assert.equal(result.agent, 'LiquiditySweepAgent');
  assert.equal(result.pattern, 'liquidity_sweep');
  assert.equal(result.direction, 'LONG');
  assert.equal(result.status, 'ENTRY');
  assert.ok(result.confirmations.includes('swept_previous_low'));
  assert.notEqual(result.pattern, 'reversal');
});

test('FalseBreakoutAgent detects failed range breakout and blocks late middle-range entry', () => {
  const candles = makeBaseCandles(40, 100, 0);
  candles[candles.length - 2] = candle(38, 102.4, { open: 100.1, high: 102.8, low: 99.8, volume: 1700 });
  candles[candles.length - 1] = candle(39, 99.9, { open: 102.1, high: 102.2, low: 99.7, volume: 1500 });

  const result = new FalseBreakoutAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles
  });

  assert.equal(result.agent, 'FalseBreakoutAgent');
  assert.equal(result.pattern, 'false_breakout');
  assert.equal(result.direction, 'SHORT');
  assert.equal(result.status, 'WAIT_CONFIRMATION');
  assert.ok(result.warnings.includes('LATE_FALSE_BREAKOUT_ENTRY'));
  assert.equal(result.earlyEntryPlan.allowed, false);
});

test('PullbackAgent blocks late pullback chase from entryTiming and lifecycle', () => {
  const candles = makeBaseCandles(40, 96, 0.12);
  candles[candles.length - 1] = candle(39, 103, { open: 101.8, high: 103.4, low: 101.7, volume: 1400 });

  const result = new PullbackAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles,
    marketContext: {
      entryTiming: { action: 'TOO_LATE' },
      movementLifecycle: { blocksChase: true }
    }
  });

  assert.equal(result.status, 'BLOCKED');
  assert.ok(result.blockers.includes('LATE_ENTRY_BLOCKED'));
  assert.equal(result.earlyEntryPlan.allowed, false);
});

test('ContinuationAgent never returns ENTRY when lifecycle blocks chase', () => {
  const candles = makeBaseCandles(40, 96, 0.12);
  candles[candles.length - 1] = candle(39, 104, { open: 101.5, high: 104.4, low: 101.3, volume: 1700 });

  const result = new ContinuationAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles,
    marketContext: { movementLifecycle: { blocksChase: true } }
  });

  assert.equal(result.status, 'BLOCKED');
  assert.notEqual(result.status, 'ENTRY');
  assert.ok(result.blockers.includes('CHASE_BLOCKED_BY_LIFECYCLE'));
});

test('ReversalAgent keeps forming reversal in WAIT_CONFIRMATION without CHOCH', () => {
  const candles = makeBaseCandles(40, 100, 0);
  candles[candles.length - 1] = candle(39, 99.6, { open: 98.8, high: 100.1, low: 96.7, volume: 1500 });

  const result = new ReversalAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles,
    marketContext: { marketRegime: { modules: { reversal: { phase: 'FORMING' } } } }
  });

  assert.equal(result.pattern, 'reversal');
  assert.equal(result.status, 'WAIT_CONFIRMATION');
  assert.equal(result.confirmed, false);
  assert.ok(result.missingConfirmations.includes('CHOCH'));
});

test('RiskPlanAgent blocks signal without stop or TP1', () => {
  const result = new RiskPlanAgent().analyze({
    symbol: 'BTCUSDT',
    timeframe: '15m',
    candles: makeBaseCandles(),
    thesis: {
      direction: 'LONG',
      pattern: 'breakout_retest',
      entryZone: { bottom: 100, top: 101, midpoint: 100.5 }
    }
  });

  assert.equal(result.status, 'BLOCKED');
  assert.ok(result.blockers.includes('NO_TECHNICAL_STOP'));
  assert.ok(result.blockers.includes('NO_LOGICAL_TP1'));
  assert.equal(result.executionCandidate, false);
});

test('RiskPlanAgent downgrades mathematical target and validates against official contract', () => {
  const result = new RiskPlanAgent().analyze({
    symbol: 'BTCUSDT',
    market: 'spot',
    timeframe: '15m',
    candles: makeBaseCandles(),
    thesis: {
      direction: 'LONG',
      status: 'ENTRY',
      pattern: 'breakout_retest',
      entryZone: { bottom: 100, top: 101, midpoint: 100.5 },
      stopLoss: 98,
      takeProfit: [104],
      targetPlanType: 'MATHEMATICAL_RR'
    }
  });

  assert.equal(result.status, 'ENTRY');
  assert.ok(result.warnings.includes('MATHEMATICAL_TARGET_ONLY'));
  assert.equal(result.executionCandidate, false);
  assert.equal(result.sendToAutoSignals, false);
});

test('NexusConflictResolver merges two LONG theses into one strengthened signal', () => {
  const resolver = new NexusConflictResolver();
  const final = resolver.resolve([
    {
      agent: 'BreakoutRetestAgent',
      symbol: 'BTCUSDT',
      market: 'crypto',
      timeframe: '15m',
      status: 'ENTRY',
      direction: 'LONG',
      confidence: 72,
      pattern: 'breakout_retest',
      phase: 'retest',
      entryZone: { bottom: 100, top: 101, midpoint: 100.5 },
      stopLoss: 98.8,
      takeProfit: [103],
      riskReward: 2.08,
      confirmations: ['retest_confirmed'],
      blockers: [],
      warnings: [],
      reason: 'Rompimento com reteste.'
    },
    {
      agent: 'VolumeConfirmationAgent',
      symbol: 'BTCUSDT',
      market: 'crypto',
      timeframe: '15m',
      status: 'SETUP',
      direction: 'LONG',
      confidence: 64,
      confirmations: ['volume_above_average'],
      blockers: [],
      warnings: [],
      reason: 'Volume confirma.'
    }
  ]);

  assert.equal(final.finalStatus, 'ENTRY');
  assert.equal(final.finalDirection, 'LONG');
  assert.deepEqual(final.mergedAgents, ['BreakoutRetestAgent', 'VolumeConfirmationAgent']);
  assert.ok(final.finalConfidence > 72);
  assert.equal(final.sendToRadar, true);
  assert.ok(Array.isArray(final.agents));
  assert.ok(Array.isArray(final.why));
  assert.ok(Array.isArray(final.nextSteps));
  assert.equal(final.direction, 'LONG');
  assert.equal(final.status, 'ENTRY');
});

test('NexusConflictResolver blocks confirmed signal when volume is too weak', () => {
  const resolver = new NexusConflictResolver();
  const final = resolver.resolve([
    {
      agent: 'BreakoutRetestAgent',
      symbol: 'BTCUSDT',
      timeframe: '15m',
      status: 'ENTRY',
      direction: 'LONG',
      confidence: 78,
      score: 78,
      weight: 1.15,
      entryZone: { bottom: 100, top: 101, midpoint: 100.5 },
      stopLoss: 98.8,
      takeProfit: [103],
      riskReward: 2,
      confirmations: ['retest_confirmed'],
      blockers: [],
      warnings: [],
      reason: 'Ready.'
    },
    {
      agent: 'VolumeConfirmationAgent',
      symbol: 'BTCUSDT',
      timeframe: '15m',
      status: 'PRE_MOVEMENT',
      direction: 'LONG',
      confidence: 30,
      warnings: ['VOLUME_TOO_WEAK_FOR_CONFIRMATION'],
      blockers: [],
      confirmations: [],
      reason: 'Volume fraco.'
    }
  ]);

  assert.equal(final.finalStatus, 'BLOCKED');
  assert.ok(final.blockers.includes('VOLUME_TOO_WEAK_FOR_CONFIRMED_SIGNAL'));
  assert.equal(final.entryAllowed, false);
});

test('NexusConflictResolver lowers confidence when MTF is counter trend', () => {
  const resolver = new NexusConflictResolver();
  const base = {
    agent: 'BreakoutRetestAgent',
    symbol: 'BTCUSDT',
    timeframe: '15m',
    status: 'ENTRY',
    direction: 'LONG',
    confidence: 78,
    score: 78,
    weight: 1,
    entryZone: { bottom: 100, top: 101, midpoint: 100.5 },
    stopLoss: 98.8,
    takeProfit: [103],
    riskReward: 2,
    confirmations: ['retest_confirmed'],
    blockers: [],
    warnings: [],
    reason: 'Ready.'
  };
  const aligned = resolver.resolve([base]);
  const counter = resolver.resolve([
    base,
    {
      agent: 'MultiTimeframeBiasAgent',
      symbol: 'BTCUSDT',
      timeframe: '15m',
      status: 'PRE_MOVEMENT',
      direction: 'LONG',
      confidence: 38,
      score: 38,
      weight: 0.85,
      warnings: ['SIGNAL_COUNTER_HIGHER_TIMEFRAME'],
      blockers: [],
      confirmations: [],
      reason: 'Contra HTF.'
    }
  ]);

  assert.ok(counter.finalConfidence < aligned.finalConfidence);
});

test('NexusConflictResolver converts similar LONG and SHORT readings into CONFLICT', () => {
  const resolver = new NexusConflictResolver();
  const final = resolver.resolve([
    { agent: 'A', symbol: 'ETHUSDT', timeframe: '15m', status: 'ENTRY', direction: 'LONG', confidence: 70, blockers: [], confirmations: [], warnings: [], reason: 'Long thesis' },
    { agent: 'B', symbol: 'ETHUSDT', timeframe: '15m', status: 'ENTRY', direction: 'SHORT', confidence: 68, blockers: [], confirmations: [], warnings: [], reason: 'Short thesis' }
  ]);

  assert.equal(final.finalStatus, 'CONFLICT');
  assert.equal(final.executionCandidate, false);
  assert.ok(final.blockers.includes('DIRECTIONAL_CONFLICT'));
});

test('RiskPlanAgent blocker prevents executable final signal', () => {
  const resolver = new NexusConflictResolver();
  const final = resolver.resolve([
    {
      agent: 'BreakoutRetestAgent',
      symbol: 'SOLUSDT',
      timeframe: '15m',
      status: 'EXECUTABLE',
      direction: 'LONG',
      confidence: 86,
      pattern: 'breakout_retest',
      phase: 'retest',
      entryZone: { bottom: 100, top: 101, midpoint: 100.5 },
      stopLoss: 99,
      takeProfit: [104],
      riskReward: 2.67,
      confirmations: ['retest_confirmed'],
      blockers: [],
      warnings: [],
      reason: 'Ready.'
    },
    {
      agent: 'RiskPlanAgent',
      symbol: 'SOLUSDT',
      timeframe: '15m',
      status: 'BLOCKED',
      direction: 'LONG',
      confidence: 20,
      blockers: ['RR_BELOW_MINIMUM'],
      confirmations: [],
      warnings: [],
      reason: 'Plano ruim.'
    }
  ]);

  assert.equal(final.finalStatus, 'BLOCKED');
  assert.equal(final.executionCandidate, false);
});

test('runNexusAgents returns final decision trace without external AI calls', () => {
  const candles = makeBaseCandles(38, 96, 0.07);
  candles[candles.length - 4] = candle(34, 101.1, { open: 99.6, high: 101.35, low: 99.55, volume: 1900 });
  candles[candles.length - 3] = candle(35, 100.25, { open: 101.0, high: 101.1, low: 99.95, volume: 1300 });
  candles[candles.length - 1] = candle(37, 101.55, { open: 100.95, high: 101.75, low: 100.8, volume: 1900 });
  const input = {
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles,
    levels: { resistance: [100], support: [96] },
    higherTimeframes: {
      '1h': makeBaseCandles(40, 96, 0.1),
      '4h': makeBaseCandles(40, 95, 0.12),
      '1d': makeBaseCandles(40, 94, 0.14)
    }
  };
  const result = runNexusAgents(input, { agents: [new BreakoutRetestAgent()] });

  assert.ok(Array.isArray(result.outputs));
  assert.ok(result.final.decisionTrace.route);
  assert.ok(result.final.decisionTrace.thresholds);
  assert.ok(Array.isArray(result.final.agents));
  assert.ok(Array.isArray(result.final.why));
  assert.ok(Array.isArray(result.final.nextSteps));
  assert.ok(result.explanation.title);
  assert.ok(result.snapshot.signalId);
});

test('runNexusAgents treats WATCHING thesis as Radar scout without RiskPlan hard block', () => {
  const candles = makeBaseCandles(40, 96.2, 0.08);
  candles[candles.length - 1] = candle(39, 99.45, { open: 99.25, high: 99.7, low: 99.1, volume: 1150 });
  const input = {
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles,
    levels: { resistance: [100], support: [96] },
    higherTimeframes: {
      '1h': makeBaseCandles(40, 96, 0.1),
      '4h': makeBaseCandles(40, 95, 0.12),
      '1d': makeBaseCandles(40, 94, 0.14)
    }
  };
  const result = runNexusAgents(input, { agents: [new BreakoutRetestAgent()] });

  assert.equal(result.final.finalStatus, 'PRE_MOVEMENT');
  assert.equal(result.final.radarMode, 'PRE_MOVEMENT');
  assert.equal(result.final.confirmed, false);
  assert.equal(result.final.finalDirection, 'LONG');
  assert.equal(result.final.sendToRadar, true);
  assert.equal(result.final.sendToAutoSignals, false);
  assert.equal(result.final.executionCandidate, false);
  assert.ok(!result.outputs.some(output => output.agent === 'RiskPlanAgent'));
});

test('BaseAgent filters candles explicitly marked as open', () => {
  const candles = makeBaseCandles(35, 100, 0.1);
  const openCandle = { ...candle(35, 500), isClosed: false };
  const result = new MomentumConfirmationAgent().analyze({
    symbol: 'BTCUSDT',
    timeframe: '15m',
    candles: [...candles, openCandle],
    thesis: { direction: 'LONG', status: 'WAIT_CONFIRMATION' }
  });

  assert.notEqual(result.currentPrice, 500);
});

test('runNexusAgents snapshot preserves original data when final is later mutated', () => {
  const candles = makeBaseCandles(40, 96.2, 0.08);
  candles[candles.length - 1] = candle(39, 99.45, { open: 99.25, high: 99.7, low: 99.1, volume: 1150 });
  const result = runNexusAgents({
    symbol: 'BTCUSDT',
    market: 'crypto',
    timeframe: '15m',
    candles,
    levels: { resistance: [100], support: [96] }
  }, { agents: [new BreakoutRetestAgent()] });
  const originalStatus = result.snapshot.status;
  result.final.status = 'MUTATED';

  assert.equal(result.snapshot.status, originalStatus);
  assert.equal(Object.isFrozen(result.snapshot), true);
});
