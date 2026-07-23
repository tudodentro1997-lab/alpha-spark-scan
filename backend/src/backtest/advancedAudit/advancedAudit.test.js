import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUDIT_ENGINES,
  classifyCandlestickEvidence,
  classifyPatternEvidence,
  nexusScoreAction,
  validateAuditEvent
} from './auditTaxonomy.js';
import {
  advanceOpportunity,
  createOpportunityState,
  summarizeOpportunityConversions
} from './opportunityStateMachine.js';
import {
  aggregateCandles,
  buildSyntheticMultiTimeframeInput,
  generateSyntheticRegimeScenario
} from './syntheticRegimeFactory.js';
import {
  applyCostScenario,
  classifyMissedOpportunity,
  simulatePortfolio
} from './advancedAuditMetrics.js';

test('Nexus score bands follow the frozen audit contract', () => {
  assert.equal(nexusScoreAction(49).action, 'IGNORE');
  assert.equal(nexusScoreAction(50).action, 'WATCHLIST');
  assert.equal(nexusScoreAction(64).action, 'WATCHLIST');
  assert.equal(nexusScoreAction(65).action, 'AGGRESSIVE_SMALL');
  assert.equal(nexusScoreAction(74).sizeMultiplier, 0.3);
  assert.equal(nexusScoreAction(75).action, 'MODERATE');
  assert.equal(nexusScoreAction(84).sizeMultiplier, 0.6);
  assert.equal(nexusScoreAction(85).action, 'STRONG_CONSERVATIVE');
});

test('pattern detection is not treated as tradable confirmation', () => {
  assert.equal(classifyPatternEvidence({ name: 'Double Top' }).status, 'VISUAL_ONLY');
  assert.equal(classifyPatternEvidence({ name: 'Double Top', tradable: true }).status, 'TRADABLE_UNCONFIRMED');
  assert.equal(classifyPatternEvidence({ name: 'Double Top', tradable: true, confirmed: true }).status, 'TRADABLE_CONFIRMED');
});

test('candlestick requires contextual confirmation', () => {
  const isolated = classifyCandlestickEvidence({ name: 'Hammer', confirmed: true }, {
    inRelevantZone: false,
    volumeConfirmed: true,
    trendAligned: true
  });
  assert.equal(isolated.contextualConfirmation, false);
  assert.equal(isolated.noiseRisk, true);
  const contextual = classifyCandlestickEvidence({ name: 'Hammer', confirmed: true }, {
    inRelevantZone: true,
    volumeConfirmed: false,
    liquiditySweep: true,
    trendAligned: true
  });
  assert.equal(contextual.contextualConfirmation, true);
});

test('opportunity lifecycle progresses without retroactive regression', () => {
  let state = createOpportunityState({
    opportunityId: 'op-1',
    engine: AUDIT_ENGINES.NEXUS,
    symbol: 'BTC/USDT',
    direction: 'LONG',
    detectedAt: 1000,
    score: 55,
    price: 100
  });
  state = advanceOpportunity(state, { timestampMs: 2000, monitored: true, score: 62 });
  state = advanceOpportunity(state, { timestampMs: 3000, confirmed: true, score: 77 });
  state = advanceOpportunity(state, { timestampMs: 4000, monitored: true, score: 70 });
  assert.equal(state.stage, 'CONFIRMED');
  state = advanceOpportunity(state, { timestampMs: 5000, entryReleased: true, score: 86 });
  state = advanceOpportunity(state, { timestampMs: 6000, filled: true });
  state = advanceOpportunity(state, { timestampMs: 7000, closed: true, resultR: 1.5 });
  assert.equal(state.stage, 'CLOSED');
  assert.equal(state.terminal, true);
  assert.equal(state.resultR, 1.5);
  const summary = summarizeOpportunityConversions([state]);
  assert.equal(summary.totals.detected, 1);
  assert.equal(summary.totals.closed, 1);
  assert.equal(summary.conversionPct.releasedToFilled, 100);
});

test('missed profitable opportunity is terminal and counted separately', () => {
  let state = createOpportunityState({
    opportunityId: 'op-2',
    engine: AUDIT_ENGINES.AUTOMATIC,
    symbol: 'ETH/USDT',
    direction: 'LONG',
    detectedAt: 1000
  });
  state = advanceOpportunity(state, {
    timestampMs: 2000,
    outcomeKnown: true,
    executed: false,
    missedPotentialR: 2.2,
    reason: 'FILTER_TOO_STRICT'
  });
  assert.equal(state.stage, 'MISSED_PROFITABLE');
  assert.equal(state.terminal, true);
});

test('synthetic regime generation is deterministic and multi-timeframe', () => {
  const first = generateSyntheticRegimeScenario({ regime: 'BULL_TRAP', seed: 42, candles: 9000 });
  const second = generateSyntheticRegimeScenario({ regime: 'BULL_TRAP', seed: 42, candles: 9000 });
  assert.deepEqual(first.candles.slice(-5), second.candles.slice(-5));
  assert.equal(first.groundTruth.trap, true);
  const h1 = aggregateCandles(first.candles, '1h');
  const h4 = aggregateCandles(first.candles, '4h');
  assert.ok(h1.length > h4.length);
  const input = buildSyntheticMultiTimeframeInput(first);
  assert.ok(input.klines1d.length >= 30);
  assert.equal(input.derivatives.available, false);
});

test('cost degradation reduces result and portfolio caps correlated exposure', () => {
  const base = {
    timestampMs: Date.UTC(2026, 0, 1),
    symbol: 'BTC/USDT',
    side: 'LONG',
    entry: 100,
    stopLoss: 98,
    pnlR: 1.5,
    candlesToResult: 12,
    externalExecutable: true,
    invalidReason: ''
  };
  const low = applyCostScenario(base, 'LOW');
  const aggressive = applyCostScenario(base, 'AGGRESSIVE');
  assert.ok(low.netR > aggressive.netR);
  const rows = [
    base,
    { ...base, symbol: 'ETH/USDT', pnlR: 1, timestampMs: base.timestampMs + 60_000 },
    { ...base, symbol: 'SOL/USDT', pnlR: -1, timestampMs: base.timestampMs + 120_000 }
  ];
  const portfolio = simulatePortfolio(rows, { maxSameDirection: 2, maxSimultaneous: 3 });
  assert.equal(portfolio.accepted.length, 2);
  assert.equal(portfolio.rejected[0].portfolioBlockReason, 'CORRELATED_DIRECTION_CAP');
});

test('missed opportunity classifier distinguishes profitable misses', () => {
  assert.equal(classifyMissedOpportunity({ externalExecutable: false, pnlR: 1.2, score: 45 }).missed, true);
  assert.equal(classifyMissedOpportunity({ externalExecutable: false, pnlR: -1 }).reason, 'IGNORED_CORRECTLY');
});

test('audit event validation fails closed on lookahead or open candle', () => {
  const base = {
    engine: 'MANUAL',
    symbol: 'BTC/USDT',
    timestampMs: 1,
    eventId: 'evt',
    dataUsedUntil: '2026-01-01T00:00:00.000Z',
    lookaheadPass: true,
    openCandleUsed: false
  };
  assert.equal(validateAuditEvent(base).pass, true);
  assert.equal(validateAuditEvent({ ...base, lookaheadPass: false }).pass, false);
  assert.equal(validateAuditEvent({ ...base, openCandleUsed: true }).pass, false);
});
