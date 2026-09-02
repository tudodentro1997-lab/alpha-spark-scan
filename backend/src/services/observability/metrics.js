import prometheus from '@prometheus-io/client';

const ALLOWED_MARKETS = new Set(['spot', 'futures', 'forex', 'stock', 'commodity', 'unknown']);
const ALLOWED_MODES = new Set(['safe', 'hunter', 'fast_discovery', 'full', 'manual', 'system', 'unknown']);
const ALLOWED_TIMEFRAMES = new Set(['1m', '5m', '15m', '1h', '4h', '1d', '1w', 'multi', 'unknown']);
const ALLOWED_RESULTS = new Set(['success', 'error', 'timeout', 'rate_limited', 'cache_hit', 'cache_miss', 'blocked', 'skipped', 'unknown']);
const ALLOWED_QUEUES = new Set(['scheduler', 'futures_trigger', 'nexus_trade_monitor', 'unknown']);
const ALLOWED_PROVIDERS = new Set(['binance', 'bybit', 'yahoo', 'coinpaprika', 'gemini', 'ollama', 'goplus', 'apify', 'unknown', 'other']);
const ALLOWED_OPERATIONS = new Set(['market_data', 'ohlcv', 'ticker', 'provider_adapter', 'manual_analysis', 'http_api', 'http_internal', 'http_other', 'unknown']);
const ALLOWED_REASONS = new Set([
  'ASSET_UNIVERSE_ALLOWED',
  'FIXED_CORE_ASSET',
  'STABLECOIN_BASE_ASSET',
  'LEVERAGED_TOKEN',
  'RECENTLY_LISTED_ASSET',
  'INSUFFICIENT_CANDLES',
  'SUSPICIOUS_CONTRACT',
  'INVALID_ASSET_IDENTITY',
  'WORKLOAD_ALREADY_RUNNING_OR_QUEUED',
  'WORKLOAD_QUEUE_FULL',
  'CIRCUIT_BREAKER_OPEN',
  'OTHER'
]);

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function boundedLabel(value, allowed, fallback = 'unknown') {
  const normalized = String(value || fallback).trim().toLowerCase();
  return allowed.has(normalized) ? normalized : fallback;
}

function providerLabel(value) {
  const normalized = String(value || 'unknown').trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '_');
  return ALLOWED_PROVIDERS.has(normalized) ? normalized : 'other';
}

function operationLabel(value) {
  const normalized = String(value || 'unknown').trim().toLowerCase().replace(/[^a-z0-9_.:/-]/g, '_');
  if (ALLOWED_OPERATIONS.has(normalized)) return normalized;
  if (normalized.startsWith('provider:')) return 'provider_adapter';
  if (normalized.includes(':/api/')) return 'http_api';
  if (normalized.includes(':/internal/')) return 'http_internal';
  return 'http_other';
}

