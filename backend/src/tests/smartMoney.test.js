import test from 'node:test';
import assert from 'node:assert';
import {
  calculateFinalScore,
  detectStructure,
  detectLiquidity,
  detectSmartMoneyZones,
  detectDerivativesAndVolume,
  getAiSignal,
  assessExecutionQuality,
  classifySmcZoneLifecycle
} from '../services/analysis/smartMoney.js';
import { buildDirectionalDecision } from '../services/analysis/decisionEngine.js';
import { buildZoneMap } from '../services/analysis/zoneEngine.js';
import { calcVWAP } from '../services/analysis/indicators.js';
import { buildAntiRepaintLedger } from '../services/analysis/antiRepaintLedger.js';
import { calibrateFinalScore } from '../services/analysis/scoreCalibration.js';
import { classifyEntryTiming } from '../services/analysis/entryTimingEngine.js';
import { detectLateEntryBlocker } from '../services/analysis/lateEntryBlocker.js';

const makeKlines = (length = 60, start = 100, step = 0.25) => (
  Array.from({ length }).map((_, i) => {
    const base = start + (i * step);
    return {
      open: base,
      high: base + 1.2,
      low: base - 1.2,
      close: base + 0.4,
      volume: 1000 + i * 10
    };
  })
);

const makePathKlines = (points, steps = 7) => {
  const closes = [];
  for (let p = 0; p < points.length - 1; p++) {
    const start = points[p];
    const end = points[p + 1];
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      closes.push(start + ((end - start) * t));
    }
  }
  closes.push(points[points.length - 1]);

  return closes.map((close, i) => {
    const open = i > 0 ? closes[i - 1] : close;
    return {
      open,
      high: Math.max(open, close) + 0.35,
      low: Math.min(open, close) - 0.35,
      close,
      volume: 1000 + i * 5,
      time: i * 3600000
    };
  });
};

const liquidity = {
  internal: {
    highs: [120, 130, 145],
    lows: [92, 88, 84]
  },
  liquidityZones: []
};

test('detectStructure keeps bullish trend alive during protected pullback', () => {
  const structure = detectStructure(
    makePathKlines([100, 112, 105, 120, 111, 128, 118]),
    '1h'
  );

  assert.strictEqual(structure.trend, 'bullish');
  assert.strictEqual(structure.phase, 'pullback');
  assert.strictEqual(structure.regime, 'trend');
  assert.strictEqual(structure.bos, false);
  assert.strictEqual(structure.choch, false);
  assert.ok(structure.protectedLow > 0);
  assert.ok(structure.events.includes('BULLISH_PULLBACK_PROTECTED_LOW_INTACT'));
});

test('detectStructure flags bearish reversal warning when protected low is lost', () => {
  const structure = detectStructure(
    makePathKlines([100, 112, 105, 120, 111, 128, 108]),
    '1h'
  );

  assert.strictEqual(structure.trend, 'bearish');
  assert.strictEqual(structure.phase, 'reversal_warning');
  assert.strictEqual(structure.regime, 'transition');
  assert.strictEqual(structure.choch, true);
  assert.strictEqual(structure.chochDirection, 'bearish');
  assert.ok(structure.events.includes('BEARISH_CHOCH_PROTECTED_LOW_LOST'));
});

test('detectStructure classifies overlapping swings as range instead of pullback', () => {
  const structure = detectStructure(
    makePathKlines([100, 105, 99, 104, 100, 105, 99, 104, 101]),
    '1h'
  );

  assert.strictEqual(structure.trend, 'ranging');
  assert.strictEqual(structure.phase, 'range');
  assert.strictEqual(structure.regime, 'range');
  assert.strictEqual(structure.isRange, true);
  assert.ok(structure.events.includes('RANGE_COMPRESSION_NO_STRUCTURAL_ADVANCE'));
});

test('detectDerivativesAndVolume uses real OI change instead of treating snapshot as bullish', () => {
  const klines = makeKlines();

  const expanding = detectDerivativesAndVolume(klines, {}, {
    openInterest: 1000000,
    oiChangePct: 3.2,
    fundingRate: 0.0001
  });

  const snapshotOnly = detectDerivativesAndVolume(klines, {}, {
    openInterest: 1000000,
    fundingRate: 0.0001
  });

  assert.strictEqual(expanding.oiConfirmation, 'OI_EXPANDING');
  assert.strictEqual(snapshotOnly.oiConfirmation, 'OI_PRESENT');
});

