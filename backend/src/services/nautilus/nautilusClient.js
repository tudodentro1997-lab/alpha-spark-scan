import { getNautilusConfig, validateNautilusConfig } from './nautilusConfig.js';
import { incrementNautilusMetric, setNautilusMetric } from './nautilusMetrics.js';

const state = { failures: 0, openUntil: 0, requests: 0, success: 0, errors: 0, timeouts: 0, latencyMsTotal: 0 };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function getNautilusClientMetrics() {
  return { ...state, circuitOpen: Date.now() < state.openUntil };
}

export function resetNautilusClientState() {
  Object.assign(state, { failures: 0, openUntil: 0, requests: 0, success: 0, errors: 0, timeouts: 0, latencyMsTotal: 0 });
  setNautilusMetric('nautilus_circuit_breaker_state', 0);
}

export async function requestNautilus(path, { method = 'GET', body, config = getNautilusConfig(), fetchImpl = fetch } = {}) {
  const configCheck = validateNautilusConfig(config);
  if (!config.enabled) return { ok: false, skipped: true, reason: 'NAUTILUS_DISABLED' };
  if (!configCheck.valid) return { ok: false, skipped: true, reason: configCheck.errors[0], errors: configCheck.errors };
  if (Date.now() < state.openUntil) return { ok: false, skipped: true, reason: 'NAUTILUS_CIRCUIT_OPEN' };

  let lastError;
  for (let attempt = 0; attempt <= config.maxRetries; attempt += 1) {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    state.requests += 1;
    incrementNautilusMetric('nautilus_requests_total');
    try {
      const encoded = body === undefined ? undefined : JSON.stringify(body);
      if (encoded && Buffer.byteLength(encoded) > config.maxPayloadBytes) return { ok: false, reason: 'NAUTILUS_PAYLOAD_TOO_LARGE' };
      const response = await fetchImpl(`${config.baseUrl}${path}`, {
        method,
        body: encoded,
        signal: controller.signal,
        headers: {
          accept: 'application/json',
          ...(encoded ? { 'content-type': 'application/json' } : {}),
          authorization: `Bearer ${config.internalToken}`
        }
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw Object.assign(new Error(`Nautilus HTTP ${response.status}`), { status: response.status, payload });
      state.success += 1;
      state.failures = 0;
      setNautilusMetric('nautilus_circuit_breaker_state', 0);
      state.latencyMsTotal += Date.now() - started;
      incrementNautilusMetric('nautilus_request_duration_seconds', (Date.now() - started) / 1000);
      return { ok: true, status: response.status, data: payload, attempt };
    } catch (error) {
      lastError = error;
      state.errors += 1;
      if (error?.name === 'AbortError') state.timeouts += 1;
      state.failures += 1;
      state.latencyMsTotal += Date.now() - started;
      incrementNautilusMetric('nautilus_request_duration_seconds', (Date.now() - started) / 1000);
      const retryable = error?.name === 'AbortError' || !error?.status || error.status === 429 || error.status >= 500;
      if (!retryable || attempt >= config.maxRetries) break;
      await sleep(Math.min(100 * 2 ** attempt, 500));
    } finally {
      clearTimeout(timer);
    }
  }
  if (state.failures >= config.circuitFailureThreshold) {
    state.openUntil = Date.now() + config.circuitResetMs;
    setNautilusMetric('nautilus_circuit_breaker_state', 1);
  }
  const remoteReason = lastError?.status === 409 && lastError?.payload?.error === 'DUPLICATE_CONTRACT'
    ? 'NAUTILUS_DUPLICATE_CONTRACT'
    : lastError?.status === 422
      ? 'NAUTILUS_CONTRACT_REJECTED'
      : null;
  return { ok: false, reason: remoteReason || (lastError?.name === 'AbortError' ? 'NAUTILUS_TIMEOUT' : 'NAUTILUS_UNAVAILABLE'), status: lastError?.status || null };
}

export const getNautilusHealth = options => requestNautilus('/health', options);
export const validateContractRemotely = (contract, options) => requestNautilus('/v1/contracts/validate', { ...options, method: 'POST', body: contract });
export const runBacktestRemotely = ({ contract, candles, executionModel = 'REALISTIC' }, options) =>
  requestNautilus('/v1/backtests/run', { ...options, method: 'POST', body: { contract, candles, executionModel } });
