import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReplayClockTimeline } from './replayClock.js';

test('processa todos os candles 5m e decide apenas nos fechamentos 15m', () => {
  const timeline = buildReplayClockTimeline({
    startTime: 0,
    endTime: 30 * 60_000,
    decisionTimeframe: '15m',
    executionTimeframe: '5m'
  });

  assert.deepEqual(timeline.map(item => item.timestamp), [5, 10, 15, 20, 25, 30].map(minutes => minutes * 60_000));
  assert.deepEqual(timeline.filter(item => item.isDecisionTick).map(item => item.timestamp), [15, 30].map(minutes => minutes * 60_000));
  assert.equal(new Set(timeline.map(item => item.timestamp)).size, timeline.length);
});
test('rejeita decisao menor ou nao divisivel pelo relogio de execucao', () => {
  assert.throws(() => buildReplayClockTimeline({
    startTime: 0,
    endTime: 60 * 60_000,
    decisionTimeframe: '1m',
    executionTimeframe: '5m'
  }), /multiplo/);
});
