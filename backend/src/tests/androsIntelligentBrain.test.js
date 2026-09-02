import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAndrosIntelligentSnapshot,
  classifyLearnedPatternConfidence,
  detectAndrosIntelligentObservations,
  evaluateAndrosIntelligentOutcome
} from '../services/androsIntelligent/androsIntelligentBrain.js';
import {
  classifyAndrosIntelligentEvents,
  classifyAndrosIntelligentStateTransitions
} from '../services/androsIntelligent/androsIntelligentEventClassifier.js';
import {
  buildLearningStatRecordsFromTimeline,
  classifySampleStage
} from '../services/androsIntelligent/androsIntelligentStatsService.js';
import { buildMarketStatePatternRecord } from '../services/androsIntelligent/androsIntelligentMarketStateService.js';
import { buildPatternAggregateRecordsFromTimeline } from '../services/androsIntelligent/androsIntelligentPatternAggregateService.js';
import { buildAndrosMovementTimeline } from '../services/androsIntelligent/androsIntelligentTimeline.js';
import {
  buildTimelineVector,
  compareTimelineSimilarity,
  rankSimilarTimelines,
  summarizeSimilarityOutcomes
} from '../services/androsIntelligent/androsIntelligentVectorEngine.js';
import {
  buildCurrentStateVector,
  buildHistoricalPatternVector,
  compareStateVectors,
  detectMultiTimeframeTurnOrder,
  summarizeSimilarityResult
} from '../services/androsIntelligent/androsIntelligentSimilarityService.js';
import {
  ANDROS_INTELLIGENT_FIXED_ASSETS,
  ANDROS_INTELLIGENT_TIMEFRAMES
} from '../services/androsIntelligent/androsIntelligentConfig.js';
import { createAndrosIntelligentLocalModel } from '../services/androsIntelligent/androsIntelligentLocalStore.js';

test('Andros IA Inteligente carrega o servico completo isolado', async () => {
  const mod = await import('../services/androsIntelligent/androsIntelligentService.js');
  assert.equal(typeof mod.androsIntelligentService.getStatus, 'function');
  assert.equal(mod.androsIntelligentService.getStatus().brain, 'andros_ia_inteligente');
});

test('Andros IA Inteligente expõe frequencia real no status', async () => {
  const mod = await import('../services/androsIntelligent/androsIntelligentService.js');
  const status = mod.androsIntelligentService.getStatus();

  assert.equal(status.intervalMinutes, 2);
  assert.equal(status.maxAssetsPerCycle, 120);
  assert.equal(status.assetConcurrency, 4);
  assert.equal(status.estimatedCyclesPerHour, 30);
  assert.equal(status.estimatedAssetsPerHour, 3600);
});

test('Andros IA Inteligente mantem universo fixo deterministico de 120 ativos', () => {
  const rows = Object.entries(ANDROS_INTELLIGENT_FIXED_ASSETS)
    .flatMap(([market, symbols]) => symbols.map(symbol => `${market}:${symbol}`));

  assert.equal(rows.length, 120);
  assert.equal(new Set(rows).size, 120);
  assert.equal(ANDROS_INTELLIGENT_FIXED_ASSETS.crypto.length, 90);
  assert.equal(ANDROS_INTELLIGENT_FIXED_ASSETS.forex.length, 10);
  assert.equal(ANDROS_INTELLIGENT_FIXED_ASSETS.stock.length, 10);
  assert.equal(ANDROS_INTELLIGENT_FIXED_ASSETS.commodity.length, 10);
});

test('Andros IA Inteligente persiste e ordena dados no SQLite local', async () => {
  const model = createAndrosIntelligentLocalModel('test_runtime');
  await model.deleteMany({});
  await model.create({ _id: 'older', timestamp: new Date('2026-01-01T00:00:00Z'), value: 1 });
  await model.create({ _id: 'newer', timestamp: new Date('2026-01-02T00:00:00Z'), value: 2 });

  const latest = await model.findOne({}).sort({ timestamp: -1 }).lean();
  assert.equal(latest._id, 'newer');
  assert.equal(await model.countDocuments({}), 2);
  await model.deleteMany({});
});

function makeTrendCandles({ start = 100, count = 90, step = -0.2, volume = 1000 } = {}) {
  const candles = [];
  let price = start;
  const baseTime = Date.now() - count * 60_000;
  for (let i = 0; i < count; i += 1) {
    const open = price;
    const close = price + step;
    const high = Math.max(open, close) + 0.25;
    const low = Math.min(open, close) - 0.25;
    candles.push({
      time: baseTime + i * 60_000,
      openTime: baseTime + i * 60_000,
      open,
      high,
      low,
      close,
      volume: volume + i * 4
    });
    price = close;
  }
  return candles;
}

function makeRejectionCandles() {
  const candles = makeTrendCandles({ start: 100, count: 89, step: 0.08, volume: 1000 });
  const previous = candles.at(-1).close;
  candles.push({
    time: candles.at(-1).time + 60_000,
    openTime: candles.at(-1).openTime + 60_000,
    open: previous + 0.2,
    high: previous + 4.5,
    low: previous - 0.2,
    close: previous + 0.35,
    volume: 1800
  });
  return candles;
}

test('Andros IA Inteligente cria snapshot multi-timeframe com indicadores reais', () => {
  const candles = makeTrendCandles();
  const snapshot = buildAndrosIntelligentSnapshot({
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    candlesByTimeframe: {
      '15m': candles,
      '1h': makeTrendCandles({ start: 120, step: -0.1 })
    }
  });

  assert.equal(snapshot.symbol, 'BTC/USDT');
  assert.ok(snapshot.timeframes['15m'].rsi < 50);
  assert.ok(snapshot.timeframes['15m'].macd);
  assert.ok(snapshot.timeframes['15m'].atr > 0);
  assert.equal(snapshot.timeframes['15m'].structure.bias, 'bearish');
});

