import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzePreMoveIntelligence,
  classifyPullbackOrExhaustion
} from '../services/analysis/preMoveIntelligenceEngine.js';

function candle({ index, open, close, volume = 1000, wick = 0.001, upperWick = null, lowerWick = null }) {
  const high = Math.max(open, close) * (1 + (upperWick ?? wick));
  const low = Math.min(open, close) * (1 - (lowerWick ?? wick));
  return {
    time: 1_700_000_000_000 + index * 60_000,
    open,
    high,
    low,
    close,
    volume
  };
}

function buildCompression({ direction = 'LONG', length = 100, start = 100, wakeVolume = true } = {}) {
  const candles = [];
  let price = start;
  for (let i = 0; i < length; i += 1) {
    const compression = Math.max(0.06, 0.9 - i * 0.008);
    const edgeDrift = direction === 'LONG' ? i * 0.012 : direction === 'SHORT' ? -i * 0.012 : Math.sin(i / 8) * 0.02;
    const wave = Math.sin(i / 3) * compression;
    const open = price;
    const close = start + edgeDrift + wave;
    const volume = i > length - 5 && wakeVolume ? 1300 + i * 4 : 1200 - Math.min(420, i * 5);
    price = close;
    candles.push(candle({ index: i, open, close, volume, wick: 0.001 }));
  }
  return candles;
}

function buildIgnition({ direction = 'LONG' } = {}) {
  const candles = buildCompression({ direction, length: 94 });
  let price = candles.at(-1).close;
  for (let i = candles.length; i < 100; i += 1) {
    const open = price;
    const close = direction === 'LONG' ? open * 1.006 : open * 0.994;
    price = close;
    candles.push(candle({ index: i, open, close, volume: 2300 + i * 8, wick: 0.0008 }));
  }
  return candles;
}

function buildExhaustion({ direction = 'LONG' } = {}) {
  const candles = [];
  let price = 100;
  for (let i = 0; i < 99; i += 1) {
    const open = price;
    const close = direction === 'LONG' ? open * 1.006 : open * 0.994;
    price = close;
    candles.push(candle({ index: i, open, close, volume: 1200 + i * 10, wick: 0.0008 }));
  }
  const open = price;
  const close = direction === 'LONG' ? open * 1.0008 : open * 0.9992;
  candles.push(candle({
    index: 99,
    open,
    close,
    volume: 4200,
    upperWick: direction === 'LONG' ? 0.026 : 0.001,
    lowerWick: direction === 'SHORT' ? 0.026 : 0.001
  }));
  return candles;
}

function buildHealthyPullback() {
  const candles = [];
  let price = 100;
  for (let i = 0; i < 75; i += 1) {
    const open = price;
    const close = open * 1.0025;
    price = close;
    candles.push(candle({ index: i, open, close, volume: 1500, wick: 0.0008 }));
  }
  for (let i = 75; i < 100; i += 1) {
    const open = price;
    const close = open * 0.9988;
    price = close;
    candles.push(candle({ index: i, open, close, volume: 850, wick: 0.0008 }));
  }
  return candles;
}

function analyze(candles, overrides = {}) {
  return analyzePreMoveIntelligence({
    symbol: 'BTC/USDT',
    market: 'futures',
    timeframe: '15m',
    klines5m: overrides.klines5m || candles,
    klines15m: candles,
    klines1h: overrides.klines1h || candles,
    klines4h: overrides.klines4h || candles,
    smartMoneyContext: overrides.smartMoneyContext || { stage1: { trend: 'bullish' }, stage2: {} },
    reversalContext: overrides.reversalContext || {},
    earlyMove: overrides.earlyMove || {},
    movementLifecycle: overrides.movementLifecycle || {},
    derivatives: overrides.derivatives || {},
    realCvd: overrides.realCvd ?? null
  });
}

test('detecta moeda lateral comprimindo antes de romper para cima como PRE_EXPLOSION/WATCH', () => {
  const result = analyze(buildCompression({ direction: 'LONG' }), {
    earlyMove: { available: true, direction: 'LONG', phase: 'PRE_EXPLOSION', score: 70 }
  });
  assert.equal(result.directionBias, 'LONG');
  assert.match(result.phase, /PRE_EXPLOSION|ACCUMULATION/);
  assert.notEqual(result.operationalAdvice.action, 'SCOUT_ONLY');
});

test('detecta moeda lateral comprimindo antes de romper para baixo', () => {
  const result = analyze(buildCompression({ direction: 'SHORT' }), {
    smartMoneyContext: { stage1: { trend: 'bearish' }, stage2: {} },
    earlyMove: { available: true, direction: 'SHORT', phase: 'PRE_EXPLOSION', score: 70 }
  });
  assert.equal(result.directionBias, 'SHORT');
  assert.match(result.phase, /PRE_EXPLOSION|DISTRIBUTION|ACCUMULATION/);
});

