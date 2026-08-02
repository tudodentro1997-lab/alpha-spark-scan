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

function getAnalysisRouteKey(analysis = {}, executionPlan = null) {
  const tradeType = String(analysis.tradeContext?.tradeType || executionPlan?.tradeContext?.tradeType || '').toUpperCase();
  if (/CONTINUATION|PULLBACK|REJECTION/.test(tradeType)) return 'TREND';
  if (/REVERSAL/.test(tradeType)) return 'REVERSAL';
  if (/BREAKOUT|BREAKDOWN/.test(tradeType)) return 'BREAKOUT';
  if (/SQUEEZE/.test(tradeType)) return 'SQUEEZE';
  if (/RANGE/.test(tradeType)) return 'RANGE';

  const value = [
    analysis.marketRegime?.dominantRegime,
    analysis.marketRegime?.action,
    analysis.marketRegime?.executionPolicy?.suggestedRouter,
    executionPlan?.thesis?.dominantRegime,
    executionPlan?.route?.key,
    executionPlan?.route?.router,
    analysis.setupType,
    analysis.rawSetupType
  ].filter(Boolean).join(' ').toUpperCase();

  if (/TREND|CONTINUATION|PULLBACK/.test(value)) return 'TREND';
  if (/REVERSAL|REVERSION/.test(value)) return 'REVERSAL';
  if (/BREAKOUT|BREAKDOWN/.test(value)) return 'BREAKOUT';
  if (/SQUEEZE|COMPRESSION|PRE_BREAKOUT/.test(value)) return 'SQUEEZE';
  if (/RANGE|SIDEWAYS/.test(value)) return 'RANGE';
  return 'UNKNOWN';
}

