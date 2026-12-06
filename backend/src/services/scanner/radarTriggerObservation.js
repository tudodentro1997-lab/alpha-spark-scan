import { CANDLE_TIMEFRAME_MS, getCandleCloseTime, getCandleOpenTime, inspectCandleSeries } from '../analysis/candleIntegrity.js';
import { evaluateRadarMovement } from './radarMovementObservation.js';
import { recheckInputFreshness } from '../analysis/marketDataContract.js';
import { assessRadarQuote } from './radarQuoteObservation.js';
import { assessRadarPlanAtQuote } from './radarPlanQuoteDiagnostic.js';

const INTERVAL = CANDLE_TIMEFRAME_MS['5m'];
const GRACE_MS = 60_000;
const result = status => ({ version: 'radar-trigger-observation-v1', status, operational: false, entryStatus: 'NOT_EVALUATED', validUntil: 0 });

// Evidence of a technical trigger is never an entry or an order authorization.
export function assessRadarTrigger({ entry, movement, candles, hybridDecision, qualityAllowed, analysis, phase, asOf } = {}) {
  if (phase !== 'trigger' || hybridDecision?.phase !== 'trigger' || hybridDecision?.allowed !== true || qualityAllowed !== true) return result('NOT_CONFIRMED');
  const identity = movement?.identity;
  const source = candles?.collection;
  const direction = entry?.initialThesis?.direction;
  if (!entry?._id || !entry.opportunityId || !entry.initialThesis?.snapshotId || !['LONG', 'SHORT'].includes(direction) ||
      entry.marketType !== 'spot' || direction !== 'LONG' || hybridDecision.signal !== direction ||
      hybridDecision.marketType !== entry.marketType || !['FULL', 'SCOUT'].includes(hybridDecision.executionMode) ||
      analysis?.rawSignal !== direction || analysis?.dataQualityGate?.executionAllowed !== true ||
      analysis?.inputDataQuality?.executionAllowed !== true || recheckInputFreshness(analysis, asOf).length > 0 ||
      movement?.status !== 'MOVEMENT_FAVORABLE' ||
      movement.version !== 'radar-movement-observation-v1' || movement.operational !== false ||
      movement.confirmation !== 'NOT_EVALUATED' || movement.entryStatus !== 'NOT_EVALUATED' ||
      !Number.isFinite(movement.directionalChangePct) || movement.directionalChangePct <= 0 ||
      !Number.isFinite(movement.priceChangePct) ||
      (direction === 'LONG' ? movement.priceChangePct : -movement.priceChangePct) !== movement.directionalChangePct ||
      movement.opportunityId !== entry.opportunityId ||
      movement.detectionSnapshotId !== entry.initialThesis.snapshotId || !movement.snapshotId || movement.direction !== direction ||
      !Number.isFinite(asOf) || !Number.isFinite(movement.lastClosedAt) || movement.lastClosedAt > asOf ||
      !Number.isFinite(movement.validUntil) || movement.validUntil <= asOf ||
      movement.validUntil > movement.lastClosedAt + CANDLE_TIMEFRAME_MS['15m'] + GRACE_MS ||
      !identity || identity.exchange !== entry.exchange || identity.marketType !== entry.marketType || identity.symbol !== entry.symbol ||
      identity.timeframe !== '15m' || !Array.isArray(candles) || !source || source.timeframe !== '5m' ||
      source.exchange !== entry.exchange || source.marketType !== entry.marketType || source.symbol !== entry.symbol ||
      !Number.isFinite(source.receivedAt) || source.receivedAt > asOf) return result('DATA_UNAVAILABLE');
  if (candles.some(c => c?.isClosed === true && (getCandleOpenTime(c) == null || getCandleCloseTime(c, '5m') == null))) return result('DATA_UNAVAILABLE');
  const closed = candles.filter(c => c?.isClosed === true && getCandleCloseTime(c, '5m') <= asOf);
  if (!closed.length) return result('DATA_UNAVAILABLE');
  const integrity = inspectCandleSeries(closed, '5m', asOf);
  const row = analysis.inputDataQuality.timeframes?.['5m'];
  if (!integrity.executionSafe || closed.some(c => getCandleCloseTime(c, '5m') - getCandleOpenTime(c) !== INTERVAL) ||
      !Number.isFinite(integrity.lastCloseTime) || integrity.lastCloseTime < movement.lastClosedAt ||
      asOf - integrity.lastCloseTime > INTERVAL + GRACE_MS ||
      row?.integritySafe !== true || row?.identityValid !== true || row?.absoluteFresh !== true || row?.lastClosedAt !== integrity.lastCloseTime) {
    return result('DATA_UNAVAILABLE');
  }
  return { version: 'radar-trigger-observation-v1', status: 'TECHNICAL_TRIGGER_OBSERVED', opportunityId: entry.opportunityId,
    detectionSnapshotId: entry.initialThesis.snapshotId, movementSnapshotId: movement.snapshotId,
    identity: { exchange: entry.exchange, marketType: entry.marketType, symbol: entry.symbol }, direction,
    triggerTimeframe: '5m', triggerClosedAt: integrity.lastCloseTime,
    validUntil: Math.min(integrity.lastCloseTime + INTERVAL + GRACE_MS, movement.validUntil),
    mode: hybridDecision.executionMode, operational: false, entryStatus: 'NOT_EVALUATED' };
}

