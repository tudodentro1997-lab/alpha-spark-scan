import { createHash } from 'node:crypto';
import { CANDLE_TIMEFRAME_MS, getCandleCloseTime, getCandleOpenTime, inspectCandleSeries } from '../analysis/candleIntegrity.js';

const TIMEFRAME = '15m';
const INTERVAL = CANDLE_TIMEFRAME_MS[TIMEFRAME];
const GRACE_MS = 60_000;
const unavailable = status => ({ version: 'radar-movement-observation-v1', status, operational: false, entryStatus: 'NOT_EVALUATED' });
const candleValues = c => [getCandleOpenTime(c), getCandleCloseTime(c, TIMEFRAME), Number(c.open), Number(c.high), Number(c.low), Number(c.close), Number(c.volume)];
const candleHash = c => createHash('sha256').update(JSON.stringify(candleValues(c))).digest('hex');

function continueMovement({ checkpoint, thesis, opportunityId, candles, identity, collection, asOf }) {
  const prior = checkpoint?.observation;
  if (!prior || checkpoint.version !== 'radar-movement-checkpoint-v1' || prior.operational !== false ||
      prior.entryStatus !== 'NOT_EVALUATED' || prior.opportunityId !== opportunityId || prior.detectionSnapshotId !== thesis?.snapshotId ||
      prior.direction !== thesis?.direction || prior.detectionPrice !== thesis?.price ||
      prior.baselinePriceAsOf !== thesis?.priceAsOf || prior.baselinePriceTimeframe !== thesis?.priceTimeframe ||
      prior.identity?.exchange !== identity.exchange || prior.identity?.marketType !== identity.marketType || prior.identity?.symbol !== identity.symbol ||
      !Number.isFinite(prior.lastClosedAt) || prior.lastClosedAt > asOf || !Number.isInteger(prior.closedCandlesSinceDetection) || prior.closedCandlesSinceDetection < 1 ||
      !Number.isFinite(prior.highestFullClosedCandle) || !Number.isFinite(prior.lowestFullClosedCandle) ||
      !/^[a-f0-9]{64}$/.test(prior.snapshotId || '') || !/^[a-f0-9]{64}$/.test(checkpoint.lastCandleHash || '')) return null;
  const closed = candles.filter(c => c?.isClosed === true && getCandleOpenTime(c) >= prior.lastClosedAt - INTERVAL &&
    getCandleCloseTime(c, TIMEFRAME) <= asOf);
  const anchor = closed[0];
  if (!anchor || getCandleCloseTime(anchor, TIMEFRAME) !== prior.lastClosedAt || candleHash(anchor) !== checkpoint.lastCandleHash || closed.length < 2) return null;
  const integrity = inspectCandleSeries(closed, TIMEFRAME, asOf);
  if (!integrity.executionSafe || integrity.gapCount || asOf - integrity.lastCloseTime > INTERVAL + GRACE_MS ||
      closed.some(c => getCandleCloseTime(c, TIMEFRAME) - getCandleOpenTime(c) !== INTERVAL)) return null;
  const added = closed.slice(1), last = added.at(-1), close = Number(last.close);
  const change = (close - thesis.price) / thesis.price * 100;
  const directional = thesis.direction === 'SHORT' ? -change : change;
  const snapshotId = createHash('sha256').update(JSON.stringify({ previousSnapshotId: prior.snapshotId, rows: added.map(candleValues) })).digest('hex');
  return { ...prior, version: 'radar-movement-observation-v2-incremental', snapshotId, receivedAt: collection.receivedAt,
    lastClosedPrice: close, lastClosedAt: integrity.lastCloseTime, validUntil: integrity.lastCloseTime + INTERVAL + GRACE_MS,
    priceChangePct: change, directionalChangePct: directional,
    status: directional > 0 ? 'MOVEMENT_FAVORABLE' : directional < 0 ? 'MOVEMENT_ADVERSE' : 'MOVEMENT_UNCHANGED',
    closedCandlesSinceDetection: prior.closedCandlesSinceDetection + added.length,
    highestFullClosedCandle: Math.max(prior.highestFullClosedCandle, ...added.map(c => Number(c.high))),
    lowestFullClosedCandle: Math.min(prior.lowestFullClosedCandle, ...added.map(c => Number(c.low))) };
}

