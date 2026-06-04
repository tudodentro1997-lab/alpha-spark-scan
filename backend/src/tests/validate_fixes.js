import test from 'node:test';
import assert from 'node:assert';
import { calcStochasticRSI } from '../services/analysis/indicators.js';
import { detectReversal } from '../services/analysis/reversalDetector.js';
import { getAiSignal } from '../services/analysis/smartMoney.js';
import { tickerPrefilter } from '../services/scanner/prefilter.js';

test('1. Stochastic RSI Calculation', () => {
  const closes = Array.from({ length: 40 }).map((_, i) => 100 + Math.sin(i / 2) * 5);
  const result = calcStochasticRSI(closes, 14, 3, 3);
  assert.ok(result);
  assert.ok('k' in result);
  assert.ok('d' in result);
  assert.ok(result.k >= 0 && result.k <= 100);
  assert.ok(result.d >= 0 && result.d <= 100);
  console.log('✅ Stochastic RSI calculation verified:', result);
});

test('2. Reversal Detector - Rejection Wicks (Absorption)', () => {
  const dummyCandles = Array.from({ length: 20 }).map(() => ({
    open: 100,
    high: 100.1,
    low: 99.9,
    close: 100,
    volume: 1000
  }));

  // Test green hammer candle with long lower wick
  const hammerGreen = {
    open: 102,
    high: 102.5,
    low: 95,
    close: 104,
    volume: 1000
  };
  const candlesGreen1h = [...dummyCandles.slice(0, 19), hammerGreen];

  const dummyIndicators = {
    rsi: Array(20).fill(50),
    atr: Array(20).fill(10)
  };
  
  const resultGreen = detectReversal([], [], candlesGreen1h, [], dummyIndicators);
  assert.ok(resultGreen.signals.absorption.rejectionWick > 0);

  // Test red hammer candle with long lower wick
  const hammerRed = {
    open: 104,
    high: 104.5,
    low: 95,
    close: 102,
    volume: 1000
  };
  const candlesRed1h = [...dummyCandles.slice(0, 19), hammerRed];

  const resultRed = detectReversal([], [], candlesRed1h, [], dummyIndicators);
  assert.ok(resultRed.signals.absorption.rejectionWick > 0);
  
  // They should identify the same rejection wick level because the wicks are identical in height
  assert.strictEqual(resultGreen.signals.absorption.rejectionWick, resultRed.signals.absorption.rejectionWick);
  console.log('✅ Rejection wicks (green vs red hammer) verified successfully!');
});

test('3. Dynamic Stop Loss Adjustment under ADR Cap', () => {
  const klines = Array.from({ length: 60 }).map((_, i) => ({
    open: 100,
    high: 100.2,
    low: 99.8,
    close: 100,
    volume: 1000
  }));
  const stages = {
    stage1: { trend: 'bullish', phase: 'reversal_warning', bos: true },
    stage1_4h: { trend: 'bullish' },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    klines1d: [
      { high: 101.6875, low: 100 }, // ADR is average of high-low. Here ADR = 1.6875
      { high: 101.6875, low: 100 }
    ]
  };

  const result = getAiSignal(
    klines,
    { internal: { highs: [], lows: [] }, liquidityZones: [] },
    { internal: { highs: [], lows: [] }, liquidityZones: [] },
    { internal: { highs: [], lows: [] }, liquidityZones: [] },
    { rawScore: 9.5, confidence: 'high' },
    stages
  );

  assert.strictEqual(result.signal, 'LONG');
  assert.ok(result.executionWarnings.includes('TP1_MATHEMATICAL_CAPPED_BY_ADR_80PCT'));
  // Ratio should be 3:1
  const rr = (result.takeProfit1 - result.entry) / (result.entry - result.stopLoss);
  assert.ok(Math.abs(rr - 3.0) < 0.01);
  console.log('✅ Dynamic Stop Loss preservation under ADR cap verified successfully! RR =', rr.toFixed(2));
});

test('4. Prefilter Compression Watchlist Threshold', () => {
  const lowVolumeAsset = { volume24h: 1800000 };
  const result = tickerPrefilter(lowVolumeAsset);
  assert.strictEqual(result.pass, true);
  assert.strictEqual(result.lowLiquidityWatchCandidate, true);

  const veryLowVolumeAsset = { volume24h: 1200000 };
  const resultVeryLow = tickerPrefilter(veryLowVolumeAsset);
  assert.strictEqual(resultVeryLow.pass, false);
  console.log('✅ Prefilter compression volume threshold verified successfully!');
});
