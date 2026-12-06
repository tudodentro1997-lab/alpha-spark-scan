const TRUE_VALUES = new Set(['1', 'true', 'yes', 'on']);
const MODES = new Set(['disabled', 'backtest', 'shadow']);

function bool(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  return TRUE_VALUES.has(String(value).trim().toLowerCase());
}

function integer(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function getNautilusConfig(env = process.env) {
  const requestedMode = String(env.NAUTILUS_MODE || 'disabled').trim().toLowerCase();
  const mode = MODES.has(requestedMode) ? requestedMode : 'disabled';
  const enabled = bool(env.NAUTILUS_ENABLED, false) && mode !== 'disabled';
  const requestedLiveExecution = bool(env.NAUTILUS_LIVE_EXECUTION_ENABLED, false);

  return Object.freeze({
    enabled,
    mode,
    baseUrl: String(env.NAUTILUS_BASE_URL || 'http://127.0.0.1:8090').replace(/\/$/, ''),
    internalToken: String(env.NAUTILUS_INTERNAL_TOKEN || ''),
    timeoutMs: integer(env.NAUTILUS_TIMEOUT_MS, 10_000, 250, 60_000),
    maxRetries: integer(env.NAUTILUS_MAX_RETRIES, 2, 0, 3),
    shadowMarkets: String(env.NAUTILUS_SHADOW_MARKETS || 'crypto').split(',').map(v => v.trim().toLowerCase()).filter(Boolean),
    allowSpot: bool(env.NAUTILUS_SHADOW_ALLOW_SPOT, true),
    allowFutures: bool(env.NAUTILUS_SHADOW_ALLOW_FUTURES, false),
    liveExecutionEnabled: false,
    requestedLiveExecution,
    storeRawEvents: bool(env.NAUTILUS_STORE_RAW_EVENTS, false),
    compareLegacyResults: bool(env.NAUTILUS_COMPARE_LEGACY_RESULTS, true),
    maxPayloadBytes: integer(env.NAUTILUS_MAX_PAYLOAD_BYTES, 262_144, 16_384, 1_048_576),
    circuitFailureThreshold: integer(env.NAUTILUS_CIRCUIT_FAILURE_THRESHOLD, 3, 1, 20),
    circuitResetMs: integer(env.NAUTILUS_CIRCUIT_RESET_MS, 30_000, 1_000, 300_000)
  });
}

export function validateNautilusConfig(config = getNautilusConfig()) {
  const errors = [];
  if (config.requestedLiveExecution) errors.push('NAUTILUS_LIVE_EXECUTION_FORBIDDEN');
  if (config.enabled && !config.internalToken) errors.push('NAUTILUS_INTERNAL_TOKEN_REQUIRED');
  if (config.enabled && !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\]|[a-z0-9.-]+)(:\d+)?$/i.test(config.baseUrl)) {
    errors.push('NAUTILUS_BASE_URL_INVALID');
  }
  return { valid: errors.length === 0, errors };
}
