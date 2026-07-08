import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildManualEntryVerdict,
  hasTimingBlocker,
  manualStageFromTiming
} from '../services/analysis/manualEntryVerdict.js';

test('SHORT after strong drop returns WAIT_PULLBACK instead of entry released', () => {
  const executionBlockers = ['ENTRY_TOO_LATE_WAIT_PULLBACK'];
  const timingBlocked = hasTimingBlocker({ executionBlockers });
  const status = manualStageFromTiming({
    hasDirectionalIntent: true,
    isExecutable: true,
    timingBlocked,
    executionBlockers
  });
  const verdict = buildManualEntryVerdict({
    direction: 'SHORT',
    hasDirectionalIntent: true,
    isExecutable: false,
    status,
    currentPrice: 2300,
    aiResult: { signal: 'SHORT', entry: 2315, stopLoss: 2330 },
    executionBlockers
  });

  assert.equal(status, 'WAIT_PULLBACK');
  assert.equal(verdict.entryNow, false);
  assert.equal(verdict.status, 'WAIT_PULLBACK');
  assert.match(verdict.riskWarning, /SHORT/);
});

test('SHORT pullback rejecting resistance can return ENTRY_RELEASED', () => {
  const timingBlocked = hasTimingBlocker({ executionBlockers: [] });
  const status = manualStageFromTiming({
    hasDirectionalIntent: true,
    isExecutable: true,
    timingBlocked,
    executionBlockers: []
  });
  const verdict = buildManualEntryVerdict({
    direction: 'SHORT',
    hasDirectionalIntent: true,
    isExecutable: true,
    status,
    currentPrice: 2314,
    aiResult: { signal: 'SHORT', entry: 2315, stopLoss: 2330 },
    executionBlockers: []
  });

  assert.equal(status, 'ENTRY_RELEASED');
  assert.equal(verdict.entryNow, true);
});

test('LONG after strong rally blocks chasing', () => {
  const executionBlockers = ['LATE_ENTRY_SEVERE_ATR_EXCEEDED'];
  const status = manualStageFromTiming({
    hasDirectionalIntent: true,
    isExecutable: true,
    timingBlocked: hasTimingBlocker({ executionBlockers }),
    executionBlockers
  });

  assert.equal(status, 'LATE_ENTRY_BLOCKED');
});

test('direction with higher timeframe against can be reduced to scout only', () => {
  const status = manualStageFromTiming({
    hasDirectionalIntent: true,
    isExecutable: false,
    timingBlocked: false,
    entryTiming: { action: 'SCOUT_ONLY' },
    executionBlockers: []
  });

  assert.equal(status, 'SCOUT_ONLY');
});

test('high score cannot turn poor timing into ENTRY_RELEASED', () => {
  const executionBlockers = ['ENTRY_NEEDS_PULLBACK_OR_VWAP_HOLD'];
  const status = manualStageFromTiming({
    hasDirectionalIntent: true,
    isExecutable: true,
    timingBlocked: hasTimingBlocker({ executionBlockers }),
    executionBlockers
  });

  assert.notEqual(status, 'ENTRY_RELEASED');
  assert.equal(status, 'WAIT_PULLBACK');
});
