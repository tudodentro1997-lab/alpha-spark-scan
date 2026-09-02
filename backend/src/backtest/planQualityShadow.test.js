import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzePlanQualityShadow,
  buildPlanQualityObservation,
  matchesContinuationShadowPolicy,
  summarizePlanQuality
} from './planQualityShadow.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function trade(overrides = {}) {
  const timestamp = overrides.entryTimestamp || Date.UTC(2026, 0, 10);
  return {
    id: `trade-${timestamp}`,
    mode: 'hunter',
    symbol: 'BTC/USDT',
    side: 'LONG',
    setup: 'BULLISH_CONTINUATION',
    executionMode: 'SCOUT',
    entryTimestamp: timestamp,
    entry: 100,
    entryFill: 100.05,
    stopLoss: 98,
    takeProfits: [{ price: 102.4, label: 'TP1' }],
    initialRiskUsd: 1,
    fees: 0.02,
    slippageCost: 0.01,
    resultR: 1,
    netPnl: 1,
    maxFavorableR: 1.5,
    maxAdverseR: 0.4,
    lookahead: { passed: true },
    replayAudit: {
      lookaheadPass: true,
      indicators: {
        '15m': {
          atr14: 1,
          atrPct: 1,
          ema: { distanceFromEma21Pct: 1 },
          vwap: { distancePct: 0.5 }
        }
      },
      analysisSummary: {
        score100: 70,
        entryTimingPhase: 'IDEAL',
        hasStructuralTP1: true
      }
    },
    ...overrides
  };
}

test('extrai geometria congelada sem alterar o trade', () => {
  const source = trade();
  const before = JSON.stringify(source);
  const observation = buildPlanQualityObservation(source);
  assert.equal(observation.stopAtr15m, 2);
  assert.ok(Math.abs(observation.tp1R - 1.2) < 1e-9);
  assert.ok(Math.abs(observation.targetRoomAtr15m - 2.4) < 1e-9);
  assert.equal(observation.emaDistanceAtr15m, 1);
  assert.equal(observation.structuralTp1, true);
  assert.equal(observation.lateEntry, false);
  assert.equal(JSON.stringify(source), before);
});

test('politicas shadow medem sem inventar elegibilidade', () => {
  const good = buildPlanQualityObservation(trade());
  const late = buildPlanQualityObservation(trade({
    replayAudit: {
      lookaheadPass: true,
      indicators: { '15m': { atr14: 1, atrPct: 1, ema: { distanceFromEma21Pct: 2 } } },
      analysisSummary: { entryTimingPhase: 'SLIGHTLY_LATE_REDUCED_SIZE', hasStructuralTP1: true }
    }
  }));
  assert.equal(matchesContinuationShadowPolicy(good, 'balanced_geometry'), true);
  assert.equal(matchesContinuationShadowPolicy(late, 'entry_not_late'), false);
  assert.equal(matchesContinuationShadowPolicy(late, 'entry_within_1_5_atr_ema21'), false);
});

test('resumo calcula PF e drawdown em R', () => {
  const rows = [
    buildPlanQualityObservation(trade({ resultR: 1, netPnl: 1 })),
    buildPlanQualityObservation(trade({ entryTimestamp: Date.UTC(2026, 0, 11), resultR: -1, netPnl: -1 })),
    buildPlanQualityObservation(trade({ entryTimestamp: Date.UTC(2026, 0, 12), resultR: 2, netPnl: 2 }))
  ];
  const summary = summarizePlanQuality(rows);
  assert.equal(summary.trades, 3);
  assert.equal(summary.totalR, 2);
  assert.equal(summary.profitFactorR, 3);
  assert.equal(summary.maxDrawdownR, 1);
});

test('walk-forward pequeno permanece evidencia insuficiente', () => {
  const start = Date.UTC(2026, 0, 1);
  const trades = Array.from({ length: 12 }, (_, index) => trade({
    id: `t-${index}`,
    entryTimestamp: start + (index * 6 + 2) * DAY_MS,
    resultR: index % 3 === 0 ? -1 : 1,
    netPnl: index % 3 === 0 ? -1 : 1
  }));
  const result = analyzePlanQualityShadow({
    window: { start, end: start + 90 * DAY_MS },
    symbols: ['BTC/USDT'],
    marketType: 'spot',
    decisionTimeframe: '15m',
    analysisTargetTimeframe: '15m',
    executionTimeframe: '5m',
    decisionSampleStep: 1,
    lookaheadFailures: 0,
    modes: [{ key: 'hunter', label: 'Hunter', trades }]
  });
  const baseline = result.modes[0].continuation.policies.find(item => item.key === 'baseline');
  assert.equal(result.folds.length, 4);
  assert.equal(baseline.assessment.status, 'EVIDENCIA_INSUFICIENTE');
});

test('shadow rejeita replay com lookahead', () => {
  assert.throws(() => analyzePlanQualityShadow({
    window: { start: Date.UTC(2026, 0, 1), end: Date.UTC(2026, 3, 1) },
    decisionSampleStep: 1,
    lookaheadFailures: 1,
    modes: []
  }), /lookahead/);
});
