const RADAR_DECISION_TRACE_VERSION = 'radar-decision-trace-v1';

export function buildRadarDecisionTrace(snapshot = {}) {
  const data = snapshot.data || {};
  const executionPlan = snapshot.executionPlan || data.executionPlan || {};
  const opportunityQuality = snapshot.opportunityQuality || data.opportunityQuality || {};
  const checks = executionPlan.checks || {};
  const entryTiming = executionPlan.entryTiming || data.aiResult?.entryTiming || {};
  const entryTimingPresentation = executionPlan.entryTimingPresentation || entryTiming.presentation || null;
  const blockers = [
    ...asArray(checks.blockers),
    ...asArray(entryTiming.blockers),
    ...asArray(opportunityQuality.hardBlockers)
  ];
  const softBlockers = [
    ...asArray(opportunityQuality.softBlockers),
    ...asArray(executionPlan.scout?.softBlockers),
    ...asArray(entryTiming.warnings)
  ];
  const reasons = [
    snapshot.triggerReason,
    snapshot.lastWeakReason,
    ...asArray(executionPlan.displayReasons),
    ...asArray(executionPlan.reasons),
    ...asArray(opportunityQuality.reasons)
  ];

  return {
    version: RADAR_DECISION_TRACE_VERSION,
    updatedAt: new Date().toISOString(),
    identity: {
      symbol: snapshot.symbol || null,
      marketType: normalizeMarketType(snapshot.marketType || data.marketType || 'futures'),
      base: snapshot.base || null
    },
    delivery: {
      status: snapshot.status || 'MONITORING',
      phase: String(snapshot.phase || 'WATCHER').toUpperCase(),
      signal: normalizeSignal(snapshot.signal || executionPlan.direction),
      executionMode: snapshot.executionMode || executionPlan.executionMode || 'WATCH',
      positionSizeMultiplier: num(snapshot.positionSizeMultiplier ?? executionPlan.positionSizeMultiplier, 0)
    },
    route: {
      key: executionPlan.route?.key || snapshot.firstDetectedRoute || null,
      label: executionPlan.route?.label || snapshot.routeLabel || null,
      router: executionPlan.route?.router || snapshot.suggestedRouter || null,
      dominantRegime: snapshot.dominantRegime || executionPlan.thesis?.dominantRegime || null,
      regimeAction: snapshot.regimeAction || executionPlan.thesis?.regimeAction || null
    },
    scores: {
      score100: num(snapshot.score100, 0),
      genericScore: num(snapshot.genericScore, 0),
      routeScore: num(snapshot.routeScore, 0),
      alphaScore: num(snapshot.alphaScore, 0),
      qualityScore: num(snapshot.qualityScore ?? opportunityQuality.score, 0),
      triggerScore: num(snapshot.triggerScore, 0)
    },
    thresholds: {
      radarMinScore: num(data.radarMinScore, null),
      alphaEntryScore: num(data.alphaEntryScore, null),
      scoutMinScore: num(data.scoutMinScore, null),
      microScoutMinScore: num(data.microScoutMinScore, null),
      rr: num(checks.rr ?? opportunityQuality.rr, null),
      timingScore: num(checks.timingScore, null),
      flowScore: num(checks.flowScore, null)
    },
    state: {
      watcherState: snapshot.watcherState || executionPlan.state || 'WATCHING',
      nextAction: snapshot.nextAction || executionPlan.nextAction || opportunityQuality.action || '',
      qualityStage: snapshot.qualityStage || opportunityQuality.stage || '',
      qualityLabel: snapshot.qualityLabel || opportunityQuality.label || '',
      entryTimingPhase: entryTiming.phase || null,
      entryTimingAction: entryTiming.action || null,
      entryTimingTag: entryTimingPresentation?.tag || null,
      readyToExecute: executionPlan.readyToExecute === true,
      scoutReady: executionPlan.scoutReady === true,
      candidateReady: executionPlan.candidateReady === true || executionPlan.scoutCandidate?.ready === true
    },
    blockers: [...new Set(blockers.filter(Boolean))],
    softBlockers: [...new Set(softBlockers.filter(Boolean))],
    reasons: [...new Set(reasons.filter(Boolean))],
    freshness: {
      firstDetectedAt: snapshot.firstDetectedAt || null,
      lastCheckedAt: snapshot.lastCheckedAt || null,
      lastTriggeredAt: snapshot.lastTriggeredAt || null,
      expiresAt: snapshot.expiresAt || null
    }
  };
}

export function attachRadarDecisionTrace(snapshot = {}) {
  const decisionTrace = buildRadarDecisionTrace(snapshot);
  return {
    ...snapshot,
    decisionTrace,
    data: {
      ...(snapshot.data || {}),
      decisionTrace
    }
  };
}

function normalizeMarketType(value = 'futures') {
  return String(value || 'futures').toLowerCase() === 'spot' ? 'spot' : 'futures';
}

function normalizeSignal(signal) {
  const upper = String(signal || '').toUpperCase();
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  return 'NO_TRADE';
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asArray(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (value == null || value === '') return [];
  return [value];
}