// This only describes observed displacement. It is not a trigger or entry decision.
export function evaluateRadarMovement({ thesis, opportunityId, candles, identity, collection, asOf } = {}) {
  const detectionAt = thesis?.detectedAt == null ? NaN : new Date(thesis.detectedAt).getTime();
  const price = thesis?.price;
  if (!thesis || !opportunityId || thesis.opportunityId !== opportunityId || !thesis.snapshotId ||
      !['LONG', 'SHORT'].includes(thesis.direction) || typeof price !== 'number' || !Number.isFinite(price) || price <= 0 ||
      thesis.priceSource !== 'CLOSED_ANALYSIS_CANDLE' || !Number.isFinite(thesis.priceAsOf) || thesis.priceAsOf > detectionAt ||
      !CANDLE_TIMEFRAME_MS[thesis.priceTimeframe] || detectionAt - thesis.priceAsOf > CANDLE_TIMEFRAME_MS[thesis.priceTimeframe] + GRACE_MS ||
      !thesis.identity || String(thesis.identity.exchange || '').toLowerCase() !== String(identity?.exchange || '').toLowerCase() ||
      String(thesis.identity.marketType || '').toLowerCase() !== String(identity?.marketType || '').toLowerCase() ||
      String(thesis.identity.symbol || '').toUpperCase() !== String(identity?.symbol || '').toUpperCase() ||
      !Number.isFinite(detectionAt) || !Number.isFinite(asOf) || asOf < detectionAt || !Array.isArray(candles) ||
      !identity || !collection || !identity.exchange || !identity.marketType || !identity.symbol ||
      identity.timeframe !== TIMEFRAME || collection.timeframe !== TIMEFRAME ||
      String(identity.exchange).toLowerCase() !== String(collection.exchange).toLowerCase() ||
      String(identity.marketType).toLowerCase() !== String(collection.marketType).toLowerCase() ||
      String(identity.symbol).toUpperCase() !== String(collection.symbol).toUpperCase() ||
      !Number.isFinite(collection.receivedAt) || collection.receivedAt > asOf) {
    return unavailable('DATA_UNAVAILABLE');
  }
  const firstOpen = Math.ceil(detectionAt / INTERVAL) * INTERVAL;
  if (candles.some(candle => candle?.isClosed === true &&
      (getCandleOpenTime(candle) == null || getCandleCloseTime(candle, TIMEFRAME) == null))) return unavailable('DATA_INVALID');
  const closed = candles.filter(candle => candle?.isClosed === true &&
    getCandleCloseTime(candle, TIMEFRAME) != null && getCandleCloseTime(candle, TIMEFRAME) <= asOf &&
    (getCandleOpenTime(candle) == null || getCandleOpenTime(candle) >= firstOpen));
  if (!closed.length) return unavailable('DATA_UNAVAILABLE');
  const integrity = inspectCandleSeries(closed, TIMEFRAME, asOf);
  if (integrity.duplicateTimestamps || integrity.outOfOrder || integrity.invalidOhlc || integrity.invalidVolume ||
      integrity.missingVolume || integrity.missingTimestamp || integrity.misalignedIntervals ||
      closed.some(c => getCandleCloseTime(c, TIMEFRAME) - getCandleOpenTime(c) !== INTERVAL)) return unavailable('DATA_INVALID');
  if (integrity.lastCloseTime > collection.receivedAt) return unavailable('DATA_INVALID');
  if (asOf - integrity.lastCloseTime > INTERVAL + GRACE_MS) return unavailable('DATA_STALE');
  if (getCandleOpenTime(closed[0]) !== firstOpen || integrity.gapCount) return unavailable('DATA_INCOMPLETE');
  const last = closed[closed.length - 1];
  const close = Number(last.close ?? last[4]);
  const change = (close - price) / price * 100;
  const directional = thesis.direction === 'SHORT' ? -change : change;
  const snapshotId = createHash('sha256').update(JSON.stringify({ identity, opportunityId, rows: closed.map(c =>
    [getCandleOpenTime(c), Number(c.open), Number(c.high), Number(c.low), Number(c.close), Number(c.volume)]) })).digest('hex');
  return {
    version: 'radar-movement-observation-v1', opportunityId, snapshotId, detectionSnapshotId: thesis.snapshotId,
    identity, receivedAt: collection.receivedAt,
    timeframe: TIMEFRAME, direction: thesis.direction, detectionPrice: price, baselinePriceAsOf: thesis.priceAsOf,
    baselinePriceTimeframe: thesis.priceTimeframe, lastClosedPrice: close,
    lastClosedAt: integrity.lastCloseTime, validUntil: integrity.lastCloseTime + INTERVAL + GRACE_MS,
    priceChangePct: change, directionalChangePct: directional,
    status: directional > 0 ? 'MOVEMENT_FAVORABLE' : directional < 0 ? 'MOVEMENT_ADVERSE' : 'MOVEMENT_UNCHANGED',
    closedCandlesSinceDetection: closed.length,
    highestFullClosedCandle: Math.max(...closed.map(c => Number(c.high ?? c[2]))),
    lowestFullClosedCandle: Math.min(...closed.map(c => Number(c.low ?? c[3]))),
    initialPartialCandleExcluded: firstOpen !== detectionAt,
    confirmation: 'NOT_EVALUATED', entryStatus: 'NOT_EVALUATED', operational: false
  };
}

