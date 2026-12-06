import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DECISION_LANGUAGE_BLOCKLIST,
  buildValidationMapVolumeData,
  generateValidationMap,
  VALIDATION_MAP_STATUS
} from '../services/analysis/validationMap.js';
import { buildAntiRepaintLedger } from '../services/analysis/antiRepaintLedger.js';

function makeCandles(length = 120, range = 2, start = 100) {
  return Array.from({ length }, (_, index) => {
    const close = start + Math.sin(index / 6) * 0.3;
    return {
      time: 1_700_000_000_000 + index * 3_600_000,
      open: close - 0.1,
      high: close + range / 2,
      low: close - range / 2,
      close,
      volume: 1000 + index,
      atr: range
    };
  });
}

function baseMarketData(overrides = {}) {
  return {
    support: {
      level: 98,
      bottom: 97.8,
      top: 98.2,
      strength: 0.8,
      touches: 4
    },
    resistance: {
      level: 102,
      bottom: 101.8,
      top: 102.2,
      strength: 0.82,
      touches: 4
    },
    atr: 2,
    rsi: 55,
    macd: { histogram: 0.25 },
    emas: { ema9: 100.8, ema21: 100.4, ema50: 99, ema200: 96 },
    volumeState: { current: 1500, average: 1000 },
    trend: { d1: 'bullish', h4: 'bullish', h1: 'bullish' },
    swingStructure: {
      trend: 'bullish',
      hasHHHL: true,
      hasLHLL: true,
      lastLow: { price: 100.2 },
      lastHigh: { price: 99.8 },
      resistancesAbove: [{ level: 106 }, { level: 110 }],
      supportsBelow: [{ level: 94 }, { level: 90 }],
      swings: {
        combined: [
          { type: 'low', price: 96, index: 1 },
          { type: 'high', price: 101, index: 2 },
          { type: 'low', price: 98, index: 3 },
          { type: 'high', price: 103, index: 4 }
        ]
      }
    },
    volumeProfile: { poc: 101, valueAreaHigh: 106, valueAreaLow: 94 },
    bollinger: { upper: 104, middle: 100, lower: 96 },
    volatilityState: { p10: 0.5, p25: 1, p75: 3, p90: 5 },
    ...overrides
  };
}

function baseParams(overrides = {}) {
  const params = {
    symbol: 'BTC/USDT',
    timeframe: '1h',
    candles: makeCandles(),
    currentPrice: 100,
    marketData: baseMarketData(),
    tradeSignal: null,
    ...overrides
  };
  if (!Object.hasOwn(params.marketData, 'antiRepaintLedger') && !Object.hasOwn(params.marketData, 'antiRepaintVerdict')) {
    params.marketData = { ...params.marketData, antiRepaintLedger: ledgerFor(params.candles) };
  }
  return params;
}

function ledgerFor(candles, asOfTime = candles.at(-1).time + 3_600_000) {
  return buildAntiRepaintLedger({ executionTF: '1h', asOfTime,
    timeframes: { '1h': { raw: candles, closed: candles } } });
}

test('actual v2 ledger permits a conditional map, never execution', () => {
  const params = baseParams();
  assert.equal(params.marketData.antiRepaintLedger.verdict.lookaheadProtected, true);
  const result = generateValidationMap(params);
  assert.equal(result.analysisStatus, 'SETUP_FORMING');
  assert.equal(result.validationMap.currentDecision.action, 'WAIT');
});

test('modern ledger flags must be strict and internally consistent', () => {
  for (const verdict of [{ lookaheadProtected: false, repaintRisk: 'low' },
    { lookaheadProtected: 'true', repaintRisk: 'low' },
    { lookaheadProtected: true, repaintRisk: 'elevated' },
    { lookaheadProtected: true, repaintRisk: 'low', verdict: 'DIRTY' }]) {
    const params = baseParams();
    params.marketData.antiRepaintLedger.verdict = verdict;
    assert.equal(generateValidationMap(params).analysisStatus, 'NO_TRADE');
  }
});

