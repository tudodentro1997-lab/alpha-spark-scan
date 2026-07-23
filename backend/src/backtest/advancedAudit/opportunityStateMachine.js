import {
  OPPORTUNITY_STAGES,
  TERMINAL_OPPORTUNITY_STAGES,
  nexusScoreAction,
  normalizeAuditDirection
} from './auditTaxonomy.js';

const STAGE_ORDER = Object.freeze({
  [OPPORTUNITY_STAGES.DETECTED]: 10,
  [OPPORTUNITY_STAGES.MONITORED]: 20,
  [OPPORTUNITY_STAGES.CONFIRMED]: 30,
  [OPPORTUNITY_STAGES.RELEASED]: 40,
  [OPPORTUNITY_STAGES.FILLED]: 50,
  [OPPORTUNITY_STAGES.CLOSED]: 60
});

function nowIso(timestampMs) {
  const value = Number(timestampMs);
  return new Date(Number.isFinite(value) ? value : Date.now()).toISOString();
}

export function createOpportunityState({
  opportunityId,
  economicEventId,
  engine,
  symbol,
  direction,
  setup,
  detectedAt,
  score = 0,
  price = null
} = {}) {
  if (!opportunityId || !engine || !symbol) throw new Error('OPPORTUNITY_ID_ENGINE_SYMBOL_REQUIRED');
  return {
    opportunityId,
    economicEventId: economicEventId || opportunityId,
    engine,
    symbol,
    direction: normalizeAuditDirection(direction),
    setup: setup || 'UNCLASSIFIED',
    stage: OPPORTUNITY_STAGES.DETECTED,
    score: Number(score) || 0,
    firstDetectedAt: nowIso(detectedAt),
    firstDetectedPrice: Number(price) || null,
    lastObservedAt: nowIso(detectedAt),
    terminal: false,
    history: [{
      from: null,
      to: OPPORTUNITY_STAGES.DETECTED,
      timestamp: nowIso(detectedAt),
      reason: 'OPPORTUNITY_DETECTED',
      score: Number(score) || 0,
      price: Number(price) || null
    }]
  };
}

function chooseProgressStage(observation = {}) {
  if (observation.closed === true) return OPPORTUNITY_STAGES.CLOSED;
  if (observation.filled === true) return OPPORTUNITY_STAGES.FILLED;
  if (observation.entryReleased === true || observation.executable === true) return OPPORTUNITY_STAGES.RELEASED;
  if (observation.confirmed === true || observation.tradablePatternConfirmed === true) return OPPORTUNITY_STAGES.CONFIRMED;
  if (observation.monitored === true || observation.watchlist === true) return OPPORTUNITY_STAGES.MONITORED;
  return OPPORTUNITY_STAGES.DETECTED;
}

function chooseTerminalStage(observation = {}) {
  if (observation.invalidated === true) return OPPORTUNITY_STAGES.INVALIDATED;
  if (observation.expired === true) return OPPORTUNITY_STAGES.EXPIRED;
  if (observation.rejectedForRisk === true) return OPPORTUNITY_STAGES.REJECTED_RISK;
  if (observation.rejectedForContext === true) return OPPORTUNITY_STAGES.REJECTED_CONTEXT;
  if (observation.outcomeKnown === true && observation.executed !== true) {
    return Number(observation.missedPotentialR) > 0
      ? OPPORTUNITY_STAGES.MISSED_PROFITABLE
      : OPPORTUNITY_STAGES.IGNORED_CORRECTLY;
  }
  return null;
}

