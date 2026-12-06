import test from 'node:test';
import assert from 'node:assert/strict';
import { requestNautilus, resetNautilusClientState } from '../services/nautilus/nautilusClient.js';
import { publishNautilusShadowContract, resetNautilusPublisherState } from '../services/nautilus/nautilusShadowPublisher.js';
import { validNautilusContract } from './fixtures/nautilusContractFixture.js';

const config = Object.freeze({ enabled: true, mode: 'shadow', baseUrl: 'http://127.0.0.1:8090', internalToken: 'secret', timeoutMs: 20, maxRetries: 1, allowSpot: true, allowFutures: false, requestedLiveExecution: false, maxPayloadBytes: 262144, circuitFailureThreshold: 2, circuitResetMs: 30000 });

test.beforeEach(() => { resetNautilusClientState(); resetNautilusPublisherState(); });

test('offline não bloqueia o Andros e abre circuit breaker após falhas', async () => {
  const offline = async () => { throw new TypeError('offline'); };
  const first = await requestNautilus('/health', { config, fetchImpl: offline });
  assert.equal(first.ok, false);
  assert.equal(first.reason, 'NAUTILUS_UNAVAILABLE');
  const second = await requestNautilus('/health', { config, fetchImpl: offline });
  assert.equal(second.reason, 'NAUTILUS_CIRCUIT_OPEN');
});

test('timeout é limitado e retorna fallback', async () => {
  const hanging = (_url, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  const result = await requestNautilus('/health', { config: { ...config, maxRetries: 0 }, fetchImpl: hanging });
  assert.equal(result.reason, 'NAUTILUS_TIMEOUT');
});

test('429 é repetido de forma limitada e sucesso valida resposta', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) return { ok: false, status: 429, json: async () => ({ error: 'rate' }) };
    return { ok: true, status: 202, json: async () => ({ accepted: true }) };
  };
  const result = await requestNautilus('/v1/contracts/validate', { method: 'POST', body: validNautilusContract(), config, fetchImpl });
  assert.equal(result.ok, true);
  assert.equal(calls, 2);
});

test('publisher aplica idempotência e bloqueia Futures', async () => {
  const fetchImpl = async () => ({ ok: true, status: 202, json: async () => ({ accepted: true }) });
  const first = await publishNautilusShadowContract(validNautilusContract(), { config, fetchImpl });
  const duplicate = await publishNautilusShadowContract(validNautilusContract(), { config, fetchImpl });
  assert.equal(first.published, true);
  assert.equal(duplicate.duplicate, true);
  const futures = validNautilusContract({ signalId: 'sig-f', marketType: 'futures' });
  assert.equal((await publishNautilusShadowContract(futures, { config, fetchImpl })).reason, 'NAUTILUS_FUTURES_DISABLED');
});