test('calculateFinalScore returns capped family scores to reduce collinearity', () => {
  const klines = makeKlines();
  const stages = {
    stage1: { trend: 'bullish', bos: true, choch: true, positionInZone: 0.2 },
    stage3: {
      orderBlocks: [{ type: 'bullish', bottom: 105, top: 116, midpoint: 110 }],
      fairValueGaps: [{ type: 'bullish', bottom: 108, top: 112 }]
    },
    stage4: { volumeSpike: true, oiConfirmation: 'OI_EXPANDING' },
    stage5: { patterns: [{ name: 'Bull Flag', direction: 'LONG', confirmed: true }] },
    stage6: { exhaustionScore: 0, divergenceType: 'none' },
    institutionalFlow: { score: 8 },
    institutionalFlowShort: { score: 1 },
    adx: { value: 32 }
  };

  const score = calculateFinalScore(
    stages,
    klines,
    {
      stage1_4h: { trend: 'bullish' },
      stage1_1d: { trend: 'bullish' }
    },
    null,
    { score: 88 }
  );

  assert.ok(score.rawScore <= 10);
  assert.ok(score.rawScore >= 7);
  assert.ok(score.familyScores.structure <= 3);
  assert.ok(score.familyScores.location <= 2);
  assert.ok(score.familyScores.flow <= 2);
  assert.ok(score.familyScores.htf <= 2);
});

test('buildZoneMap exposes operational support and resistance zones', () => {
  const klines = makePathKlines([100, 112, 103, 116, 106, 119, 109], 5);
  const currentPrice = klines[klines.length - 1].close;
  const structure = detectStructure(klines, '1h');
  const liq = detectLiquidity(klines);
  const zoneMap = buildZoneMap({
    currentPrice,
    contexts: [{
      timeframe: '1h',
      candles: klines,
      structure,
      liquidity: liq,
      smartMoneyZones: { orderBlocks: [], fairValueGaps: [] }
    }]
  });

  assert.ok(zoneMap.supports.length > 0);
  assert.ok(zoneMap.resistances.length > 0);
  assert.ok(zoneMap.primarySupport.midpoint < currentPrice);
  assert.ok(zoneMap.primaryResistance.midpoint > currentPrice);
  assert.strictEqual(zoneMap.version, 'zone-engine-v1');
});

test('getAiSignal emits directional setup only when score and structure allow it', () => {
  const klines = makeKlines();
  const stages = {
    stage1: { trend: 'bullish' },
    stage3: { orderBlocks: [], fairValueGaps: [] }
  };

  const lowScore = getAiSignal(klines, liquidity, liquidity, liquidity, { rawScore: 4.9, confidence: 'low' }, stages);
  const highScore = getAiSignal(klines, liquidity, liquidity, liquidity, { rawScore: 8.1, confidence: 'high' }, stages);

  assert.strictEqual(lowScore.signal, 'NO_TRADE');
  assert.strictEqual(highScore.signal, 'LONG');
  assert.ok(highScore.takeProfit1 > highScore.entry);
  assert.ok(highScore.stopLoss < highScore.entry);
});

test('getAiSignal prefers operational zones for TP and SL when zoneMap is available', () => {
  const klines = makeKlines();
  const currentPrice = klines[klines.length - 1].close;
  const zoneMap = {
    currentPrice,
    supports: [{
      role: 'support',
      source: 'swing_cluster',
      timeframe: '1h',
      bottom: currentPrice - 2.6,
      top: currentPrice - 1.1,
      midpoint: currentPrice - 1.8,
      score: 84,
      touches: 3
    }],
    resistances: [{
      role: 'resistance',
      source: 'swing_cluster',
      timeframe: '1h',
      bottom: currentPrice + 6.8,
      top: currentPrice + 7.4,
      midpoint: currentPrice + 7.1,
      score: 88,
      touches: 3
    }],
    liquidityAbove: [],
    liquidityBelow: []
  };
  const stages = {
    stage1: { trend: 'bullish', bos: true },
    stage1_4h: { trend: 'bullish' },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    zoneMap
  };

  const result = getAiSignal(
    klines,
    { internal: { highs: [], lows: [] }, liquidityZones: [] },
    { internal: { highs: [], lows: [] }, liquidityZones: [] },
    { internal: { highs: [], lows: [] }, liquidityZones: [] },
    { rawScore: 8.6, confidence: 'high' },
    stages
  );

  assert.strictEqual(result.signal, 'LONG');
  assert.strictEqual(result.executionBlocked, false);
  assert.strictEqual(result.tpSource, 'Operational Zone');
  assert.strictEqual(result.hasStructuralTP1, true);
  assert.ok(result.stopLoss < zoneMap.supports[0].bottom);
  assert.strictEqual(result.takeProfit1, zoneMap.resistances[0].bottom);
  assert.strictEqual(result.entryZone, zoneMap.supports[0]);
});