export function advanceOpportunity(state, observation = {}) {
  if (!state?.opportunityId) throw new Error('OPPORTUNITY_STATE_REQUIRED');
  if (state.terminal) return state;

  const timestamp = nowIso(observation.timestampMs);
  const terminalStage = chooseTerminalStage(observation);
  const proposed = terminalStage || chooseProgressStage(observation);
  const currentRank = STAGE_ORDER[state.stage] || 0;
  const proposedRank = STAGE_ORDER[proposed] || 0;

  if (!terminalStage && proposedRank < currentRank) {
    return {
      ...state,
      lastObservedAt: timestamp,
      history: [...state.history, {
        from: state.stage,
        to: state.stage,
        timestamp,
        reason: 'REGRESSION_IGNORED',
        requestedStage: proposed,
        score: Number(observation.score ?? state.score) || 0,
        price: Number(observation.price) || null
      }]
    };
  }

  const next = {
    ...state,
    direction: normalizeAuditDirection(observation.direction || state.direction),
    score: Number(observation.score ?? state.score) || 0,
    stage: proposed,
    lastObservedAt: timestamp,
    terminal: TERMINAL_OPPORTUNITY_STAGES.has(proposed),
    closeReason: observation.closeReason || state.closeReason || null,
    resultR: Number.isFinite(Number(observation.resultR)) ? Number(observation.resultR) : state.resultR ?? null,
    missedPotentialR: Number.isFinite(Number(observation.missedPotentialR))
      ? Number(observation.missedPotentialR)
      : state.missedPotentialR ?? null,
    history: [...state.history, {
      from: state.stage,
      to: proposed,
      timestamp,
      reason: observation.reason || 'OBSERVATION_UPDATE',
      score: Number(observation.score ?? state.score) || 0,
      price: Number(observation.price) || null
    }]
  };
  return next;
}

export function buildNexusLifecycleObservation(decision = {}) {
  const scoreAction = nexusScoreAction(decision.score);
  const stage = String(decision.stage || '').toUpperCase();
  const executionState = String(decision.executionState || decision.watcherState || '').toUpperCase();
  const entryReleased = Boolean(decision.executable) || /READY_TO_EXECUTE/.test(executionState);
  const confirmed = Boolean(decision.confirmed) || /CONFIRMED|ENTRY|EXECUTABLE/.test(stage);
  const monitored = scoreAction.action === 'WATCHLIST' || /WATCH|WAIT|SCOUT_CANDIDATE/.test(executionState);
  return {
    timestampMs: decision.timestampMs,
    direction: decision.direction,
    score: decision.score,
    price: decision.price,
    monitored,
    watchlist: scoreAction.action === 'WATCHLIST',
    confirmed,
    entryReleased,
    executable: entryReleased,
    reason: `NEXUS_${scoreAction.action}`,
    scoreAction
  };
}

export function summarizeOpportunityConversions(states = []) {
  const totals = {
    detected: 0,
    monitored: 0,
    confirmed: 0,
    released: 0,
    filled: 0,
    closed: 0,
    missedProfitable: 0,
    ignoredCorrectly: 0,
    invalidated: 0,
    expired: 0
  };
  for (const state of states) {
    totals.detected += 1;
    const reached = new Set(state.history.map(item => item.to));
    if (reached.has(OPPORTUNITY_STAGES.MONITORED)) totals.monitored += 1;
    if (reached.has(OPPORTUNITY_STAGES.CONFIRMED)) totals.confirmed += 1;
    if (reached.has(OPPORTUNITY_STAGES.RELEASED)) totals.released += 1;
    if (reached.has(OPPORTUNITY_STAGES.FILLED)) totals.filled += 1;
    if (reached.has(OPPORTUNITY_STAGES.CLOSED)) totals.closed += 1;
    if (state.stage === OPPORTUNITY_STAGES.MISSED_PROFITABLE) totals.missedProfitable += 1;
    if (state.stage === OPPORTUNITY_STAGES.IGNORED_CORRECTLY) totals.ignoredCorrectly += 1;
    if (state.stage === OPPORTUNITY_STAGES.INVALIDATED) totals.invalidated += 1;
    if (state.stage === OPPORTUNITY_STAGES.EXPIRED) totals.expired += 1;
  }
  const rate = (numerator, denominator) => denominator > 0 ? Number((numerator / denominator * 100).toFixed(2)) : 0;
  return {
    totals,
    conversionPct: {
      detectedToMonitored: rate(totals.monitored, totals.detected),
      monitoredToConfirmed: rate(totals.confirmed, totals.monitored),
      confirmedToReleased: rate(totals.released, totals.confirmed),
      releasedToFilled: rate(totals.filled, totals.released),
      filledToClosed: rate(totals.closed, totals.filled)
    }
  };
}