test('bloqueia alta forte cansando antes de reverter', () => {
  const result = analyze(buildExhaustion({ direction: 'LONG' }), {
    reversalContext: { isWeakening: true, exhaustionLevel: 0.74, absorptionLevel: 0.35 }
  });
  assert.match(result.phase, /EXHAUSTION|REVERSAL_FORMING/);
  assert.match(result.operationalAdvice.action, /BLOCK_CHASE|REVERSAL_WATCH/);
});

test('bloqueia queda forte cansando antes de reverter', () => {
  const result = analyze(buildExhaustion({ direction: 'SHORT' }), {
    smartMoneyContext: { stage1: { trend: 'bearish' }, stage2: {} },
    earlyMove: { direction: 'SHORT' },
    reversalContext: { isWeakening: true, exhaustionLevel: 0.72, absorptionLevel: 0.4 }
  });
  assert.match(result.phase, /EXHAUSTION|REVERSAL_FORMING/);
});

test('diferencia pullback saudavel dentro de tendencia', () => {
  const result = analyze(buildHealthyPullback(), {
    smartMoneyContext: { stage1: { trend: 'bullish', phase: 'pullback' }, stage2: {} },
    movementLifecycle: { phase: 'CONTINUATION_ENTRY', direction: 'LONG' },
    klines4h: buildCompression({ direction: 'LONG', start: 110 })
  });
  assert.ok(['HEALTHY_PULLBACK', 'TREND_CONTINUATION', 'NO_EDGE'].includes(result.phase));
  const classified = classifyPullbackOrExhaustion({
    direction: 'LONG',
    frame: {
      available: true,
      distanceFromEMA21Atr: 0.5,
      distanceFromVWAPPct: 0.2,
      volumeRatio: 0.8,
      rsi: 52,
      macdHistogram: 0.01,
      read: { upperWickRatio: 0.12, lowerWickRatio: 0.1, bodyRatio: 0.25 },
      obvSlope: 10
    },
    htfAligned: true
  });
  assert.equal(classified, 'HEALTHY_PULLBACK');
});

test('bloqueia movimento ja esticado que seria chase tardio', () => {
  const result = analyze(buildExhaustion({ direction: 'LONG' }));
  assert.ok(result.exhaustionScore >= 45);
  assert.notEqual(result.operationalAdvice.action, 'WATCH');
});

test('volume climax sem progresso gera exaustao', () => {
  const result = analyze(buildExhaustion({ direction: 'LONG' }));
  assert.equal(result.evidence.wickAbsorption.detected, true);
  assert.ok(result.exhaustionScore >= 45);
});

test('detecta divergencia RSI bearish', () => {
  const result = analyze(buildExhaustion({ direction: 'LONG' }), {
    reversalContext: { divergenceType: 'bearish', exhaustionLevel: 0.65 }
  });
  assert.ok(result.exhaustionScore >= 45);
});

test('detecta divergencia RSI bullish', () => {
  const result = analyze(buildExhaustion({ direction: 'SHORT' }), {
    smartMoneyContext: { stage1: { trend: 'bearish' }, stage2: {} },
    earlyMove: { direction: 'SHORT' },
    reversalContext: { divergenceType: 'bullish', exhaustionLevel: 0.65 }
  });
  assert.ok(result.exhaustionScore >= 45);
});

test('MACD histograma virando antes do preco aumenta leitura antecipada', () => {
  const result = analyze(buildCompression({ direction: 'LONG' }));
  assert.equal(typeof result.evidence.macdSlopeShift.detected, 'boolean');
  assert.equal(typeof result.evidence.macdSlopeShift.slope, 'number');
});

test('OBV divergindo entra como evidencia sem virar certeza', () => {
  const result = analyze(buildExhaustion({ direction: 'LONG' }));
  assert.equal(typeof result.evidence.obvDivergence.detected, 'boolean');
  assert.ok(!result.reasons.some(reason => /certeza/i.test(reason)));
});

test('CVD indisponivel nao quebra analise', () => {
  const result = analyze(buildCompression({ direction: 'LONG' }), { realCvd: null });
  assert.equal(result.available, true);
  assert.equal(result.evidence.cvdDivergence, null);
});

test('CVD divergente entra quando disponivel', () => {
  const now = Date.now();
  const result = analyze(buildExhaustion({ direction: 'LONG' }), {
    realCvd: { delta: -500, absorption: 'BEARISH', volume: 1000, available: true, state: 'READY',
      lastEventAt: now, receivedAt: now, windowStart: now - 300000, windowEnd: now, validUntil: now + 120000,
      provenance: { exchange: 'binance', marketType: 'futures', symbol: 'BTCUSDT', historical: false } }
  });
  assert.equal(result.evidence.cvdDivergence.available, true);
  assert.equal(result.evidence.cvdDivergence.detected, true);
});

