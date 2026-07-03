import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateScenarioScore,
  calculateScenarioScorePair,
  classifyScenario,
  SCENARIO_QUALITY
} from '../services/analysis/validationMapScoring.js';

const strongLongScenario = {
  direction: 'LONG',
  currentPrice: 100,
  atr: 2,
  structure: {
    zone: { midpoint: 98.5, touches: 4 },
    trend: 'bullish',
    hasHHHL: true
  },
  trends: {
    '1d': 'bullish',
    '4h': 'bullish',
    '1h': 'bullish'
  },
  volumeRatio: 1.6,
  volatility: {
    atrPct: 2,
    p10: 0.5,
    p25: 1.1,
    p75: 3,
    p90: 5
  },
  entry: 100,
  stop: 98,
  tp1: 102.4,
  indicators: {
    rsi: 58,
    macdHistogram: 0.3,
    price: 100,
    ema50: 96,
    ema200: 90
  },
  volumeProfile: {
    poc: 101.5,
    valueAreaHigh: 103,
    valueAreaLow: 96
  }
};

test('calculateScenarioScore classifies a fully aligned scenario as STRONG', () => {
  const score = calculateScenarioScore(strongLongScenario);

  assert.equal(score.quality, SCENARIO_QUALITY.STRONG);
  assert.ok(score.total >= 80);
  assert.equal(score.riskReward, 20);
  assert.ok(score.breakdown.structure.reason.length > 0);
  assert.ok(score.audit.calculationNotes.riskReward.reason.includes('R:R'));
});

test('calculateScenarioScore invalidates scenario when R:R is below hard threshold', () => {
  const score = calculateScenarioScore({
    ...strongLongScenario,
    tp1: 101.2
  });

  assert.equal(score.riskReward, 0);
  assert.equal(score.quality, SCENARIO_QUALITY.INVALID);
  assert.equal(classifyScenario(95, 0), SCENARIO_QUALITY.INVALID);
});

test('calculateScenarioScore normalizes score when Volume Profile is absent', () => {
  const withProfile = calculateScenarioScore(strongLongScenario);
  const withoutProfile = calculateScenarioScore({
    ...strongLongScenario,
    volumeProfile: null
  });

  assert.equal(withoutProfile.skippedComponents.includes('liquidityRoom'), true);
  assert.equal(withoutProfile.quality, withProfile.quality);
  assert.ok(Math.abs(withoutProfile.total - withProfile.total) <= 6);
});

test('calculateScenarioScore lowers trendAlignment when multi-timeframe trends diverge', () => {
  const aligned = calculateScenarioScore(strongLongScenario);
  const divergent = calculateScenarioScore({
    ...strongLongScenario,
    trends: {
      '1d': 'bearish',
      '4h': 'bearish',
      '1h': 'bullish'
    }
  });

  assert.equal(divergent.trendAlignment, 5);
  assert.ok(divergent.total < aligned.total);
});

test('calculateScenarioScorePair keeps simultaneous LONG and SHORT medium scenarios visible', () => {
  const baseMedium = {
    currentPrice: 100,
    atr: 2,
    structureQuality: 0.55,
    trend1D: 'bullish',
    trend4H: 'bearish',
    trend1H: 'bullish',
    volumeRatio: 1,
    volatility: {
      atrPct: 2,
      p10: 0.5,
      p25: 1,
      p75: 3,
      p90: 5
    },
    riskRewardRatio: 1,
    indicators: {
      rsi: 50,
      macdHistogram: 0.2,
      price: 100,
      ema50: 101,
      ema200: 98
    }
  };

  const result = calculateScenarioScorePair({
    longScenario: baseMedium,
    shortScenario: {
      ...baseMedium,
      trend1D: 'bearish',
      trend4H: 'bullish',
      trend1H: 'bearish',
      indicators: {
        rsi: 50,
        macdHistogram: -0.2,
        price: 100,
        ema50: 99,
        ema200: 102
      }
    }
  });

  assert.equal(result.long.quality, SCENARIO_QUALITY.MEDIUM);
  assert.equal(result.short.quality, SCENARIO_QUALITY.MEDIUM);
  assert.equal(result.decisionZone.isDecisionZone, true);
  assert.ok(result.decisionZone.message.includes('ambos os cenarios'));
});