test('Andros IA Inteligente registra hipotese de inicio ou continuidade de queda', () => {
  const snapshot = buildAndrosIntelligentSnapshot({
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    candlesByTimeframe: { '15m': makeTrendCandles({ step: -0.25, volume: 1200 }) }
  });

  const observations = detectAndrosIntelligentObservations(snapshot);
  assert.ok(observations.some(o => o.eventType === 'start_down_move'));
  const down = observations.find(o => o.eventType === 'start_down_move');
  assert.match(down.hypothesis, /RSI abaixo de 50/);
  assert.equal(down.evidence.structure.bias, 'bearish');
});

test('Andros IA Inteligente registra rejeicao em resistencia sem virar sinal operacional', () => {
  const snapshot = buildAndrosIntelligentSnapshot({
    market: 'crypto',
    symbol: 'ETH/USDT',
    primaryTimeframe: '15m',
    candlesByTimeframe: { '15m': makeRejectionCandles() }
  });

  const observations = detectAndrosIntelligentObservations(snapshot);
  assert.ok(observations.some(o => o.eventType === 'rejection_resistance'));
  const rejection = observations.find(o => o.eventType === 'rejection_resistance');
  assert.equal(rejection.phase, 'during');
  assert.ok(!('entry' in rejection));
});

test('Andros IA Inteligente resolve outcome posterior sem lookahead na observacao', () => {
  const observation = {
    eventType: 'start_down_move',
    price: 100
  };
  const future = [
    { high: 100.1, low: 99.4, close: 99.5 },
    { high: 99.7, low: 98.8, close: 99.0 },
    { high: 99.2, low: 98.2, close: 98.5 },
    { high: 98.8, low: 97.8, close: 98.0 },
    { high: 98.1, low: 97.2, close: 97.5 }
  ];

  const outcome = evaluateAndrosIntelligentOutcome(observation, future, { confirmThresholdPct: 0.35 });
  assert.equal(outcome.confirmed, true);
  assert.equal(outcome.failed, false);
  assert.ok(outcome.movePct < 0);
});

test('Andros IA Inteligente nao classifica o mesmo outcome como confirmado e falho', () => {
  const future = [
    { high: 101, low: 99, close: 100.8 },
    { high: 100.9, low: 99.5, close: 100.1 },
    { high: 100.2, low: 99.1, close: 99.4 },
    { high: 100.1, low: 99.6, close: 99.9 },
    { high: 100.2, low: 99.7, close: 100.0 }
  ];
  const outcome = evaluateAndrosIntelligentOutcome(
    { market: 'crypto', eventType: 'start_up_move', price: 100 },
    future,
    { confirmThresholdPct: 0.35 }
  );

  assert.equal(outcome.confirmed, false);
  assert.equal(outcome.failed, false);
  assert.equal(outcome.inconclusive, true);
});

test('Andros IA Inteligente usa thresholds por mercado ao resolver outcome', () => {
  const future = [
    { high: 100.14, low: 99.96, close: 100.13 },
    { high: 100.16, low: 100.02, close: 100.15 },
    { high: 100.15, low: 100.01, close: 100.12 },
    { high: 100.14, low: 100.01, close: 100.11 },
    { high: 100.13, low: 100.01, close: 100.10 }
  ];

  const forexOutcome = evaluateAndrosIntelligentOutcome({ market: 'forex', eventType: 'start_up_move', price: 100 }, future, {});
  const cryptoOutcome = evaluateAndrosIntelligentOutcome({ market: 'crypto', eventType: 'start_up_move', price: 100 }, future, {});

  assert.equal(forexOutcome.confirmed, true);
  assert.equal(cryptoOutcome.inconclusive, true);
});

test('Andros IA Inteligente nao transforma pouca amostra em padrao forte', () => {
  assert.deepEqual(classifyLearnedPatternConfidence(1, 1), { confidence: 'hypothesis', minSampleReached: false });
  assert.deepEqual(classifyLearnedPatternConfidence(20, 0.8), { confidence: 'low', minSampleReached: true });
  assert.deepEqual(classifyLearnedPatternConfidence(120, 0.64), { confidence: 'high', minSampleReached: true });
});

test('Andros IA Inteligente classifica eventos focados sem virar sinal operacional', () => {
  const snapshot = {
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    timeframes: {
      '15m': {
        price: 100,
        ohlcv: { open: 100.8, high: 101, low: 99.2, close: 100, volume: 1500 },
        rsi: 42,
        macd: { histogram: -0.2 },
        adx: { value: 26 },
        volumeRatio: 1.5,
        emas: { ema9: 99.4, ema21: 100.3 },
        trend: 'bearish',
        volatility: 'normal',
        structure: { bias: 'bearish' },
        distanceToSupportPct: 0.8,
        distanceToResistancePct: 4
      }
    }
  };

  const events = classifyAndrosIntelligentEvents(snapshot);
  assert.ok(events.some(event => ['breakdown_confirmed', 'pullback_trend_down'].includes(event.eventType)));
  assert.ok(events.every(event => !('entry' in event) && !('stopLoss' in event) && !('takeProfit' in event)));
});

