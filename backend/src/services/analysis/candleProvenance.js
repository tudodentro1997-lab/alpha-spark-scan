// In-process evidence is deliberately not serializable or inferred from labels.
const collected = new WeakMap();

export function registerCollectorCandles(candles, provenance) {
  if (!Array.isArray(candles)) throw new TypeError('Expected candle array');
  const record = Object.freeze({ ...provenance });
  Object.defineProperty(candles, 'collection', { enumerable: false, value: record });
  collected.set(candles, { record, snapshot: JSON.stringify(candles) });
  return candles;
}

export function verifiedCollectorProvenance(candles) {
  const item = Array.isArray(candles) ? collected.get(candles) : null;
  if (!item) return null;
  try { return JSON.stringify(candles) === item.snapshot ? item.record : null; } catch { return null; }
}

export function cloneCandleCollection(candles) {
  if (!Array.isArray(candles)) throw new TypeError('Expected candle array');
  const actual = verifiedCollectorProvenance(candles);
  const copy = structuredClone(candles);
  if (actual && JSON.stringify(copy) === JSON.stringify(candles)) return registerCollectorCandles(copy, actual);
  if (candles.collection) Object.defineProperty(copy, 'collection', { enumerable: false, value: structuredClone(candles.collection) });
  return copy;
}

export function createCandleEnvelope(candles) {
  if (!Array.isArray(candles)) throw new TypeError('Expected candle array');
  return { version: 'candle-envelope-v1', candles, provenance: candles.collection ? { ...candles.collection } : null };
}

export function readCandleEnvelope(envelope) {
  if (envelope?.version !== 'candle-envelope-v1' || !Array.isArray(envelope.candles)) throw new TypeError('Invalid candle envelope');
  const candles = envelope.candles.slice();
  if (envelope.provenance && typeof envelope.provenance === 'object') {
    Object.defineProperty(candles, 'collection', { enumerable: false, value: Object.freeze({ ...envelope.provenance }) });
  }
  return candles;
}

// A persisted declaration is never authority; only the new collector array is returned.
export function revalidateCandleEnvelope(envelope, freshlyCollected) {
  const fail = reason => ({ status: 'UNVERIFIED', reason, candles: null });
  if (envelope?.version !== 'candle-envelope-v1' || !Array.isArray(envelope.candles) || !envelope.candles.length ||
      !envelope.provenance || typeof envelope.provenance !== 'object') return fail('INVALID_ENVELOPE');
  const actual = verifiedCollectorProvenance(freshlyCollected);
  if (!actual) return fail('FRESH_COLLECTION_UNVERIFIED');
  const declared = envelope.provenance;
  const fields = ['exchange', 'marketType', 'symbol', 'timeframe'];
  if (!fields.every(key => typeof actual[key] === 'string' && actual[key].length > 0 && actual[key] === declared[key])) {
    return fail('IDENTITY_MISMATCH');
  }
  const actualSource = actual.source || actual.transport;
  const declaredSource = declared.source || declared.transport;
  if (typeof actualSource !== 'string' || !actualSource || actualSource !== declaredSource ||
      !Number.isFinite(actual.requestedAt) || !Number.isFinite(actual.receivedAt) || actual.receivedAt < actual.requestedAt) {
    return fail('COLLECTION_INCOMPLETE');
  }
  try {
    if (JSON.stringify(envelope.candles) !== JSON.stringify(freshlyCollected)) return fail('CANDLE_CONTENT_MISMATCH');
  } catch { return fail('INVALID_CANDLE_CONTENT'); }
  return { status: 'REVALIDATED', reason: null, candles: freshlyCollected };
}
