import test from 'node:test';
import assert from 'node:assert/strict';
import { createRadarObservationQueue } from '../services/scanner/radarObservationQueue.js';

const turn = () => new Promise(resolve => setImmediate(resolve));

test('fila nao bloqueia o chamador e coalesce a requisicao mais recente', async () => {
  const queue = createRadarObservationQueue();
  const seen = [];
  let finish;
  assert.equal(queue.schedule('a', 1, () => new Promise(resolve => { seen.push(1); finish = resolve; })), true);
  assert.deepEqual(seen, [1]);
  queue.schedule('a', 2, async () => { seen.push(2); });
  queue.schedule('a', 3, async () => { seen.push(3); });
  queue.schedule('a', 2, async () => { seen.push(99); });
  assert.equal(queue.size(), 1);
  finish();
  await turn();
  assert.deepEqual(seen, [1, 3]);
  assert.equal(queue.size(), 0);
});

test('capacidade e falhas sao limitadas e nao escapam para o chamador', async () => {
  const failures = [];
  const queue = createRadarObservationQueue({ maxKeys: 1, onError: code => failures.push(code) });
  let finish;
  queue.schedule('a', 1, () => new Promise(resolve => { finish = resolve; }));
  assert.equal(queue.schedule('b', 2, async () => {}), false);
  queue.schedule('a', 2, async () => { throw new Error('erro privado'); });
  finish();
  await turn();
  assert.deepEqual(failures, ['CAPACITY', 'WRITE_FAILED']);
  assert.equal(queue.size(), 0);
});