test('getAiSignal keeps range setups as radar, not executable trades', () => {
  const klines = makeKlines();
  const stages = {
    stage1: { trend: 'ranging' },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    indicators: { rsi: 28 }
  };

  const result = getAiSignal(
    klines,
    liquidity,
    liquidity,
    liquidity,
    { rawScore: 8.2, confidence: 'high' },
    stages
  );

  assert.strictEqual(result.signal, 'NO_TRADE');
  assert.strictEqual(result.entry, 0);
  assert.strictEqual(result.takeProfit1, 0);
  assert.strictEqual(result.stopLoss, 0);
  assert.strictEqual(result.reason, 'RANGE_PREMOVEMENT_NO_EXECUTION');
});

test('getAiSignal blocks execution against the asset 4h trend', () => {
  const klines = makeKlines();
  const stages = {
    stage1: { trend: 'bullish' },
    stage1_4h: { trend: 'bearish' },
    stage3: { orderBlocks: [], fairValueGaps: [] }
  };

  const result = getAiSignal(
    klines,
    liquidity,
    liquidity,
    liquidity,
    { rawScore: 8.5, confidence: 'high' },
    stages
  );

  assert.strictEqual(result.signal, 'NO_TRADE');
  assert.strictEqual(result.reason, 'AGAINST_ASSET_4H_TREND');
});

test('buildDirectionalDecision separates long and short edge before execution', () => {
  const klines = makeKlines();
  const stages = {
    stage1: { trend: 'bullish', bos: true, choch: false, positionInZone: 0.25 },
    stage1_4h: { trend: 'bullish' },
    stage1_1d: { trend: 'bullish' },
    stage3: { orderBlocks: [], fairValueGaps: [{ type: 'bullish' }] },
    stage4: { volumeSpike: true, oiConfirmation: 'OI_EXPANDING' },
    stage5: { patterns: [{ name: 'Bull Flag', direction: 'LONG', confirmed: true }] },
    stage6: { divergenceType: 'none' },
    institutionalFlow: { score: 7 },
    institutionalFlowShort: { score: 1 },
    adx: { value: 31 }
  };

  const decision = buildDirectionalDecision({
    stages,
    klines,
    scoreObj: { rawScore: 7.4, hardBlockers: [] }
  });

  assert.strictEqual(decision.signal, 'LONG');
  assert.ok(decision.longScore > decision.shortScore);
  assert.ok(decision.edgeDelta >= 8);
  assert.strictEqual(decision.setupType, 'CONTINUATION');
});

test('buildDirectionalDecision does not report low generic score when directional edge is strong', () => {
  const klines = makeKlines();
  const stages = {
    stage1: { trend: 'bullish', bos: true, choch: true, positionInZone: 0.25 },
    stage1_4h: { trend: 'bullish' },
    stage1_1d: { trend: 'bullish' },
    stage3: {
      orderBlocks: [{ type: 'bullish', midpoint: klines[klines.length - 1].close * 0.995 }],
      fairValueGaps: [{ type: 'bullish' }]
    },
    stage4: { volumeSpike: true, oiConfirmation: 'OI_EXPANDING' },
    stage5: { tradablePatterns: [{ name: 'Bull Flag', direction: 'LONG', confirmed: true }] },
    stage6: { divergenceType: 'none' },
    institutionalFlow: { score: 8 },
    institutionalFlowShort: { score: 0 },
    adx: { value: 32 }
  };

  const decision = buildDirectionalDecision({
    stages,
    klines,
    scoreObj: { rawScore: 4.8, hardBlockers: [] }
  });

  assert.strictEqual(decision.signal, 'LONG');
  assert.ok(decision.selectedScore >= 70);
  assert.ok(!decision.blockers.includes('SCORE_BELOW_DIRECTIONAL_MINIMUM'));
});

test('buildDirectionalDecision blocks chop even when raw score is high', () => {
  const decision = buildDirectionalDecision({
    stages: {
      stage1: { trend: 'ranging', positionInZone: 0.5 },
      adx: { value: 14 },
      stage3: { orderBlocks: [], fairValueGaps: [] }
    },
    klines: makeKlines(),
    scoreObj: { rawScore: 8.6, hardBlockers: ['HARD_CHOP_REGIME'] }
  });

  assert.strictEqual(decision.signal, 'NO_TRADE');
  assert.ok(decision.blockers.includes('HARD_CHOP_REGIME'));
  assert.strictEqual(decision.setupType, 'CHOP');
});