test('missing, null and malformed anti-repaint evidence fail closed', () => {
  for (const value of [undefined, null, 'CLEAN', {}, { lookaheadProtected: true },
    { lookaheadProtected: 'true', repaintRisk: 'low' }, { lookaheadProtected: true, repaintRisk: 'elevated' }]) {
    const result = generateValidationMap(baseParams({ marketData: baseMarketData({ antiRepaintVerdict: value }) }));
    assert.equal(result.validationMap, null);
    assert.equal(result.analysisStatus, 'NO_TRADE');
    assert.match(result.audit.reason, /antiRepaintVerdict/);
  }
});

test('an unsafe or absent full ledger cannot be bypassed by legacy CLEAN', () => {
  for (const antiRepaintLedger of [null, { verdict: { lookaheadProtected: false, repaintRisk: 'elevated' } }]) {
    const result = generateValidationMap(baseParams({ marketData: baseMarketData({
      antiRepaintLedger, antiRepaintVerdict: { verdict: 'CLEAN' }
    }) }));
    assert.equal(result.analysisStatus, 'NO_TRADE');
  }
});

test('real producer rejects future, duplicate, out-of-order and invalid OHLC candles', () => {
  const original = makeCandles();
  const duplicate = original.map(c => ({ ...c }));
  duplicate[50].time = duplicate[49].time;
  const reversed = original.map(c => ({ ...c }));
  [reversed[50], reversed[51]] = [reversed[51], reversed[50]];
  const invalid = original.map(c => ({ ...c }));
  invalid[50].high = invalid[50].low - 1;
  for (const candles of [duplicate, reversed, invalid]) {
    assert.equal(generateValidationMap(baseParams({ candles })).analysisStatus, 'NO_TRADE');
  }
  const future = ledgerFor(original, original.at(-1).time);
  assert.equal(future.verdict.lookaheadProtected, false);
  assert.equal(generateValidationMap(baseParams({ marketData: baseMarketData({ antiRepaintLedger: future }) })).analysisStatus, 'NO_TRADE');
});

test('legacy CLEAN cannot replace the full ledger, even with modern-looking fields', () => {
  assert.equal(generateValidationMap(baseParams({ marketData: baseMarketData({
    antiRepaintVerdict: { verdict: 'CLEAN' }
  }) })).analysisStatus, 'NO_TRADE');
  assert.equal(generateValidationMap(baseParams({ marketData: baseMarketData({
    antiRepaintVerdict: { verdict: 'CLEAN', lookaheadProtected: false, repaintRisk: 'low' }
  }) })).analysisStatus, 'NO_TRADE');
});

test('an open candle is discarded upstream and cannot be reintroduced into the map', () => {
  const params = baseParams();
  const open = { ...params.candles.at(-1), time: params.candles.at(-1).time + 3_600_000, isClosed: false };
  const raw = [...params.candles, open];
  const antiRepaintLedger = buildAntiRepaintLedger({ executionTF: '1h', asOfTime: open.time,
    timeframes: { '1h': { raw, closed: params.candles } } });
  const marketData = { ...params.marketData, antiRepaintLedger };
  assert.equal(antiRepaintLedger.timeframes['1h'].discardedCandles, 1);
  assert.equal(generateValidationMap({ ...params, marketData }).analysisStatus, 'SETUP_FORMING');
  assert.equal(generateValidationMap({ ...params, marketData, candles: raw }).analysisStatus, 'NO_TRADE');
});

test('a clean ledger cannot be reused with future candles or a different timeframe', () => {
  const params = baseParams();
  const future = params.candles.map(c => ({ ...c }));
  future.at(-1).time += 3_600_000;
  assert.equal(generateValidationMap({ ...params, candles: future }).analysisStatus, 'NO_TRADE');
  assert.equal(generateValidationMap({ ...params, timeframe: '15m' }).analysisStatus, 'NO_TRADE');
});

test('closed volume adapter preserves zero and computes the actual last-20 average', () => {
  const candles = makeCandles(25).map(c => ({ ...c, volume: 10 }));
  candles[0].volume = 100000;
  candles.at(-1).volume = 0;
  const volume = buildValidationMapVolumeData(candles);
  assert.equal(volume.currentVolume, 0);
  assert.equal(volume.avgVolume, 9.5);
  assert.equal(volume.sampleSize, 20);
  assert.equal(volume.source, 'closed-candles-volume20');
});

