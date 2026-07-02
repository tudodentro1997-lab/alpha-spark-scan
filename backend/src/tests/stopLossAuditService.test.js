import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStopLossAudit } from '../services/stopLossAuditService.js';

function candle(i, { open, high, low, close, volume = 1000 }) {
  const openTime = 1_800_000_000_000 + i * 60_000;
  return { openTime, time: openTime, open, high, low, close, volume };
}

test('stop audit detects liquidity sweep when stop candle sweeps level and quickly returns to entry', () => {
  const candles = [
    candle(0, { open: 100.1, high: 100.4, low: 99.8, close: 100.2, volume: 900 }),
    candle(1, { open: 100.2, high: 100.5, low: 99.9, close: 100.1, volume: 880 }),
    candle(2, { open: 100.1, high: 100.35, low: 99.85, close: 100.05, volume: 860 }),
    candle(3, { open: 100.05, high: 100.3, low: 99.9, close: 100.0, volume: 850 }),
    candle(4, { open: 100.0, high: 100.25, low: 99.92, close: 100.1, volume: 830 }),
    candle(5, { open: 100.1, high: 100.2, low: 99.95, close: 100.05, volume: 810 }),
    candle(6, { open: 100.05, high: 100.15, low: 97.7, close: 99.7, volume: 2600 }),
    candle(7, { open: 99.7, high: 100.4, low: 99.5, close: 100.2, volume: 1500 }),
    candle(8, { open: 100.2, high: 101.3, low: 100.0, close: 101.0, volume: 1300 })
  ];

  const audit = buildStopLossAudit({
    signal: {
      id: 'signal_liquidity',
      symbol: 'BTC/USDT',
      marketType: 'futures',
      direction: 'LONG',
      entry: 100,
      stopLoss: 98,
      takeProfit1: 103,
      score100: 82,
      setupType: 'PULLBACK_LONG'
    },
    candles,
    fineCandles: candles,
    source: 'test'
  });

  assert.equal(audit.liquidityAudit.detected, true);
  assert.ok(audit.liquidityAudit.confidence >= 0.55);
  assert.equal(audit.postStopWindows['15m'].returnedToEntry, true);
  assert.ok(audit.classifications.includes('Liquidez'));
});

test('stop audit keeps normal trend loss separate from liquidity sweep', () => {
  const candles = [
    candle(0, { open: 100, high: 100.2, low: 99.4, close: 99.6, volume: 1000 }),
    candle(1, { open: 99.6, high: 99.8, low: 99.0, close: 99.1, volume: 1050 }),
    candle(2, { open: 99.1, high: 99.3, low: 98.5, close: 98.6, volume: 1100 }),
    candle(3, { open: 98.6, high: 98.7, low: 97.8, close: 97.9, volume: 1150 }),
    candle(4, { open: 97.9, high: 98.0, low: 97.2, close: 97.4, volume: 1180 }),
    candle(5, { open: 97.4, high: 97.6, low: 96.8, close: 97.0, volume: 1200 })
  ];

  const audit = buildStopLossAudit({
    signal: {
      id: 'signal_normal_loss',
      symbol: 'BTC/USDT',
      marketType: 'futures',
      direction: 'LONG',
      entry: 100,
      stopLoss: 98,
      takeProfit1: 104,
      score100: 77,
      setupType: 'LONG_CONTINUATION'
    },
    candles,
    fineCandles: candles,
    source: 'test'
  });

  assert.equal(audit.liquidityAudit.detected, false);
  assert.equal(audit.fakeBreakoutAudit.detected, false);
  assert.equal(audit.postStopWindows['30m'].returnedToEntry, false);
  assert.ok(audit.classifications.includes('Perda Normal') || audit.classifications.includes('Conflito Multi-Timeframe'));
});
