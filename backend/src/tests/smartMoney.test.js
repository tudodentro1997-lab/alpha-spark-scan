import test from 'node:test';
import assert from 'node:assert';
import {
  calculateFinalScore,
  detectDerivativesAndVolume,
  getAiSignal
} from '../services/analysis/smartMoney.js';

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

  assert.strictEqual(lowScore.signal, 'WAIT');
  assert.strictEqual(highScore.signal, 'LONG');
  assert.ok(highScore.takeProfit1 > highScore.entry);
  assert.ok(highScore.stopLoss < highScore.entry);
});
