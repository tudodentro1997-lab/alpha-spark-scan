import test from 'node:test';
import assert from 'node:assert';
import {
  calculateFinalScore,
  detectStructure,
  detectLiquidity,
  detectDerivativesAndVolume,
  getAiSignal,
  assessExecutionQuality
} from '../services/analysis/smartMoney.js';
import { buildDirectionalDecision } from '../services/analysis/decisionEngine.js';
import { buildZoneMap } from '../services/analysis/zoneEngine.js';
import { calcVWAP } from '../services/analysis/indicators.js';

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
    stage1: { trend: 'bullish' },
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
    stage1: { trend: 'bullish' },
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

test('getAiSignal allows qualified mathematical TP1 when farther structural targets and flow confirm', () => {
  const klines = makeKlines();
  const currentPrice = klines[klines.length - 1].close;
  const stages = {
    stage1: { trend: 'bullish', bos: true },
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
  assert.strictEqual(result.executionBlocked, false);
  assert.strictEqual(result.tpSource, 'Mathematical RR 3:1');
  assert.strictEqual(result.hasStructuralTP1, false);
  assert.strictEqual(result.hasStructuralTP, true);
  assert.strictEqual(result.qualifiedMathematicalTP, true);
  assert.ok(result.executionWarnings.includes('TP1_MATHEMATICAL_ALLOWED_WITH_STRONG_FLOW'));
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
});