test('buildDirectionalDecision lets live momentum through even before swings leave range', () => {
  const klines = makeKlines(60, 100, 1.15);
  const current = klines[klines.length - 1].close;
  const decision = buildDirectionalDecision({
    stages: {
      stage1: { trend: 'ranging', regime: 'range', isRange: true, positionInZone: 0.25 },
      stage1_4h: { trend: 'bullish' },
      stage1_1d: { trend: 'bullish' },
      stage3: {
        orderBlocks: [{ type: 'bullish', midpoint: current * 0.996 }],
        fairValueGaps: [{ type: 'bullish' }]
      },
      stage4: { volumeSpike: true, oiConfirmation: 'OI_EXPANDING' },
      stage5: { tradablePatterns: [{ name: 'Bull Flag', direction: 'LONG', confirmed: true }] },
      stage6: { divergenceType: 'none' },
      institutionalFlow: { score: 7 },
      institutionalFlowShort: { score: 1 },
      adx: { value: 27 }
    },
    klines,
    scoreObj: { rawScore: 7.8, hardBlockers: [] }
  });

  assert.strictEqual(decision.signal, 'LONG');
  assert.ok(!decision.blockers.includes('RANGING_STRUCTURE'));
  assert.ok(!decision.blockers.includes('RANGE_PREMOVEMENT_NO_EXECUTION'));
});

test('getAiSignal keeps moderately extended OB entries as warning, not full blind block', () => {
  const klines = makeKlines();
  const currentPrice = klines[klines.length - 1].close;
  const structuralLiquidity = {
    internal: {
      highs: [133, 145, 160],
      lows: [92, 88, 84]
    },
    liquidityZones: []
  };
  const stages = {
    stage1: { trend: 'bullish', protectedLow: currentPrice * 0.98 },
    stage1_4h: { trend: 'bullish' },
    stage3: {
      orderBlocks: [{ type: 'bullish', bottom: currentPrice - 3, top: currentPrice - 0.7, midpoint: currentPrice - 1.2 }],
      fairValueGaps: []
    }
  };

  const result = getAiSignal(
    klines,
    structuralLiquidity,
    structuralLiquidity,
    structuralLiquidity,
    { rawScore: 8.6, confidence: 'high' },
    stages
  );

  assert.strictEqual(result.signal, 'LONG');
  assert.strictEqual(result.executionBlocked, false);
  assert.ok(result.executionWarnings.includes('EXTENDED_FROM_ORDER_BLOCK'));
});

test('getAiSignal uses farther structural liquidity instead of forcing mathematical TP1', () => {
  const klines = makeKlines();
  const currentPrice = klines[klines.length - 1].close;
  const stages = {
    stage1: { trend: 'bullish', protectedLow: currentPrice * 0.98 },
    stage1_4h: { trend: 'bullish' },
    stage3: {
      orderBlocks: [{ type: 'bullish', bottom: currentPrice - 3, top: currentPrice - 0.7, midpoint: currentPrice - 1.2 }],
      fairValueGaps: []
    }
  };

  const result = getAiSignal(
    klines,
    liquidity,
    liquidity,
    liquidity,
    { rawScore: 8.6, confidence: 'high' },
    stages
  );

  assert.strictEqual(result.signal, 'LONG');
  assert.strictEqual(result.executionBlocked, false);
  assert.strictEqual(result.tpSource, 'Structural Liquidity Pool');
  assert.strictEqual(result.hasStructuralTP, true);
  assert.strictEqual(result.hasStructuralTP1, true);
  assert.strictEqual(result.hasAnyStructuralTP, true);
});

test('getAiSignal keeps qualified mathematical TP1 diagnostic-only without structural target', () => {
  const klines = makeKlines();
  const currentPrice = klines[klines.length - 1].close;
  const stages = {
    stage1: { trend: 'bullish', bos: true, protectedLow: currentPrice * 0.98 },
    stage1_4h: { trend: 'bullish' },
    stage3: {
      orderBlocks: [{ type: 'bullish', bottom: currentPrice - 3, top: currentPrice - 0.7, midpoint: currentPrice - 1.2 }],
      fairValueGaps: []
    },
    stage4: { volumeSpike: true, oiConfirmation: 'OI_EXPANDING' },
    institutionalFlow: { score: 7 },
    adx: { value: 31 }
  };

  const result = getAiSignal(
    klines,
    { internal: { highs: [], lows: [] }, liquidityZones: [] },
    { internal: { highs: [], lows: [] }, liquidityZones: [] },
    { internal: { highs: [], lows: [] }, liquidityZones: [] },
    { rawScore: 9.2, confidence: 'high' },
    stages
  );

  assert.strictEqual(result.signal, 'LONG');
  assert.strictEqual(result.executionBlocked, true);
  assert.strictEqual(result.executionBlocker, 'TP1_MATHEMATICAL_NOT_EXECUTABLE');
  assert.strictEqual(result.tpSource, 'Mathematical RR 3:1');
  assert.strictEqual(result.hasStructuralTP1, false);
  assert.strictEqual(result.hasStructuralTP, false);
  assert.strictEqual(result.qualifiedMathematicalTP, true);
});