test('missing, invalid and insufficient volume samples never become synthetic confirmation', () => {
  for (const volume of [null, undefined, '', false, [], NaN, Infinity, -1]) {
    const candles = makeCandles(20);
    candles.at(-1).volume = volume;
    const result = buildValidationMapVolumeData(candles);
    assert.equal(result.currentVolume, null);
    assert.equal(result.avgVolume, null);
  }
  assert.equal(buildValidationMapVolumeData(makeCandles(19)).avgVolume, null);
  const invalidHistory = makeCandles(20);
  invalidHistory[2].volume = null;
  assert.equal(buildValidationMapVolumeData(invalidHistory).avgVolume, null);
});

test('absent volume is UNKNOWN with an explicit warning rather than fake DEAD or STRONG', () => {
  const result = generateValidationMap(baseParams({ marketData: baseMarketData({
    volumeState: null, volumeData: { currentVolume: null, avgVolume: null }
  }) }));
  assert.equal(result.analysisStatus, 'SETUP_FORMING');
  assert.equal(result.validationMap.marketContext.volumeState, 'UNKNOWN');
  assert.ok(result.validationMap.longScenario.warnings.includes('VOLUME_DATA_MISSING'));
  assert.match(result.validationMap.marketContext.notes.join(' '), /indisponivel/);
});

test('real zero volume vetoes both scenarios', () => {
  const result = generateValidationMap(baseParams({ marketData: baseMarketData({
    volumeState: null, volumeData: { currentVolume: 0, avgVolume: 1000 }
  }) }));
  assert.equal(result.analysisStatus, 'NO_TRADE');
  assert.equal(result.validationMap, null);
});

test('official MTF is used by the conflict gate, not only by scenario labels', () => {
  const result = generateValidationMap(baseParams({ marketData: baseMarketData({
    trend: { d1: 'bullish', h4: 'bullish', h1: 'bullish' }, rsi: 60, macd: { histogram: -1 },
    multiTimeframeComposite: { timeframes: [
      { timeframe: '1d', direction: 'LONG' }, { timeframe: '4h', direction: 'SHORT' },
      { timeframe: '1h', direction: 'NEUTRAL' }
    ] }
  }) }));
  assert.equal(result.analysisStatus, 'NO_TRADE');
  assert.match(result.audit.reason, /conflito/);
});

test('repeated and interleaved calls leave market data and candles untouched', () => {
  const first = baseParams();
  const second = baseParams({ marketData: baseMarketData({ antiRepaintLedger: null }) });
  const snapshot = JSON.stringify(first);
  const one = generateValidationMap(first);
  generateValidationMap(second);
  const two = generateValidationMap(first);
  assert.equal(JSON.stringify(first), snapshot);
  assert.deepEqual(two, one);
});

test('invalid price and ATR cannot produce conditional geometry', () => {
  for (const value of [null, undefined, false, '', NaN, Infinity, -1, 0]) {
    assert.equal(generateValidationMap(baseParams({ currentPrice: value })).analysisStatus, 'NO_TRADE');
    assert.equal(generateValidationMap(baseParams({ marketData: baseMarketData({ atr: value }) })).analysisStatus, 'NO_TRADE');
  }
});

test('conditional LONG and SHORT geometry remains directional without entry authorization', () => {
  const result = generateValidationMap(baseParams());
  assert.equal(result.validationMap.currentDecision.action, 'WAIT');
  for (const scenario of [result.validationMap.longScenario, result.validationMap.shortScenario]) {
    if (!scenario.enabled) continue;
    const { min, max } = scenario.suggestedEntryZone || scenario.retestZone;
    if (scenario.direction === 'LONG') {
      assert.ok(scenario.stopLoss < min);
      assert.ok(scenario.targets.tp1 > max);
    } else {
      assert.ok(scenario.stopLoss > max);
      assert.ok(scenario.targets.tp1 < min);
    }
  }
});

