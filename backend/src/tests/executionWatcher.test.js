import test from 'node:test';
import assert from 'node:assert';
import { buildExecutionWatcherDecision } from '../services/scanner/executionWatcher.js';
import { buildHybridTriggerDecision } from '../services/scanner/hybridTrigger.js';

const baseAnalysis = {
  symbol: 'BTC/USDT:USDT',
  rawSignal: 'LONG',
  signal: 'Long',
  analysisPrice: 101,
  confidenceScore: 88,
  score100: 88,
  signalStage: 'EXECUTABLE',
  isExecutable: true,
  executionBlockers: [],
  executionQuality: { timingScore: 74 },
  scoreComponents: { flowConfirmation: 66 },
  tradeStrategy: {
    riskReward: '2.10',
    hasStructuralTarget: true,
    stopLoss: 98,
    takeProfit: 106,
    plannedEntry: 101,
  },
  institutionalFlow: {
    long: { score: 7 },
    orderFlow: { available: true },
  },
};

test('execution watcher keeps forming chart pattern as non-executable thesis', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    detectedPatterns: [{
      name: 'Inverse Head & Shoulders (OCOI)',
      direction: 'LONG',
      confidence: 8.1,
      confirmed: false,
      tradable: false,
      lifecycle: { state: 'FORMING', breakLevel: 102, requiresBreak: true },
    }],
  });

  assert.strictEqual(plan.readyToExecute, false);
  assert.strictEqual(plan.state, 'WAIT_PATTERN_CONFIRMATION');
  assert.match(plan.nextAction, /formacao|confirmacao/i);
});

test('execution watcher does not scout an unconfirmed visual pattern', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 68,
    score100: 68,
    signalStage: 'ENTRY',
    isExecutable: false,
    analysisPrice: 103,
    detectedPatterns: [{
      name: 'Inverse Head & Shoulders (OCOI)',
      direction: 'LONG',
      confidence: 8.1,
      confirmed: false,
      tradable: false,
      lifecycle: { state: 'FORMING', breakLevel: 102, requiresBreak: true },
    }],
  }, null, { alphaEntryScore: 85, scoutMinScore: 65 });

  assert.strictEqual(plan.state, 'WAIT_PATTERN_CONFIRMATION');
  assert.strictEqual(plan.scoutReady, false);
  assert.strictEqual(plan.executionMode, 'WATCH');
});

test('execution watcher waits retest after pattern break without acceptance', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    analysisPrice: 103,
    detectedPatterns: [{
      name: 'Inverse Head & Shoulders (OCOI)',
      direction: 'LONG',
      confidence: 8.4,
      confirmed: true,
      tradable: false,
      lifecycle: {
        state: 'BREAK_CONFIRMED',
        breakLevel: 102,
        requiresRetestOrAcceptance: true,
        visualOnlyReason: 'NEEDS_RETEST_OR_DIRECT_ACCEPTANCE'
      },
    }],
  });

  assert.strictEqual(plan.readyToExecute, false);
  assert.strictEqual(plan.state, 'WAIT_RETEST');
});

test('execution watcher promotes only mature pattern with volume and RR', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    analysisPrice: 103,
    detectedPatterns: [{
      name: 'Inverse Head & Shoulders (OCOI)',
      direction: 'LONG',
      confidence: 8.8,
      confirmed: true,
      tradable: true,
      lifecycle: {
        state: 'RETEST_CONFIRMED',
        breakLevel: 102,
        retestConfirmed: true,
        directAcceptance: false,
      },
    }],
  }, null, { alphaEntryScore: 85 });

  assert.strictEqual(plan.readyToExecute, true);
  assert.strictEqual(plan.state, 'READY_TO_EXECUTE');
  assert.strictEqual(plan.checks.volumeConfirmed, true);
  assert.strictEqual(plan.checks.rrOk, true);
});