test('Andros IA Inteligente registra movimento forte observado para estudar antecedentes', () => {
  const snapshot = {
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    timeframes: {
      '15m': {
        price: 105,
        ohlcv: { open: 100, high: 106, low: 99.8, close: 105, volume: 2500 },
        rsi: 67,
        macd: { histogram: 0.35 },
        adx: { value: 31 },
        volumeRatio: 1.6,
        emas: { ema9: 103, ema21: 101 },
        trend: 'bullish',
        volatility: 'expanding',
        structure: { bias: 'bullish' },
        distanceToSupportPct: 4,
        distanceToResistancePct: 0.9
      },
      '1h': {
        trend: 'bullish_context',
        rsi: 61,
        structure: { bias: 'bullish' },
        volatility: 'normal'
      }
    }
  };

  const events = classifyAndrosIntelligentEvents(snapshot);
  const strongMove = events.find(event => event.eventType === 'observed_strong_up_move');
  assert.ok(strongMove);
  assert.equal(strongMove.evidence.direction, 'up');
  assert.ok(strongMove.evidence.bodyRead.bodyPct >= 2.5);
  assert.ok(!('entry' in strongMove));
});

test('Andros IA Inteligente registra enfraquecimento de queda e reacao de fundo por transicao de estado', () => {
  const previousSnapshot = {
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    timeframes: {
      '15m': {
        price: 100,
        ohlcv: { open: 102, high: 102.2, low: 99.4, close: 100, volume: 1800 },
        rsi: 34,
        macd: { histogram: -0.18 },
        adx: { value: 29 },
        volumeRatio: 1.4,
        emas: { ema9: 101, ema21: 103 },
        trend: 'bearish',
        volatility: 'normal',
        structure: { bias: 'bearish' },
        distanceToSupportPct: 1.4,
        distanceToResistancePct: 5
      }
    }
  };
  const currentSnapshot = {
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    timeframes: {
      '15m': {
        price: 101.2,
        ohlcv: { open: 99.8, high: 101.5, low: 98.9, close: 101.2, volume: 2100 },
        rsi: 42,
        macd: { histogram: -0.08 },
        adx: { value: 25 },
        volumeRatio: 1.5,
        emas: { ema9: 100.8, ema21: 102.4 },
        trend: 'bearish',
        volatility: 'normal',
        structure: { bias: 'bearish' },
        distanceToSupportPct: 0.6,
        distanceToResistancePct: 4.2
      },
      '1h': {
        trend: 'bearish_context',
        rsi: 39,
        structure: { bias: 'bearish' },
        volatility: 'normal'
      }
    }
  };

  const transitions = classifyAndrosIntelligentStateTransitions(currentSnapshot, previousSnapshot);
  assert.ok(transitions.some(event => event.eventType === 'downtrend_weakening'));
  assert.ok(transitions.some(event => event.eventType === 'bottom_reaction_watch'));
  const bottom = transitions.find(event => event.eventType === 'bottom_reaction_watch');
  assert.equal(bottom.evidence.nearSupport, true);
  assert.ok(bottom.evidence.delta.rsi > 0);
  assert.ok(bottom.evidence.delta.macdHistogram > 0);
  assert.ok(!('entry' in bottom));
});

test('Andros IA Inteligente gera registros estatisticos por indicador sem inflar amostra', () => {
  assert.equal(classifySampleStage(1), 'initial_observation');
  assert.equal(classifySampleStage(15), 'forming_hypothesis');
  assert.equal(classifySampleStage(55), 'probable_pattern');
  assert.equal(classifySampleStage(180), 'strong_pattern');
  assert.equal(classifySampleStage(350), 'consolidated_pattern');

  const records = buildLearningStatRecordsFromTimeline({
    _id: 'timeline1',
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    eventType: 'pullback_trend_down',
    confirmed: true,
    failed: false,
    inconclusive: false,
    movePct: -1.2,
    maxFavorableMovePct: 1.4,
    maxAdverseMovePct: 0.2,
    windows: [{ offsetMinutes: 0, available: true, trend: 'bearish', volatility: 'normal' }],
    leadLag: [
      { indicator: 'rsi', status: 'anticipated' },
      { indicator: 'macd', status: 'confirmed' }
    ]
  });

  assert.equal(records.length, 2);
  assert.deepEqual(
    records.map(record => `${record.indicator}:${record.role}:${record.regime}`),
    ['rsi:anticipated:bearish_trend', 'macd:confirmed:bearish_trend']
  );
  assert.equal(records[0].confirmed, true);
});