export async function persistRadarTrigger({ entry, model, requestStartedAt, asOf = Date.now(), ...input } = {}) {
  if (!entry?._id || !entry.opportunityId || !model || !Number.isFinite(requestStartedAt) || requestStartedAt > asOf) return { stored: false, status: 'DATA_UNAVAILABLE' };
  let evaluated = assessRadarTrigger({ ...input, entry, asOf });
  if (evaluated.status === 'TECHNICAL_TRIGGER_OBSERVED' &&
      (!Number.isFinite(input.candles?.collection?.receivedAt) || input.candles.collection.receivedAt < requestStartedAt)) {
    evaluated = result('DATA_UNAVAILABLE');
  }
  const quote = evaluated.status === 'TECHNICAL_TRIGGER_OBSERVED'
    ? assessRadarQuote({ entry, trigger: evaluated, ticker: input.ticker, timing: input.tickerTiming, asOf }) : null;
  const planDiagnostic = quote?.status === 'QUOTE_OBSERVED'
    ? assessRadarPlanAtQuote({ entry, movement: input.movement, trigger: evaluated, quote,
      hybridDecision: input.hybridDecision, analysis: input.analysis, executionPlan: input.executionPlan, asOf }) : null;
  const observation = { ...evaluated, opportunityId: entry.opportunityId, requestStartedAt, evaluatedAt: asOf, quote, planDiagnostic };
  if (Number(entry.triggerObservation?.requestStartedAt) >= requestStartedAt) return { stored: false, status: 'ALREADY_PROCESSED' };
  const saved = await model.updateOne({ _id: entry._id, opportunityId: entry.opportunityId, status: 'MONITORING',
    $or: [{ 'triggerObservation.requestStartedAt': { $exists: false } }, { 'triggerObservation.requestStartedAt': null },
      { 'triggerObservation.requestStartedAt': { $lt: requestStartedAt } }] }, { $set: { triggerObservation: observation } });
  return { stored: saved?.modifiedCount === 1, status: saved?.modifiedCount === 1 ? observation.status : 'SUPERSEDED' };
}

export async function observeRadarTrigger({ entry, symbol, marketType, phase, klines5m, klines15m, ticker, scannerDataQuality, hybridDecision, qualityAllowed, analysis, executionPlan, model, asOf = Date.now() } = {}) {
  if (phase !== 'trigger') return { stored: false, status: 'NOT_TRIGGER_PHASE' };
  const identity = { exchange: String(entry?.exchange || '').toLowerCase(), marketType, symbol, timeframe: '15m' };
  const movement = evaluateRadarMovement({ thesis: entry?.initialThesis, opportunityId: entry?.opportunityId,
    candles: klines15m, identity, collection: klines15m?.collection, asOf });
  return persistRadarTrigger({ entry, movement, candles: klines5m, ticker, tickerTiming: scannerDataQuality?.timings?.ticker,
    hybridDecision, qualityAllowed, analysis, executionPlan, phase,
    requestStartedAt: scannerDataQuality?.timings?.['5m']?.requestedAt, asOf, model });
}
