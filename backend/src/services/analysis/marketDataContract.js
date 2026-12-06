import { CANDLE_TIMEFRAME_MS, getCandleCloseTime, inspectCandleSeries, selectClosedCandles } from './candleIntegrity.js';
import { verifiedCollectorProvenance } from './candleProvenance.js';

// Value plus five slope observations and one potentially open bar. No extra requests.
export const ANALYSIS_FETCH_LIMITS = Object.freeze({ '1m': 30, '5m': 56, '15m': 56, '1h': 206, '4h': 206, '1d': 206, '1w': 52 });
export const INDICATOR_WARMUP = Object.freeze({ rsi14: 15, atr14: 15, adx14: 28, macd: 35, bollinger20: 20,
  volume20: 20, ema9: 9, ema21: 21, ema50: 50, ema200: 200, ema50Slope: 55, ema200Slope: 205 });
const volumeIndicators = new Set(['atr14', 'adx14', 'volume20']); // These implementations require complete OHLCV.
const finite = value => value !== null && value !== undefined && !(typeof value === 'string' && !value.trim()) && typeof value !== 'boolean' &&
  typeof value !== 'object' && Number.isFinite(Number(value)) ? Number(value) : null;
const safeKey = value => String(value || '').replace(/[^a-zA-Z0-9_:/.-]/g, '').slice(0, 80);
const safeCode = value => /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(String(value)) ? String(value) : 'UNSTRUCTURED_BLOCKER_REDACTED';
const symbolKey = value => String(value || '').toUpperCase().split(':')[0].replace(/[^A-Z0-9]/g, '');
const settlementKey = value => String(value || '').toUpperCase().split(':')[1] || null;
const liveInputProofs = new WeakMap();

export function normalizeTickerVolume(ticker = {}, symbol = '', timing = {}) {
  const quote = finite(ticker.quoteVolume), base = finite(ticker.baseVolume);
  const quoteVolume = quote !== null && quote >= 0 ? quote : null;
  const timestamp = finite(ticker.timestamp);
  return { ...ticker, quoteVolume, baseVolume: base !== null && base >= 0 ? base : null,
    volumeProvenance: { available: quoteVolume !== null, source: quoteVolume !== null ? 'TICKER_QUOTE_VOLUME' : 'UNAVAILABLE',
      unit: safeKey(String(symbol).split('/')[1]?.split(':')[0] || '' ) || null,
      timestamp, requestedAt: finite(timing.requestedAt), receivedAt: finite(timing.receivedAt), estimated: false } };
}

export function nextCandleBoundary(candles = [], timeframe, now = Date.now()) {
  const duration = CANDLE_TIMEFRAME_MS[timeframe];
  if (!duration) return now;
  const openClosures = candles.filter(c => c?.isClosed === false).map(c => getCandleCloseTime(c, timeframe)).filter(Number.isFinite);
  return Math.min(Math.floor(now / duration) * duration + duration, ...openClosures);
}