test('Andros IA Inteligente resume estado completo antes do movimento', () => {
  const timeline = {
    _id: 'timeline_state_1',
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    eventType: 'pullback_trend_up',
    expectedDirection: 'up',
    movementClass: 'medium',
    confirmed: true,
    failed: false,
    inconclusive: false,
    movePct: 1.6,
    maxFavorableMovePct: 2.1,
    maxAdverseMovePct: 0.3,
    windows: [
      {
        available: true,
        offsetMinutes: -15,
        candleMove: 'bullish_normal',
        candleDirection: 'bullish',
        rsi: 48,
        macdHistogram: -0.01,
        adx: 22,
        atrPct: 0.8,
        emaState: 'bullish',
        volumeRatio: 1.1,
        structureBias: 'bullish',
        trend: 'bullish',
        volatility: 'normal'
      },
      {
        available: true,
        offsetMinutes: 0,
        candleMove: 'bullish_volume_breakout',
        candleDirection: 'bullish',
        bodyPct: 0.52,
        rangePct: 0.86,
        upperWickPct: 0.08,
        lowerWickPct: 0.14,
        rsi: 56,
        macdHistogram: 0.12,
        adx: 28,
        atrPct: 0.9,
        emaState: 'bullish',
        volumeRatio: 1.45,
        structureBias: 'bullish',
        trend: 'bullish',
        volatility: 'normal',
        candlePattern: 'bullish_continuation',
        chartPattern: null
      }
    ]
  };
  const observation = {
    evidence: {
      context: [
        { timeframe: '15m', trend: 'bullish', rsi: 56, structure: 'bullish', volatility: 'normal' },
        { timeframe: '1h', trend: 'bullish_context', rsi: 61, structure: 'bullish', volatility: 'normal' },
        { timeframe: '4h', trend: 'bullish_context', rsi: 58, structure: 'bullish', volatility: 'normal' }
      ]
    }
  };

  const record = buildMarketStatePatternRecord(timeline, observation);
  assert.equal(record.eventType, 'pullback_trend_up');
  assert.equal(record.assetClass, 'crypto_btc');
  assert.equal(record.signatureVersion, 'macro-v1');
  assert.deepEqual(record.assetTags, ['crypto', 'btc']);
  assert.equal(record.state.before.rsiZone, 'neutral');
  assert.equal(record.numericSample.before.rsi, 48);
  assert.equal(record.numericSample.before.macdHistogram, -0.01);
  assert.equal(record.numericSample.anchor.rsi, 56);
  assert.equal(record.numericSample.anchor.volumeRatio, 1.45);
  assert.equal(record.numericSample.delta.rsi, 8);
  assert.equal(record.state.before.emaState, 'bullish');
  assert.equal(record.state.anchor.macdState, 'positive');
  assert.equal(record.state.anchor.volumeState, 'above_average');
  assert.equal(record.timeframeContext['1h'].trend, 'bullish_context');
  assert.match(record.stateSignature, /before=/);
  assert.match(record.stateSignature, /assetClass=crypto_btc/);
  assert.match(record.stateSignature, /mtf=/);
  assert.match(record.detailedStateSignature, /mtf=/);
  assert.equal(record.confirmed, true);
});

test('Andros IA Inteligente agrupa estados macro parecidos sem perder assinatura detalhada', () => {
  const baseTimeline = {
    _id: 'timeline_macro_signature_1',
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    eventType: 'start_up_move',
    expectedDirection: 'up',
    movementClass: 'small',
    confirmed: true,
    failed: false,
    inconclusive: false,
    movePct: 0.8,
    maxFavorableMovePct: 1.1,
    maxAdverseMovePct: 0.2,
    windows: [
      {
        available: true,
        offsetMinutes: -15,
        candleMove: 'bullish_normal',
        candleDirection: 'bullish',
        rsi: 58,
        macdHistogram: -0.02,
        adx: 24,
        atrPct: 0.75,
        emaState: 'bullish',
        volumeRatio: 1.05,
        structureBias: 'bullish',
        trend: 'bullish_context',
        volatility: 'normal'
      },
      {
        available: true,
        offsetMinutes: 0,
        candleMove: 'bullish_volume_breakout',
        candleDirection: 'bullish',
        bodyPct: 0.44,
        rangePct: 0.72,
        rsi: 64,
        macdHistogram: 0.04,
        adx: 31,
        atrPct: 0.82,
        emaState: 'bullish',
        volumeRatio: 1.7,
        structureBias: 'bullish',
        trend: 'bullish',
        volatility: 'normal'
      }
    ]
  };

  const baseContext = {
    evidence: {
      context: [
        { timeframe: '1m', trend: 'range', rsi: 63, structure: 'mixed', volatility: 'normal' },
        { timeframe: '5m', trend: 'bullish_context', rsi: 67, structure: 'bullish', volatility: 'normal' },
        { timeframe: '15m', trend: 'bullish', rsi: 64, structure: 'bullish', volatility: 'normal' },
        { timeframe: '1h', trend: 'bullish_context', rsi: 61, structure: 'bullish', volatility: 'normal' },
        { timeframe: '4h', trend: 'bearish_context', rsi: 48, structure: 'bearish', volatility: 'normal' }
      ]
    }
  };
  const variantContext = {
    evidence: {
      context: [
        { timeframe: '1m', trend: 'bullish_context', rsi: 69, structure: 'bullish', volatility: 'normal' },
        { timeframe: '5m', trend: 'range', rsi: 58, structure: 'mixed', volatility: 'normal' },
        { timeframe: '15m', trend: 'bullish_context', rsi: 66, structure: 'bullish', volatility: 'normal' },
        { timeframe: '1h', trend: 'bullish_context', rsi: 62, structure: 'bullish', volatility: 'normal' },
        { timeframe: '4h', trend: 'bearish_context', rsi: 49, structure: 'bearish', volatility: 'normal' }
      ]
    }
  };

  const first = buildMarketStatePatternRecord(baseTimeline, baseContext);
  const second = buildMarketStatePatternRecord({
    ...baseTimeline,
    _id: 'timeline_macro_signature_2',
    windows: baseTimeline.windows.map(window => window.offsetMinutes === 0
      ? { ...window, candleMove: 'bullish_normal', volumeRatio: 1.4, chartPattern: 'Bull Flag' }
      : window)
  }, variantContext);

  assert.equal(first.stateSignature, second.stateSignature);
  assert.notEqual(first.detailedStateSignature, second.detailedStateSignature);
  assert.match(first.stateSignature, /15m:bullish/);
  assert.doesNotMatch(first.stateSignature, /1m:/);
  assert.match(first.detailedStateSignature, /1m:/);
});

