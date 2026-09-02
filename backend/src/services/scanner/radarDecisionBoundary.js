function normalizeSignal(value) {
  const signal = String(value || '').toUpperCase();
  return signal === 'LONG' || signal === 'SHORT' ? signal : 'NO_TRADE';
}

/** Shadow analysis is observable only; it never creates operational intent. */
export function buildOfficialRadarDecision(analysis = {}) {
  return {
    direction: normalizeSignal(analysis.rawSignal || analysis.signal),
    score100: Number(analysis.score100 ?? analysis.confidenceScore ?? 0) || 0,
    signalStage: analysis.signalStage || 'NO_TRADE',
    blockers: Array.isArray(analysis.executionBlockers) ? [...analysis.executionBlockers] : [],
    shadow: analysis.nexusAgentsShadow || null
  };
}
