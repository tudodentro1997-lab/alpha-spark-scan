import { buildUnavailableDerivatives, markDerivativesAvailable } from './marketDataAvailability.js';
import { ANALYSIS_FETCH_LIMITS, nextCandleBoundary, normalizeTickerVolume } from '../analysis/marketDataContract.js';
import { signalInputDiagnostics } from '../observability/signalInputDiagnostics.js';

function boundedTimeout(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

const REQUIRED_TIMEOUT_MS = boundedTimeout(process.env.SCAN_REQUIRED_DATA_TIMEOUT_MS, 20000, 5000, 30000);
const OPTIONAL_TIMEOUT_MS = boundedTimeout(process.env.SCAN_OPTIONAL_DATA_TIMEOUT_MS, 6000, 3000, 20000);
const MIN_REQUIRED_CANDLES = 20;
const OPTIONAL_CACHE_TTL_MS = Object.freeze({
  '4h': boundedTimeout(process.env.SCAN_4H_CACHE_TTL_MS, 5 * 60 * 1000, 60_000, 30 * 60 * 1000),
  '1d': boundedTimeout(process.env.SCAN_1D_CACHE_TTL_MS, 15 * 60 * 1000, 60_000, 60 * 60 * 1000),
  '1w': boundedTimeout(process.env.SCAN_1W_CACHE_TTL_MS, 30 * 60 * 1000, 60_000, 2 * 60 * 60 * 1000),
  derivatives: boundedTimeout(process.env.SCAN_DERIVATIVES_CACHE_TTL_MS, 60_000, 15_000, 5 * 60 * 1000),
  orderBook: boundedTimeout(process.env.SCAN_ORDER_BOOK_CACHE_TTL_MS, 15_000, 5_000, 60_000)
});
const optionalCache = new Map();
const optionalInFlight = new Map();

function withTimeout(promise, timeoutMs, label) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label} excedeu ${timeoutMs / 1000}s`)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

function optionalValueAvailable(label, value) {
  if (label === 'derivatives') return value?.available === true;
  if (label === 'orderBook') {
    return Array.isArray(value?.bids) && value.bids.length > 0 &&
      Array.isArray(value?.asks) && value.asks.length > 0;
  }
  return Array.isArray(value) && value.length >= MIN_REQUIRED_CANDLES;
}

async function settleOptional(label, factory, timeoutMs, cacheKey) {
  const now = Date.now();
  const cached = optionalCache.get(cacheKey);
  if (cached && now - cached.cachedAt <= OPTIONAL_CACHE_TTL_MS[label] && now < cached.refreshAt) {
    return {
      label,
      available: true,
      value: cached.value,
      reason: null,
      fromCache: true,
      cacheAgeMs: now - cached.cachedAt,
      requestedAt: cached.requestedAt,
      receivedAt: cached.cachedAt
    };
  }

  let request = optionalInFlight.get(cacheKey);
  if (!request) {
    request = Promise.resolve().then(factory);
    optionalInFlight.set(cacheKey, request);
    request.then(
      value => {
        if (optionalValueAvailable(label, value)) {
          const receivedAt = Date.now();
          optionalCache.set(cacheKey, { value, cachedAt: receivedAt, requestedAt: now,
            refreshAt: Array.isArray(value) ? nextCandleBoundary(value, label, receivedAt) : receivedAt + OPTIONAL_CACHE_TTL_MS[label] });
          while (optionalCache.size > 2048) optionalCache.delete(optionalCache.keys().next().value);
        }
        optionalInFlight.delete(cacheKey);
      },
      () => optionalInFlight.delete(cacheKey)
    );
  }

  try {
    const value = await withTimeout(request, timeoutMs, label);
    if (!optionalValueAvailable(label, value)) {
      throw new Error(`${label} retornou dados insuficientes`);
    }
    const cache = optionalCache.get(cacheKey);
    return { label, available: true, value, reason: null, fromCache: false, cacheAgeMs: 0,
      requestedAt: cache?.requestedAt ?? now, receivedAt: cache?.cachedAt ?? Date.now() };
  } catch (error) {
    return { label, available: false, value: null, reason: error.message, fromCache: false, cacheAgeMs: null };
  }
}

export function clearScannerDeepDataCache() {
  optionalCache.clear();
  optionalInFlight.clear();
}

function assertRequiredValue(label, value) {
  if (label === 'ticker') {
    const price = Number(value?.last ?? value?.lastPrice ?? value?.close);
    if (Number.isFinite(price) && price > 0) return value;
    const error = new Error('ticker sem preco valido');
    error.code = 'SCANNER_REQUIRED_DATA_INVALID';
    throw error;
  }

  if (Array.isArray(value) && value.length >= MIN_REQUIRED_CANDLES) return value;
  const error = new Error(`${label} retornou ${Array.isArray(value) ? value.length : 0} candles; minimo ${MIN_REQUIRED_CANDLES}`);
  error.code = 'SCANNER_REQUIRED_DATA_INVALID';
  throw error;
}

async function fetchRequired(label, factory, timeoutMs) {
  const startedAt = Date.now();
  try {
    const value = await withTimeout(Promise.resolve().then(factory), timeoutMs, label);
    return {
      label,
      value: assertRequiredValue(label, value),
      durationMs: Date.now() - startedAt,
      requestedAt: startedAt,
      receivedAt: Date.now()
    };
  } catch (error) {
    const requiredError = new Error(`${label}: ${error.message}`);
    requiredError.code = 'SCANNER_REQUIRED_DATA_UNAVAILABLE';
    requiredError.requiredSource = label;
    requiredError.cause = error;
    throw requiredError;
  }
}

export async function collectCryptoDeepData({
  exchangeService,
  symbol,
  source,
  marketType,
  require1h = false,
  requiredTimeoutMs = REQUIRED_TIMEOUT_MS,
  optionalTimeoutMs = OPTIONAL_TIMEOUT_MS
}) {
  // Required execution data gets the exchange queue first. Starting optional
  // HTFs at the same time was starving ticker/5m/15m during Binance latency.
  const requiredRequests = [
    ['ticker', () => exchangeService.fetchTicker(symbol, source, marketType)],
    ['5m', () => exchangeService.fetchOHLCV(symbol, '5m', ANALYSIS_FETCH_LIMITS['5m'], source, marketType)],
    ['15m', () => exchangeService.fetchOHLCV(symbol, '15m', ANALYSIS_FETCH_LIMITS['15m'], source, marketType)]
  ];
  if (require1h) {
    requiredRequests.push(['1h', () => exchangeService.fetchOHLCV(symbol, '1h', ANALYSIS_FETCH_LIMITS['1h'], source, marketType)]);
  }

  let required;
  try {
    required = await Promise.all(requiredRequests.map(([label, factory]) => (
      fetchRequired(label, factory, requiredTimeoutMs)
    )));
  } catch (error) {
    const requiredError = new Error(`Falha nos dados obrigatorios de ${symbol}: ${error.message}`);
    requiredError.code = 'SCANNER_REQUIRED_DATA_UNAVAILABLE';
    requiredError.requiredSource = error.requiredSource || 'unknown';
    requiredError.cause = error;
    signalInputDiagnostics.record({ exchange: source, marketType, symbol, hardBlockers: [requiredError.code,
      `REQUIRED_SOURCE_${requiredError.requiredSource}`] }, { stage: 'COLLECTION_FAILURE' });
    throw requiredError;
  }

  const requiredByLabel = Object.fromEntries(required.map(item => [item.label, item]));
  const cachePrefix = `${String(source || 'binance').toLowerCase()}:${String(marketType || 'spot').toLowerCase()}:${String(symbol || '').toUpperCase()}`;
  const optional = await Promise.all([
    settleOptional('4h', () => exchangeService.fetchOHLCV(symbol, '4h', ANALYSIS_FETCH_LIMITS['4h'], source, marketType), optionalTimeoutMs, `${cachePrefix}:4h`),
    settleOptional('1d', () => exchangeService.fetchOHLCV(symbol, '1d', ANALYSIS_FETCH_LIMITS['1d'], source, marketType), optionalTimeoutMs, `${cachePrefix}:1d`),
    settleOptional('1w', () => exchangeService.fetchOHLCV(symbol, '1w', 52, source, marketType), optionalTimeoutMs, `${cachePrefix}:1w`),
    settleOptional('derivatives', async () => {
      const derivatives = markDerivativesAvailable(await exchangeService.fetchDerivatives(symbol, source, marketType));
      try {
        derivatives.orderFlow = await exchangeService.fetchAggressorFlow(symbol, source, marketType);
      } catch (error) {
        derivatives.orderFlow = { available: false, reason: error.message };
      }
      return markDerivativesAvailable({ ...derivatives, available: derivatives.available === true || derivatives.orderFlow?.available === true });
    }, optionalTimeoutMs, `${cachePrefix}:derivatives`),
    settleOptional('orderBook', () => (
      exchangeService.getClient(source, marketType).fetchOrderBook(symbol, 100)
    ), optionalTimeoutMs, `${cachePrefix}:orderBook`)
  ]);
  const byLabel = Object.fromEntries(optional.map(item => [item.label, item]));
  const missingOptional = optional.filter(item => !item.available).map(item => item.label);

  return {
    ticker: normalizeTickerVolume(requiredByLabel.ticker.value, symbol, requiredByLabel.ticker),
    k5m: requiredByLabel['5m'].value,
    k15m: requiredByLabel['15m'].value,
    k1h: requiredByLabel['1h']?.value || [],
    k4h: byLabel['4h']?.value || [],
    k1d: byLabel['1d']?.value || [],
    k1w: byLabel['1w']?.value || [],
    derivatives: byLabel.derivatives?.value || buildUnavailableDerivatives(),
    orderBookDepth: byLabel.orderBook?.value || null,
    scannerDataQuality: {
      status: missingOptional.length > 0 ? 'DATA_DEGRADED' : 'DATA_VALID',
      certification: 'TRANSPORT_ONLY_USE_ANALYSIS_INPUT_GATE',
      transportStatus: missingOptional.length ? 'PARTIAL' : 'RECEIVED',
      integrityStatus: 'NOT_EVALUATED',
      freshnessStatus: 'NOT_EVALUATED',
      sufficiencyStatus: 'NOT_EVALUATED',
      timings: Object.fromEntries([...required, ...optional].map(item => [item.label, {
        requestedAt: item.requestedAt ?? null, receivedAt: item.receivedAt ?? null,
        exchange: source, marketType, symbol
      }])),
      requiredAvailable: true,
      requiredSources: required.map(item => item.label),
      requiredDurationsMs: Object.fromEntries(required.map(item => [item.label, item.durationMs])),
      missingOptional,
      optionalCache: Object.fromEntries(optional.map(item => [item.label, {
        fromCache: item.fromCache === true,
        ageMs: item.cacheAgeMs
      }])),
      reasons: optional.filter(item => !item.available).map(item => `${item.label}: ${item.reason}`)
    }
  };
}
