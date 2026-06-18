import test from 'node:test';
import assert from 'node:assert/strict';
import { selectWatcherQueue } from '../services/scanner/radarQueuePolicy.js';

const policy = {
  isPriority: entry => entry.priority === true,
  isWaitPullback: entry => entry.waitPullback === true,
  priorityScore: entry => entry.priorityScore || 0,
  qualityScore: entry => entry.qualityScore || 0
};

test('watcher queue reserves capacity for an old wait-pullback recheck', () => {
  const candidates = [
    ...Array.from({ length: 6 }, (_, index) => ({
      _id: `priority-${index}`,
      priority: true,
      priorityScore: 100 - index
    })),
    {
      _id: 'wait-old',
      waitPullback: true,
      qualityScore: 70,
      lastCheckedAt: '2026-06-18T08:00:00.000Z'
    },
    {
      _id: 'wait-new',
      waitPullback: true,
      qualityScore: 90,
      lastCheckedAt: '2026-06-18T09:00:00.000Z'
    }
  ];

  const selected = selectWatcherQueue(candidates, 5, policy);

  assert.strictEqual(selected.length, 5);
  assert.ok(selected.some(entry => entry._id === 'wait-old'));
  assert.ok(!selected.some(entry => entry._id === 'wait-new'));
});

test('watcher queue does not displace the only priority entry when capacity is tiny', () => {
  const selected = selectWatcherQueue([
    { _id: 'priority', priority: true, priorityScore: 100 },
    { _id: 'wait', waitPullback: true, lastCheckedAt: '2026-06-18T08:00:00.000Z' }
  ], 1, policy);

  assert.deepStrictEqual(selected.map(entry => entry._id), ['priority']);
});