export function buildInputDataQuality({ closedByTimeframe = {}, rawByTimeframe = {}, requiredTimeframes = [],
  decisionTime, exchange, marketType, symbol, ticker = {}, collection = {}, requireVolume = true, requireContinuity = true } = {}) {
  const now = finite(decisionTime), hardBlockers = [], warnings = [], timeframes = {};
  const proofFrames = [];
  if (now === null) hardBlockers.push('DATA_DECISION_TIME_UNAVAILABLE');
  for (const tf of requiredTimeframes) if (!closedByTimeframe[tf]?.length) hardBlockers.push(`DATA_MISSING_${tf}`);
  for (const [tf, candles] of Object.entries(closedByTimeframe)) {
    const raw = rawByTimeframe[tf] || candles;
    const sources = [raw?.collection, collection?.[tf]].filter(value => value && typeof value === 'object');
    const timing = sources[0] || {};
    const integrity = inspectCandleSeries(candles, tf, now, { requireVolume, requireContinuity });
    const age = now !== null && integrity.lastCloseTime !== null ? now - integrity.lastCloseTime : null;
    const duration = CANDLE_TIMEFRAME_MS[tf];
    const absoluteFresh = age !== null && age >= 0 && age <= duration + 60000;
    const present = value => typeof value === 'string' && value.trim().length > 0;
    const identityMismatch = sources.some(source =>
      (present(source.exchange) && source.exchange !== exchange) ||
      (present(source.marketType) && source.marketType !== marketType) ||
      (present(source.symbol) && (symbolKey(source.symbol) !== symbolKey(symbol) ||
        (settlementKey(source.symbol) && settlementKey(symbol) && settlementKey(source.symbol) !== settlementKey(symbol)))));
    const timeframeMismatch = sources.some(source => present(source.timeframe) && source.timeframe !== tf);
    const identityComplete = sources.some(source =>
      present(source.exchange) && present(source.marketType) && present(source.symbol) && present(source.timeframe));
    const collectorIdentity = verifiedCollectorProvenance(raw);
    const closedMatch = collectorIdentity && JSON.stringify(selectClosedCandles(raw)) === JSON.stringify(candles);
    const collectorComplete = collectorIdentity && ['exchange', 'marketType', 'symbol', 'timeframe'].every(key => present(collectorIdentity[key])) &&
      (present(collectorIdentity.source) || present(collectorIdentity.transport)) &&
      finite(collectorIdentity.requestedAt) !== null && finite(collectorIdentity.receivedAt) !== null &&
      finite(collectorIdentity.receivedAt) >= finite(collectorIdentity.requestedAt);
    const identityStatus = identityMismatch || timeframeMismatch ? 'MISMATCH' : closedMatch && collectorComplete ? 'VERIFIED' :
      identityComplete ? 'DECLARED' : 'UNKNOWN';
    const identityValid = identityStatus === 'VERIFIED';
    const reasons = [];
    if (!integrity.executionSafe) reasons.push(`DATA_INTEGRITY_${tf}`);
    if (!absoluteFresh) reasons.push(`DATA_STALE_${tf}`);
    if (identityMismatch) reasons.push(`DATA_IDENTITY_${tf}`);
    if (timeframeMismatch) reasons.push(`DATA_TIMEFRAME_MISMATCH_${tf}`);
    if (identityStatus === 'UNKNOWN' && candles.length) reasons.push(`DATA_IDENTITY_UNKNOWN_${tf}`);
    if (identityStatus === 'DECLARED' && candles.length) reasons.push(`DATA_IDENTITY_DECLARED_${tf}`);
    if (sources.some(source => finite(source.receivedAt) !== null && now !== null && finite(source.receivedAt) > now)) {
      reasons.push(`DATA_RECEIVED_AFTER_DECISION_${tf}`);
    }
    const availability = Object.fromEntries(Object.entries(INDICATOR_WARMUP).map(([name, minimum]) => {
      const available = candles.length >= minimum && integrity.executionSafe && (!volumeIndicators.has(name) || integrity.missingVolume === 0);
      return [name, { available, operationallyUsable: available && identityValid && reasons.length === 0, minimum }];
    }));
    timeframes[tf] = { count: candles.length, lastClosedAt: integrity.lastCloseTime, requestedAt: finite(timing.requestedAt),
      receivedAt: finite(timing.receivedAt), sourceAgeMs: now !== null && finite(timing.receivedAt) !== null ? now - timing.receivedAt : null,
      absoluteAgeMs: age, absoluteFresh, identityValid, identityStatus, gapCount: integrity.gapCount, missingVolume: integrity.missingVolume,
      integritySafe: integrity.executionSafe, unavailableIndicators: Object.entries(availability).filter(([, v]) => !v.available).map(([key]) => key),
      indicators: availability, reasons };
    if (requiredTimeframes.includes(tf) && identityValid && reasons.length === 0) {
      proofFrames.push({ tf, raw, closed: candles, closedSnapshot: JSON.stringify(candles), lastClosedAt: integrity.lastCloseTime });
    }
    if (requiredTimeframes.includes(tf)) hardBlockers.push(...reasons);
    else if (candles.length) warnings.push(...reasons);
  }
  const result = { version: 'signal-input-quality-v1', status: hardBlockers.length ? 'BLOCKED' : warnings.length ? 'DEGRADED' : 'VALIDATED_INPUT',
    availabilityBasis: 'VALID_HISTORY_NOT_FILTER_CONFIRMATION', exchange: safeKey(exchange), marketType: safeKey(marketType), symbol: safeKey(symbol),
    decisionAt: now, requiredTimeframes, timeframes, volume: ticker.volumeProvenance || { available: finite(ticker.quoteVolume) !== null,
      source: finite(ticker.quoteVolume) !== null ? 'QUOTE_VOLUME_UNTIMED' : 'UNAVAILABLE', unit: null, timestamp: null },
    hardBlockers: [...new Set(hardBlockers)], warnings: [...new Set(warnings)], executionAllowed: hardBlockers.length === 0 };
  if (result.executionAllowed && requiredTimeframes.length > 0 && requiredTimeframes.every(tf => proofFrames.some(frame => frame.tf === tf))) {
    liveInputProofs.set(result, { exchange: result.exchange, marketType: result.marketType, symbol: result.symbol,
      required: JSON.stringify(requiredTimeframes), frames: proofFrames });
  }
  return result;
}