export async function persistRadarMovement({ entry, candles, symbol, marketType, model, requestStartedAt, asOf = Date.now(), incremental = false } = {}) {
  const identity = { exchange: String(entry?.exchange || '').toLowerCase(), marketType: String(marketType || '').toLowerCase(),
    symbol: String(symbol || '').toUpperCase(), timeframe: TIMEFRAME };
  if (!entry?._id || !entry.opportunityId || !model || !Number.isFinite(requestStartedAt) || requestStartedAt > asOf ||
      String(entry.marketType || '').toLowerCase() !== identity.marketType ||
      String(entry.symbol || '').toUpperCase() !== identity.symbol) return { stored: false, status: 'DATA_UNAVAILABLE' };
  let evaluated = evaluateRadarMovement({ thesis: entry.initialThesis, opportunityId: entry.opportunityId,
    candles, identity, collection: candles?.collection, asOf });
  if (incremental === true && evaluated.snapshotId && entry.movementObservationCheckpoint) {
    const checkpoint = entry.movementObservationCheckpoint;
    const anchor = candles.find(c => c?.isClosed === true && getCandleCloseTime(c, TIMEFRAME) === checkpoint.observation?.lastClosedAt);
    if (!anchor || candleHash(anchor) !== checkpoint.lastCandleHash) evaluated = unavailable('DATA_INVALID');
  }
  if (incremental === true && evaluated.status === 'DATA_INCOMPLETE') {
    evaluated = continueMovement({ checkpoint: entry.movementObservationCheckpoint, thesis: entry.initialThesis,
      opportunityId: entry.opportunityId, candles, identity, collection: candles?.collection, asOf }) || evaluated;
  }
  const observation = { ...evaluated, opportunityId: entry.opportunityId || null, identity, requestStartedAt,
    evaluatedAt: asOf, validUntil: evaluated.validUntil ?? 0 };
  if (Number(entry.movementObservation?.requestStartedAt) >= requestStartedAt) return { stored: false, status: 'ALREADY_PROCESSED' };
  if (observation.snapshotId && entry.movementObservation?.snapshotId === observation.snapshotId &&
      entry.movementObservation?.validUntil >= asOf) return { stored: false, status: 'ALREADY_PROCESSED' };
  const query = { _id: entry._id, opportunityId: entry.opportunityId, status: 'MONITORING',
    $or: [{ 'movementObservation.requestStartedAt': { $exists: false } }, { 'movementObservation.requestStartedAt': null },
      { 'movementObservation.requestStartedAt': { $lt: requestStartedAt } }] };
  const set = { movementObservation: observation };
  if (incremental === true) {
    query['movementObservationCheckpoint.observation.snapshotId'] = entry.movementObservationCheckpoint?.observation?.snapshotId ?? null;
    if (observation.snapshotId && Number.isFinite(observation.lastClosedAt)) {
      const last = candles.find(c => c?.isClosed === true && getCandleCloseTime(c, TIMEFRAME) === observation.lastClosedAt);
      if (last) set.movementObservationCheckpoint = { version: 'radar-movement-checkpoint-v1', observation, lastCandleHash: candleHash(last) };
    }
  }
  const result = await model.updateOne(query, { $set: set });
  return { stored: result?.modifiedCount === 1, status: result?.modifiedCount === 1 ? observation.status : 'SUPERSEDED' };
}

export async function persistFreshRadarMovement(options = {}) {
  const { entry, model } = options;
  if (!entry?._id || !entry?.opportunityId || typeof model?.findById !== 'function') return { stored: false, status: 'DATA_UNAVAILABLE' };
  const fresh = await model.findById(entry._id).lean();
  if (!fresh || fresh.opportunityId !== entry.opportunityId || fresh.status !== 'MONITORING') {
    return { stored: false, status: 'IDENTITY_CHANGED' };
  }
  return persistRadarMovement({ ...options, entry: fresh, incremental: true });
}
