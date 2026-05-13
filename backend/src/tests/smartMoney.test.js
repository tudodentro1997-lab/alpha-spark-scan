import test from 'node:test';
import assert from 'node:assert';
import {
  calculateFinalScore,
  detectLiquidity,
  detectDerivativesAndVolume,
  getAiSignal
} from '../services/analysis/smartMoney.js';
import { buildDirectionalDecision } from '../services/analysis/decisionEngine.js';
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

const liquidity = {
  internal: {
    highs: [120, 130, 145],
    lows: [92, 88, 84]
  },
  liquidityZones: []
};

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

test('getAiSignal blocks execution when TP1 is only mathematical despite farther structural targets', () => {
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
  assert.strictEqual(result.executionBlocked, true);
  assert.strictEqual(result.executionBlocker, 'TP1_MATHEMATICAL_NOT_EXECUTABLE');
  assert.strictEqual(result.hasStructuralTP, false);
  assert.strictEqual(result.hasAnyStructuralTP, true);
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