test('execution watcher accepts pullback entry zone without forcing resistance breakout', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    setupType: 'PULLBACK',
    signalStage: 'ENTRY',
    analysisPrice: 100.9,
    tradeStrategy: {
      ...baseAnalysis.tradeStrategy,
      plannedEntry: 101,
    },
  }, null, { alphaEntryScore: 85 });

  assert.notStrictEqual(plan.state, 'WAIT_BREAK');
  assert.strictEqual(plan.levels.keyLevelSource, 'planned_entry');
});

test('execution watcher promotes moderate pullback to scout instead of waiting for perfection', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 68,
    score100: 68,
    signalStage: 'ENTRY',
    isExecutable: false,
    setupType: 'PULLBACK',
    analysisPrice: 100.9,
    executionQuality: { timingScore: 62 },
    scoreComponents: { flowConfirmation: 54 },
    tradeStrategy: {
      ...baseAnalysis.tradeStrategy,
      riskReward: '1.10',
      plannedEntry: 101,
    },
  }, null, { alphaEntryScore: 85, scoutMinScore: 65, scoutSizeMultiplier: 0.3 });

  assert.strictEqual(plan.readyToExecute, false);
  assert.strictEqual(plan.scoutReady, true);
  assert.strictEqual(plan.executionMode, 'SCOUT');
  assert.strictEqual(plan.positionSizeMultiplier, 0.3);
  assert.strictEqual(plan.state, 'SCOUT_READY');
});

test('execution watcher uses trend route without forcing breakout level', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 68,
    score100: 68,
    signalStage: 'WATCHING',
    isExecutable: false,
    setupType: 'CONTINUATION',
    analysisPrice: 104,
    executionQuality: { timingScore: 56 },
    scoreComponents: { flowConfirmation: 55 },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'TREND',
      action: 'LONG_CONTINUATION',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: {
          filters: [
            { name: 'healthy_pullback_or_impulse', passed: true },
            { name: 'bos_confirmed', passed: true },
            { name: 'ema_stack', passed: true }
          ]
        }
      }
    },
    tradeStrategy: {
      ...baseAnalysis.tradeStrategy,
      plannedEntry: null,
      riskReward: '1.15',
      hasStructuralTarget: true,
    },
  }, null, { alphaEntryScore: 85, scoutMinScore: 65, scoutSizeMultiplier: 0.3 });

  assert.notStrictEqual(plan.state, 'WAIT_BREAK');
  assert.strictEqual(plan.route.key, 'TREND');
  assert.strictEqual(plan.levels.keyLevelSource, 'trend_pullback_or_continuation');
  assert.strictEqual(plan.checks.routeTriggerConfirmed, true);
  assert.strictEqual(plan.executionMode, 'SCOUT');
});

test('execution watcher promotes continuation with soft blockers to micro scout', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 58,
    score100: 58,
    signalStage: 'GUARD_BLOCKED',
    isExecutable: false,
    setupType: 'CONTINUATION',
    analysisPrice: 100.9,
    executionBlockers: [
      'TARGET_ZONE_RR_TOO_LOW',
      'MTF_CONFLICT_EXECUTION_CAP'
    ],
    executionQuality: { timingScore: 56 },
    scoreComponents: { flowConfirmation: 54 },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'TREND',
      action: 'LONG_CONTINUATION',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: {
          filters: [
            { name: 'healthy_pullback_or_impulse', passed: true },
            { name: 'bos_confirmed', passed: true },
            { name: 'ema_stack', passed: true }
          ]
        }
      }
    },
    tradeStrategy: {
      ...baseAnalysis.tradeStrategy,
      riskReward: '0.95',
      hasStructuralTarget: false,
      plannedEntry: 101,
    },
  }, null, {
    alphaEntryScore: 85,
    scoutMinScore: 62,
    microScoutMinScore: 55,
    microScoutSizeMultiplier: 0.15,
  });

  assert.strictEqual(plan.readyToExecute, false);
  assert.strictEqual(plan.scoutReady, true);
  assert.strictEqual(plan.executionMode, 'SCOUT');
  assert.strictEqual(plan.positionSizeMultiplier, 0.15);
  assert.strictEqual(plan.scout.tier, 'MICRO');
  assert.strictEqual(plan.scout.allowMathematicalTarget, true);
  assert.deepStrictEqual(plan.scout.softBlockers, [
    'TARGET_ZONE_RR_TOO_LOW',
    'MTF_CONFLICT_EXECUTION_CAP'
  ]);
});