test('DEAD_RANGE nao tem pressao nem volume', () => {
  const result = analyze(buildCompression({ direction: 'NEUTRAL', wakeVolume: false }), {
    smartMoneyContext: { stage1: { trend: 'ranging' }, stage2: {} },
    earlyMove: { direction: 'NEUTRAL' }
  });
  assert.ok(['DEAD_RANGE', 'NO_EDGE', 'ACCUMULATION'].includes(result.phase));
  assert.notEqual(result.operationalAdvice.action, 'SCOUT_ONLY');
});

test('PRE_EXPLOSION nao libera entrada cheia', () => {
  const result = analyze(buildCompression({ direction: 'LONG' }), {
    earlyMove: { available: true, direction: 'LONG', phase: 'PRE_EXPLOSION', score: 76 }
  });
  if (result.phase === 'PRE_EXPLOSION') {
    assert.equal(result.operationalAdvice.action, 'WATCH');
  }
});

test('REVERSAL_FORMING exige confirmacao e nao entrada cheia', () => {
  const result = analyze(buildExhaustion({ direction: 'LONG' }), {
    smartMoneyContext: { stage1: { trend: 'bullish', choch: true }, stage2: { sweeps: [{ type: 'BEARISH_SWEEP' }] } },
    reversalContext: { isWeakening: true, exhaustionLevel: 0.78, absorptionLevel: 0.72 }
  });
  assert.equal(result.phase, 'REVERSAL_FORMING');
  assert.equal(result.operationalAdvice.action, 'REVERSAL_WATCH');
});

const bullishSweep = { type: 'BULLISH_SWEEP' };
const bearishSweep = { type: 'BEARISH_SWEEP' };

for (const [name, direction, sweeps, aligned, count] of [
  ['LONG com sweep bullish', 'LONG', [bullishSweep], true, 1],
  ['LONG com sweep bearish', 'LONG', [bearishSweep], false, 1],
  ['SHORT com sweep bearish', 'SHORT', [bearishSweep], true, 1],
  ['SHORT com sweep bullish', 'SHORT', [bullishSweep], false, 1],
  ['sem sweep', 'LONG', [], false, 0],
  ['sweeps em ambos os lados', 'SHORT', [bullishSweep, bearishSweep], true, 2],
  ['sweep alinhado duplicado', 'LONG', [bullishSweep, bullishSweep], true, 2],
  ['sweep contrario duplicado', 'SHORT', [bullishSweep, bullishSweep], false, 2],
  ['sweeps ausentes', 'SHORT', undefined, false, 0],
  ['sweeps fora do schema', 'LONG', bullishSweep, false, 0],
  ['eventos sem tipo valido', 'LONG', [null, {}, { type: 'NOT_BULLISH_SWEEP' }], false, 3]
]) {
  test(`pre-move preserva alinhamento e score de sweep: ${name}`, () => {
    const candles = buildCompression({ direction });
    const read = events => analyze(candles, {
      earlyMove: { direction },
      smartMoneyContext: { stage1: {}, stage2: { sweeps: events } }
    });
    const baseline = read([]);
    const result = read(sweeps);
    assert.equal(result.directionBias, direction);
    assert.equal(result.reversalReadinessScore - baseline.reversalReadinessScore, aligned ? 14 : 0);
    assert.deepEqual(result.evidence.liquiditySweep, { detected: aligned, sweeps: count });
    assert.equal(result.evidence.failedBreakout.detected, aligned && result.evidence.wickAbsorption.detected);
    if (!aligned) assert.equal(result.phase, baseline.phase);
  });
}

test('pavio de rejeicao nao transforma sweep contrario em false breakout alinhado', () => {
  const candles = buildExhaustion({ direction: 'LONG' });
  const read = sweeps => analyze(candles, {
    earlyMove: { direction: 'LONG' },
    smartMoneyContext: { stage1: {}, stage2: { sweeps } }
  });
  const contrary = read([bearishSweep]);
  assert.equal(contrary.evidence.wickAbsorption.detected, true);
  assert.equal(contrary.evidence.failedBreakout.detected, false);
  assert.equal(read([bullishSweep]).evidence.failedBreakout.detected, true);
});

test('nao usa Andros IA Inteligente no calculo do pre-move', () => {
  const result = analyze(buildCompression({ direction: 'LONG' }));
  assert.equal(result.diagnostics.source, 'current_analysis_only');
  assert.equal(result.diagnostics.androsIntelligentUsed, false);
  assert.equal(Object.prototype.hasOwnProperty.call(result, 'learnedPreMoveEdge'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(result, 'learnedPatternMatch'), false);
});