test('Andros IA Inteligente cria assinatura de sequencia before-anchor-after para comparar movimentos parecidos', () => {
  const timeline = {
    _id: 'timeline_sequence_1',
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    eventType: 'downtrend_weakening',
    expectedDirection: 'up',
    outcomeLabel: 'confirmed_up_reversal',
    movementClass: 'medium',
    confirmed: true,
    failed: false,
    inconclusive: false,
    movePct: 3.1,
    maxFavorableMovePct: 3.6,
    maxAdverseMovePct: 0.4,
    leadLag: [
      { indicator: 'rsi', status: 'anticipated', firstOffsetMinutes: -15 },
      { indicator: 'macd', status: 'confirmed', firstOffsetMinutes: 0 },
      { indicator: 'volume', status: 'lagged', firstOffsetMinutes: 15 }
    ],
    windows: [
      {
        available: true,
        offsetMinutes: -15,
        price: 100,
        candleMove: 'bearish_small',
        candleDirection: 'bearish',
        rsi: 34,
        macdHistogram: -0.16,
        adx: 29,
        atrPct: 0.9,
        emaState: 'bearish',
        volumeRatio: 1.1,
        structureBias: 'bearish',
        trend: 'bearish',
        volatility: 'normal'
      },
      {
        available: true,
        offsetMinutes: 0,
        price: 100.8,
        candleMove: 'bullish_rejection',
        candleDirection: 'bullish',
        bodyPct: 0.42,
        rangePct: 1.1,
        lowerWickPct: 0.7,
        upperWickPct: 0.08,
        rsi: 42,
        macdHistogram: -0.05,
        adx: 24,
        atrPct: 1.0,
        emaState: 'bearish',
        volumeRatio: 1.4,
        structureBias: 'bearish',
        trend: 'bearish',
        volatility: 'normal',
        candlePattern: 'bullish_rejection'
      },
      {
        available: true,
        offsetMinutes: 15,
        price: 102.6,
        candleMove: 'bullish_normal',
        candleDirection: 'bullish',
        bodyPct: 0.55,
        rangePct: 0.8,
        rsi: 51,
        macdHistogram: 0.04,
        adx: 22,
        atrPct: 0.95,
        emaState: 'mixed',
        volumeRatio: 1.6,
        structureBias: 'neutral',
        trend: 'range',
        volatility: 'normal'
      }
    ]
  };

  const record = buildMarketStatePatternRecord(timeline, {
    evidence: {
      context: [
        { timeframe: '15m', trend: 'bearish', rsi: 42, structure: 'bearish', volatility: 'normal' },
        { timeframe: '1h', trend: 'bearish_context', rsi: 39, structure: 'bearish', volatility: 'normal' }
      ]
    }
  });

  assert.equal(record.sequenceSample.before.rsi, 34);
  assert.equal(record.sequenceSample.anchor.candleMove, 'bullish_rejection');
  assert.equal(record.sequenceSample.after.rsiZone, 'neutral');
  assert.equal(record.sequenceSample.outcome.movePct, 3.1);
  assert.match(record.sequenceSignature, /before=bearish\/bearish\/weak\/negative/);
  assert.match(record.sequenceSignature, /after=bullish_normal\/neutral\/positive/);
  assert.match(record.sequenceSignature, /rsi:anticipated:-15/);
});

test('Andros IA Inteligente separa memoria por classe de ativo', () => {
  const baseTimeline = {
    _id: 'timeline_state_2',
    market: 'crypto',
    primaryTimeframe: '15m',
    eventType: 'pullback_trend_up',
    expectedDirection: 'up',
    movementClass: 'small',
    confirmed: true,
    windows: [
      {
        available: true,
        offsetMinutes: 0,
        candleMove: 'bullish_normal',
        candleDirection: 'bullish',
        rsi: 54,
        macdHistogram: 0.05,
        adx: 21,
        atrPct: 0.7,
        emaState: 'bullish',
        volumeRatio: 1.2,
        structureBias: 'bullish',
        trend: 'bullish',
        volatility: 'normal'
      }
    ]
  };

  const btc = buildMarketStatePatternRecord({ ...baseTimeline, symbol: 'BTC/USDT' }, {});
  const memecoin = buildMarketStatePatternRecord({ ...baseTimeline, symbol: 'PEPE/USDT' }, {});
  const altcoin = buildMarketStatePatternRecord({ ...baseTimeline, symbol: 'ADA/USDT' }, {});

  assert.equal(btc.assetClass, 'crypto_btc');
  assert.equal(memecoin.assetClass, 'crypto_memecoin');
  assert.equal(altcoin.assetClass, 'crypto_altcoin');
  assert.notEqual(btc.stateSignature, memecoin.stateSignature);
  assert.notEqual(memecoin.stateSignature, altcoin.stateSignature);
});

test('Andros IA Inteligente gera agregados por ativo, classe, mercado e evento global', () => {
  const records = buildPatternAggregateRecordsFromTimeline({
    _id: 'timeline_aggregate_1',
    market: 'crypto',
    symbol: 'PEPE/USDT',
    primaryTimeframe: '15m',
    eventType: 'observed_strong_up_move',
    expectedDirection: 'up',
    confirmed: true,
    failed: false,
    inconclusive: false,
    movePct: 3.4,
    maxFavorableMovePct: 4.1,
    maxAdverseMovePct: 0.6,
    windows: [
      {
        available: true,
        offsetMinutes: -15,
        candleMove: 'bullish_normal',
        candleDirection: 'bullish',
        rsi: 57,
        macdHistogram: 0.04,
        adx: 24,
        atrPct: 1.1,
        emaState: 'bullish',
        volumeRatio: 1.3,
        structureBias: 'bullish',
        trend: 'bullish',
        volatility: 'expanding'
      },
      {
        available: true,
        offsetMinutes: 0,
        candleMove: 'bullish_volume_breakout',
        candleDirection: 'bullish',
        bodyPct: 2.8,
        rangePct: 3.6,
        rsi: 68,
        macdHistogram: 0.2,
        adx: 31,
        atrPct: 1.4,
        emaState: 'bullish',
        volumeRatio: 2.2,
        structureBias: 'bullish',
        trend: 'bullish',
        volatility: 'expanding'
      }
    ]
  }, {});

  assert.deepEqual(records.map(record => record.scopeType), ['symbol', 'asset_class', 'market', 'global_event']);
  assert.equal(records.find(record => record.scopeType === 'symbol').symbol, 'PEPE/USDT');
  assert.equal(records.find(record => record.scopeType === 'asset_class').assetClass, 'crypto_memecoin');
  assert.equal(records.find(record => record.scopeType === 'market').symbol, null);
  assert.equal(records.find(record => record.scopeType === 'global_event').timeframe, null);
});