test('malformed verdict payload is never reflected into public errors', () => {
  const marker = 'PRIVATE_TEST_MARKER_NOT_A_CREDENTIAL';
  const result = generateValidationMap(baseParams({ marketData: baseMarketData({
    antiRepaintVerdict: { verdict: marker, token: marker, stack: marker }
  }) }));
  assert.equal(result.analysisStatus, 'NO_TRADE');
  assert.equal(JSON.stringify(result).includes(marker), false);
});

test('generateValidationMap returns NO_TRADE when candles are insufficient', () => {
  const result = generateValidationMap(baseParams({ candles: makeCandles(20) }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.NO_TRADE);
  assert.equal(result.validationMap, null);
  assert.match(result.audit.reason, /candles insuficientes/);
});

test('generateValidationMap returns NO_TRADE when support/resistance structure is weak', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({
      support: { level: 98, strength: 0.1, touches: 1 },
      resistance: { level: 102, strength: 0.1, touches: 1 },
      swingStructure: { trend: 'sideways', swings: { combined: [] } }
    })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.NO_TRADE);
  assert.match(result.audit.reason, /structureQuality abaixo/);
});

test('generateValidationMap returns NO_TRADE for anomalous ATR percentile', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({ atrPercentile: 99 })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.NO_TRADE);
  assert.match(result.audit.reason, /ATR anomalo/);
});

test('generateValidationMap returns NO_TRADE for conflicting indicators', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({
      trend: { d1: 'bullish', h4: 'bearish', h1: 'sideways' },
      rsi: 60,
      macd: { histogram: -0.3 }
    })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.NO_TRADE);
  assert.match(result.audit.reason, /conflito/);
});

test('generateValidationMap keeps good LONG and rejects SHORT with binary veto', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({
      rsi: 18,
      trend: { d1: 'sideways', h4: 'bullish', h1: 'bullish' },
      swingStructure: {
        ...baseMarketData().swingStructure,
        choch: true
      }
    })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.SETUP_FORMING);
  assert.equal(result.validationMap.longScenario.enabled, true);
  assert.equal(result.validationMap.shortScenario.enabled, false);
  assert.match(result.validationMap.shortScenario.rejectedBecause.join(' '), /sobrevenda extrema/);
});

test('generateValidationMap allows simultaneous LONG and SHORT candidates', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({
      trend: { d1: 'sideways', h4: 'bullish', h1: 'bearish' },
      rsi: 50,
      macd: { histogram: 0 },
      emas: { ema9: 100, ema21: 100, ema50: 100, ema200: 100 },
      swingStructure: {
        ...baseMarketData().swingStructure,
        trend: 'sideways'
      }
    })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.SETUP_FORMING);
  assert.equal(result.validationMap.longScenario.enabled, true);
  assert.equal(result.validationMap.shortScenario.enabled, true);
  assert.match(result.validationMap.currentDecision.mainReason, /ambos os cenarios/);
});

test('generateValidationMap returns NO_TRADE when both scenarios have RR below 1R', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({
      trend: { d1: 'sideways', h4: 'sideways', h1: 'sideways' },
      rsi: 50,
      macd: { histogram: 0 },
      swingStructure: {
        ...baseMarketData().swingStructure,
        trend: 'sideways',
        lastLow: { price: 90 },
        lastHigh: { price: 110 },
        resistancesAbove: [{ level: 103 }],
        supportsBelow: [{ level: 97 }]
      }
    })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.NO_TRADE);
  assert.match(result.audit.longRejectedBecause.join(' '), /R:R insuficiente/);
  assert.match(result.audit.shortRejectedBecause.join(' '), /R:R insuficiente/);
});

test('generateValidationMap returns NO_TRADE when anti-repaint verdict is not clean', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({
      antiRepaintVerdict: { verdict: 'DIRTY_CURRENT_CANDLE' }
    })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.NO_TRADE);
  assert.match(result.audit.reason, /antiRepaintVerdict/);
});

