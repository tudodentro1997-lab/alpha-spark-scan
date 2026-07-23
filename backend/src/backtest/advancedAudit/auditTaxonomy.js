export const AUDIT_ENGINES = Object.freeze({
  MANUAL: 'MANUAL',
  AUTOMATIC: 'AUTOMATIC',
  NEXUS: 'NEXUS'
});

export const OPPORTUNITY_STAGES = Object.freeze({
  DETECTED: 'DETECTED',
  MONITORED: 'MONITORED',
  CONFIRMED: 'CONFIRMED',
  RELEASED: 'RELEASED',
  FILLED: 'FILLED',
  CLOSED: 'CLOSED',
  IGNORED_CORRECTLY: 'IGNORED_CORRECTLY',
  MISSED_PROFITABLE: 'MISSED_PROFITABLE',
  EXPIRED: 'EXPIRED',
  INVALIDATED: 'INVALIDATED',
  REJECTED_CONTEXT: 'REJECTED_CONTEXT',
  REJECTED_RISK: 'REJECTED_RISK'
});

export const TERMINAL_OPPORTUNITY_STAGES = new Set([
  OPPORTUNITY_STAGES.CLOSED,
  OPPORTUNITY_STAGES.IGNORED_CORRECTLY,
  OPPORTUNITY_STAGES.MISSED_PROFITABLE,
  OPPORTUNITY_STAGES.EXPIRED,
  OPPORTUNITY_STAGES.INVALIDATED,
  OPPORTUNITY_STAGES.REJECTED_CONTEXT,
  OPPORTUNITY_STAGES.REJECTED_RISK
]);

export const AUDIT_ERROR_CATEGORIES = Object.freeze([
  'DIRECTION_ERROR',
  'TIMING_ERROR',
  'CONTEXT_ERROR',
  'VOLUME_ERROR',
  'CHART_PATTERN_ERROR',
  'CANDLESTICK_ERROR',
  'RETEST_ERROR',
  'STOP_ERROR',
  'TARGET_ERROR',
  'REGIME_ERROR',
  'MULTI_TIMEFRAME_ERROR',
  'LATE_ENTRY',
  'EARLY_ENTRY',
  'AVOIDABLE_TRADE',
  'VISUAL_PATTERN_WITHOUT_EDGE',
  'FAKE_BREAKOUT_NOT_DETECTED',
  'EXTENDED_MOVE_IGNORED',
  'POOR_LIQUIDITY_IGNORED',
  'MISSED_OPPORTUNITY',
  'UNKNOWN'
]);

export const AUDIT_REGIMES = Object.freeze([
  'STRONG_UPTREND',
  'STRONG_DOWNTREND',
  'TREND_CONTINUATION',
  'TOP_REVERSAL',
  'BOTTOM_REVERSAL',
  'CLEAN_RANGE',
  'DIRTY_CHOP',
  'TRUE_BREAKOUT',
  'BULL_TRAP',
  'BEAR_TRAP',
  'SQUEEZE',
  'PUMP',
  'DUMP',
  'WEAK_MOVE_LOW_VOLUME',
  'STRONG_MOVE_HIGH_VOLUME',
  'PERFECT_RETEST',
  'FAILED_RETEST',
  'INSTITUTIONAL_ABSORPTION',
  'TREND_EXHAUSTION',
  'LIQUIDITY_SWEEP_REVERSAL'
]);

export const AUDIT_COST_SCENARIOS = Object.freeze({
  LOW: { feeMultiplier: 0.65, slippageMultiplier: 0.65, spreadMultiplier: 0.75 },
  REALISTIC: { feeMultiplier: 1, slippageMultiplier: 1, spreadMultiplier: 1 },
  AGGRESSIVE: { feeMultiplier: 1.5, slippageMultiplier: 1.75, spreadMultiplier: 1.75 }
});

export function normalizeAuditDirection(value) {
  const upper = String(value || '').toUpperCase();
  if (upper.includes('LONG') || upper === 'BUY') return 'LONG';
  if (upper.includes('SHORT') || upper === 'SELL') return 'SHORT';
  return 'NO_TRADE';
}

export function nexusScoreAction(score) {
  const value = Number(score) || 0;
  if (value < 50) return { band: '0_49', action: 'IGNORE', sizeMultiplier: 0 };
  if (value < 65) return { band: '50_64', action: 'WATCHLIST', sizeMultiplier: 0 };
  if (value < 75) return { band: '65_74', action: 'AGGRESSIVE_SMALL', sizeMultiplier: 0.3 };
  if (value < 85) return { band: '75_84', action: 'MODERATE', sizeMultiplier: 0.6 };
  return { band: '85_100', action: 'STRONG_CONSERVATIVE', sizeMultiplier: 1 };
}

