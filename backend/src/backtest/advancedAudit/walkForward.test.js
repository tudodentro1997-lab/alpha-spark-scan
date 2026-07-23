import assert from 'node:assert/strict';
import test from 'node:test';
import {
  annotateWalkForward,
  assertNoBlindTestOptimization,
  assignWalkForwardBlock,
  buildWalkForwardBoundaries
} from './walkForward.js';

test('walk-forward partitions a fixed window into 60 20 20 blocks', () => {
  const boundaries = buildWalkForwardBoundaries({ startTime: 0, endTime: 1000 });
  assert.equal(assignWalkForwardBlock(0, boundaries), 'CALIBRATION_60');
  assert.equal(assignWalkForwardBlock(599, boundaries), 'CALIBRATION_60');
  assert.equal(assignWalkForwardBlock(600, boundaries), 'VALIDATION_20');
  assert.equal(assignWalkForwardBlock(799, boundaries), 'VALIDATION_20');
  assert.equal(assignWalkForwardBlock(800, boundaries), 'BLIND_TEST_20');
  assert.equal(assignWalkForwardBlock(1000, boundaries), 'BLIND_TEST_20');
});

test('annotated blind block cannot authorize parameter selection', () => {
  const result = annotateWalkForward([
    { eventId: 'a', timestampMs: 0 },
    { eventId: 'b', timestampMs: 600 },
    { eventId: 'c', timestampMs: 1000 }
  ], { startTime: 0, endTime: 1000 });
  const blind = result.rows.find(row => row.eventId === 'c');
  assert.equal(blind.walkForwardBlock, 'BLIND_TEST_20');
  assert.equal(blind.parameterSelectionAllowed, false);
  assert.equal(blind.blindTest, true);
});

test('blind-test optimization audit fails closed', () => {
  const failed = assertNoBlindTestOptimization([
    { eventId: 'x', walkForwardBlock: 'BLIND_TEST_20', usedForParameterSelection: true }
  ]);
  assert.equal(failed.pass, false);
  assert.deepEqual(failed.violations, ['x']);
  assert.equal(assertNoBlindTestOptimization([]).pass, true);
});
