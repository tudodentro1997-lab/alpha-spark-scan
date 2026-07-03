import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DECISION_LANGUAGE_BLOCKLIST,
  generateValidationMap,
  VALIDATION_MAP_STATUS
} from '../services/analysis/validationMap.js';

function makeCandles(length = 120, range = 2, start = 100) {
  return Array.from({ length }, (_, index) => {
    const close = start + Math.sin(index / 6) * 0.3;
    return {
      time: 1_700_000_000_000 + index * 60_000,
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
  return {
    symbol: 'BTC/USDT',
    timeframe: '1h',
    candles: makeCandles(),
    currentPrice: 100,
    marketData: baseMarketData(),
    tradeSignal: null,
    ...overrides
  };
}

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