test('Andros IA Inteligente cria vetor sem usar outcome futuro', () => {
  const timeline = {
    _id: 'timeline_vector_1',
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    eventType: 'reversal_attempt_up',
    expectedDirection: 'up',
    confirmed: true,
    movePct: 4.2,
    windows: [
      { available: true, offsetMinutes: -15, price: 100, rsi: 34, macdHistogram: -0.12, adx: 25, atrPct: 0.8, volumeRatio: 0.9, emaState: 'bearish', structureBias: 'bearish', trend: 'bearish', volatility: 'normal', candleDirection: 'bearish' },
      { available: true, offsetMinutes: 0, price: 101, rsi: 42, macdHistogram: -0.02, adx: 22, atrPct: 0.9, volumeRatio: 1.4, bodyPct: 0.5, rangePct: 1.1, lowerWickPct: 0.6, emaState: 'mixed', structureBias: 'bearish', trend: 'bearish', volatility: 'normal', candleDirection: 'bullish' },
      { available: true, offsetMinutes: 60, price: 105, rsi: 62, macdHistogram: 0.3, adx: 30, volumeRatio: 1.8, emaState: 'bullish', structureBias: 'bullish', trend: 'bullish', volatility: 'expanding', candleDirection: 'bullish' }
    ]
  };

  const vector = buildTimelineVector(timeline);
  assert.equal(vector.source, 'before_anchor_only_no_outcome');
  assert.equal(vector.raw.after, undefined);
  assert.equal(vector.raw.before.rsi, 34);
  assert.equal(vector.raw.anchor.rsi, 42);
  assert.ok(vector.values.length > 20);
});

test('Andros IA Inteligente compara timeline atual com historicos parecidos', () => {
  const base = {
    _id: 'base',
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    eventType: 'reversal_attempt_up',
    expectedDirection: 'up',
    windows: [
      { available: true, offsetMinutes: -15, price: 100, rsi: 35, macdHistogram: -0.1, adx: 24, atrPct: 0.8, volumeRatio: 0.95, emaState: 'bearish', structureBias: 'bearish', trend: 'bearish', volatility: 'normal', candleDirection: 'bearish' },
      { available: true, offsetMinutes: 0, price: 101, rsi: 43, macdHistogram: -0.01, adx: 22, atrPct: 0.9, volumeRatio: 1.35, bodyPct: 0.45, rangePct: 1, emaState: 'mixed', structureBias: 'bearish', trend: 'bearish', volatility: 'normal', candleDirection: 'bullish' }
    ]
  };
  const similar = {
    ...base,
    _id: 'similar',
    confirmed: true,
    movePct: 2.1,
    maxFavorableMovePct: 2.8,
    maxAdverseMovePct: 0.4
  };
  const different = {
    ...base,
    _id: 'different',
    failed: true,
    movePct: -1.2,
    maxFavorableMovePct: 0.2,
    maxAdverseMovePct: 1.6,
    windows: [
      { available: true, offsetMinutes: -15, price: 100, rsi: 72, macdHistogram: 0.4, adx: 36, atrPct: 2.2, volumeRatio: 2.4, emaState: 'bullish', structureBias: 'bullish', trend: 'bullish', volatility: 'expanding', candleDirection: 'bullish' },
      { available: true, offsetMinutes: 0, price: 99, rsi: 66, macdHistogram: 0.2, adx: 34, atrPct: 2.1, volumeRatio: 2.1, bodyPct: 1.1, rangePct: 2.4, emaState: 'bullish', structureBias: 'bullish', trend: 'bullish', volatility: 'expanding', candleDirection: 'bearish' }
    ]
  };

  const similarity = compareTimelineSimilarity(base, similar);
  const ranked = rankSimilarTimelines(base, [different, similar], { minScore: 0, limit: 2 });
  const stats = summarizeSimilarityOutcomes(ranked);

  assert.ok(similarity.score > 0.95);
  assert.equal(ranked[0].timeline._id, 'similar');
  assert.equal(stats.total, 2);
  assert.equal(stats.confirmed, 1);
  assert.equal(stats.failed, 1);
});

test('Andros IA Inteligente cria vetor de estado atual com 3m e 30m habilitados', () => {
  const snapshot = makeSimilaritySnapshot();
  const vector = buildCurrentStateVector(snapshot);

  assert.equal(vector.source, 'current_snapshot');
  assert.equal(vector.symbol, 'BTC/USDT');
  assert.equal(vector.timeframe, '15m');
  assert.equal(vector.numeric.rsi, 54);
  assert.equal(vector.categorical.rsiZone, 'neutral');
  assert.equal(vector.categorical.volumeState, 'strong');
  assert.ok(Array.isArray(vector.sequence.mtfTurnOrder));
  assert.ok(ANDROS_INTELLIGENT_TIMEFRAMES.includes('3m'));
  assert.ok(ANDROS_INTELLIGENT_TIMEFRAMES.includes('30m'));
});