test('execution watcher allows early continuation timing as micro scout without waiting for perfect breakout', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 58,
    score100: 58,
    signalStage: 'WATCHING',
    isExecutable: false,
    setupType: 'CONTINUATION',
    analysisPrice: 101.2,
    executionQuality: { timingScore: 58 },
    scoreComponents: { flowConfirmation: 48 },
    earlyMove: { direction: 'LONG', score: 68, scoutBias: true, phase: 'EARLY_EXPANSION' },
    entryTiming: {
      phase: 'EARLY_CONTINUATION_SCOUT',
      action: 'SCOUT_ALLOWED',
      sizeMultiplierCap: 0.2,
      blocked: false,
      reasons: ['movimento_nascendo_a_favor_da_tese']
    },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'TREND',
      action: 'LONG_CONTINUATION',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: {
          filters: [
            { name: 'healthy_pullback_or_impulse', passed: true },
            { name: 'ema_stack', passed: true }
          ]
        }
      }
    },
    tradeStrategy: {
      ...baseAnalysis.tradeStrategy,
      riskReward: '0.90',
      hasStructuralTarget: true,
      plannedEntry: null,
    },
  }, null, {
    alphaEntryScore: 85,
    scoutMinScore: 62,
    microScoutMinScore: 55,
    microScoutSizeMultiplier: 0.15,
  });

  assert.strictEqual(plan.readyToExecute, false);
  assert.strictEqual(plan.scoutReady, true);
  assert.strictEqual(plan.executionMode, 'SCOUT');
  assert.strictEqual(plan.positionSizeMultiplier, 0.15);
  assert.strictEqual(plan.scout.tier, 'MICRO');
  assert.ok(plan.scout.reasons.includes('early_continuation_scout_timing'));
  assert.strictEqual(plan.entryTimingPresentation?.tag, 'EARLY_CONTINUATION_SCOUT');
});

test('execution watcher allows small-profit continuation micro scout with reduced RR', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 50,
    score100: 50,
    signalStage: 'WATCHING',
    isExecutable: false,
    setupType: 'CONTINUATION',
    analysisPrice: 101.2,
    executionQuality: { timingScore: 44 },
    scoreComponents: { flowConfirmation: 42 },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'TREND',
      action: 'LONG_CONTINUATION',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: {
          filters: [
            { name: 'healthy_pullback_or_impulse', passed: true },
            { name: 'ema_stack', passed: true }
          ]
        }
      }
    },
    tradeStrategy: {
      ...baseAnalysis.tradeStrategy,
      riskReward: '0.46',
      hasStructuralTarget: false,
      plannedEntry: 101,
    },
  }, null, {
    alphaEntryScore: 85,
    scoutMinScore: 62,
    microScoutMinScore: 48,
    microScoutSizeMultiplier: 0.15,
  });

  assert.strictEqual(plan.readyToExecute, false);
  assert.strictEqual(plan.scoutReady, true);
  assert.strictEqual(plan.executionMode, 'SCOUT');
  assert.strictEqual(plan.scout.tier, 'MICRO');
  assert.ok(plan.scout.reasons.includes('small_profit_micro_scout_context'));
});

