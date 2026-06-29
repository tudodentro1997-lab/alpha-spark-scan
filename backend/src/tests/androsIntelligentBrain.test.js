import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAndrosIntelligentSnapshot,
  classifyLearnedPatternConfidence,
  detectAndrosIntelligentObservations,
  evaluateAndrosIntelligentOutcome
} from '../services/androsIntelligent/androsIntelligentBrain.js';
import { classifyAndrosIntelligentEvents } from '../services/androsIntelligent/androsIntelligentEventClassifier.js';
import {
  buildLearningStatRecordsFromTimeline,
  classifySampleStage
} from '../services/androsIntelligent/androsIntelligentStatsService.js';
import { buildAndrosMovementTimeline } from '../services/androsIntelligent/androsIntelligentTimeline.js';

test('Andros IA Inteligente carrega o servico completo isolado', async () => {
  const mod = await import('../services/androsIntelligent/androsIntelligentService.js');
  assert.equal(typeof mod.androsIntelligentService.getStatus, 'function');
  assert.equal(mod.androsIntelligentService.getStatus().brain, 'andros_ia_inteligente');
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

function makeTimelineCandle(data) {
  if (data.emaState === 'bearish') {
    return { open: data.price + 0.7, high: data.price + 0.9, low: data.price - 0.2, close: data.price, volume: 1500 };
  }
  if (data.emaState === 'bullish') {
    return { open: data.price - 0.7, high: data.price + 0.2, low: data.price - 0.9, close: data.price, volume: 1500 };
  }
  return { open: data.price + 0.1, high: data.price + 0.3, low: data.price - 0.3, close: data.price, volume: 1000 };
}