test('getAiSignal preserves a wide technical stop and blocks execution instead of risk-capping it', () => {
  const klines = makeKlines();
  const currentPrice = klines[klines.length - 1].close;
  const protectedLow = currentPrice * 0.90;
  const structuralLiquidity = {
    internal: { highs: [currentPrice * 1.20], lows: [protectedLow] },
    liquidityZones: []
  };
  const stages = {
    stage1: { trend: 'bullish', bos: true, protectedLow },
    stage1_4h: { trend: 'bullish' },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    zoneMap: {
      currentPrice,
      supports: [],
      resistances: [{
        role: 'resistance',
        source: 'swing_cluster',
        timeframe: '1h',
        bottom: currentPrice * 1.12,
        top: currentPrice * 1.13,
        midpoint: currentPrice * 1.125,
        score: 90,
        touches: 3
      }],
      liquidityAbove: [],
      liquidityBelow: []
    },
    institutionalFlow: { score: 8 },
    adx: { value: 30 }
  };

  const result = getAiSignal(
    klines,
    structuralLiquidity,
    structuralLiquidity,
    structuralLiquidity,
    { rawScore: 9, confidence: 'high' },
    stages
  );

  assert.equal(result.executionBlocked, true);
  assert.equal(result.executionBlocker, 'STRUCTURAL_STOP_TOO_WIDE');
  assert.ok(Math.abs(currentPrice - result.stopLoss) / currentPrice > 0.05);
  assert.notEqual(result.slAnchor, 'risk_cap_5pct');
  assert.ok(result.executionWarnings.includes('TECHNICAL_STOP_PRESERVED_NOT_RISK_CAPPED'));
});

test('calcVWAP uses openTime candles from live exchange and resets by day', () => {
  const dayStart = Date.UTC(2026, 0, 2, 0, 0, 0);
  const previousDay = {
    openTime: dayStart - 3600000,
    open: 1000,
    high: 1010,
    low: 990,
    close: 1000,
    volume: 100000
  };
  const today = Array.from({ length: 5 }).map((_, i) => ({
    openTime: dayStart + i * 3600000,
    open: 100 + i,
    high: 102 + i,
    low: 98 + i,
    close: 101 + i,
    volume: 100
  }));

  const result = calcVWAP([previousDay, ...today]);

  assert.ok(result.vwap < 110);
  assert.ok(result.vwap > 98);
});

test('detectLiquidity exposes sweep metadata for trap display', () => {
  const klines = makeKlines(70, 100, 0.02);
  for (let i = 0; i < 60; i++) {
    klines[i].high = 105;
    klines[i].low = 95;
    klines[i].close = 100;
    klines[i].open = 100;
    klines[i].volume = 1000;
  }
  klines[65] = {
    open: 104.7,
    high: 106,
    low: 104.6,
    close: 104.8,
    volume: 1200,
    time: Date.UTC(2026, 0, 2, 1, 0, 0)
  };

  const result = detectLiquidity(klines);

  assert.strictEqual(result.stopHuntDetected, true);
  assert.ok(result.sweeps.some(s => s.type === 'BEARISH_SWEEP'));
});

test('assessExecutionQuality separates late timing from risk reward quality', () => {
  const klines = makeKlines(60, 100, 0.05);
  const currentPrice = klines[klines.length - 1].close;
  const stages = {
    stage1: {
      trend: 'bullish',
      phase: 'impulse',
      bos: true,
      swings: { combined: [{ index: 20 }, { index: 40 }] }
    },
    stage1_4h: { trend: 'bullish' },
    stage2: { sweeps: [] },
    stage3: {
      orderBlocks: [{ type: 'bullish', bottom: currentPrice * 0.94, top: currentPrice * 0.95, midpoint: currentPrice * 0.945 }],
      fairValueGaps: []
    },
    adx: { value: 28 }
  };
  klines[klines.length - 1] = {
    ...klines[klines.length - 1],
    open: currentPrice * 0.97,
    high: currentPrice * 1.01,
    low: currentPrice * 0.965,
    close: currentPrice,
  };

  const quality = assessExecutionQuality({
    signal: 'LONG',
    klines,
    stages,
    currentPrice,
    riskRewardRatio: 3,
    stopLoss: currentPrice * 0.98,
    tpSource: 'Mathematical RR 3:1',
    hasStructuralTP1: false
  });

  assert.ok(quality.timingScore < 65);
  assert.ok(quality.riskRewardScore >= 70);
  assert.ok(quality.warnings.includes('ENTRY_FAR_FROM_ORDER_BLOCK'));

  const explicitlyPoorPlan = assessExecutionQuality({
    signal: 'LONG',
    klines,
    stages,
    currentPrice,
    riskRewardRatio: 3,
    stopLoss: currentPrice * 0.98,
    tpSource: 'Mathematical RR 3:1',
    hasStructuralTP1: false,
    riskPlanQuality: { score: 0 }
  });

  assert.ok(explicitlyPoorPlan.riskRewardScore < quality.riskRewardScore);
  assert.ok(explicitlyPoorPlan.warnings.includes('RISK_PLAN_QUALITY_POOR'));
});