test('generateValidationMap throws when signalStage is already executable or entry', () => {
  assert.throws(
    () => generateValidationMap(baseParams({ signalStage: 'EXECUTABLE' })),
    /signalStage ja e EXECUTABLE/
  );
  assert.throws(
    () => generateValidationMap(baseParams({ signalStage: 'ENTRY' })),
    /nao deve ser chamado/
  );
});

test('generateValidationMap does not require Volume Profile and keeps language safe', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({ volumeProfile: null })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.SETUP_FORMING);
  assert.equal(result.validationMap.audit.indicatorsUsed.includes('volumeProfile'), false);
  assert.equal(result.validationMap.longScenario.score.usedOptionalIndicators.includes('VolumeProfile'), false);
  const serialized = JSON.stringify(result).toLowerCase();
  DECISION_LANGUAGE_BLOCKLIST.forEach((term) => {
    assert.equal(serialized.includes(term), false, `blocked term should not appear: ${term}`);
  });
});

test('generateValidationMap accepts official raw volumeData without volumeState', () => {
  const marketData = baseMarketData({
    volumeState: undefined,
    volumeData: { currentVolume: 1600, avgVolume: 1000 }
  });
  const result = generateValidationMap(baseParams({ marketData }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.SETUP_FORMING);
  assert.equal(result.validationMap.marketContext.volumeState, 'STRONG');
  assert.match(result.validationMap.audit.calculationNotes.join(' '), /volumeData/);
});

test('generateValidationMap uses official market structure trend and phase', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({
      trend: { d1: 'sideways', h4: 'sideways', h1: 'sideways' },
      structure: { trend: 'BEARISH', phase: 'CONTINUATION', regime: 'TRENDING' }
    })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.SETUP_FORMING);
  assert.equal(result.validationMap.longScenario.enabled, false);
  assert.match(result.validationMap.longScenario.rejectedBecause.join(' '), /baixa forte/);
  assert.match(result.validationMap.audit.calculationNotes.join(' '), /analyzeMarketStructure/);
});

test('generateValidationMap reads trend from official multiTimeframeComposite when available', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({
      trend: undefined,
      multiTimeframeComposite: {
        timeframes: [
          { timeframe: '1d', direction: 'LONG' },
          { timeframe: '4h', direction: 'LONG' },
          { timeframe: '1h', direction: 'LONG' }
        ]
      }
    })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.SETUP_FORMING);
  assert.equal(result.validationMap.marketContext.trend1D, 'LONG');
  assert.match(result.validationMap.audit.calculationNotes.join(' '), /buildMultiTimeframeComposite/);
});

test('generateValidationMap preserves level fields and adds zones from official zoneMap', () => {
  const result = generateValidationMap(baseParams({
    marketData: baseMarketData({
      trend: { d1: 'sideways', h4: 'bullish', h1: 'bearish' },
      rsi: 50,
      macd: { histogram: 0 },
      emas: { ema9: 100, ema21: 100, ema50: 100, ema200: 100 },
      swingStructure: {
        ...baseMarketData().swingStructure,
        trend: 'sideways'
      },
      zoneMap: {
        zones: [
          {
            role: 'resistance',
            midpoint: 102,
            bottom: 101.7,
            top: 102.3,
            score: 82,
            touches: 4,
            invalidationPrice: 100.8
          },
          {
            role: 'support',
            midpoint: 98,
            bottom: 97.7,
            top: 98.3,
            score: 84,
            touches: 5,
            invalidationPrice: 99.2
          }
        ]
      }
    })
  }));

  assert.equal(result.analysisStatus, VALIDATION_MAP_STATUS.SETUP_FORMING);
  assert.equal(result.validationMap.longScenario.resistanceLevel, 102);
  assert.equal(result.validationMap.longScenario.resistanceZone.top, 102.3);
  assert.equal(result.validationMap.shortScenario.supportLevel, 98);
  assert.equal(result.validationMap.shortScenario.supportZone.bottom, 97.7);
  assert.match(result.validationMap.marketContext.notes.join(' '), /zonas oficiais/);
  assert.match(result.validationMap.audit.calculationNotes.join(' '), /zoneEngine\.buildZoneMap/);
});
