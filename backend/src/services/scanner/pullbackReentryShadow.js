import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_OUTPUT_PATH = path.resolve(__dirname, '../../../data/nexus-pullback-reentry-shadow/snapshots.jsonl');

function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function stableId(prefix, parts = []) {
  const digest = createHash('sha256')
    .update(parts.map(part => String(part ?? '')).join('|'))
    .digest('hex')
    .slice(0, 20);
  return `${prefix}_${digest}`;
}

function sideOf(analysis = {}, currentPlan = {}, previousPlan = {}) {
  const value = String(currentPlan.direction || previousPlan.direction || analysis.rawSignal || analysis.signal || '').toUpperCase();
  if (value.includes('LONG')) return 'LONG';
  if (value.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

function priceOf(analysis = {}) {
  return num(analysis.analysisPrice ?? analysis.entryPrice ?? analysis.price ?? analysis.ticker?.lastPrice, 0);
}

export function buildPullbackReentryShadowSnapshot({
  analysis = {},
  previousPlan = {},
  currentPlan = {},
  opportunityId = null,
  symbol = null,
  marketType = null,
  observedAt = Date.now()
} = {}) {
  const previousState = String(previousPlan?.state || '').toUpperCase();
  const previousWatch = previousPlan?.pullbackWatch || {};
  if (previousState !== 'WAIT_PULLBACK' && !previousWatch.requestedAt) return null;

  const observedIso = new Date(observedAt).toISOString();
  const direction = sideOf(analysis, currentPlan, previousPlan);
  const currentPrice = priceOf(analysis);
  const targetPrice = num(currentPlan?.pullbackWatch?.targetPrice, num(previousWatch.targetPrice, num(previousPlan?.levels?.entry)));
  const invalidation = num(currentPlan?.pullbackWatch?.invalidation, num(previousWatch.invalidation, num(previousPlan?.levels?.invalidation)));
  const distanceToTargetPct = currentPrice > 0 && targetPrice > 0
    ? Math.abs(currentPrice - targetPrice) / targetPrice * 100
    : null;
  const expiresAt = currentPlan?.pullbackWatch?.expiresAt || previousWatch.expiresAt || null;
  const expired = expiresAt ? Date.parse(observedIso) > Date.parse(expiresAt) : false;
  const invalidatedByPrice = direction === 'LONG' && invalidation > 0
    ? currentPrice <= invalidation
    : direction === 'SHORT' && invalidation > 0
      ? currentPrice >= invalidation
      : false;
  const invalidated = String(currentPlan?.state || '').toUpperCase() === 'INVALIDATED' || invalidatedByPrice;
  const returnedToTarget = distanceToTargetPct != null && distanceToTargetPct <= 0.6;
  const wouldReenter = ['SCOUT_READY', 'READY_TO_EXECUTE'].includes(String(currentPlan?.state || '').toUpperCase()) &&
    !expired && !invalidated;
  const stableOpportunityId = opportunityId || stableId('pullback', [
    marketType || analysis.marketType || 'unknown',
    symbol || analysis.symbol || 'UNKNOWN',
    direction,
    previousWatch.requestedAt || previousPlan.createdAt || 'unknown'
  ]);

  return {
    version: 'pullback-reentry-shadow-v1',
    opportunityId: stableOpportunityId,
    snapshotId: stableId('snapshot', [stableOpportunityId, observedIso, currentPrice, currentPlan?.state]),
    observedAt: observedIso,
    symbol: symbol || analysis.symbol || null,
    marketType: marketType || analysis.marketType || null,
    direction,
    previousState,
    currentState: currentPlan?.state || null,
    requestedAt: previousWatch.requestedAt || null,
    expiresAt,
    currentPrice: currentPrice || null,
    targetPrice: targetPrice || null,
    invalidation: invalidation || null,
    distanceToTargetPct: distanceToTargetPct == null ? null : Number(distanceToTargetPct.toFixed(4)),
    returnedToTarget,
    invalidated,
    expired,
    wouldReenter,
    operational: false,
    canExecute: false
  };
}

export function recordPullbackReentryShadowSnapshot(snapshot, outputPath = DEFAULT_OUTPUT_PATH) {
  if (!snapshot || snapshot.operational !== false) return false;
  try {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.appendFileSync(outputPath, `${JSON.stringify(snapshot)}\n`, 'utf8');
    return true;
  } catch {
    return false;
  }
}