export function promoteEarlyMoveForRadar(analysis = {}, existingEntry = null) {
  const currentSignal = normalizeSignal(analysis.rawSignal || analysis.signal);
  const earlyMove = analysis.earlyMove || {};
  const movementLifecycle = analysis.movementLifecycle || {};
  const earlyDirection = normalizeSignal(earlyMove.direction);
  const earlyScore = Number(earlyMove.score || 0);
  const lifecycleDirection = normalizeSignal(movementLifecycle.direction);
  const lifecycleScores = movementLifecycle.scores || {};
  const lifecycleScore = Math.max(
    Number(lifecycleScores.ignitionScore || 0),
    Number(lifecycleScores.continuationEntryScore || 0),
    Number(lifecycleScores.reversalFormationScore || 0),
    Number(lifecycleScores.compressionScore || 0) * 0.85
  );
  const shouldWatch = earlyMove.shouldWatch === true || earlyMove.scoutBias === true;
  const lifecycleShouldWatch = movementLifecycle.shouldWatch === true || movementLifecycle.allowsScout === true;
  const earlyCandidate = shouldWatch && earlyScore >= 72 && (earlyDirection === 'LONG' || earlyDirection === 'SHORT');
  const lifecycleCandidate = lifecycleShouldWatch &&
    lifecycleScore >= 62 && (lifecycleDirection === 'LONG' || lifecycleDirection === 'SHORT') &&
    movementLifecycle.blocksChase !== true;
  if (!earlyCandidate && !lifecycleCandidate) return analysis;

  const route = getAnalysisRouteKey(analysis, analysis.executionPlan || existingEntry?.executionPlan || existingEntry?.data?.executionPlan);
  const lifecyclePhase = String(movementLifecycle.phase || '').toUpperCase();
  if (route === 'REVERSAL' && lifecyclePhase !== 'REVERSAL_WATCH') return analysis;
  if (route === 'RANGE' && Math.max(earlyScore, lifecycleScore) < 82) return analysis;

  const useLifecycle = lifecycleCandidate && lifecycleScore >= earlyScore;
  const direction = useLifecycle ? lifecycleDirection : earlyDirection;
  const sourceScore = useLifecycle ? lifecycleScore : earlyScore;
  const promotionReason = useLifecycle ? 'MOVEMENT_LIFECYCLE_RADAR_PROMOTION' : 'EARLY_MOVE_RADAR_PROMOTION';
  const promotionReasons = useLifecycle ? (movementLifecycle.reasons || []) : (earlyMove.reasons || []);
  const baseScore = Number(analysis.score100 ?? analysis.confidenceScore ?? 0) || 0;
  const directionalScore = Number(analysis.directionalScores?.selected || analysis.scoreComponents?.directionalEdge || 0) || 0;
  const routeFloor = route === 'SQUEEZE' ? 52 : route === 'BREAKOUT' ? 54 : 52;
  const routeCap = route === 'TREND' ? 58 : route === 'SQUEEZE' ? 56 : 60;
  const promotedScore = Math.max(baseScore, routeFloor, Math.min(routeCap, Math.max(Math.round(sourceScore * 0.68), Math.round(directionalScore))));
  if (currentSignal !== 'NO_TRADE' && baseScore >= promotedScore) return analysis;

  const setupType = analysis.setupType && analysis.setupType !== 'NO_TRADE'
    ? analysis.setupType
    : lifecyclePhase === 'REVERSAL_WATCH'
      ? direction === 'LONG' ? 'LONG_REVERSAL' : 'SHORT_REVERSAL'
      : direction === 'LONG' ? 'LONG_CONTINUATION' : 'SHORT_CONTINUATION';
  const existingWarnings = Array.isArray(analysis.executionWarnings) ? analysis.executionWarnings : [];
  const currentTiming = Number(analysis.executionQuality?.timingScore || analysis.scoreComponents?.executionTiming || 0) || 0;
  const executionQuality = {
    ...(analysis.executionQuality || {}),
    timingScore: Math.max(currentTiming, route === 'SQUEEZE' ? 45 : 48),
    warnings: [...new Set([...(analysis.executionQuality?.warnings || []).filter(Boolean), promotionReason])]
  };

  return {
    ...analysis,
    rawSignal: direction,
    signal: direction === 'LONG' ? 'Long' : 'Short',
    confidenceScore: promotedScore,
    score100: promotedScore,
    signalStage: ['ENTRY', 'EXECUTABLE', 'SETUP', 'WATCHING'].includes(String(analysis.signalStage || '').toUpperCase()) ? analysis.signalStage : 'WATCHING',
    isExecutable: false,
    setupType,
    rawSetupType: analysis.rawSetupType || 'CONTINUATION',
    tradeContext: analysis.tradeContext?.tradeType && analysis.tradeContext.tradeType !== 'NO_TRADE'
      ? analysis.tradeContext
      : {
          version: 'radar-early-move-v1',
          signal: direction,
          tradeType: setupType,
          label: lifecyclePhase === 'REVERSAL_WATCH'
            ? direction === 'LONG'
              ? 'Virada de alta em formacao'
              : 'Virada de baixa em formacao'
            : direction === 'LONG'
              ? 'Continuidade de alta nascendo'
              : 'Continuidade de queda nascendo',
          marketContext: lifecyclePhase === 'REVERSAL_WATCH' ? 'REVERSAL' : route === 'SQUEEZE' ? 'SQUEEZE' : 'TREND',
          managementProfile: 'scout',
          invalidatesIf: [],
          normalNoise: [],
          confidence: Math.round(sourceScore)
        },
    executionQuality,
    scoreComponents: {
      ...(analysis.scoreComponents || {}),
      executionTiming: Math.max(Number(analysis.scoreComponents?.executionTiming || 0), executionQuality.timingScore),
      finalConfidence: promotedScore
    },
    entryTiming: analysis.entryTiming?.available === true ? analysis.entryTiming : {
      version: 'radar-early-move-v1',
      available: true,
      phase: 'EARLY_CONTINUATION_SCOUT',
      action: 'SCOUT_ALLOWED',
      blocked: false,
      blockers: [],
      warnings: [promotionReason],
      reasons: promotionReasons,
      sizeMultiplierCap: 0.15
    },
    executionWarnings: [
      ...new Set([
        ...existingWarnings,
        promotionReason,
        useLifecycle
          ? 'Ciclo do movimento: Radar vai observar a tese viva sem perseguir movimento esticado.'
          : 'Movimento nascendo: Radar vai observar para scout pequeno se aparecer gatilho real.'
      ])
    ],
    radarPromotion: {
      type: useLifecycle ? 'MOVEMENT_LIFECYCLE' : 'EARLY_MOVE',
      route,
      direction,
      originalSignal: currentSignal,
      originalScore: baseScore,
      promotedScore,
      earlyScore,
      lifecycleScore,
      lifecyclePhase: movementLifecycle.phase || null,
      reasons: promotionReasons
    }
  };
}
