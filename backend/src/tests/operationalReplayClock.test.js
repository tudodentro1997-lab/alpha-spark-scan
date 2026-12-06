import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildOperationalReplayTimeline,
  describeOperationalReplayClocks
} from '../backtest/operationalReplayClock.js';

test('futures clock separates autoscan, multi watcher, 5m trigger and 5m execution', () => {
  const start = Date.UTC(2026, 0, 1);
  const timeline = buildOperationalReplayTimeline({
    startTime: start,
    endTime: start + 15 * 60_000,
    marketType: 'futures',
    anchorTime: start
  });
  const atThree = timeline.find(event => event.timestamp === start + 3 * 60_000);
  const atFive = timeline.find(event => event.timestamp === start + 5 * 60_000);
  const atFifteen = timeline.find(event => event.timestamp === start + 15 * 60_000);

  assert.deepEqual(atThree.phases, ['WATCHER']);
  assert.deepEqual(atFive.phases, ['EXECUTION', 'TRIGGER']);
  assert.ok(atFifteen.phases.includes('AUTOSCAN'));
  assert.equal(atFifteen.targets.watcher, 'multi');
  assert.equal(atFifteen.targets.trigger, '5m');
  assert.equal(describeOperationalReplayClocks('futures').triggerMs, 5 * 60_000);
});

test('public spot trigger is five minutes and watcher keeps production 3m30 interval', () => {
  const clocks = describeOperationalReplayClocks('spot');
  assert.equal(clocks.triggerMs, 5 * 60_000);
  assert.equal(clocks.watcherMs, 3.5 * 60_000);
  assert.equal(clocks.watcherTargetTimeframe, 'multi');
  assert.equal(clocks.triggerTargetTimeframe, '5m');
});