test('execution watcher preserves a valid continuation route in radar without authorizing trade alone', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 15,
    score100: 15,
    signalStage: 'WATCHING',
    isExecutable: false,
    setupType: 'LONG_CONTINUATION',
    tradeContext: { tradeType: 'LONG_CONTINUATION' },
    executionQuality: { timingScore: 56 },
    entryTiming: {
      phase: 'EARLY_CONTINUATION_SCOUT',
      action: 'SCOUT_ALLOWED',
      blocked: false,
      sizeMultiplierCap: 0.15
    },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'TREND',
      action: 'LONG_CONTINUATION',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: {
          status: 'VALID',
          direction: 'LONG',
          score: 8.6,
          filters: [{ name: 'healthy_pullback_or_impulse', passed: true }]
        }
      }
    },
    tradeStrategy: {
      ...baseAnalysis.tradeStrategy,
      riskReward: '1.20',
      hasStructuralTarget: true
    }
  }, null, { alphaEntryScore: 85, scoutMinScore: 62, microScoutMinScore: 55 });

  assert.strictEqual(plan.routeEvidence.genericScore, 15);
  assert.strictEqual(plan.routeEvidence.moduleScore, 86);
  assert.strictEqual(plan.routeEvidence.opportunityScore, 64);
  assert.strictEqual(plan.routeEvidence.preservedByRoute, true);
  assert.strictEqual(plan.executionScore, 15);
  assert.strictEqual(plan.readyToExecute, false);
  assert.strictEqual(plan.scoutReady, false);
  assert.strictEqual(plan.executionMode, 'WATCH');
  assert.ok(plan.reasons.includes('ROUTE_SCORE_PRESERVED_FOR_RADAR'));
});

test('execution watcher does not rescue weak reversal only from its module score', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 15,
    score100: 15,
    signalStage: 'WATCHING',
    isExecutable: false,
    setupType: 'LONG_REVERSAL',
    tradeContext: { tradeType: 'LONG_REVERSAL' },
    marketRegime: {
      dominantRegime: 'REVERSAL',
      action: 'LONG_REVERSAL',
      executionPolicy: { suggestedRouter: 'reversal_sweep_reclaim_trigger' },
      modules: {
        reversal: {
          status: 'VALID',
          direction: 'LONG',
          score: 9.3,
          filters: [{ name: 'liquidity_sweep', passed: false }]
        }
      }
    }
  }, null, { alphaEntryScore: 85, scoutMinScore: 62, microScoutMinScore: 55 });

  assert.strictEqual(plan.routeEvidence.moduleScore, 93);
  assert.strictEqual(plan.routeEvidence.dedicatedOpportunityScore, 0);
  assert.strictEqual(plan.score, 15);
  assert.strictEqual(plan.scoutReady, false);
  assert.strictEqual(plan.executionMode, 'WATCH');
});

test('execution watcher keeps a forming reversal in radar without authorizing entry', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    rawSignal: 'NO_TRADE',
    signal: 'Aguardar',
    confidenceScore: 15,
    score100: 15,
    signalStage: 'NEUTRAL',
    isExecutable: false,
    setupType: 'REVERSAL',
    executionQuality: { timingScore: 38 },
    scoreComponents: { flowConfirmation: 20 },
    marketRegime: {
      dominantRegime: 'REVERSAL',
      action: 'WATCH_REVERSAL_FORMING',
      executionPolicy: {
        suggestedRouter: 'reversal_sweep_reclaim_trigger',
        hardBlockers: ['REVERSAL_FORMING_WAIT_FIRST_REACTION']
      },
      modules: {
        reversal: {
          status: 'WATCH',
          direction: 'SHORT',
          score: 6.1,
          metadata: { turningPoint: { forming: true } },
          filters: [{ name: 'turning_point_forming', passed: true }]
        }
      }
    },
    tradeStrategy: {
      ...baseAnalysis.tradeStrategy,
      plannedEntry: null,
      riskReward: '0',
      hasStructuralTarget: false
    }
  }, null, { alphaEntryScore: 85, radarMinScore: 50, scoutMinScore: 62 });

  assert.strictEqual(plan.direction, 'SHORT');
  assert.strictEqual(plan.score, 61);
  assert.strictEqual(plan.route.key, 'REVERSAL');
  assert.strictEqual(plan.candidateReady, true);
  assert.strictEqual(plan.scoutReady, false);
  assert.strictEqual(plan.executionMode, 'WATCH');
  assert.strictEqual(plan.state, 'SCOUT_CANDIDATE');
  assert.ok(plan.scoutCandidate.reasons.includes('REVERSAL_FORMING_WATCH'));
});