test('classifyEntryTiming permits early continuation scout but blocks chasing late continuation', () => {
  const klines = makeKlines(70, 100, 0.08);
  const stages = {
    stage1: { trend: 'bullish', phase: 'impulse', bos: true },
    stage2: { sweeps: [] },
    earlyMove: {
      direction: 'LONG',
      score: 68,
      scoutBias: true,
      metrics: { extended: false }
    }
  };
  const early = classifyEntryTiming({
    signal: 'LONG',
    klines,
    stages,
    currentPrice: 104,
    plannedEntry: 103.9,
    stopLoss: 101,
    atr: 1.2,
    executionQuality: {
      timingScore: 56,
      metrics: { entryZoneDistancePct: 0.005 }
    },
    tradeContext: { tradeType: 'LONG_CONTINUATION' },
    marketRegime: {
      dominantRegime: 'TREND',
      modules: {
        trend: {
          filters: [
            { name: 'healthy_pullback_or_impulse', passed: true },
            { name: 'ema_stack', passed: true }
          ]
        }
      }
    }
  });
  const late = classifyEntryTiming({
    signal: 'LONG',
    klines,
    stages: {
      ...stages,
      earlyMove: { direction: 'LONG', score: 78, scoutBias: false, metrics: { extended: true } }
    },
    currentPrice: 108,
    plannedEntry: 104,
    stopLoss: 101,
    atr: 1.5,
    executionQuality: {
      timingScore: 52,
      warnings: ['CHASE_CANDLE_RISK'],
      metrics: { entryZoneDistancePct: 0.05 }
    },
    tradeContext: { tradeType: 'LONG_CONTINUATION' },
    marketRegime: { dominantRegime: 'TREND', modules: { trend: { filters: [] } } }
  });

  assert.strictEqual(early.phase, 'EARLY_CONTINUATION_SCOUT');
  assert.strictEqual(early.action, 'SCOUT_ALLOWED');
  assert.strictEqual(late.phase, 'TOO_LATE_WAIT_PULLBACK');
  assert.strictEqual(late.blocked, true);
});

test('detectLateEntryBlocker warns on small delay and blocks only severe chase', () => {
  const warning = detectLateEntryBlocker(100.4, 100, 98, 1.5, 'LONG');
  const severe = detectLateEntryBlocker(101.8, 100, 98, 1.5, 'LONG');

  assert.strictEqual(warning.blocked, false);
  assert.strictEqual(warning.isWarning, true);
  assert.strictEqual(warning.reason, 'LATE_ENTRY_WARNING_RISK_USED');
  assert.strictEqual(severe.blocked, true);
  assert.ok(severe.reason.startsWith('LATE_ENTRY_SEVERE'));
});

test('buildAntiRepaintLedger records discarded current candles per timeframe', () => {
  const raw1h = makeKlines(9, 100, 1).map((candle, i) => ({
    ...candle,
    time: i * 3600000,
    closeTime: (i + 1) * 3600000
  }));
  const closed1h = raw1h.slice(0, -1);
  const raw4h = makeKlines(3, 100, 4).map((candle, i) => ({
    ...candle,
    time: i * 14400000,
    closeTime: (i + 1) * 14400000
  }));
  const closed4h = raw4h.slice(0, -1);

  const ledger = buildAntiRepaintLedger({
    executionTF: '1h',
    asOfTime: closed4h[closed4h.length - 1].closeTime,
    analysisPrice: closed1h[closed1h.length - 1].close,
    displayPrice: raw1h[raw1h.length - 1].close,
    timeframes: {
      '1h': { raw: raw1h, closed: closed1h },
      '4h': { raw: raw4h, closed: closed4h }
    }
  });

  assert.strictEqual(ledger.timeframes['1h'].discardedCurrentCandle, true);
  assert.strictEqual(ledger.timeframes['1h'].role, 'execution');
  assert.strictEqual(ledger.timeframes['4h'].role, 'confirmation');
  assert.ok(ledger.warnings.includes('LIVE_TICKER_DISPLAY_ONLY_NOT_SIGNAL_PRICE'));
  assert.strictEqual(ledger.verdict.lookaheadProtected, true);
});