test('Andros IA Inteligente cria vetor historico de padrao agregado', () => {
  const historical = buildHistoricalPatternVector(makeSimilarityPattern({ occurrences: 40 }));

  assert.equal(historical.source, 'pattern_aggregate');
  assert.equal(historical.eventType, 'start_up_move');
  assert.equal(historical.numeric.rsi, 55);
  assert.equal(historical.categorical.emaState, 'bullish');
  assert.equal(historical.sequence.leadLag.rsi.status, 'anticipated');
  assert.equal(historical.sampleStage, 'probable_pattern');
});

test('Andros IA Inteligente calcula score em camadas e penaliza amostra pequena', () => {
  const current = buildCurrentStateVector(makeSimilaritySnapshot());
  const mature = buildHistoricalPatternVector(makeSimilarityPattern({ occurrences: 120 }));
  const weak = buildHistoricalPatternVector(makeSimilarityPattern({ occurrences: 1 }));

  const matureScore = compareStateVectors(current, mature);
  const weakScore = compareStateVectors(current, weak);

  assert.ok(matureScore.similarityScore >= 0 && matureScore.similarityScore <= 1);
  assert.ok(matureScore.numericScore >= 0 && matureScore.numericScore <= 1);
  assert.ok(matureScore.categoricalScore >= 0 && matureScore.categoricalScore <= 1);
  assert.ok(matureScore.sequenceScore >= 0 && matureScore.sequenceScore <= 1);
  assert.ok(weakScore.similarityScore < matureScore.similarityScore);
});

test('Andros IA Inteligente detecta ordem multi-timeframe sem depender de decisao operacional', () => {
  const order = detectMultiTimeframeTurnOrder(makeSimilaritySnapshot());
  const byTimeframe = Object.fromEntries(order.map(item => [item.timeframe, item]));

  assert.equal(byTimeframe['1m'].status, 'turned_up');
  assert.equal(byTimeframe['5m'].status, 'up');
  assert.equal(byTimeframe['15m'].status, 'turned_up');
  assert.equal(byTimeframe['30m'].status, 'neutral');
  assert.equal(byTimeframe['1h'].status, 'down');
});

test('Andros IA Inteligente resume similaridade sem expor campos operacionais', () => {
  const current = buildCurrentStateVector(makeSimilaritySnapshot());
  const historical = buildHistoricalPatternVector(makeSimilarityPattern({ occurrences: 35 }));
  const scores = compareStateVectors(current, historical);
  const summary = summarizeSimilarityResult([{ ...scores, vector: historical, pattern: {} }]);
  const serialized = JSON.stringify(summary);

  assert.equal(summary.historicalSample, 35);
  assert.ok(Array.isArray(summary.indicatorsThatUsuallyAnticipate));
  assert.doesNotMatch(serialized, /stopLoss|takeProfit|leverage|order|entry/);
});

test('Andros Movement Timeline separa indicadores antecipados, confirmados e atrasados', () => {
  const anchor = new Date('2026-06-29T12:00:00.000Z');
  const observation = {
    _id: 'obs1',
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    eventType: 'start_down_move',
    timestamp: anchor,
    price: 100
  };
  const outcome = {
    _id: 'outcome1',
    confirmed: true,
    failed: false,
    inconclusive: false,
    outcomeLabel: 'confirmed_down_move',
    movePct: -1.2,
    maxFavorableMovePct: 1.4,
    maxAdverseMovePct: 0.2
  };
  const snapshots = [
    makeTimelineSnapshot(anchor, -30, {
      rsi: 44,
      macdHistogram: 0.08,
      adx: 16,
      price: 100.6,
      emaState: 'mixed',
      structureBias: 'neutral',
      volumeRatio: 0.9
    }),
    makeTimelineSnapshot(anchor, 0, {
      rsi: 42,
      macdHistogram: -0.12,
      adx: 18,
      price: 100,
      emaState: 'mixed',
      structureBias: 'bearish',
      volumeRatio: 1
    }),
    makeTimelineSnapshot(anchor, 30, {
      rsi: 38,
      macdHistogram: -0.25,
      adx: 26,
      price: 98.9,
      emaState: 'bearish',
      structureBias: 'bearish',
      volumeRatio: 1.5
    })
  ];

  const timeline = buildAndrosMovementTimeline({ observation, outcome, snapshots });
  const byIndicator = Object.fromEntries(timeline.leadLag.map(item => [item.indicator, item]));

  assert.equal(timeline.expectedDirection, 'down');
  assert.equal(byIndicator.rsi.status, 'anticipated');
  assert.equal(byIndicator.macd.status, 'confirmed');
  assert.equal(byIndicator.ema.status, 'lagged');
  assert.equal(byIndicator.volume.status, 'lagged');
  assert.match(timeline.candleIndicatorRead.firstDirectionalCandle.candleMove, /bearish/);
  assert.match(timeline.candleIndicatorRead.learning, /Antes do candle\/movimento/);
  assert.match(timeline.summary, /Anteciparam: rsi/);
});

