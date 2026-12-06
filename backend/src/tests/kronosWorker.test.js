import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createKronosWorker } from '../services/quant/kronosWorker.js';

const fixture = fileURLToPath(new URL('./helpers/kronosWorkerFixture.mjs', import.meta.url));
function makeWorker() {
  let count = 0;
  const worker = createKronosWorker({ python: process.execPath, labRoot: 'fixture', timeoutMs: 500,
    spawnProcess: (_python, _args, options) => { count++; return spawn(process.execPath, [fixture], options); } });
  return { worker, count: () => count };
}

test('resident worker reuses process for successive requests', async () => {
  const { worker, count } = makeWorker();
  try {
    assert.equal((await worker.infer({ envelope: {}, requestId: 'one' })).requestId, 'one');
    assert.equal((await worker.infer({ envelope: {}, requestId: 'two' })).requestId, 'two');
    assert.equal(count(), 1);
  } finally { worker.stop(); }
});
test('worker receives only the runtime environment, not backend credentials', async () => {
  const keys = ['KRONOS_TEST_SECRET', 'BINANCE_API_KEY', 'JWT_SECRET', 'MONGO_URI'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) process.env[key] = 'fixture-only';
  let captured;
  const worker = createKronosWorker({ python: process.execPath, labRoot: 'fixture', timeoutMs: 500,
    spawnProcess: (_python, _args, options) => { captured = options.env; return spawn(process.execPath, [fixture], options); } });
  try {
    await worker.infer({ envelope: {}, requestId: 'one' });
    for (const key of keys) assert.equal(captured[key], undefined);
    assert.equal(captured.KRONOS_SCENARIO_LAB_ROOT, 'fixture');
    assert.ok(captured.PATH || captured.Path);
  } finally {
    worker.stop();
    for (const key of keys) if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
  }
});
test('timeout kills the old process and recovery cannot consume its late result', async () => {
  const { worker, count } = makeWorker();
  try {
    await assert.rejects(worker.infer({ envelope: {}, requestId: 'slow' }), /KRONOS_TIMEOUT/);
    assert.equal((await worker.infer({ envelope: {}, requestId: 'next' })).requestId, 'next');
    assert.equal(count(), 2);
  } finally { worker.stop(); }
});
test('worker exit fails current request and allows recovery', async () => {
  const { worker, count } = makeWorker();
  try {
    await assert.rejects(worker.infer({ envelope: {}, requestId: 'exit' }), /KRONOS_WORKER_EXITED/);
    assert.equal((await worker.infer({ envelope: {}, requestId: 'next' })).requestId, 'next');
    assert.equal(count(), 2);
  } finally { worker.stop(); }
});