test('execution watcher blocks chasing when entry timing says wait for pullback', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 72,
    score100: 72,
    signalStage: 'ENTRY',
    isExecutable: false,
    setupType: 'CONTINUATION',
    analysisPrice: 106,
    executionQuality: { timingScore: 62 },
    scoreComponents: { flowConfirmation: 66 },
    entryTiming: {
      phase: 'TOO_LATE_WAIT_PULLBACK',
      action: 'WAIT_PULLBACK',
      blocked: true,
      blockers: ['ENTRY_TOO_LATE_WAIT_PULLBACK']
    },
    marketRegime: {
      dominantRegime: 'TREND',
      action: 'LONG_CONTINUATION',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: { filters: [{ name: 'healthy_pullback_or_impulse', passed: true }] }
      }
    },
  }, null, { alphaEntryScore: 85, scoutMinScore: 62 });

  assert.strictEqual(plan.scoutReady, false);
  assert.notStrictEqual(plan.executionMode, 'SCOUT');
  assert.strictEqual(plan.state, 'WAIT_PULLBACK');
  assert.strictEqual(plan.pullbackWatch.status, 'WAITING');
  assert.strictEqual(plan.pullbackWatch.targetPrice, 101);
  assert.ok(plan.scout.blockers.includes('ENTRY_TOO_LATE_WAIT_PULLBACK'));
});

test('execution watcher preserves pullback watch across an inconclusive recheck', () => {
  const waiting = buildExecutionWatcherDecision({
    ...baseAnalysis,
    signalStage: 'ENTRY',
    isExecutable: false,
    analysisPrice: 106,
    entryTiming: {
      phase: 'TOO_LATE_WAIT_PULLBACK',
      action: 'WAIT_PULLBACK',
      blocked: true
    }
  });

  const rechecked = buildExecutionWatcherDecision({
    ...baseAnalysis,
    signalStage: 'WATCHING',
    isExecutable: false,
    analysisPrice: 104,
    entryTiming: {
      phase: 'NO_DIRECTION',
      action: 'NO_DIRECTION',
      blocked: false
    }
  }, waiting);

  assert.strictEqual(rechecked.state, 'WAIT_PULLBACK');
  assert.strictEqual(rechecked.pullbackWatch.requestedAt, waiting.pullbackWatch.requestedAt);
  assert.strictEqual(rechecked.pullbackWatch.targetPrice, waiting.pullbackWatch.targetPrice);
});

test('execution watcher leaves pullback watch when timing becomes operational', () => {
  const waiting = buildExecutionWatcherDecision({
    ...baseAnalysis,
    signalStage: 'ENTRY',
    isExecutable: false,
    analysisPrice: 106,
    entryTiming: {
      phase: 'TOO_LATE_WAIT_PULLBACK',
      action: 'WAIT_PULLBACK',
      blocked: true
    }
  });

  const resumed = buildExecutionWatcherDecision({
    ...baseAnalysis,
    entryTiming: {
      phase: 'HEALTHY_PULLBACK_ENTRY',
      action: 'ENTER',
      blocked: false
    }
  }, waiting);

  assert.notStrictEqual(resumed.state, 'WAIT_PULLBACK');
  assert.strictEqual(resumed.pullbackWatch.status, 'RECHECKED');
});

test('execution watcher does not preserve a stale pullback watch forever', () => {
  const start = Date.UTC(2025, 0, 1, 0, 0, 0);
  const waiting = buildExecutionWatcherDecision({
    ...baseAnalysis,
    timestamp: start,
    signalStage: 'ENTRY',
    isExecutable: false,
    entryTiming: {
      phase: 'TOO_LATE_WAIT_PULLBACK',
      action: 'WAIT_PULLBACK',
      blocked: true
    }
  }, null, { decisionTime: start, pullbackWatchTtlMs: 4 * 60 * 60 * 1000 });

  const expired = buildExecutionWatcherDecision({
    ...baseAnalysis,
    timestamp: start + 5 * 60 * 60 * 1000,
    signalStage: 'WATCHING',
    isExecutable: false,
    entryTiming: {
      phase: 'NO_DIRECTION',
      action: 'NO_DIRECTION',
      blocked: false
    }
  }, waiting, {
    decisionTime: start + 5 * 60 * 60 * 1000,
    pullbackWatchTtlMs: 4 * 60 * 60 * 1000
  });

  assert.notStrictEqual(expired.state, 'WAIT_PULLBACK');
  assert.strictEqual(expired.pullbackWatch.status, 'EXPIRED');
});

