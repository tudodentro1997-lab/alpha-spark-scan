import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMovementCapture } from '../backtest/movementCaptureAnalyzer.js';

function candle(index, close) {
  return {
    openTime: 1_700_000_000_000 + index * 5 * 60_000,
    open: close,
    high: close * 1.002,
    low: close * 0.998,
    close,
    volume: 1000
  };
}

test('movement capture measures missed and late opportunities by price', () => {
  const candles = Array.from({ length: 80 }, (_, i) => candle(i, 100 + i * 0.4));
  const decisions = [
    {
      timestampMs: candles[5].openTime,
      timestamp: new Date(candles[5].openTime).toISOString(),
      symbol: 'AAA/USDT',
      decision: 'LONG',
      score: 70,
      setup: 'BULLISH_CONTINUATION',
      movementLifecycle: { phase: 'IGNITION', scores: { ignitionScore: 80 } }
    }
  ];
  const trades = [
    {
      symbol: 'AAA/USDT',
      side: 'LONG',
      entryTimestamp: candles[20].openTime,
      entryFill: candles[20].close,
      resultR: 0.8,
      netPnl: 1,
      closeReason: 'TP1'
    }
  ];

  const report = analyzeMovementCapture({
    decisions,
    trades,
    markets: { 'AAA/USDT': { byTimeframe: { '5m': candles } } },
    horizonCandles: 48,
    minMovePct: 0.8
  });

  assert.equal(report.summary.opportunities, 1);
  assert.equal(report.summary.executed, 1);
  assert.ok(report.summary.avgMoveLostBeforeEntryPct > 0);
  assert.ok(report.summary.avgCapturedMovePct > 0);
  assert.equal(report.latestEntries.length, 1);
});

test('movement capture marks opportunity as missed when no trade follows', () => {
  const candles = Array.from({ length: 80 }, (_, i) => candle(i, 100 + i * 0.5));
  const decisions = [
    {
      timestampMs: candles[10].openTime,
      timestamp: new Date(candles[10].openTime).toISOString(),
      symbol: 'BBB/USDT',
      decision: 'LONG',
      score: 62,
      setup: 'BULLISH_CONTINUATION'
    }
  ];

  const report = analyzeMovementCapture({
    decisions,
    trades: [],
    markets: { 'BBB/USDT': { byTimeframe: { '5m': candles } } },
    horizonCandles: 48,
    minMovePct: 0.8
  });

  assert.equal(report.summary.opportunities, 1);
  assert.equal(report.summary.executed, 0);
  assert.equal(report.summary.missed, 1);
  assert.equal(report.topMissed.length, 1);
});

test('movement capture extends an active episode across repeated route decisions', () => {
  const candles = Array.from({ length: 100 }, (_, i) => candle(i, 100 + i * 0.4));
  const decisions = [5, 15, 25].map(index => ({
    timestampMs: candles[index].openTime,
    timestamp: new Date(candles[index].openTime).toISOString(),
    symbol: 'CCC/USDT',
    decision: 'LONG',
    score: 70,
    setup: 'BULLISH_CONTINUATION'
  }));

  const report = analyzeMovementCapture({
    decisions,
    trades: [],
    markets: { 'CCC/USDT': { byTimeframe: { '5m': candles } } },
    horizonCandles: 48,
    minMovePct: 0.8,
    episodeGapMs: 60 * 60 * 1000
  });

  assert.equal(report.summary.opportunities, 1);
});

test('movement capture never assigns the same trade to two opportunities', () => {
  const candles = Array.from({ length: 120 }, (_, i) => candle(i, 100 + i * 0.2));
  const decisions = [
    { opportunityId: 'opp-a', timestampMs: candles[5].openTime, symbol: 'DDD/USDT', decision: 'LONG', score: 70 },
    { opportunityId: 'opp-b', timestampMs: candles[8].openTime, symbol: 'DDD/USDT', decision: 'LONG', score: 72 }
  ];
  const trades = [{
    symbol: 'DDD/USDT',
    side: 'LONG',
    entryTimestamp: candles[12].openTime,
    entryFill: candles[12].close,
    resultR: 0.5
  }];

  const report = analyzeMovementCapture({
    decisions,
    trades,
    markets: { 'DDD/USDT': { byTimeframe: { '5m': candles } } },
    horizonCandles: 48
  });

  assert.equal(report.summary.opportunities, 2);
  assert.equal(report.summary.executed, 1);
  assert.equal(report.summary.uniqueExecutedTrades, 1);
});
