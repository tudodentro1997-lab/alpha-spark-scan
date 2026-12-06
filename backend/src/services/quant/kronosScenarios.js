import { CANDLE_TIMEFRAME_MS } from '../analysis/candleIntegrity.js';
import { decodeSnapshot } from './snapshot.js';
import { createHash } from 'node:crypto';

// Experimental noise-and-cost threshold; this is not a calibrated probability.
export const DEFAULT_NEUTRAL_RETURN = 0.001;
// Experimental only; compare a close-to-close reversal with the snapshot's ATR14.
export const PATH_COUNTER_MOVE_ATR_FACTOR = 0.5;

export function kronosHorizonMinutes(timeframe, candles = 24) {
  if (!['5m', '15m', '1h', '4h'].includes(timeframe) || !Number.isInteger(candles) || candles < 1 || candles > 512) {
    throw new Error('INVALID_KRONOS_HORIZON');
  }
  return CANDLE_TIMEFRAME_MS[timeframe] * candles / 60_000;
}

function finitePositive(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function validPlanGeometry(direction, entry, stop, targets) {
  if (!['LONG', 'SHORT'].includes(direction) || !finitePositive(entry) || !finitePositive(stop) ||
      !Array.isArray(targets) || !finitePositive(targets[0]) ||
      !(direction === 'LONG' ? stop < entry && entry < targets[0] : targets[0] < entry && entry < stop)) return false;
  return targets.every((value, index) => value == null ? targets.slice(index + 1).every(next => next == null)
    : finitePositive(value) && (index === 0 || (finitePositive(targets[index - 1]) && (direction === 'LONG' ? value > targets[index - 1] : value < targets[index - 1]))));
}

export function validateKronosSnapshot(envelope, { now = Date.now(), minimumCandles = 512, mode = 'LIVE_OBSERVER', referenceTime } = {}) {
  const snapshot = decodeSnapshot(envelope);
  const interval = CANDLE_TIMEFRAME_MS[snapshot.timeframe];
  if (!['spot', 'futures'].includes(snapshot.market) || !['5m', '15m', '1h', '4h'].includes(snapshot.timeframe) || !interval) {
    throw new Error('UNSUPPORTED_MARKET_OR_TIMEFRAME');
  }
  if (!Number.isInteger(minimumCandles) || minimumCandles < 512 || snapshot.candles.length < minimumCandles) {
    throw new Error('INSUFFICIENT_CANDLES');
  }
  const last = snapshot.candles.at(-1);
  if (last.time % interval !== 0) throw new Error('MISALIGNED_CANDLE');
  for (const candle of snapshot.candles) {
    if (candle.time % interval !== 0) throw new Error('MISALIGNED_CANDLE');
  }
  const closedAt = last.time + interval;
  if (!['LIVE_OBSERVER', 'RESEARCH'].includes(mode) || !Number.isFinite(now)) throw new Error('INVALID_SNAPSHOT_POLICY');
  const comparisonTime = mode === 'RESEARCH' ? referenceTime : now;
  if (!Number.isFinite(comparisonTime) || comparisonTime > now || closedAt > comparisonTime ||
      (mode === 'LIVE_OBSERVER' && comparisonTime >= closedAt + interval)) throw new Error('STALE_OR_FUTURE_SNAPSHOT');
  return { snapshot, lastClosedAt: closedAt, validUntil: closedAt + interval, referencePrice: last.close, mode };
}

function quantile(sorted, q) {
  const index = (sorted.length - 1) * q;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

// The plan comes from the isolated Andros analysis, never from the client.
export function freezeKronosPlan(input = {}, { analysisId, snapshotId, asOf } = {}) {
  if (typeof analysisId !== 'string' || !analysisId || typeof snapshotId !== 'string' || !snapshotId || !Number.isSafeInteger(asOf)) throw new Error('INVALID_PLAN_IDENTITY');
  const direction = ['LONG', 'SHORT'].includes(input.direction) ? input.direction : 'NO_TRADE';
  const entry = direction !== 'NO_TRADE' && finitePositive(input.entry) ? input.entry : null;
  const stop = direction !== 'NO_TRADE' && finitePositive(input.stop) ? input.stop : null;
  const rawTargets = direction !== 'NO_TRADE' && Array.isArray(input.targets) ? input.targets.slice(0, 3) : [];
  const targets = Object.freeze(rawTargets.map(value => finitePositive(value) ? value : null));
  const invalidTarget = rawTargets.some(value => value != null && !finitePositive(value));
  const geometryValid = !invalidTarget && validPlanGeometry(direction, entry, stop, targets);
  const plan = Object.freeze({ direction, entry, stop, targets, geometryValid, entryType: 'UNKNOWN',
    score: typeof input.score === 'number' && Number.isFinite(input.score) ? input.score : null,
    stage: typeof input.stage === 'string' ? input.stage : null, asOf });
  const planHash = createHash('sha256').update(JSON.stringify({ version: 1, analysisId, snapshotId, plan })).digest('hex');
  return Object.freeze({ plan, planHash });
}

// Close observations do not imply intrabar touches, fills or trade outcomes.
export function compareClosePathsToPlan(paths, summary, plan, referencePrice) {
  const horizon = summary?.trajectory?.length;
  if (!finitePositive(referencePrice) || !Array.isArray(paths) || !Number.isInteger(horizon) || horizon < 1) throw new Error('INVALID_SCENARIO_INPUT');
  const valid = paths.filter(path => Array.isArray(path) && path.length === horizon && path.every(finitePositive));
  if (!valid.length || valid.length !== summary.valid) throw new Error('INVALID_SCENARIO_INPUT');
  const direction = plan?.direction;
  const directional = direction === 'LONG' || direction === 'SHORT';
  const planUsable = plan?.geometryValid === true && validPlanGeometry(direction, plan.entry, plan.stop, plan.targets);
  const favorable = directional ? valid.filter(path => direction === 'LONG'
    ? path.at(-1) / referencePrice - 1 > summary.neutralReturn
    : path.at(-1) / referencePrice - 1 < -summary.neutralReturn) : [];
  const pullbacks = favorable.filter(path => path.slice(0, -1).some(price => direction === 'LONG' ? price < referencePrice : price > referencePrice));
  const terminal = summary.trajectory.at(-1);
  const terminalBand = price => price < terminal.p10 ? 'BELOW_P10' : price > terminal.p90 ? 'ABOVE_P90' : 'WITHIN_P10_P90';
  const targets = planUsable ? plan.targets.filter(finitePositive).map(price => ({
    price, distancePct: (price / referencePrice - 1) * 100,
    terminalBand: terminalBand(price),
    closeAtOrBeyond: { count: valid.filter(path => path.some(value => direction === 'LONG' ? value >= price : value <= price)).length, denominator: valid.length }
  })) : [];
  const stop = planUsable ? { price: plan.stop, distancePct: (plan.stop / referencePrice - 1) * 100,
    terminalBand: terminalBand(plan.stop), closeAtOrBeyond: { count: valid.filter(path => path.some(value => direction === 'LONG' ? value <= plan.stop : value >= plan.stop)).length, denominator: valid.length } } : null;
  return { dataMode: 'CLOSE_ONLY', intrabarOutcomes: 'UNAVAILABLE_CLOSE_ONLY',
    sameDirection: directional ? { count: favorable.length, denominator: valid.length } : null,
    pullback: directional ? { count: pullbacks.length, denominator: favorable.length, definition: 'CLOSE_AGAINST_REFERENCE_BEFORE_TERMINAL' } : null,
    terminal: { median: terminal.median, p10: terminal.p10, p90: terminal.p90 }, targets, stop,
    stopDistancePct: planUsable ? (plan.stop / referencePrice - 1) * 100 : null };
}

export function summarizeKronosPaths(paths, { referencePrice, horizon, requestedCount, neutralReturn = DEFAULT_NEUTRAL_RETURN } = {}) {
  if (!finitePositive(referencePrice) || !Number.isInteger(horizon) || horizon < 1 || horizon > 512 ||
      !Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 1000 ||
      !Number.isFinite(neutralReturn) || neutralReturn < 0 || neutralReturn >= 1 ||
      !Array.isArray(paths) || paths.length > requestedCount) throw new Error('INVALID_SCENARIO_INPUT');

  const valid = paths.filter(path => Array.isArray(path) && path.length === horizon && path.every(finitePositive));
  if (!valid.length) throw new Error('NO_VALID_TRAJECTORIES');
  const terminal = valid.map(path => path.at(-1) / referencePrice - 1).sort((a, b) => a - b);
  const counts = { up: 0, down: 0, sideways: 0 };
  for (const value of terminal) {
    if (value > neutralReturn) counts.up += 1;
    else if (value < -neutralReturn) counts.down += 1;
    else counts.sideways += 1;
  }
  const trajectory = Array.from({ length: horizon }, (_, index) => {
    const values = valid.map(path => path[index]).sort((a, b) => a - b);
    return { median: quantile(values, 0.5), p10: quantile(values, 0.1), p90: quantile(values, 0.9) };
  });
  return {
    requested: requestedCount,
    generated: paths.length,
    valid: valid.length,
    rejected: paths.length - valid.length,
    counts,
    proportions: Object.fromEntries(Object.entries(counts).map(([key, count]) => [key, count / valid.length])),
    terminalMedianReturn: quantile(terminal, 0.5),
    terminalReturnP10: quantile(terminal, 0.1),
    terminalReturnP90: quantile(terminal, 0.9),
    dispersion: quantile(terminal, 0.9) - quantile(terminal, 0.1),
    neutralReturn,
    trajectory
  };
}

// Describes ordered closes, never highs/lows, fills or intrabar outcomes.
export function interpretKronosPaths(paths, summary, { referencePrice, atr, plan } = {}) {
  const horizon = summary?.trajectory?.length;
  if (!finitePositive(referencePrice) || !Array.isArray(paths) || !Number.isInteger(horizon) || horizon < 1 ||
      !Number.isFinite(summary.neutralReturn) || summary.neutralReturn < 0 || summary.neutralReturn >= 1) throw new Error('INVALID_SCENARIO_INPUT');
  const valid = paths.filter(path => Array.isArray(path) && path.length === horizon && path.every(finitePositive));
  if (!valid.length || valid.length !== summary.valid) throw new Error('INVALID_SCENARIO_INPUT');
  if (!finitePositive(atr)) return { version: 1, status: 'UNAVAILABLE', reason: 'ATR_UNAVAILABLE', dataMode: 'CLOSE_ONLY' };

  const threshold = Math.max(atr * PATH_COUNTER_MOVE_ATR_FACTOR, referencePrice * summary.neutralReturn);
  const terminalRangeAtr = (summary.trajectory.at(-1).p90 - summary.trajectory.at(-1).p10) / atr;
  const unavailable = { version: 1, status: 'UNAVAILABLE', reason: 'NUMERIC_RANGE', dataMode: 'CLOSE_ONLY' };
  if (!finitePositive(threshold) || !Number.isFinite(threshold / referencePrice * 100) || !Number.isFinite(terminalRangeAtr) ||
      valid.some(path => path.some(price => !Number.isFinite(price / referencePrice)))) return unavailable;
  const collect = sign => {
    const selected = valid.filter(path => sign * (path.at(-1) / referencePrice - 1) > summary.neutralReturn);
    const adverseSteps = [], recoverySteps = [], favorableSteps = [], depths = [];
    let withRecovery = 0, withoutRecovery = 0, noCounterMove = 0;
    for (const path of selected) {
      let peak = 0, maxAdverse = 0, adverseStep = null, recoveryStep = null, trough = 0, favorableStep = null;
      path.forEach((price, index) => {
        const value = sign * (price - referencePrice);
        if (favorableStep === null && value > referencePrice * summary.neutralReturn) favorableStep = index + 1;
        peak = Math.max(peak, value);
        if (index < horizon - 1) maxAdverse = Math.max(maxAdverse, peak - value);
        if (adverseStep === null && index < horizon - 1 && peak - value >= threshold) {
          adverseStep = index + 1;
          trough = value;
        } else if (adverseStep !== null && recoveryStep === null) {
          trough = Math.min(trough, value);
          if (value - trough >= threshold) recoveryStep = index + 1;
        }
      });
      if (!Number.isFinite(maxAdverse / atr)) return null;
      depths.push(maxAdverse / atr);
      if (favorableStep !== null) favorableSteps.push(favorableStep);
      if (adverseStep === null) noCounterMove++;
      else {
        adverseSteps.push(adverseStep);
        if (recoveryStep === null) withoutRecovery++;
        else { withRecovery++; recoverySteps.push(recoveryStep); }
      }
    }
    const median = values => values.length ? quantile(values.sort((a, b) => a - b), 0.5) : null;
    return { denominator: selected.length, withRecovery, withoutRecovery, noCounterMove,
      medianMaxCounterMoveAtr: median(depths), medianFirstCounterMoveStep: median(adverseSteps),
      medianRecoveryStep: median(recoverySteps), medianFirstFavorableStep: median(favorableSteps) };
  };
  const up = collect(1), down = collect(-1);
  if (!up || !down) return unavailable;
  let invalidationProximity = null;
  if (plan?.geometryValid === true && validPlanGeometry(plan.direction, plan.entry, plan.stop, plan.targets)) {
    const sign = plan.direction === 'LONG' ? 1 : -1;
    const selected = valid.filter(path => sign * (path.at(-1) / referencePrice - 1) > summary.neutralReturn);
    let closedAtOrBeyond = 0, approachedWithoutBreach = 0;
    for (const path of selected) {
      const distances = path.slice(0, -1).map(price => sign * (price - plan.stop));
      if (distances.some(distance => distance <= 0)) closedAtOrBeyond++;
      else if (distances.some(distance => distance <= threshold)) approachedWithoutBreach++;
    }
    invalidationProximity = { denominator: selected.length, closedAtOrBeyond, approachedWithoutBreach,
      neither: selected.length - closedAtOrBeyond - approachedWithoutBreach, scope: 'PRE_TERMINAL_CLOSES' };
  }
  return { version: 1, status: 'AVAILABLE', dataMode: 'CLOSE_ONLY', valid: valid.length,
    atrPeriod: 14, atr, threshold, thresholdPct: threshold / referencePrice * 100,
    thresholdAtrFactor: PATH_COUNTER_MOVE_ATR_FACTOR, neutralReturn: summary.neutralReturn,
    terminalRangeAtr, up, down, sideways: summary.counts.sideways, invalidationProximity };
}

// OHLC ranges cannot reveal intrabar ordering. Never claim a fill from the bar
// in which entry and an exit can both be touched.
export function classifyProjectedOutcome(candles, { direction, entry, stop, target } = {}) {
  if (!['LONG', 'SHORT'].includes(direction) || ![entry, stop, target].every(finitePositive) ||
      (direction === 'LONG' ? !(stop < entry && entry < target) : !(target < entry && entry < stop)) ||
      !Array.isArray(candles) || !candles.length) throw new Error('INVALID_PROJECTED_PLAN');
  let entered = false;
  for (const candle of candles) {
    if (!candle || ![candle.open, candle.high, candle.low, candle.close].every(finitePositive) ||
        candle.high < Math.max(candle.open, candle.close, candle.low) ||
        candle.low > Math.min(candle.open, candle.close)) throw new Error('INVALID_PROJECTED_CANDLE');
    const entryHit = candle.low <= entry && candle.high >= entry;
    const targetHit = direction === 'LONG' ? candle.high >= target : candle.low <= target;
    const stopHit = direction === 'LONG' ? candle.low <= stop : candle.high >= stop;
    if (!entered) {
      if (!entryHit) continue;
      entered = true;
      if (targetHit || stopHit) return 'AMBIGUOUS';
      continue;
    }
    if (targetHit && stopHit) return 'AMBIGUOUS';
    if (targetHit) return 'TARGET_FIRST';
    if (stopHit) return 'STOP_FIRST';
  }
  return entered ? 'NEITHER' : 'ENTRY_NOT_REACHED';
}

export function compareKronosDirection(direction, summary, { dominantThreshold = 0.6 } = {}) {
  if (!summary?.proportions || !['LONG', 'SHORT'].includes(direction)) return 'UNAVAILABLE';
  if (!Number.isFinite(dominantThreshold) || dominantThreshold <= 0.5 || dominantThreshold > 1) throw new Error('INVALID_CONVERGENCE_THRESHOLD');
  const { up, down } = summary.proportions;
  if (![up, down].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) return 'UNAVAILABLE';
  if (up >= dominantThreshold) return direction === 'LONG' ? 'ALIGNED' : 'DIVERGENT';
  if (down >= dominantThreshold) return direction === 'SHORT' ? 'ALIGNED' : 'DIVERGENT';
  return 'INCONCLUSIVE';
}
