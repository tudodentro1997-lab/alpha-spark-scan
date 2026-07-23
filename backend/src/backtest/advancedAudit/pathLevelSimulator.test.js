import assert from 'node:assert/strict';
import test from 'node:test';
import { simulateLayeredEntryPlan, simulateSingleEntryPlan } from './pathLevelSimulator.js';

function candle(time, open, high, low, close) {
  return { time, open, high, low, close, volume: 100 };
}

test('single entry uses conservative stop-first ordering inside same candle', () => {
  const result = simulateSingleEntryPlan({
    side: 'LONG',
    entry: 100,
    stop: 98,
    targets: [102, 104, 106],
    futureCandles: [candle(1, 100, 102.5, 97.5, 101)]
  });
  assert.equal(result.closeReason, 'STOP_LOSS_HIT');
  assert.equal(result.grossResultR, -1);
});

test('single entry records partials and moves stop to break-even', () => {
  const result = simulateSingleEntryPlan({
    side: 'LONG',
    entry: 100,
    stop: 98,
    targets: [102, 104, 106],
    futureCandles: [
      candle(1, 100, 102.5, 99.5, 102),
      candle(2, 102, 102.2, 99.8, 100)
    ]
  });
  assert.equal(result.closeReason, 'PARTIALS_THEN_STOP');
  assert.ok(result.grossResultR > 0);
});

test('layered entry fills 30 30 40 after confirmation and continuation', () => {
  const result = simulateLayeredEntryPlan({
    side: 'LONG',
    entry: 100,
    stop: 98,
    targets: [102, 104, 106],
    futureCandles: [
      candle(1, 100, 100.3, 99.7, 100.1),
      candle(2, 100.1, 100.8, 100, 100.7),
      candle(3, 100.7, 101.3, 100.6, 101.2),
      candle(4, 101.2, 102.2, 101, 102),
      candle(5, 102, 104.2, 101.8, 104),
      candle(6, 104, 106.2, 103.8, 106)
    ]
  });
  assert.equal(result.fills.length, 3);
  assert.equal(result.fillStatus, 'FULL_LAYERED');
  assert.equal(result.closeReason, 'ALL_TARGETS_FILLED');
  assert.ok(result.grossResultR > 1);
});

test('layered entry can stop after only the aggressive layer', () => {
  const result = simulateLayeredEntryPlan({
    side: 'SHORT',
    entry: 100,
    stop: 102,
    targets: [98, 96, 94],
    futureCandles: [
      candle(1, 100, 100.2, 99.7, 99.9),
      candle(2, 99.9, 102.2, 99.8, 102)
    ]
  });
  assert.equal(result.fills.length, 1);
  assert.equal(result.fillStatus, 'PARTIAL_LAYERED');
  assert.equal(result.closeReason, 'STOP_LOSS_HIT');
});

test('invalid geometry fails closed', () => {
  const result = simulateSingleEntryPlan({ side: 'LONG', entry: 100, stop: 102, targets: [104], futureCandles: [] });
  assert.equal(result.status, 'INVALID');
});
