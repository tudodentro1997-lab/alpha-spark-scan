function normalizeSignal(signal) {
  const upper = String(signal || '').toUpperCase();
  if (upper === 'LONG' || upper === 'SHORT') return upper;
  return 'NO_TRADE';
}

/**
 * Mantem no Radar uma possivel reversao em formacao sem liberar entrada.
 * A confirmacao e o gerenciamento continuam responsabilidade do watcher.
 */
export function promoteReversalFormationForRadar(analysis = {}) {
  const currentSignal = normalizeSignal(analysis.rawSignal || analysis.signal);
  if (currentSignal !== 'NO_TRADE') return analysis;

  const reversalModule = analysis.marketRegime?.modules?.reversal;
  const validatedFormation = analysis.marketRegime?.action === 'WATCH_REVERSAL_FORMING' &&
    reversalModule?.metadata?.turningPoint?.forming === true;
  const prefilterFormation = analysis.prefilterReversalCandidate === true &&
    analysis.prefilterTurningPoint?.isTurningPointCandidate === true;
  if (!validatedFormation && !prefilterFormation) return analysis;

  const direction = normalizeSignal(
    validatedFormation ? reversalModule?.direction : analysis.prefilterTurningPoint?.direction
  );
  if (direction !== 'LONG' && direction !== 'SHORT') return analysis;

  const baseScore = Number(analysis.score100 ?? analysis.confidenceScore ?? 0) || 0;
  const evidenceScore = validatedFormation
    ? Math.round(Number(reversalModule?.score || 0) * 10)
    : Number(analysis.prefilterTurningPoint?.score || 55);
  const promotedScore = Math.max(baseScore, Math.min(64, Math.max(55, evidenceScore)));
  const setupType = direction === 'LONG' ? 'LONG_REVERSAL' : 'SHORT_REVERSAL';

  return {
    ...analysis,
    rawSignal: direction,
    signal: direction === 'LONG' ? 'Long' : 'Short',
    confidenceScore: promotedScore,
    score100: promotedScore,
    signalStage: 'WATCHING',
    isExecutable: false,
    setupType,
    rawSetupType: 'REVERSAL',
    tradeContext: {
      version: 'radar-reversal-forming-v1',
      signal: direction,
      tradeType: setupType,
      label: direction === 'LONG' ? 'Possivel fundo em formacao' : 'Possivel topo em formacao',
      marketContext: 'REVERSAL_FORMING',
      managementProfile: 'watch',
      invalidatesIf: [],
      normalNoise: [],
      confidence: promotedScore
    },
    executionWarnings: [
      ...new Set([...(analysis.executionWarnings || []), 'PREFILTER_REVERSAL_FORMING_WATCH'])
    ],
    radarPromotion: {
      type: validatedFormation ? 'REVERSAL_FORMING' : 'PREFILTER_REVERSAL_FORMING',
      route: 'REVERSAL',
      direction,
      originalSignal: currentSignal,
      originalScore: baseScore,
      promotedScore,
      reasons: validatedFormation
        ? reversalModule?.metadata?.turningPoint || {}
        : analysis.prefilterTurningPoint?.evidence || []
    }
  };
}
