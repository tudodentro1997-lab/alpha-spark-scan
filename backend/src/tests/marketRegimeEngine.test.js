import test from 'node:test';
import assert from 'node:assert';
import { analyzeMarketRegime } from '../services/analysis/marketRegimeEngine.js';
import { structurePrefilter, tickerPrefilter } from '../services/scanner/prefilter.js';
import { detectEarlyMove } from '../services/analysis/earlyMoveEngine.js';

const makeCompressionKlines = () => {
  const candles = [];
  for (let i = 0; i < 80; i++) {
    const compressed = i >= 50;
    const range = compressed ? Math.max(0.18, 0.8 - ((i - 50) * 0.015)) : 3.2;
    const drift = compressed ? 0.015 * (i - 50) : Math.sin(i / 4) * 0.6;
    const close = 100 + drift;
    const open = close - (compressed ? 0.03 : 0.25);
    const volume = i >= 75 ? 250 : compressed ? 900 : 1300;
    candles.push({
      open,
      high: close + range * 0.52,
      low: close - range * 0.48,
      close,
      volume,
      time: i * 60000
    });
  }
  return candles;
};

const makeBreakoutKlines = () => {
  const candles = [];
  for (let i = 0; i < 79; i++) {
    const close = 100 + Math.sin(i / 4) * 0.6;
    candles.push({
      open: close - 0.1,
      high: 101.2,
      low: 98.8,
      close,
      volume: 1000,
      time: i * 60000
    });
  }
  candles.push({
    open: 100.9,
    high: 104.2,
    low: 100.6,
    close: 103.8,
    volume: 2300,
    time: 79 * 60000
  });
  return candles;
};

const makeRangeKlines = () => (
  Array.from({ length: 80 }).map((_, i) => {
    const close = 100 + Math.sin(i / 2) * 0.35;
    return {
      open: 100 - Math.sin(i / 2) * 0.15,
      high: 101.0,
      low: 99.0,
      close,
      volume: i % 4 === 0 ? 1700 : 650,
      time: i * 60000
    };
  })
);

const makeStrongMomentumKlines = () => {
  const candles = [];
  for (let i = 0; i < 90; i += 1) {
    const trend = 100 + (i * 1.15);
    const wave = Math.sin(i / 2.3) * 1.9;
    const close = trend + wave;
    const open = close - (i % 5 === 0 ? -0.8 : 0.7);
    const high = Math.max(open, close) + 1.1;
    const low = Math.min(open, close) - 1.1;
    const volume = 1200 + ((i % 8) * 35) + (i > 70 ? 250 : 0);
    candles.push({ open, high, low, close, volume, time: i * 3600000 });
  }
  return candles;
};

const makeEarlyLongMoveKlines = () => {
  const candles = [];
  let price = 100;
  for (let i = 0; i < 70; i += 1) {
    const waking = i >= 55;
    const drift = waking ? 0.18 : Math.sin(i / 5) * 0.015;
    price += drift;
    const open = i === 69 ? price - 0.34 : price - (waking ? 0.08 : 0.015);
    const close = i === 69 ? price + 0.28 : price;
    const range = i === 69 ? 0.72 : waking ? 0.24 : 0.12;
    const high = Math.max(open, close) + range * 0.35;
    const low = Math.min(open, close) - range * 0.25;
    const volume = i === 69 ? 1450 : waking ? 850 : 1000;
    candles.push({ open, high, low, close, volume, time: i * 300000 });
    price = close;
  }
  return candles;
};

test('analyzeMarketRegime runs independent modules and classifies squeeze without high volume', () => {
  const regime = analyzeMarketRegime({
    symbol: 'TESTUSDT',
    klines: makeCompressionKlines(),
    currentPrice: 100.42,
    stage1: { trend: 'bullish', phase: 'pullback', bos: false, choch: false },
    stage2: { sweeps: [] },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    stage4: { volumeSpike: false, oiConfirmation: 'OI_PRESENT' },
    stage5: { patterns: [{ name: 'Symmetrical Triangle', direction: 'NEUTRAL', confirmed: false }] },
    stage6: { divergenceType: 'none' },
    multiTimeframeComposite: { direction: 'LONG', agreement: 'mixed', opposingPct: 10 }
  });

  assert.strictEqual(regime.available, true);
  assert.strictEqual(regime.dataPolicy.modulesRunIndependently, true);
  assert.strictEqual(regime.dataPolicy.highVolumeIsGlobalRequirement, false);
  assert.strictEqual(regime.dominantRegime, 'SQUEEZE');
  assert.ok(regime.modules.squeeze.score >= 7);
  assert.strictEqual(regime.modules.squeeze.metadata.highVolumeRequired, false);
  assert.ok(regime.executionPolicy.hardBlockers.includes('SQUEEZE_IS_WATCHLIST_ONLY'));
  assert.ok(Object.keys(regime.modules).includes('trend'));
  assert.ok(Object.keys(regime.modules).includes('reversal'));
  assert.ok(Object.keys(regime.modules).includes('breakout'));
  assert.ok(Object.keys(regime.modules).includes('range'));
  assert.ok(Object.prototype.hasOwnProperty.call(regime.scoreVector, 'squeezeLongScore'));
  assert.ok(Object.prototype.hasOwnProperty.call(regime.scoreVector, 'squeezeShortScore'));
  assert.ok(Object.prototype.hasOwnProperty.call(regime.scoreVector, 'manipulationScore'));
  assert.ok(Object.prototype.hasOwnProperty.call(regime.scoreVector, 'fakeoutRisk'));
});