test('buildAntiRepaintLedger fails when a used candle closes after asOfTime', () => {
  const asOfTime = Date.UTC(2026, 0, 1, 12, 0, 0);
  const openTime = asOfTime;
  const stillOpen4h = {
    time: openTime,
    openTime,
    closeTime: openTime + 4 * 60 * 60 * 1000,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 10
  };
  const ledger = buildAntiRepaintLedger({
    executionTF: '4h',
    asOfTime,
    timeframes: {
      '4h': { raw: [stillOpen4h], closed: [stillOpen4h] }
    }
  });

  assert.strictEqual(ledger.timeframes['4h'].closedBeforeOrAtAsOf, false);
  assert.ok(ledger.warnings.includes('CANDLE_CLOSE_AFTER_AS_OF_4h'));
  assert.strictEqual(ledger.verdict.lookaheadProtected, false);
  assert.strictEqual(ledger.verdict.repaintRisk, 'elevated');
});

test('classifySmcZoneLifecycle distinguishes active, mitigated, invalidated and stale zones', () => {
  const candles = makeKlines(8, 100, 0.5).map((candle, i) => ({ ...candle, time: i }));
  candles[3] = { ...candles[3], low: 99.7, high: 101.2 };
  candles[4] = { ...candles[4], low: 99.2, high: 101.5 };
  candles[5] = { ...candles[5], low: 98.6, high: 101.6 };

  const baseZone = { type: 'bullish', top: 100, bottom: 99, midpoint: 99.5, localIndex: 2 };
  const active = classifySmcZoneLifecycle({ ...baseZone, localIndex: 6 }, candles, 'orderBlock');
  const mitigated = classifySmcZoneLifecycle(baseZone, candles.slice(0, 5), 'orderBlock');
  const invalidated = classifySmcZoneLifecycle(baseZone, candles, 'orderBlock');
  const stale = classifySmcZoneLifecycle({ type: 'bullish', top: 80, bottom: 79, midpoint: 79.5, localIndex: 0 }, candles, 'orderBlock', { staleAfter: 3 });

  assert.strictEqual(active.status, 'active');
  assert.strictEqual(active.tradable, true);
  assert.strictEqual(mitigated.status, 'mitigated');
  assert.strictEqual(mitigated.tradable, false);
  assert.strictEqual(invalidated.status, 'invalidated');
  assert.strictEqual(invalidated.tradable, false);
  assert.strictEqual(stale.status, 'stale');
});

test('detectSmartMoneyZones exposes lifecycle collections without using relative lookback index as age', () => {
  const klines = makeKlines(80, 100, 0.1);
  const zones = detectSmartMoneyZones(klines);
  const allZones = [...(zones.allOrderBlocks || []), ...(zones.allFairValueGaps || [])];

  assert.ok(zones.lifecycleSummary);
  for (const zone of allZones) {
    assert.ok(zone.lifecycle);
    assert.ok(zone.index >= 20);
    assert.ok(zone.lifecycle.age <= 59);
  }
});

test('calibrateFinalScore caps high confluence when timing is poor', () => {
  const calibrated = calibrateFinalScore({
    baseScore: 92,
    technicalConfluence: 94,
    directionalEdge: 91,
    signal: 'LONG',
    stages: {
      stage3: {
        orderBlocks: [{ type: 'bullish', status: 'active', tradable: true }],
        fairValueGaps: []
      },
      institutionalFlow: { score: 8 },
      stage4: { volumeSpike: true, oiConfirmation: 'OI_EXPANDING' }
    },
    executionQuality: {
      timingScore: 42,
      riskRewardScore: 90,
      label: 'poor_timing'
    },
    antiRepaintLedger: { warnings: [], verdict: { lookaheadProtected: true } },
    aiResult: { hasStructuralTP: true, entryZone: { metadata: { lifecycle: { status: 'active', tradable: true } } } },
    hasStructuralTarget: true
  });

  assert.ok(calibrated.finalConfidence <= 58);
  assert.ok(calibrated.caps.some(cap => cap.reason === 'POOR_EXECUTION_TIMING'));
});

