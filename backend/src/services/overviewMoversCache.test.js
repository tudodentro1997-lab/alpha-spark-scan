import test from 'node:test';
import assert from 'node:assert/strict';
import { createOverviewMoversCache } from './overviewMoversCache.js';

test('shares concurrent requests and keeps the last valid timestamp during a failure', async () => {
  let time = Date.parse('2026-10-29T00:00:00Z');
  let calls = 0;
  let fail = false;
  const getMovers = createOverviewMoversCache(async () => {
    calls += 1;
    if (fail) throw new Error('provider unavailable');
    return [{ symbol: 'BTC/USDT', change: 1, volume: 100 }];
  }, { now: () => time });
  const [first, concurrent] = await Promise.all([getMovers(), getMovers()]);
  assert.equal(calls, 1);
  assert.deepEqual(first, concurrent);
  assert.equal((await getMovers()).receivedAt, '2026-10-29T00:00:00.000Z');
  time += 60_001;
  fail = true;
  assert.deepEqual(await getMovers(), first);
  assert.equal(calls, 2);
  await getMovers();
  assert.equal(calls, 2);
  time += 30_001;
  fail = false;
  assert.notEqual((await getMovers()).receivedAt, first.receivedAt);
  assert.equal(calls, 3);
});

test('an empty response does not invent a snapshot time', async () => {
  const getMovers = createOverviewMoversCache(async () => [], { now: () => 1000 });
  assert.deepEqual(await getMovers(), { data: [], receivedAt: null });
});
