import mongoose from 'mongoose';

const RADAR_DECISION_TRACE_VERSION = 'radar-decision-trace-v1';

const radarSchema = new mongoose.Schema({
  symbol: { type: String, required: true },
  base: { type: String, required: true },
  marketType: { type: String, enum: ['spot', 'futures'], default: 'futures' },
  signal: { type: String, enum: ['LONG', 'SHORT', 'NO_TRADE'], default: 'NO_TRADE' },
  reason: { type: String, required: true },
  score100: { type: Number, default: 0 },
  qualityScore: { type: Number, default: 0 },
  qualityStage: { type: String, default: '' },
  qualityLabel: { type: String, default: '' },
  qualityAction: { type: String, default: '' },
  opportunityQuality: { type: mongoose.Schema.Types.Mixed, default: null },
  alphaScore: { type: Number, default: 0 },
  timeframe: { type: String, default: '15m' },
  phase: { type: String, enum: ['WATCHER', 'TRIGGER'], default: 'WATCHER' },
  watcherState: { type: String, default: 'WATCHING' },
  nextAction: { type: String, default: '' },
  keyLevel: { type: Number, default: null },
  invalidation: { type: Number, default: null },
  executionMode: { type: String, enum: ['WATCH', 'SCOUT', 'FULL'], default: 'WATCH' },
  positionSizeMultiplier: { type: Number, default: 0 },
  scoutCandidate: { type: mongoose.Schema.Types.Mixed, default: null },
  dominantRegime: { type: String, default: '' },
  regimeAction: { type: String, default: '' },
  suggestedRouter: { type: String, default: '' },
  routeLabel: { type: String, default: '' },
  genericScore: { type: Number, default: 0 },
  routeScore: { type: Number, default: 0 },
  firstDetectedAt: { type: Date, default: null },
  firstDetectedPrice: { type: Number, default: null },
  firstDetectedScore: { type: Number, default: 0 },
  firstDetectedSignal: { type: String, default: '' },
  firstDetectedRoute: { type: String, default: '' },
  firstDetectedSetupType: { type: String, default: '' },
  lastObservedPrice: { type: Number, default: null },
  executionPlan: { type: mongoose.Schema.Types.Mixed },
  scoreWeakChecks: { type: Number, default: 0 },
  scoreWeakSince: { type: Date, default: null },
  lastWeakReason: { type: String, default: '' },
  triggerScore: { type: Number, default: 0 },
  triggerReason: { type: String, default: '' },
  lastCheckedAt: { type: Date },
  lastTriggeredAt: { type: Date },
  decisionTrace: { type: mongoose.Schema.Types.Mixed, default: null },
  status: { type: String, enum: ['MONITORING', 'EXECUTED', 'CANCELLED', 'EXPIRED'], default: 'MONITORING' },
  data: { type: mongoose.Schema.Types.Mixed }, // Snapshot dos dados de analise
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now }
});

// Limpeza automatica por TTL. O prazo ativo e renovado pelo RadarService.
radarSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
radarSchema.index({ symbol: 1, marketType: 1 }, { unique: true });
radarSchema.index({ status: 1, marketType: 1, score100: -1, createdAt: -1 });
radarSchema.index({ status: 1, marketType: 1, qualityScore: -1, score100: -1, createdAt: -1 });
radarSchema.index({ status: 1, marketType: 1, watcherState: 1, lastCheckedAt: 1 });

radarSchema.pre('validate', function attachDecisionTrace(next) {
  this.marketType = normalizeMarketType(this.marketType);
  const snapshot = this.toObject({ depopulate: true });
  const trace = buildRadarDecisionTrace(snapshot);
  this.decisionTrace = trace;
  this.data = {
    ...(this.data || {}),
    decisionTrace: trace
  };
  next();
});

radarSchema.pre(['updateOne', 'findOneAndUpdate', 'updateMany'], function attachDecisionTraceToUpdate(next) {
  const update = this.getUpdate();
  if (!update || typeof update !== 'object') return next();

  const snapshot = extractUpdateSnapshot(update);
  const filter = this.getFilter() || {};
  if (this.op === 'updateMany' && !snapshot.symbol && !filter.symbol && !filter._id) {
    return next();
  }

  const explicitMarketType = snapshot.marketType ||
    snapshot.data?.marketType ||
    filter.marketType ||
    filter['data.marketType'] ||
    null;
  const traceMarketType = normalizeMarketType(explicitMarketType || 'futures');

  if (filter.symbol && !filter.marketType && !filter._id && explicitMarketType) {
    this.setQuery({ ...filter, marketType: normalizeMarketType(explicitMarketType) });
  }

  const trace = buildRadarDecisionTrace({
    ...snapshot,
    symbol: snapshot.symbol || filter.symbol,
    marketType: traceMarketType
  });

  applyTraceToUpdate(update, trace);
  this.setUpdate(update);
  next();
});

radarSchema.statics.buildIdentityFilter = function buildIdentityFilter(symbol, marketType = 'futures') {
  return { symbol, marketType: normalizeMarketType(marketType) };
};

export const Radar = mongoose.model('Radar', radarSchema);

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

function extractUpdateSnapshot(update = {}) {
  const usesOperators = Object.keys(update).some(key => key.startsWith('$'));
  const snapshot = usesOperators ? { ...(update.$set || {}) } : { ...update };
  if (update.$set?.data && typeof update.$set.data === 'object') {
    snapshot.data = update.$set.data;
  }
  if (update.$set?.executionPlan && typeof update.$set.executionPlan === 'object') {
    snapshot.executionPlan = update.$set.executionPlan;
  }
  if (update.$set?.opportunityQuality && typeof update.$set.opportunityQuality === 'object') {
    snapshot.opportunityQuality = update.$set.opportunityQuality;
  }
  return snapshot;
}

function applyTraceToUpdate(update, trace) {
  const usesOperators = Object.keys(update).some(key => key.startsWith('$'));
  if (usesOperators) {
    update.$set = {
      ...(update.$set || {}),
      decisionTrace: trace,
      'data.decisionTrace': trace
    };
    return;
  }

  const setUpdate = { ...update, decisionTrace: trace };
  if (setUpdate.data && typeof setUpdate.data === 'object' && !Array.isArray(setUpdate.data)) {
    setUpdate.data = {
      ...setUpdate.data,
      decisionTrace: trace
    };
  } else {
    delete setUpdate.data;
    setUpdate['data.decisionTrace'] = trace;
  }

  for (const key of Object.keys(update)) delete update[key];
  update.$set = setUpdate;
}

function buildRadarDecisionTrace(snapshot = {}) {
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