test('calibrateFinalScore rewards clean timing but requires flow and data integrity', () => {
  const baseCalibrationInput = {
    baseScore: 90,
    technicalConfluence: 90,
    directionalEdge: 88,
    signal: 'SHORT',
    stages: {
      stage3: {
        orderBlocks: [{ type: 'bearish', status: 'active', tradable: true }],
        fairValueGaps: [{ type: 'bearish', status: 'touched', tradable: true }]
      },
      institutionalFlowShort: { score: 8 },
      stage4: { volumeSpike: true, oiConfirmation: 'OI_EXPANDING' }
    },
    executionQuality: {
      timingScore: 86,
      riskRewardScore: 88,
      label: 'institutional_timing'
    },
    antiRepaintLedger: { warnings: [], verdict: { lookaheadProtected: true } },
    aiResult: {
      hasStructuralTP: true,
      entryZone: { metadata: { lifecycle: { status: 'active', tradable: true } } },
      targetZones: []
    },
    hasStructuralTarget: true,
    derivatives: { orderFlow: { available: true } },
    realCvd: { absorption: 'BEARISH' }
  };
  const clean = calibrateFinalScore(baseCalibrationInput);

  const dirty = calibrateFinalScore({
    ...baseCalibrationInput,
    antiRepaintLedger: {
      warnings: ['TIME_ALIGNMENT_SUSPECT_4h'],
      verdict: { lookaheadProtected: false }
    },
    stages: {
      stage3: {
        allOrderBlocks: [
          { type: 'bearish', status: 'invalidated', tradable: false },
          { type: 'bearish', status: 'mitigated', tradable: false }
        ],
        allFairValueGaps: []
      },
      institutionalFlowShort: { score: 2 },
      stage4: { volumeSpike: false, oiConfirmation: 'NEUTRAL' }
    },
    realCvd: null,
    derivatives: { orderFlow: { available: false } }
  });

  assert.ok(clean.finalConfidence >= 80);
  assert.ok(dirty.finalConfidence < clean.finalConfidence);
  assert.ok(dirty.caps.some(cap => cap.reason === 'LOW_DATA_INTEGRITY'));
});

test('calibrateFinalScore uses regime-specific edge instead of only generic directional score', () => {
  const makeInput = (scoreVector, executionScore = 78) => ({
    baseScore: 70,
    technicalConfluence: 72,
    directionalEdge: 78,
    signal: 'LONG',
    stages: {
      marketRegime: {
        dominantRegime: 'TREND',
        executionScore,
        executionPolicy: { hardBlockers: [] },
        scoreVector
      },
      stage3: {
        orderBlocks: [{ type: 'bullish', status: 'active', tradable: true }],
        fairValueGaps: []
      },
      institutionalFlow: { score: 6 },
      stage4: { volumeSpike: true, oiConfirmation: 'OI_PRESENT' }
    },
    executionQuality: {
      timingScore: 72,
      riskRewardScore: 76,
      label: 'good_timing'
    },
    antiRepaintLedger: { warnings: [], verdict: { lookaheadProtected: true } },
    aiResult: {
      hasStructuralTP: true,
      entryZone: { metadata: { lifecycle: { status: 'active', tradable: true } } },
      targetZones: []
    },
    hasStructuralTarget: true
  });

  const weakRegime = calibrateFinalScore(makeInput({
    continuationLongScore: 2.2,
    earlyMoveLongScore: 1.8,
    movementContinuationLongScore: 0,
    fakeoutRisk: 0,
    manipulationScore: 0
  }));

  const strongRegime = calibrateFinalScore(makeInput({
    continuationLongScore: 8.1,
    earlyMoveLongScore: 7.4,
    movementContinuationLongScore: 7.8,
    fakeoutRisk: 0,
    manipulationScore: 0
  }, 82));

  assert.ok(strongRegime.components.regimeSpecificEdge > weakRegime.components.regimeSpecificEdge);
  assert.ok(strongRegime.finalConfidence > weakRegime.finalConfidence);
});

test('score calibration exposes a normalized v2 shadow candidate limited by weak execution blocks', () => {
  const result = calibrateFinalScore({
    baseScore: 95,
    technicalConfluence: 95,
    directionalEdge: 92,
    signal: 'LONG',
    stages: {
      stage3: { orderBlocks: [], fairValueGaps: [] },
      institutionalFlow: { score: 8 },
      stage4: { volumeSpike: true, oiConfirmation: 'OI_EXPANDING' }
    },
    executionQuality: {
      timingScore: 35,
      riskRewardScore: 92,
      label: 'poor_timing'
    },
    antiRepaintLedger: { warnings: [], verdict: { lookaheadProtected: true } },
    aiResult: {
      tradeQuality: { riskPlanQuality: { score: 90 } },
      hasStructuralTP: true
    },
    hasStructuralTarget: true
  });

  assert.equal(result.operationalVersion, 'v1');
  assert.equal(result.shadowCandidate.weightsSum, 1);
  assert.ok(result.shadowCandidate.finalConfidence <= 55);
  assert.ok(result.shadowCandidate.caps.some(cap => cap.reason === 'CRITICAL_WEAK_BLOCK'));
});
