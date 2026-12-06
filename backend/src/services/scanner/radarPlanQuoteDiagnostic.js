import { authorizeTriggeredExecution, validateExecutionAuthority } from '../analysis/executionDecision.js';
import { isPlanEntryRangeValid } from '../analysis/planPriceReferences.js';

const unavailable = status => ({ version: 'radar-plan-quote-diagnostic-v1', status, operational: false,
  entryStatus: 'NOT_EVALUATED', feesIncluded: false, slippageIncluded: false, validUntil: 0 });
const positive = value => {
  if (!['number', 'string'].includes(typeof value) || (typeof value === 'string' && !value.trim())) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// Financial values here are diagnostics only. No user-level risk guard or order is evaluated.
export function assessRadarPlanAtQuote({ entry, movement, trigger, quote, hybridDecision, analysis, executionPlan, asOf } = {}) {
  const id = { exchange: entry?.exchange, marketType: entry?.marketType, symbol: entry?.symbol };
  const sameIdentity = value => value && value.exchange === id.exchange && value.marketType === id.marketType && value.symbol === id.symbol;
  const clock = Date.now();
  if (!entry?._id || !entry.opportunityId || id.marketType !== 'spot' || !entry.initialThesis?.snapshotId ||
      entry.initialThesis.direction !== 'LONG' || !sameIdentity(analysis?.analysisIdentity) || analysis?.marketType !== id.marketType ||
      !trigger || trigger.status !== 'TECHNICAL_TRIGGER_OBSERVED' || trigger.operational !== false || trigger.entryStatus !== 'NOT_EVALUATED' ||
      trigger.opportunityId !== entry.opportunityId || trigger.detectionSnapshotId !== entry.initialThesis.snapshotId ||
      !sameIdentity(trigger.identity) || trigger.direction !== 'LONG' || !['FULL', 'SCOUT'].includes(trigger.mode) ||
      !hybridDecision || hybridDecision.allowed !== true || hybridDecision.phase !== 'trigger' || hybridDecision.signal !== 'LONG' ||
      hybridDecision.marketType !== 'spot' || hybridDecision.executionMode !== trigger.mode ||
      !movement || movement.status !== 'MOVEMENT_FAVORABLE' || movement.operational !== false || movement.direction !== 'LONG' ||
      movement.confirmation !== 'NOT_EVALUATED' || movement.entryStatus !== 'NOT_EVALUATED' ||
      movement.opportunityId !== entry.opportunityId || movement.detectionSnapshotId !== trigger.detectionSnapshotId ||
      movement.snapshotId !== trigger.movementSnapshotId || !sameIdentity(movement.identity) ||
      !quote || quote.version !== 'radar-quote-observation-v1' || quote.status !== 'QUOTE_OBSERVED' ||
      quote.operational !== false || quote.entryStatus !== 'NOT_EVALUATED' || quote.opportunityId !== entry.opportunityId ||
      quote.detectionSnapshotId !== trigger.detectionSnapshotId || quote.movementSnapshotId !== movement.snapshotId || !sameIdentity(quote.identity) ||
      !Number.isFinite(asOf) || !Number.isFinite(trigger.triggerClosedAt) || trigger.triggerClosedAt > asOf ||
      !Number.isFinite(trigger.validUntil) || trigger.validUntil <= asOf || trigger.validUntil > trigger.triggerClosedAt + 360_000 ||
      !Number.isFinite(movement.validUntil) || movement.validUntil <= asOf ||
      !Number.isFinite(quote.eventAt) || !Number.isFinite(quote.receivedAt) ||
      quote.eventAt < trigger.triggerClosedAt || quote.eventAt > quote.receivedAt || quote.receivedAt > asOf ||
      !Number.isFinite(quote.validUntil) || quote.validUntil <= asOf || quote.validUntil <= clock ||
      quote.validUntil > quote.eventAt + 15_000 || quote.validUntil > trigger.validUntil || quote.validUntil > movement.validUntil ||
      !Array.isArray(analysis?.inputDataQuality?.requiredTimeframes) || !analysis.inputDataQuality.requiredTimeframes.length) {
    return unavailable('DATA_UNAVAILABLE');
  }
  const ask = positive(quote.ask), bid = positive(quote.bid);
  if (ask == null || bid == null || ask < bid) return unavailable('DATA_UNAVAILABLE');
  let authorized;
  try { authorized = authorizeTriggeredExecution(analysis, hybridDecision, executionPlan || {}); } catch { return unavailable('PLAN_UNAVAILABLE'); }
  if (!validateExecutionAuthority(authorized, trigger.mode).allowed) return unavailable('PLAN_NOT_AUTHORIZED');
  const plan = authorized.tradePlan;
  const planned = positive(plan?.entry?.price), stop = positive(plan?.stop?.price), target = positive(plan?.targets?.[0]?.price);
  const bottom = positive(plan?.entry?.zone?.bottom), top = positive(plan?.entry?.zone?.top);
  if (!isPlanEntryRangeValid('LONG', { low:bottom, high:top, stop, target }) || planned == null || planned < bottom || planned > top ||
      plan?.targets?.[0]?.executable !== true) return unavailable('PLAN_UNAVAILABLE');
  if (ask <= stop) return unavailable('STOP_LEVEL_REACHED');
  if (ask >= target) return unavailable('TARGET_REACHED');
  const originalTarget = positive(entry.initialThesis.levels?.takeProfit1);
  const originalPrice = positive(entry.initialThesis.price);
  if (originalTarget == null || originalPrice == null || originalTarget <= originalPrice || !Number.isFinite(movement.highestFullClosedCandle)) return unavailable('HISTORY_INCOMPLETE');
  if (ask >= originalTarget || movement.highestFullClosedCandle >= originalTarget) return unavailable('ORIGINAL_TARGET_TOUCHED');
  if (movement.initialPartialCandleExcluded !== false) return unavailable('HISTORY_INCOMPLETE');
  if (ask < bottom || ask > top) return unavailable('PRICE_OUTSIDE_ZONE');
  return { version: 'radar-plan-quote-diagnostic-v1', status: 'DIAGNOSTIC_AVAILABLE', opportunityId: entry.opportunityId,
    detectionSnapshotId: trigger.detectionSnapshotId, movementSnapshotId: trigger.movementSnapshotId,
    identity: id, direction: 'LONG', mode: trigger.mode, quoteEventAt: quote.eventAt, validUntil: quote.validUntil,
    entryZone: { bottom, top }, plannedEntry: planned, stop, target, targetSource: plan.targets[0].source,
    ask, riskRewardAtAsk: (target - ask) / (ask - stop), operational: false, entryStatus: 'NOT_EVALUATED',
    feesIncluded: false, slippageIncluded: false };
}