export function hasLiveInputProvenance(quality, observedAt = Date.now()) {
  const proof = quality && typeof quality === 'object' ? liveInputProofs.get(quality) : null;
  const now = finite(observedAt);
  if (!proof || now === null || quality.executionAllowed !== true || quality.status === 'BLOCKED' ||
      !Array.isArray(quality.hardBlockers) || quality.hardBlockers.length !== 0 ||
      quality.exchange !== proof.exchange || quality.marketType !== proof.marketType || quality.symbol !== proof.symbol ||
      JSON.stringify(quality.requiredTimeframes) !== proof.required || finite(quality.decisionAt) === null || quality.decisionAt > now) return false;
  try {
    return proof.frames.every(({ tf, raw, closed, closedSnapshot, lastClosedAt }) => {
      const row = quality.timeframes?.[tf], source = verifiedCollectorProvenance(raw), duration = CANDLE_TIMEFRAME_MS[tf];
      return Boolean(source && row?.identityStatus === 'VERIFIED' && row.integritySafe === true && row.absoluteFresh === true &&
        Array.isArray(row.reasons) && row.reasons.length === 0 && row.lastClosedAt === lastClosedAt && JSON.stringify(closed) === closedSnapshot &&
        Number.isFinite(lastClosedAt) && Number.isFinite(duration) && now >= lastClosedAt && now - lastClosedAt <= duration + 60000 &&
        finite(source.receivedAt) !== null && source.receivedAt <= now);
    });
  } catch { return false; }
}

export function summarizeInputDataQuality(quality = {}, { stage = 'DECISION', observedAt = Date.now(), blockers = [] } = {}) {
  return { version: quality.version, stage: safeKey(stage), observedAt: finite(observedAt), exchange: safeKey(quality.exchange),
    marketType: safeKey(quality.marketType), symbol: safeKey(quality.symbol), decisionAt: quality.decisionAt ?? null,
    analysisStartedAt: quality.analysisStartedAt ?? null,
    volume: quality.volume ? { available: quality.volume.available === true, source: safeKey(quality.volume.source), unit: safeKey(quality.volume.unit),
      timestamp: finite(quality.volume.timestamp), requestedAt: finite(quality.volume.requestedAt), receivedAt: finite(quality.volume.receivedAt),
      estimated: quality.volume.estimated === true } : null,
    optionalData: quality.optionalData?.derivatives ? { derivatives: { available: quality.optionalData.derivatives.available === true,
      receivedAt: finite(quality.optionalData.derivatives.receivedAt), ageMs: finite(quality.optionalData.derivatives.ageMs),
      reason: quality.optionalData.derivatives.reason ? safeCode(quality.optionalData.derivatives.reason) : null } } : null,
    timeframes: Object.fromEntries(Object.entries(quality.timeframes || {}).slice(0, 7).map(([tf, row]) => [safeKey(tf), {
      count: row.count, lastClosedAt: row.lastClosedAt, requestedAt: row.requestedAt, receivedAt: row.receivedAt,
      sourceAgeMs: row.sourceAgeMs, cacheAgeMs: row.cacheAgeMs ?? null, gapCount: row.gapCount, missingVolume: row.missingVolume,
      absoluteAgeMs: row.absoluteAgeMs, identityStatus: row.identityStatus, unavailableIndicators: (row.unavailableIndicators || []).slice(0, 16)
    }])), blockers: [...new Set([...(quality.hardBlockers || []), ...blockers].map(safeCode))].slice(0, 40) };
}

export function recheckInputFreshness(signal = {}, now = Date.now()) {
  const quality = signal.inputDataQuality;
  if (!quality) return []; // Legacy authority still has its existing gates; no fabricated provenance.
  if (!Number.isFinite(now) || !quality.requiredTimeframes?.length) return ['DATA_FRESHNESS_UNVERIFIABLE'];
  return quality.requiredTimeframes.filter(tf => {
    const close = finite(quality.timeframes?.[tf]?.lastClosedAt), duration = CANDLE_TIMEFRAME_MS[tf];
    return close === null || !duration || close > now || now - close > duration + 60000;
  }).map(tf => `DATA_STALE_${tf}`);
}