test('detectEarlyMove flags early long expansion before the 1h move is obvious', () => {
  const candles = makeEarlyLongMoveKlines();
  const earlyMove = detectEarlyMove({
    klines5m: candles,
    klines15m: candles,
    derivatives: { oiChangePct: 0.6 },
    stage1: { trend: 'bullish', bosDirection: 'bullish' },
    currentPrice: candles.at(-1).close
  });

  assert.strictEqual(earlyMove.direction, 'LONG');
  assert.ok(earlyMove.score >= 65);
  assert.strictEqual(earlyMove.shouldWatch, true);
  assert.strictEqual(earlyMove.scoutBias, true);
  assert.ok(earlyMove.reasons.includes('5m_e_15m_apontam_mesma_direcao'));
});

test('analyzeMarketRegime exposes directional regime scores and early move scores', () => {
  const candles = makeStrongMomentumKlines();
  const regime = analyzeMarketRegime({
    symbol: 'TESTUSDT',
    klines: candles,
    currentPrice: candles.at(-1).close,
    stage1: { trend: 'bullish', phase: 'pullback', bos: true, choch: false },
    stage2: { sweeps: [] },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    stage4: { volumeSpike: true, volumeStrength: 'STRONG', oiConfirmation: 'OI_EXPANDING' },
    stage5: { patterns: [] },
    stage6: { divergenceType: 'none' },
    earlyMove: { available: true, direction: 'LONG', score: 74, phase: 'EARLY_EXPANSION', shouldWatch: true, scoutBias: true },
    multiTimeframeComposite: { direction: 'LONG', agreement: 'aligned', opposingPct: 0 }
  });

  assert.ok(regime.scoreVector.continuationLongScore > 0);
  assert.strictEqual(regime.scoreVector.continuationShortScore, 0);
  assert.strictEqual(regime.scoreVector.earlyMoveLongScore, 7.4);
  assert.strictEqual(regime.scoreVector.earlyMoveShortScore, 0);
});

test('analyzeMarketRegime routes confirmed breakout separately from trend continuation', () => {
  const regime = analyzeMarketRegime({
    symbol: 'TESTUSDT',
    klines: makeBreakoutKlines(),
    currentPrice: 103.8,
    stage1: { trend: 'bullish', phase: 'pullback', bos: true, choch: false },
    stage2: { sweeps: [] },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    stage4: { volumeSpike: true, volumeStrength: 'STRONG', oiConfirmation: 'OI_EXPANDING' },
    stage5: { patterns: [] },
    stage6: { divergenceType: 'none' },
    multiTimeframeComposite: { direction: 'LONG', agreement: 'aligned', opposingPct: 0 }
  });

  assert.strictEqual(regime.modules.breakout.direction, 'LONG');
  assert.ok(regime.modules.breakout.score >= 7);
  assert.strictEqual(regime.dominantRegime, 'BREAKOUT');
  assert.strictEqual(regime.executionPolicy.allowsAutoExecution, false);
});

test('analyzeMarketRegime caps breakout execution when retest is missing', () => {
  const regime = analyzeMarketRegime({
    symbol: 'TESTUSDT',
    klines: makeBreakoutKlines(),
    currentPrice: 103.8,
    stage1: { trend: 'bullish', phase: 'impulse', bos: true, choch: false },
    stage2: { sweeps: [] },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    stage4: { volumeSpike: true, volumeStrength: 'STRONG', oiConfirmation: 'OI_EXPANDING' },
    stage5: { patterns: [] },
    stage6: { divergenceType: 'none' },
    multiTimeframeComposite: { direction: 'LONG', agreement: 'aligned', opposingPct: 0 }
  });

  assert.strictEqual(regime.modules.breakout.status, 'WATCH');
  assert.ok(regime.modules.breakout.invalidations.includes('NO_RETEST_YET'));
  assert.ok(regime.modules.breakout.score <= 6.9);
  assert.ok(regime.executionPolicy.hardBlockers.includes('BREAKOUT_RETEST_OR_SECOND_CLOSE_REQUIRED'));
});