test('timing reentry experiment keeps slightly late scouts waiting for a fresh pullback', () => {
  const analysis = {
    ...baseAnalysis,
    confidenceScore: 72,
    score100: 72,
    signalStage: 'ENTRY',
    isExecutable: false,
    setupType: 'PULLBACK_LONG',
    executionQuality: { timingScore: 62 },
    scoreComponents: { flowConfirmation: 66 },
    entryTiming: {
      phase: 'SLIGHTLY_LATE_REDUCED_SIZE',
      action: 'SCOUT_ONLY',
      blocked: false,
      sizeMultiplierCap: 0.2
    },
    marketRegime: {
      dominantRegime: 'TREND',
      action: 'LONG_CONTINUATION',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: { filters: [{ name: 'healthy_pullback_or_impulse', passed: true }] }
      }
    }
  };

  const baseline = buildExecutionWatcherDecision(analysis, null, {
    alphaEntryScore: 85,
    scoutMinScore: 62
  });
  const candidate = buildExecutionWatcherDecision(analysis, null, {
    alphaEntryScore: 85,
    scoutMinScore: 62,
    requirePullbackForSlightlyLateScout: true
  });

  assert.strictEqual(baseline.scoutReady, true);
  assert.strictEqual(candidate.scoutReady, false);
  assert.strictEqual(candidate.executionMode, 'WATCH');
  assert.strictEqual(candidate.state, 'WAIT_RETEST');
  assert.ok(candidate.scout.blockers.includes('SLIGHTLY_LATE_WAIT_PULLBACK_RECHECK'));
});

test('execution watcher does not loosen reversal before confirmation', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    rawSignal: 'SHORT',
    signal: 'Short',
    confidenceScore: 70,
    score100: 70,
    signalStage: 'ENTRY',
    isExecutable: false,
    setupType: 'REVERSAL',
    executionQuality: { timingScore: 66 },
    scoreComponents: { flowConfirmation: 62 },
    entryTiming: {
      phase: 'REVERSAL_WAIT_CONFIRMATION',
      action: 'WAIT_CONFIRMATION',
      blocked: false,
    },
    smartMoneyData: { chochDetected: false, liquiditySweeps: [] },
    marketRegime: {
      dominantRegime: 'REVERSAL',
      action: 'SHORT_REVERSAL',
      executionPolicy: { suggestedRouter: 'reversal_sweep_reclaim_trigger' },
      modules: {
        reversal: {
          filters: [
            { name: 'wick_rejection', passed: true },
            { name: 'candlestick_reversal', passed: true }
          ]
        }
      }
    },
  }, null, { alphaEntryScore: 85, scoutMinScore: 62 });

  assert.strictEqual(plan.scoutReady, false);
  assert.ok(plan.scout.blockers.includes('REVERSAL_WAIT_CONFIRMATION'));
});

test('execution watcher refuses micro scout when structural risk is hard blocked', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 58,
    score100: 58,
    signalStage: 'GUARD_BLOCKED',
    isExecutable: false,
    setupType: 'CONTINUATION',
    analysisPrice: 100.9,
    executionBlockers: ['STRUCTURAL_STOP_TOO_WIDE'],
    executionQuality: { timingScore: 60 },
    scoreComponents: { flowConfirmation: 60 },
    smartMoneyData: { bosDetected: true },
    marketRegime: {
      dominantRegime: 'TREND',
      action: 'LONG_CONTINUATION',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: {
        trend: {
          filters: [
            { name: 'healthy_pullback_or_impulse', passed: true },
            { name: 'bos_confirmed', passed: true },
            { name: 'ema_stack', passed: true }
          ]
        }
      }
    },
    tradeStrategy: {
      ...baseAnalysis.tradeStrategy,
      riskReward: '1.20',
      plannedEntry: 101,
    },
  }, null, {
    alphaEntryScore: 85,
    scoutMinScore: 62,
    microScoutMinScore: 55,
  });

  assert.strictEqual(plan.scoutReady, false);
  assert.notStrictEqual(plan.state, 'SCOUT_READY');
  assert.ok(plan.scout.blockers.includes('HARD_SCOUT_BLOCKER'));
});