function makeTimelineSnapshot(anchor, offsetMinutes, data) {
  const timestamp = new Date(anchor.getTime() + offsetMinutes * 60_000);
  const ema9 = data.emaState === 'bearish' ? data.price - 0.8 : data.emaState === 'bullish' ? data.price + 0.8 : data.price + 0.6;
  const ema21 = data.emaState === 'bearish' ? data.price + 0.2 : data.emaState === 'bullish' ? data.price - 0.2 : data.price + 0.2;
  return {
    _id: `snap_${offsetMinutes}`,
    timestamp,
    primaryTimeframe: '15m',
    timeframes: {
      '15m': {
        price: data.price,
        ohlcv: makeTimelineCandle(data),
        rsi: data.rsi,
        macd: { histogram: data.macdHistogram },
        adx: { value: data.adx },
        atr: 0.4,
        emas: { ema9, ema21 },
        volumeRatio: data.volumeRatio,
        trend: data.structureBias === 'bearish' ? 'bearish' : 'range',
        structure: { bias: data.structureBias },
        volatility: 'normal',
        candlePattern: { type: null },
        pattern: null
      }
    }
  };
}

function makeSimilaritySnapshot() {
  return {
    market: 'crypto',
    symbol: 'BTC/USDT',
    timestamp: new Date('2026-07-04T12:00:00.000Z'),
    primaryTimeframe: '15m',
    previousSnapshot: {
      timeframes: {
        '1m': makeSimilarityTimeframe({ price: 100, rsi: 47, macdHistogram: -0.02, trend: 'range', structureBias: 'neutral' }),
        '15m': makeSimilarityTimeframe({ price: 100, rsi: 49, macdHistogram: -0.01, trend: 'range', structureBias: 'neutral' })
      }
    },
    timeframes: {
      '1m': makeSimilarityTimeframe({ price: 101, rsi: 53, macdHistogram: 0.03, trend: 'bullish', structureBias: 'bullish', volumeRatio: 1.4 }),
      '5m': makeSimilarityTimeframe({ price: 101.2, rsi: 55, macdHistogram: 0.05, trend: 'bullish', structureBias: 'bullish', volumeRatio: 1.45 }),
      '15m': makeSimilarityTimeframe({ price: 101.4, rsi: 54, macdHistogram: 0.04, trend: 'bullish', structureBias: 'bullish', volumeRatio: 1.35 }),
      '30m': makeSimilarityTimeframe({ price: 101.1, rsi: 50, macdHistogram: 0, trend: 'range', structureBias: 'neutral', volumeRatio: 0.95 }),
      '1h': makeSimilarityTimeframe({ price: 100.8, rsi: 44, macdHistogram: -0.05, trend: 'bearish', structureBias: 'bearish', volumeRatio: 0.9 })
    }
  };
}

function makeSimilarityTimeframe({ price, rsi, macdHistogram, trend, structureBias, volumeRatio = 1.1 }) {
  return {
    price,
    ohlcv: {
      open: price - 0.4,
      high: price + 0.6,
      low: price - 0.5,
      close: price,
      volume: 1400
    },
    rsi,
    macd: { histogram: macdHistogram },
    adx: { value: 24 },
    atr: 0.8,
    emas: { ema21: price - 0.2, ema50: price - 0.4 },
    volumeRatio,
    trend,
    structure: { bias: structureBias },
    volatility: 'normal',
    candlePattern: { type: 'bullish_continuation' }
  };
}

function makeSimilarityPattern({ occurrences = 40 } = {}) {
  return {
    _id: 'pattern_similarity_1',
    scopeType: 'symbol',
    market: 'crypto',
    symbol: 'BTC/USDT',
    assetClass: 'crypto_btc',
    timeframe: '15m',
    eventType: 'start_up_move',
    expectedDirection: 'up',
    regime: 'normal',
    occurrences,
    confirmedOutcomes: Math.round(occurrences * 0.65),
    failedOutcomes: Math.round(occurrences * 0.25),
    inconclusiveOutcomes: Math.max(0, occurrences - Math.round(occurrences * 0.65) - Math.round(occurrences * 0.25)),
    confirmationRate: 0.65,
    failureRate: 0.25,
    avgMovePct: 1.4,
    avgMFEPct: 2.2,
    avgMAEPct: 0.7,
    sampleStage: occurrences >= 100 ? 'strong_pattern' : occurrences >= 30 ? 'probable_pattern' : 'initial_observation',
    indicatorStats: {
      before: {
        rsi: { avg: 49 },
        macdHistogram: { avg: -0.01 }
      },
      anchor: {
        rsi: { avg: 55 },
        macdHistogram: { avg: 0.04 },
        adx: { avg: 24 },
        atrPct: { avg: 0.8 },
        volumeRatio: { avg: 1.35 },
        bodyPct: { avg: 0.4 },
        rangePct: { avg: 1.1 },
        upperWickPct: { avg: 0.2 },
        lowerWickPct: { avg: 0.1 }
      }
    },
    state: {
      anchor: {
        rsiZone: 'bullish',
        macdState: 'bullish',
        emaState: 'bullish',
        trend: 'bullish',
        structureBias: 'bullish',
        volatility: 'normal',
        candleMove: 'bullish_continuation',
        candleDirection: 'bullish',
        volumeState: 'strong'
      }
    },
    sequenceStats: {
      leadLag: {
        rsi: { status: 'anticipated' },
        macd: { status: 'confirmed' },
        ema: { status: 'confirmed' },
        volume: { status: 'confirmed' }
      }
    }
  };
}

function makeTimelineCandle(data) {
  if (data.emaState === 'bearish') {
    return { open: data.price + 0.7, high: data.price + 0.9, low: data.price - 0.2, close: data.price, volume: 1500 };
  }
  if (data.emaState === 'bullish') {
    return { open: data.price - 0.7, high: data.price + 0.2, low: data.price - 0.9, close: data.price, volume: 1500 };
  }
  return { open: data.price + 0.1, high: data.price + 0.3, low: data.price - 0.3, close: data.price, volume: 1000 };
}
