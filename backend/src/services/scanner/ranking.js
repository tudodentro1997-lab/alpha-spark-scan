/**
 * Dynamic asset ranking for Nexus execution.
 *
 * The scanner still respects confidence score, but timing and setup quality must
 * decide who gets attention first. A continuation that already stretched away
 * from the operating zone should stay in radar/watch mode, not jump the queue
 * only because the generic score is high.
 */
function upper(value) {
  return String(value || '').toUpperCase();
}

function resolveEntryTiming(signal = {}) {
  const plan = signal.executionPlan || signal.data?.executionPlan || {};
  const timing = signal.entryTiming || plan.entryTiming || signal.data?.aiResult?.entryTiming || {};
  const presentation = plan.entryTimingPresentation || timing.presentation || {};
  return {
    phase: upper(timing.phase || plan.checks?.entryTimingPhase),
    action: upper(timing.action || plan.checks?.entryTimingAction),
    tag: upper(presentation.tag || plan.checks?.entryTimingTag),
  };
}

function setupPriority(signal = {}) {
  const timing = resolveEntryTiming(signal);
  const text = [
    signal.setupType,
    signal.rawSetupType,
    signal.tradeContext?.tradeType,
    signal.marketRegime?.dominantRegime,
    signal.marketRegime?.action,
    signal.executionPlan?.thesis?.setupType,
    signal.executionPlan?.thesis?.dominantRegime,
    signal.executionPlan?.route?.key,
    signal.executionPlan?.state,
    timing.phase,
    timing.action,
    timing.tag,
  ].filter(Boolean).join(' ').toUpperCase();

  let priority = 0;
  if (/PULLBACK_READY|IDEAL_PULLBACK_ENTRY/.test(text)) priority += 18;
  if (/PULLBACK/.test(text)) priority += 12;
  if (/EARLY_CONTINUATION_SCOUT/.test(text)) priority += 10;
  if (/SCOUT_READY/.test(text)) priority += 8;
  if (/SQUEEZE_EXPANSION_STARTED|SQUEEZE_EXPANSION/.test(text)) priority += 8;
  if (/BREAKOUT|BREAKDOWN/.test(text)) priority -= 3;
  if (/CONTINUATION_EXTENDED|TOO_LATE|WAIT_PULLBACK/.test(text) || timing.action === 'WAIT_PULLBACK') {
    priority -= 35;
  }
  return priority;
}

function rankScore(signal = {}) {
  const confidence = Number(signal.confidenceScore || signal.score100 || 0) || 0;
  const routeScore = Number(signal.executionPlan?.routeEvidence?.opportunityScore || signal.routeScore || 0) || 0;
  const qualityScore = Number(signal.qualityScore || signal.opportunityQuality?.score || signal.data?.opportunityQuality?.score || 0) || 0;
  return Math.max(confidence, routeScore, qualityScore) + setupPriority(signal);
}

function waitsForPullback(signal = {}) {
  const timing = resolveEntryTiming(signal);
  return timing.action === 'WAIT_PULLBACK' ||
    /WAIT_PULLBACK|CONTINUATION_EXTENDED|TOO_LATE/.test(`${timing.phase} ${timing.tag}`);
}

export function rankAssets(results) {
  if (!results || !Array.isArray(results)) return [];

  return [...results].sort((a, b) => {
    const scoreDelta = rankScore(b) - rankScore(a);
    if (scoreDelta !== 0) return scoreDelta;
    return (b.volume24h || 0) - (a.volume24h || 0);
  });
}

/**
 * Elite filter for real Nexus execution.
 */
export function getEliteSignals(rankedResults, minScore = 85) {
  return rankedResults.filter(signal => {
    const hasScore = signal.confidenceScore >= minScore;
    const isLong = signal.rawSignal === 'LONG';
    const isShort = signal.rawSignal === 'SHORT';
    const isExecutable = signal.isExecutable === true && signal.signalStage === 'EXECUTABLE';
    const hasOperationalTarget = signal.tradeStrategy?.hasStructuralTarget === true ||
      signal.tradeStrategy?.hasStructuralTP1 === true ||
      signal.tradeStrategy?.hasOperationalTarget === true ||
      signal.hasOperationalTarget === true ||
      signal.tradeStrategy?.qualifiedSetupAwareTP === true ||
      signal.tradeStrategy?.qualifiedMathematicalTP === true;
    const hasNoExecutionBlockers = !signal.executionBlockers || signal.executionBlockers.length === 0;
    const hasVolume = (signal.volume24h || 0) >= 1000000;

    // ✅ FIX: Verificar flow institucional via flags da análise (escala correta)
    // Fluxo mínimo via ADX (compatível com formatos legados: adx.value ou adx.adx)

    // CVD como gate direcional (com fallback neutro para não matar setup válido)

    return hasScore &&
      (isLong || isShort) &&
      hasVolume &&
      isExecutable &&
      hasOperationalTarget &&
      hasNoExecutionBlockers &&
      !waitsForPullback(signal);
  });
}
