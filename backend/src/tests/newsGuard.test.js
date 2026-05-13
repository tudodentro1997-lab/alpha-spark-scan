import test from 'node:test';
import assert from 'node:assert/strict';
import { NewsGuard } from '../services/analysis/newsGuard.js';

function minutesFrom(baseDate, minutes) {
  return new Date(baseDate.getTime() + minutes * 60000).toISOString();
}

test('NewsGuard blocks high impact event 10 minutes after release', () => {
  const guard = new NewsGuard();
  const now = new Date('2026-05-13T16:10:00.000Z');

  const check = guard._checkEventWindow({
    title: 'Fed Chair Nomination Vote',
    time: minutesFrom(now, -10),
  }, now);

  assert.equal(check.blocked, true);
  assert.equal(check.minutesToClear, '5');
  assert.match(check.reason, /15 min antes ate 15 min depois/);
});

test('NewsGuard releases execution after the 15 minute post-event window', () => {
  const guard = new NewsGuard();
  const now = new Date('2026-05-13T16:10:00.000Z');

  const check = guard._checkEventWindow({
    title: 'Fed Chair Nomination Vote',
    time: minutesFrom(now, -16),
  }, now);

  assert.equal(check.blocked, false);
});

test('NewsGuard does not block more than 15 minutes before a future event', () => {
  const guard = new NewsGuard();
  const now = new Date('2026-05-13T16:10:00.000Z');

  const check = guard._checkEventWindow({
    title: 'Fed Chair Nomination Vote',
    time: minutesFrom(now, 16),
  }, now);

  assert.equal(check.blocked, false);
});
