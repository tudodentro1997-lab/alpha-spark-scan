import crypto from 'crypto';
import { CANDLE_TIMEFRAME_MS } from '../analysis/candleIntegrity.js';

export function normalizeRadarExchange(exchange = 'binance') {
  return String(exchange || 'binance').trim().toLowerCase() || 'binance';
}

export function buildRadarIdentity({ exchange = 'binance', symbol, marketType = 'futures' } = {}) {
  return {
    exchange: normalizeRadarExchange(exchange),
    symbol: String(symbol || '').trim().toUpperCase(),
    marketType: String(marketType || 'futures').trim().toLowerCase() === 'spot' ? 'spot' : 'futures'
  };
}

export function hasConflictingRadarDirection(entry = {}, direction) {
  const requested = String(direction || '').toUpperCase();
  if (!['LONG', 'SHORT'].includes(requested)) return false;
  const stored = [entry.signal, entry.firstDetectedSignal, entry.initialThesis?.direction,
    entry.frozen15mThesis?.direction, entry.data?.frozen15mThesis?.direction];
  return stored.some(value => {
    const previous = String(value || '').toUpperCase();
    return ['LONG', 'SHORT'].includes(previous) && previous !== requested;
  });
}

export async function recoverDuplicateRadarCreate(error, identity, model) {
  if (error?.code !== 11000) throw error;
  const existing = await model.findOne(identity);
  if (!existing) throw error;
  return existing;
}

function positiveNumber(value) {
  if (!['number', 'string'].includes(typeof value) || (typeof value === 'string' && !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function buildInitialRadarThesis({ opportunityId, snapshotId, detectedAt, price, direction, officialDirection, timeframe, plan, analysis, identity } = {}) {
  const parsedTime = detectedAt == null ? NaN : new Date(detectedAt).getTime();
  const normalizedDirection = ['LONG', 'SHORT'].includes(direction) ? direction : null;
  const levels = plan?.levels || {};
  const sourceTimeframe = String(analysis?.executionTF || '').toLowerCase();
  const quality = analysis?.inputDataQuality;
  const row = quality?.timeframes?.[sourceTimeframe];
  const sourceTime = typeof row?.lastClosedAt === 'number' ? row.lastClosedAt : NaN;
  const analysisPrice = positiveNumber(analysis?.analysisPrice);
  const sourceDuration = CANDLE_TIMEFRAME_MS[sourceTimeframe];
  const baselineVerified = !!identity && !!quality && !!sourceDuration && !!analysisPrice && analysisPrice === positiveNumber(price) &&
    String(quality.exchange || '').toLowerCase() === String(identity.exchange || '').toLowerCase() &&
    String(quality.marketType || '').toLowerCase() === String(identity.marketType || '').toLowerCase() &&
    String(quality.symbol || '').toUpperCase() === String(identity.symbol || '').toUpperCase() &&
    row?.identityValid === true && row?.integritySafe === true && row?.absoluteFresh === true &&
    Number.isFinite(sourceTime) && Number.isFinite(parsedTime) && sourceTime <= parsedTime &&
    parsedTime - sourceTime <= sourceDuration + 60_000 && Number.isFinite(row.requestedAt) &&
    Number.isFinite(row.receivedAt) && row.requestedAt <= row.receivedAt && row.receivedAt <= parsedTime;
  return {
    version: 'radar-initial-thesis-v1', opportunityId: opportunityId || null, snapshotId: snapshotId || null,
    detectedAt: Number.isFinite(parsedTime) ? new Date(parsedTime).toISOString() : null,
    price: positiveNumber(price), timeframe: timeframe || null, direction: normalizedDirection,
    identity: identity || null,
    priceSource: baselineVerified ? 'CLOSED_ANALYSIS_CANDLE' : 'UNVERIFIED',
    priceAsOf: baselineVerified ? sourceTime : null,
    priceTimeframe: baselineVerified ? sourceTimeframe : null,
    directionAuthority: normalizedDirection ? (officialDirection === normalizedDirection ? 'OFFICIAL_ANALYSIS' : 'OBSERVATION') : null,
    levels: { entry: positiveNumber(levels.entry), stopLoss: positiveNumber(levels.stopLoss),
      takeProfit1: positiveNumber(levels.takeProfit1), keyLevel: positiveNumber(levels.keyLevel),
      invalidation: positiveNumber(levels.invalidation) },
    atr: null, operational: false
  };
}

export function buildOpportunityId({ exchange, symbol, marketType, direction, route, setupType, keyLevel, detectedAt } = {}) {
  const bucket = Math.floor(new Date(detectedAt || Date.now()).getTime() / (15 * 60 * 1000));
  const key = [
    normalizeRadarExchange(exchange), String(marketType || 'futures').toLowerCase(), String(symbol || '').toUpperCase(),
    String(direction || 'NO_TRADE').toUpperCase(), String(route || 'UNKNOWN').toUpperCase(),
    String(setupType || 'UNKNOWN').toUpperCase(), Number.isFinite(Number(keyLevel)) ? Number(keyLevel).toFixed(8) : 'NO_LEVEL', bucket
  ].join('|');
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 24);
}

export function buildRadarSnapshotId({ opportunityId, observedAt = Date.now(), price } = {}) {
  return crypto.createHash('sha256')
    .update([opportunityId || 'unknown', new Date(observedAt).toISOString(), Number(price || 0).toFixed(8)].join('|'))
    .digest('hex').slice(0, 24);
}
