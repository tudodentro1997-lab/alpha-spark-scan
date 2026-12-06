function normalizeSignal(value) {
  const signal = String(value || '').toUpperCase();
  return signal === 'LONG' || signal === 'SHORT' ? signal : 'NO_TRADE';
}

/** Shadow analysis is observable only; it never creates operational intent. */
export function buildOfficialRadarDecision(analysis = {}) {
  return {
    authority: 'OFFICIAL_ANALYSIS',
    direction: normalizeSignal(analysis.rawSignal || analysis.signal),
    score100: Number(analysis.score100 ?? analysis.confidenceScore ?? 0) || 0,
    signalStage: analysis.signalStage || 'NO_TRADE',
    blockers: Array.isArray(analysis.executionBlockers) ? [...analysis.executionBlockers] : [],
    shadow: analysis.nexusAgentsShadow || null
  };
}

/**
 * Radar promotions are discovery observations only. They may explain why an
 * asset is monitored, but they cannot rewrite the official signal, score or
 * execution intent produced by the analysis engine.
 */
export function attachRadarObservation(officialAnalysis = {}, promotedCandidate = {}) {
  const officialDecision = buildOfficialRadarDecision(officialAnalysis);
  const finalDecision = officialAnalysis.finalExecutionDecision;
  const hasFinalAuthority = finalDecision?.authority === 'final_execution_decision';
  const promotion = promotedCandidate?.radarPromotion || null;
  const observationDirection = normalizeSignal(promotion?.direction);
  const observation = observationDirection === 'NO_TRADE'
    ? null
    : {
        type: promotion?.type || 'RADAR_OBSERVATION',
        route: promotion?.route || null,
        direction: observationDirection,
        score: Number(promotion?.promotedScore ?? promotedCandidate?.score100 ?? 0) || 0,
        reasons: promotion?.reasons ?? [],
        authority: 'OBSERVATIONAL_ONLY',
        executable: false
      };

  return {
    ...officialAnalysis,
    radarPromotion: observation ? { ...promotion, authority: 'OBSERVATIONAL_ONLY', executable: false } : null,
    radarObservation: observation,
    decisionAuthority: {
      source: 'OFFICIAL_ANALYSIS',
      officialDirection: officialDecision.direction,
      officialScore: officialDecision.score100,
      officialSignalStage: officialDecision.signalStage,
      officialDecisionStatus: hasFinalAuthority && typeof finalDecision.status === 'string' ? finalDecision.status : null,
      officialDecisionExecutable: hasFinalAuthority && typeof finalDecision.isExecutable === 'boolean' ? finalDecision.isExecutable : null,
      effectiveExecutionAuthorization: 'NOT_EVALUATED',
      observationDirection: observation?.direction || null,
      observationScore: observation?.score || null,
      observationCanExecute: false
    },
    executionWarnings: observation
      ? [...new Set([...(officialAnalysis.executionWarnings || []), 'RADAR_OBSERVATION_ONLY'])]
      : [...(officialAnalysis.executionWarnings || [])]
  };
}