test('execution watcher marks early directional thesis as scout candidate without allowing entry', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    confidenceScore: 56,
    score100: 56,
    signalStage: 'WATCHING',
    isExecutable: false,
    prefilterScoutCandidate: true,
    analysisPrice: 100,
    tradeStrategy: {
      ...baseAnalysis.tradeStrategy,
      plannedEntry: null,
      riskReward: '0.80',
      hasStructuralTarget: false,
    },
    executionQuality: { timingScore: 42 },
    scoreComponents: { flowConfirmation: 38 },
  }, null, { alphaEntryScore: 85, radarMinScore: 50, scoutMinScore: 65 });

  assert.strictEqual(plan.readyToExecute, false);
  assert.strictEqual(plan.scoutReady, false);
  assert.strictEqual(plan.candidateReady, true);
  assert.strictEqual(plan.executionMode, 'WATCH');
  assert.strictEqual(plan.state, 'SCOUT_CANDIDATE');
});

test('execution watcher preserves strong early move even when final signal is still no trade', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    rawSignal: 'NO_TRADE',
    signal: 'Aguardar',
    confidenceScore: 15,
    score100: 15,
    signalStage: 'NEUTRAL',
    isExecutable: false,
    setupType: 'NO_TRADE',
    earlyMove: {
      available: true,
      direction: 'LONG',
      score: 86,
      phase: 'EARLY_EXPANSION',
      shouldWatch: true,
      scoutBias: true,
      reasons: ['pressao_na_borda_de_cima', 'fundos_ascendentes']
    },
    executionQuality: { timingScore: 0 },
    scoreComponents: { directionalEdge: 56, flowConfirmation: 0, executionTiming: 0 },
    tradeStrategy: {
      plannedEntry: 0.10794,
      riskReward: '0',
      hasStructuralTarget: false,
      stopLoss: 0,
      takeProfit: 0,
    },
    smartMoneyData: { bosDetected: false },
    marketRegime: {
      dominantRegime: 'TREND',
      action: 'LONG_CONTINUATION',
      executionPolicy: { suggestedRouter: 'continuation_trigger' },
      modules: { trend: { filters: [] } }
    },
  }, null, { alphaEntryScore: 85, radarMinScore: 50, scoutMinScore: 62 });

  assert.strictEqual(plan.direction, 'LONG');
  assert.strictEqual(plan.readyToExecute, false);
  assert.strictEqual(plan.scoutReady, false);
  assert.strictEqual(plan.candidateReady, true);
  assert.strictEqual(plan.executionMode, 'WATCH');
  assert.strictEqual(plan.state, 'WAIT_BREAK');
  assert.ok(plan.score >= 52);
});

test('execution watcher keeps Radar observation non-operational when official signal is no trade', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    rawSignal: 'NO_TRADE',
    signal: 'Aguardar',
    confidenceScore: 15,
    score100: 15,
    signalStage: 'NEUTRAL',
    isExecutable: false,
    setupType: 'NO_TRADE',
    earlyMove: {
      available: true,
      direction: 'LONG',
      score: 86,
      phase: 'EARLY_EXPANSION',
      shouldWatch: true,
      scoutBias: true,
      reasons: ['pressao_na_borda_de_cima']
    }
  }, null, {
    alphaEntryScore: 85,
    radarMinScore: 50,
    scoutMinScore: 62,
    allowObservationalPromotion: false
  });

  assert.strictEqual(plan.direction, 'NO_TRADE');
  assert.strictEqual(plan.readyToExecute, false);
  assert.strictEqual(plan.scoutReady, false);
  assert.strictEqual(plan.candidateReady, false);
  assert.strictEqual(plan.executionMode, 'WATCH');
  assert.strictEqual(plan.state, 'WATCHING');
  assert.ok(plan.reasons.includes('NO_DIRECTIONAL_THESIS'));
  assert.strictEqual(plan.decisionAuthority.observationalPromotionAllowed, false);
});