function reasonLabel(value) {
  const normalized = String(value || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  return ALLOWED_REASONS.has(normalized) ? normalized : 'OTHER';
}

function safeMetric(work) {
  try {
    work();
  } catch {
    // Metrics are intentionally best-effort and must not influence trading paths.
  }
}

export class AndrosMetrics {
  constructor({ enabled = parseBoolean(process.env.METRICS_ENABLED), collectDefaults = parseBoolean(process.env.METRICS_COLLECT_DEFAULTS, true) } = {}) {
    this.enabled = enabled === true;
    this.registry = this.enabled ? new prometheus.Registry() : null;
    this.metrics = {};
    if (!this.enabled) return;

    const registers = [this.registry];
    this.metrics.httpRequests = new prometheus.Counter({ name: 'andros_http_requests_total', help: 'HTTP requests handled by Andros.', labelNames: ['operation', 'result'], registers });
    this.metrics.httpDuration = new prometheus.Histogram({ name: 'andros_http_request_duration_seconds', help: 'HTTP request duration in seconds.', labelNames: ['operation', 'result'], buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30], registers });
    this.metrics.analysisDuration = new prometheus.Histogram({ name: 'andros_analysis_duration_seconds', help: 'Manual and scanner analysis duration.', labelNames: ['market', 'mode', 'timeframe', 'result'], buckets: [0.1, 0.5, 1, 2, 5, 10, 30, 60, 120], registers });
    this.metrics.analysisErrors = new prometheus.Counter({ name: 'andros_analysis_errors_total', help: 'Analysis errors.', labelNames: ['market', 'mode', 'timeframe', 'reason_code'], registers });
    this.metrics.providerRequests = new prometheus.Counter({ name: 'andros_provider_requests_total', help: 'External provider requests.', labelNames: ['provider', 'operation', 'market', 'result'], registers });
    this.metrics.providerErrors = new prometheus.Counter({ name: 'andros_provider_errors_total', help: 'External provider errors.', labelNames: ['provider', 'operation', 'market'], registers });
    this.metrics.providerTimeouts = new prometheus.Counter({ name: 'andros_provider_timeouts_total', help: 'External provider timeouts.', labelNames: ['provider', 'operation', 'market'], registers });
    this.metrics.provider429 = new prometheus.Counter({ name: 'andros_provider_429_total', help: 'External provider rate limits.', labelNames: ['provider', 'operation', 'market'], registers });
    this.metrics.providerDuration = new prometheus.Histogram({ name: 'andros_provider_duration_seconds', help: 'External provider request duration.', labelNames: ['provider', 'operation', 'market', 'result'], buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30], registers });
    this.metrics.cacheHits = new prometheus.Counter({ name: 'andros_cache_hits_total', help: 'Cache hits.', labelNames: ['operation'], registers });
    this.metrics.cacheMisses = new prometheus.Counter({ name: 'andros_cache_misses_total', help: 'Cache misses.', labelNames: ['operation'], registers });
    this.metrics.scannerCycles = new prometheus.Counter({ name: 'andros_scanner_cycles_total', help: 'Scanner cycles.', labelNames: ['market', 'mode', 'result'], registers });
    this.metrics.scannerProcessed = new prometheus.Counter({ name: 'andros_scanner_assets_processed_total', help: 'Assets selected for scanner processing.', labelNames: ['market', 'mode'], registers });
    this.metrics.scannerRejected = new prometheus.Counter({ name: 'andros_scanner_assets_rejected_total', help: 'Assets rejected by scanner policy.', labelNames: ['market', 'mode', 'reason_code'], registers });
    this.metrics.signalsPublished = new prometheus.Counter({ name: 'andros_signals_published_total', help: 'Signals persisted to the journal.', labelNames: ['market', 'mode', 'timeframe'], registers });
    this.metrics.signalsBlocked = new prometheus.Counter({ name: 'andros_signals_blocked_total', help: 'Signals intentionally not persisted.', labelNames: ['market', 'mode', 'timeframe', 'reason_code'], registers });
    this.metrics.circuitOpen = new prometheus.Counter({ name: 'andros_circuit_breaker_open_total', help: 'Circuit breaker open decisions.', labelNames: ['provider', 'market'], registers });
    this.metrics.queueWait = new prometheus.Histogram({ name: 'andros_queue_wait_seconds', help: 'Scheduler queue wait duration.', labelNames: ['queue'], buckets: [0.01, 0.1, 0.5, 1, 2, 5, 15, 30, 60, 300], registers });
    this.metrics.queueJobs = new prometheus.Counter({ name: 'andros_queue_jobs_total', help: 'Scheduler jobs completed.', labelNames: ['queue', 'result'], registers });
    this.metrics.queueJobsFailed = new prometheus.Counter({ name: 'andros_queue_jobs_failed_total', help: 'Scheduler jobs failed.', labelNames: ['queue'], registers });
    this.metrics.manualActive = new prometheus.Gauge({ name: 'andros_manual_analysis_active', help: 'Manual analyses currently running.', registers });
    this.metrics.processMemory = new prometheus.Gauge({ name: 'andros_process_memory_bytes', help: 'Node RSS memory in bytes.', registers, collect: function collect() { this.set(process.memoryUsage().rss); } });
    this.metrics.processCpu = new prometheus.Gauge({ name: 'andros_process_cpu_seconds', help: 'Node process CPU time in seconds.', registers, collect: function collect() { const usage = process.cpuUsage(); this.set((usage.user + usage.system) / 1e6); } });

    if (collectDefaults) prometheus.collectDefaultMetrics({ register: this.registry, prefix: 'andros_nodejs_' });
  }

  recordHttp({ operation, result, durationMs }) {
    if (!this.enabled) return;
    safeMetric(() => {
      const labels = { operation: operationLabel(operation), result: boundedLabel(result, ALLOWED_RESULTS) };
      this.metrics.httpRequests.inc(labels);
      this.metrics.httpDuration.observe(labels, Math.max(0, Number(durationMs) || 0) / 1000);
    });
  }

  recordAnalysis({ market, mode, timeframe, result, durationMs, reasonCode }) {
    if (!this.enabled) return;
    safeMetric(() => {
      const labels = { market: boundedLabel(market, ALLOWED_MARKETS), mode: boundedLabel(mode, ALLOWED_MODES), timeframe: boundedLabel(timeframe, ALLOWED_TIMEFRAMES), result: boundedLabel(result, ALLOWED_RESULTS) };
      this.metrics.analysisDuration.observe(labels, Math.max(0, Number(durationMs) || 0) / 1000);
      if (labels.result === 'error') this.metrics.analysisErrors.inc({ ...labels, reason_code: reasonLabel(reasonCode) });
    });
  }

  recordProvider({ provider, operation, market, result, durationMs, error, statusCode }) {
    if (!this.enabled) return;
    safeMetric(() => {
      const labels = { provider: providerLabel(provider), operation: operationLabel(operation), market: boundedLabel(market, ALLOWED_MARKETS), result: boundedLabel(result, ALLOWED_RESULTS) };
      this.metrics.providerRequests.inc(labels);
      this.metrics.providerDuration.observe(labels, Math.max(0, Number(durationMs) || 0) / 1000);
      if (labels.result === 'error' || labels.result === 'timeout' || labels.result === 'rate_limited') this.metrics.providerErrors.inc({ provider: labels.provider, operation: labels.operation, market: labels.market });
      const message = String(error?.message || error || '').toLowerCase();
      if (labels.result === 'timeout' || message.includes('timeout')) this.metrics.providerTimeouts.inc({ provider: labels.provider, operation: labels.operation, market: labels.market });
      if (labels.result === 'rate_limited' || Number(statusCode) === 429 || message.includes('429') || message.includes('rate limit')) this.metrics.provider429.inc({ provider: labels.provider, operation: labels.operation, market: labels.market });
    });
  }

  recordCache({ hit, operation }) {
    if (!this.enabled) return;
    safeMetric(() => (hit ? this.metrics.cacheHits : this.metrics.cacheMisses).inc({ operation: operationLabel(operation) }));
  }

  recordScannerCycle({ market, mode, result, durationMs, processed = 0, rejectedByReason = {} }) {
    if (!this.enabled) return;
    safeMetric(() => {
      const labels = { market: boundedLabel(market, ALLOWED_MARKETS), mode: boundedLabel(mode, ALLOWED_MODES), result: boundedLabel(result, ALLOWED_RESULTS) };
      this.metrics.scannerCycles.inc(labels);
      this.metrics.analysisDuration.observe({ ...labels, timeframe: 'multi' }, Math.max(0, Number(durationMs) || 0) / 1000);
      if (Number(processed) > 0) this.metrics.scannerProcessed.inc({ market: labels.market, mode: labels.mode }, Number(processed));
      for (const [reasonCode, count] of Object.entries(rejectedByReason || {})) {
        if (Number(count) > 0) this.metrics.scannerRejected.inc({ market: labels.market, mode: labels.mode, reason_code: reasonLabel(reasonCode) }, Number(count));
      }
    });
  }

  recordSignal({ published, market, mode, timeframe, reasonCode }) {
    if (!this.enabled) return;
    safeMetric(() => {
      const labels = { market: boundedLabel(market, ALLOWED_MARKETS), mode: boundedLabel(mode, ALLOWED_MODES), timeframe: boundedLabel(timeframe, ALLOWED_TIMEFRAMES) };
      if (published) this.metrics.signalsPublished.inc(labels);
      else this.metrics.signalsBlocked.inc({ ...labels, reason_code: reasonLabel(reasonCode) });
    });
  }

  recordCircuitOpen({ provider, market }) {
    if (!this.enabled) return;
    safeMetric(() => this.metrics.circuitOpen.inc({ provider: providerLabel(provider), market: boundedLabel(market, ALLOWED_MARKETS) }));
  }

  setManualActive(active) {
    if (!this.enabled) return;
    safeMetric(() => this.metrics.manualActive.set(Math.max(0, Number(active) || 0)));
  }

  recordQueueWait({ queue, waitMs }) {
    if (!this.enabled) return;
    safeMetric(() => this.metrics.queueWait.observe({ queue: boundedLabel(queue, ALLOWED_QUEUES) }, Math.max(0, Number(waitMs) || 0) / 1000));
  }

  recordQueueJob({ queue, result }) {
    if (!this.enabled) return;
    safeMetric(() => {
      const normalizedQueue = boundedLabel(queue, ALLOWED_QUEUES);
      const normalizedResult = boundedLabel(result, ALLOWED_RESULTS);
      this.metrics.queueJobs.inc({ queue: normalizedQueue, result: normalizedResult });
      if (normalizedResult === 'error') this.metrics.queueJobsFailed.inc({ queue: normalizedQueue });
    });
  }

  async metricsText() {
    if (!this.enabled) return null;
    try {
      return await this.registry.metrics();
    } catch {
      return null;
    }
  }
}

export const androsMetrics = new AndrosMetrics();
export { parseBoolean };
