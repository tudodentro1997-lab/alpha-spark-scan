import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasActionableRadarThesis,
  isStaleUnqualifiedRadarEntry,
  selectWatcherQueue
} from '../services/scanner/radarQueuePolicy.js';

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

test('Radar identifies a confirmation thesis without requiring an executable plan', () => {
  assert.equal(hasActionableRadarThesis({
    signal: 'LONG',
    keyLevel: 101,
    invalidation: 98
  }), true);
  assert.equal(hasActionableRadarThesis({
    signal: 'LONG',
    executionPlan: {
      entryPrice: 100,
      takeProfit: 104
    }
  }), false);
});

test('Radar recycles only old passive entries without actionable levels', () => {
  const now = Date.parse('2026-08-11T08:00:00.000Z');
  const stale = {
    createdAt: '2026-08-11T05:00:00.000Z',
    executionMode: 'WATCH',
    watcherState: 'WATCHING',
    qualityStage: 'OBSERVAR',
    qualityScore: 0,
    keyLevel: null,
    invalidation: null
  };

  assert.equal(isStaleUnqualifiedRadarEntry(stale, now), true);
  assert.equal(isStaleUnqualifiedRadarEntry({ ...stale, createdAt: '2026-08-11T07:30:00.000Z' }, now), false);
  assert.equal(isStaleUnqualifiedRadarEntry({ ...stale, keyLevel: 101, invalidation: 98 }, now), false);
  assert.equal(isStaleUnqualifiedRadarEntry({ ...stale, executionMode: 'SCOUT' }, now), false);
});