test('hybrid trigger refuses execution when watcher plan is not ready', () => {
  const plan = buildExecutionWatcherDecision({
    ...baseAnalysis,
    detectedPatterns: [{
      name: 'Inverse Head & Shoulders (OCOI)',
      direction: 'LONG',
      confidence: 8.1,
      confirmed: false,
      tradable: false,
      lifecycle: { state: 'FORMING', breakLevel: 102 },
    }],
  });

  const decision = buildHybridTriggerDecision(baseAnalysis, { signal: 'LONG' }, {
    phase: 'trigger',
    alphaEntryScore: 85,
    executionPlan: plan,
    microTrigger: { available: true, confirmed: true, score: 90, reason: 'micro_ok' },
  });

  assert.strictEqual(decision.allowed, false);
  assert.strictEqual(decision.reason, 'EXECUTION_PLAN_WAIT_PATTERN_CONFIRMATION');
});

test('hybrid trigger reports unavailable BTC flow separately from negative flow', () => {
  const result = {
    ...baseAnalysis,
    scoreComponents: { flowConfirmation: 0 },
    institutionalFlow: { orderFlow: { available: false } },
    derivativesSnapshot: { available: false },
    flowDataAvailability: {
      state: 'UNAVAILABLE',
      derivativesAvailable: false,
      orderFlowAvailable: false,
      cvdAvailable: false
    }
  };
  const executionPlan = {
    state: 'SCOUT_READY',
    direction: 'LONG',
    readyToExecute: false,
    scoutReady: true,
    executionMode: 'SCOUT',
    positionSizeMultiplier: 0.3,
    scout: { ready: true, minScore: 62, blockers: [], sizeMultiplier: 0.3 },
    entryTiming: { phase: 'HEALTHY_PULLBACK_ENTRY', action: 'ENTER', blocked: false },
    route: { key: 'TREND' }
  };

  const decision = buildHybridTriggerDecision(result, { signal: 'LONG' }, {
    phase: 'trigger',
    executionPlan,
    microTrigger: { available: true, confirmed: true, score: 90, reason: 'micro_ok' }
  });

  assert.strictEqual(decision.checks.flowDataAvailable, false);
  assert.ok(decision.blockers.includes('BTC_FLOW_DATA_UNAVAILABLE'));
  assert.ok(!decision.blockers.includes('BTC_FLOW_CONFIRMATION_REQUIRED_55'));
  assert.strictEqual(decision.reason, 'BTC_FLOW_DATA_UNAVAILABLE');
});

test('hybrid trigger reports the actual BTC flow hard blocker when flow exists and is weak', () => {
  const result = {
    ...baseAnalysis,
    scoreComponents: { flowConfirmation: 20 },
    institutionalFlow: { orderFlow: { available: true } },
    derivativesSnapshot: { available: true },
    flowDataAvailability: {
      state: 'AVAILABLE',
      derivativesAvailable: true,
      orderFlowAvailable: true,
      cvdAvailable: false
    }
  };
  const executionPlan = {
    state: 'SCOUT_READY',
    direction: 'LONG',
    readyToExecute: false,
    scoutReady: true,
    executionMode: 'SCOUT',
    positionSizeMultiplier: 0.3,
    scout: { ready: true, minScore: 62, blockers: [], sizeMultiplier: 0.3 },
    entryTiming: { phase: 'HEALTHY_PULLBACK_ENTRY', action: 'ENTER', blocked: false },
    route: { key: 'TREND' }
  };

  const decision = buildHybridTriggerDecision(result, { signal: 'LONG' }, {
    phase: 'trigger',
    executionPlan,
    microTrigger: { available: true, confirmed: true, score: 90, reason: 'micro_ok' }
  });

  assert.strictEqual(decision.checks.flowDataAvailable, true);
  assert.strictEqual(decision.reason, 'BTC_FLOW_CONFIRMATION_REQUIRED_55');
});