export function classifyEntryTiming(entryTiming = {}) {
  const phase = String(entryTiming.phase || entryTiming.entryTimingPhase || '').toUpperCase();
  const action = String(entryTiming.action || '').toUpperCase();
  const text = `${phase} ${action}`;
  if (/TOO_LATE|CONTINUATION_EXTENDED|LATE_ENTRY_BLOCKED/.test(text)) return 'LATE';
  if (/WAIT_PULLBACK|WAIT_RETEST/.test(text)) return 'WAIT';
  if (/EARLY_CONTINUATION|SCOUT|PRE_MOVEMENT/.test(text)) return 'EARLY';
  if (/IDEAL|ENTRY_READY|ENTRY_RELEASED/.test(text)) return 'ON_TIME';
  return 'UNKNOWN';
}

export function classifyPatternEvidence(pattern = {}) {
  const detected = Boolean(pattern.name || pattern.type);
  const confirmed = pattern.confirmed === true;
  const tradable = pattern.tradable === true;
  const visualOnly = pattern.visualOnly === true || (detected && !tradable);
  return {
    detected,
    confirmed,
    tradable,
    visualOnly,
    status: !detected
      ? 'NOT_DETECTED'
      : tradable && confirmed
        ? 'TRADABLE_CONFIRMED'
        : tradable
          ? 'TRADABLE_UNCONFIRMED'
          : visualOnly
            ? 'VISUAL_ONLY'
            : 'DETECTED_UNCLASSIFIED'
  };
}

export function classifyCandlestickEvidence(candlestick = {}, context = {}) {
  const detected = Boolean(candlestick.name || candlestick.type);
  const confirmed = candlestick.confirmed === true;
  const inRelevantZone = Boolean(context.inRelevantZone);
  const volumeConfirmed = Boolean(context.volumeConfirmed);
  const trendAligned = context.trendAligned !== false;
  const liquiditySweep = Boolean(context.liquiditySweep);
  const contextualConfirmation = detected && (confirmed || candlestick.requiresConfirmation !== true) &&
    inRelevantZone && trendAligned && (volumeConfirmed || liquiditySweep);
  return {
    detected,
    confirmed,
    contextualConfirmation,
    noiseRisk: detected && !contextualConfirmation,
    isolatedTriggerForbidden: true
  };
}

export function normalizeEngineDecision({ engine, analysis = {}, feedItem = null, watcher = null } = {}) {
  const direction = normalizeAuditDirection(
    feedItem?.direction || watcher?.direction || analysis.rawSignal || analysis.direction || analysis.signal
  );
  const score = Number(
    watcher?.score || feedItem?.score || analysis.confidenceScore || analysis.score100 || analysis.score || 0
  );
  const stage = String(
    watcher?.state || feedItem?.stage || analysis.opportunityState || analysis.signalStage || 'NEUTRAL'
  ).toUpperCase();
  const executable = Boolean(
    watcher?.readyToExecute || watcher?.scoutReady || feedItem?.readyToTrade || analysis.isExecutable
  );
  const timing = classifyEntryTiming(analysis.entryTiming || analysis.movementLifecycle || {});
  return {
    engine,
    direction,
    score,
    stage,
    executable,
    timing,
    setup: analysis.setupType || analysis.smartMoneyData?.setupType || analysis.tradeContext?.tradeType || 'UNCLASSIFIED',
    regime: analysis.marketRegime?.dominantRegime || analysis.smartMoneyData?.regime || 'UNKNOWN',
    entry: Number(feedItem?.entry || watcher?.levels?.entry || analysis.entryPrice || analysis.tradeStrategy?.plannedEntry || 0) || null,
    stop: Number(feedItem?.stopLoss || watcher?.levels?.stopLoss || analysis.stopLoss || analysis.tradeStrategy?.stopLoss || 0) || null,
    targets: [
      feedItem?.takeProfit1,
      feedItem?.takeProfit2,
      feedItem?.takeProfit3,
      ...(Array.isArray(watcher?.levels?.targets) ? watcher.levels.targets : []),
      analysis.takeProfit1,
      analysis.takeProfit2,
      analysis.takeProfit3,
      analysis.tradeStrategy?.takeProfit,
      analysis.tradeStrategy?.takeProfit2,
      analysis.tradeStrategy?.takeProfit3
    ].map(Number).filter(value => Number.isFinite(value) && value > 0),
    blockers: Array.isArray(analysis.executionBlockers) ? analysis.executionBlockers : [],
    patterns: Array.isArray(analysis.detectedPatterns) ? analysis.detectedPatterns : [],
    candlesticks: Array.isArray(analysis.detectedCandlesticks) ? analysis.detectedCandlesticks : []
  };
}

export function validateAuditEvent(event = {}) {
  const errors = [];
  if (!Object.values(AUDIT_ENGINES).includes(event.engine)) errors.push('ENGINE_INVALID');
  if (!event.symbol) errors.push('SYMBOL_REQUIRED');
  if (!Number.isFinite(Number(event.timestampMs))) errors.push('TIMESTAMP_REQUIRED');
  if (!event.eventId) errors.push('EVENT_ID_REQUIRED');
  if (!event.dataUsedUntil) errors.push('DATA_USED_UNTIL_REQUIRED');
  if (event.lookaheadPass !== true) errors.push('LOOKAHEAD_NOT_PROVEN');
  if (event.openCandleUsed === true) errors.push('OPEN_CANDLE_USED');
  return { pass: errors.length === 0, errors };
}
