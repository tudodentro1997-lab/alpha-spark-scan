import { CANDLE_TIMEFRAME_MS } from '../analysis/candleIntegrity.js';
import { createHash } from 'node:crypto';

// Telemetry only. A stale or incomplete analysis cannot grant an entry.
export async function persistRadarStageObservation({ entry, analysis, model, asOf = Date.now() } = {}) {
  const requestedAt = analysis?.inputDataQuality?.analysisStartedAt;
  if (!entry?._id || !entry?.opportunityId || typeof model?.updateOne !== 'function' ||
      !Number.isFinite(requestedAt) || !Number.isFinite(asOf) || requestedAt > asOf) {
    return { stored: false, status: 'DATA_UNAVAILABLE' };
  }
  const identity = { exchange: entry.exchange, marketType: entry.marketType, symbol: entry.symbol };
  const observed = analysis?.movementStageObservation;
  const required = analysis?.inputDataQuality?.requiredTimeframes;
  const expiries = Array.isArray(required) ? required.map(tf => {
    const last = analysis.inputDataQuality.timeframes?.[tf]?.lastClosedAt;
    const duration = CANDLE_TIMEFRAME_MS[tf];
    return Number.isFinite(last) && Number.isFinite(duration) && last <= asOf ? last + duration + 60000 : null;
  }) : [];
  const validUntil = expiries.length > 0 && expiries.every(Number.isFinite) ? Math.min(...expiries) : null;
  const matchingIdentity = candidate => candidate && Object.keys(identity).every(key => identity[key] && candidate[key] === identity[key]);
  const valid = analysis?.opportunityId === entry.opportunityId && matchingIdentity(analysis.analysisIdentity) &&
    observed?.version === 'movement-stage-observation-v1' && matchingIdentity(observed.identity) &&
    observed.operational === false && observed.executionPermission === 'NOT_EVALUATED' && observed.technicalConfirmation === 'NOT_EVALUATED' &&
    ['NOT_EVALUATED', 'WAIT_PULLBACK'].includes(observed.entryCondition) &&
    ['PREPARATION', 'STARTED', 'CONTINUATION', 'EXTENDED_TREND', 'POSSIBLE_EXHAUSTION', 'REVERSAL_CANDIDATE', 'UNKNOWN'].includes(observed.stage) &&
    Number.isFinite(observed.decisionAt) &&
    observed.decisionAt >= requestedAt && observed.decisionAt <= asOf && validUntil !== null && asOf < validUntil &&
    /^[a-f0-9]{64}$/.test(observed.snapshotHash || '');
  const stageObservation = valid
    ? { ...observed, opportunityId: entry.opportunityId, status: 'AVAILABLE', requestStartedAt: requestedAt, validUntil }
    : { version: 'radar-stage-observation-v1', opportunityId: entry.opportunityId, identity, status: 'UNAVAILABLE',
        stage: null, requestStartedAt: requestedAt, validUntil: 0, operational: false, executionPermission: 'NOT_EVALUATED' };
  const fingerprint = createHash('sha256').update(JSON.stringify(stageObservation)).digest('hex');
  stageObservation.fingerprint = fingerprint;
  const query = { _id: entry._id, opportunityId: entry.opportunityId, status: 'MONITORING', ...identity,
    $or: [{ 'stageObservation.requestStartedAt': { $exists: false } }, { 'stageObservation.requestStartedAt': null },
      { 'stageObservation.requestStartedAt': { $lt: requestedAt } }] };
  const result = await model.updateOne(query, { $set: { stageObservation } });
  if (result?.modifiedCount === 1) return { stored: true, status: 'STORED' };
  const ambiguous = { version: 'radar-stage-observation-v1', opportunityId: entry.opportunityId, identity,
    status: 'UNAVAILABLE', reason: 'CONFLICTING_SAME_START', stage: null, requestStartedAt: requestedAt,
    validUntil: 0, operational: false, executionPermission: 'NOT_EVALUATED' };
  const tie = await model.updateOne({ _id: entry._id, opportunityId: entry.opportunityId, status: 'MONITORING', ...identity,
    'stageObservation.requestStartedAt': requestedAt, 'stageObservation.status': 'AVAILABLE',
    'stageObservation.fingerprint': { $ne: fingerprint } }, { $set: { stageObservation: ambiguous } });
  return { stored: false, status: tie?.modifiedCount === 1 ? 'AMBIGUOUS' : 'SUPERSEDED' };
}

export function sanitizeRadarStageForRead(asset, now = Date.now()) {
  const source = typeof asset?.toObject === 'function' ? asset.toObject() : asset;
  if (!source || typeof source !== 'object') return source;
  const result = { ...source };
  delete result.movementObservationCheckpoint;
  if (source.data && typeof source.data === 'object') {
    result.data = { ...source.data };
    delete result.data.movementStageObservation;
  }
  if (!Object.hasOwn(source, 'stageObservation')) return result;
  const observed = source.stageObservation;
  const identityMatches = observed?.identity && ['exchange', 'marketType', 'symbol'].every(key => source[key] && observed.identity[key] === source[key]);
  const valid = observed?.status === 'AVAILABLE' && observed.opportunityId === source.opportunityId && identityMatches &&
    observed.operational === false && observed.executionPermission === 'NOT_EVALUATED' &&
    observed.technicalConfirmation === 'NOT_EVALUATED' && ['NOT_EVALUATED', 'WAIT_PULLBACK'].includes(observed.entryCondition) &&
    ['PREPARATION', 'STARTED', 'CONTINUATION', 'EXTENDED_TREND', 'POSSIBLE_EXHAUSTION', 'REVERSAL_CANDIDATE', 'UNKNOWN'].includes(observed.stage) &&
    Number.isFinite(now) && Number.isFinite(observed.decisionAt) && observed.decisionAt <= now &&
    Number.isFinite(observed.validUntil) && observed.validUntil > now && /^[a-f0-9]{64}$/.test(observed.snapshotHash || '');
  result.stageObservation = valid ? observed : { status: 'UNAVAILABLE', stage: null, operational: false, executionPermission: 'NOT_EVALUATED' };
  return result;
}