test('analyzeMarketRegime uses main RSI input in reversal module', () => {
  const candles = makeRangeKlines();
  candles[candles.length - 1] = {
    open: 100.1,
    high: 100.35,
    low: 98.8,
    close: 100.2,
    volume: 1500,
    time: 79 * 60000
  };

  const regime = analyzeMarketRegime({
    symbol: 'TESTUSDT',
    klines: candles,
    currentPrice: 100.2,
    rsi: 25,
    stage1: { trend: 'bearish', phase: 'reversal_warning', bos: false, choch: true, chochDirection: 'bullish' },
    stage2: { sweeps: [] },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    stage4: { volumeSpike: false, oiConfirmation: 'OI_PRESENT' },
    stage5: { patterns: [] },
    stage6: { divergenceType: 'none' },
    multiTimeframeComposite: { direction: 'NEUTRAL', agreement: 'mixed', opposingPct: 0 }
  });

  const rsiFilter = regime.modules.reversal.filters.find(filter => filter.name === 'rsi_extreme');
  assert.strictEqual(regime.modules.reversal.direction, 'LONG');
  assert.strictEqual(rsiFilter.passed, true);
  assert.strictEqual(rsiFilter.value, 25);
});

test('analyzeMarketRegime marks strong sideways context as no-trade regime', () => {
  const regime = analyzeMarketRegime({
    symbol: 'TESTUSDT',
    klines: makeRangeKlines(),
    currentPrice: 100,
    stage1: { trend: 'ranging', phase: 'range', regime: 'range', isRange: true, bos: false, choch: false },
    stage2: { sweeps: [] },
    stage3: { orderBlocks: [], fairValueGaps: [] },
    stage4: { volumeSpike: false, oiConfirmation: 'OI_PRESENT' },
    stage5: { patterns: [] },
    stage6: { divergenceType: 'none' },
    multiTimeframeComposite: { direction: 'NEUTRAL', agreement: 'conflicted', opposingPct: 42 }
  });

  assert.ok(regime.modules.range.score >= 7);
  assert.strictEqual(regime.dominantRegime, 'RANGE');
  assert.ok(['NO_TRADE', 'LOW_PROBABILITY'].includes(regime.action));
});

test('scanner prefilter keeps compression candidates from low-volume hard kill', () => {
  const asset = { base: 'TEST', volume24h: 3000000 };
  const ticker = tickerPrefilter(asset);
  assert.strictEqual(ticker.pass, true);
  assert.strictEqual(ticker.lowLiquidityWatchCandidate, true);

  const structural = structurePrefilter(asset, makeCompressionKlines(), { mode: 'safe' });
  assert.strictEqual(structural.pass, true);
  assert.strictEqual(structural.isSqueezeCandidate, true);
});

test('scanner ticker prefilter lets hot movers below normal volume reach momentum lane', () => {
  const ticker = tickerPrefilter({ base: 'WLFI', volume24h: 2000000, change24h: 12.4 });

  assert.strictEqual(ticker.pass, true);
  assert.strictEqual(ticker.hotMomentumWatchCandidate, true);
  assert.match(ticker.reason, /Movimento forte/);
});

test('scanner prefilter lets range-edge scout candidates reach deep analysis', () => {
  const candles = makeRangeKlines().map((kline, index) => {
    if (index < 70) return kline;
    return {
      ...kline,
      open: 100.55,
      close: 100.82,
      volume: 1200
    };
  });
  const structural = structurePrefilter({ base: 'EDGE', volume24h: 9000000 }, candles, { mode: 'safe' });

  assert.strictEqual(structural.pass, true);
  assert.strictEqual(structural.scoutCandidate, true);
  assert.match(structural.scoutCandidateReason, /borda|monitorar/i);
});

test('scanner prefilter keeps strong live momentum instead of killing it as anti-fomo', () => {
  const structural = structurePrefilter(
    { base: 'MOMO', volume24h: 20000000 },
    makeStrongMomentumKlines(),
    { mode: 'safe' }
  );

  assert.strictEqual(structural.pass, true);
  assert.strictEqual(structural.momentumCandidate, true);
  assert.strictEqual(structural.scoutCandidate, true);
  assert.ok(structural.maxExpansion > 15);
  assert.match(structural.scoutCandidateReason, /MOMENTUM_CONTINUATION_WATCH/);
});
