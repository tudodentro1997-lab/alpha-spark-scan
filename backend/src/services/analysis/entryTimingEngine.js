const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function num(value, fallback = null) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeDirection(signal) {
  const upper = String(signal || '').toUpperCase();
  return upper === 'LONG' || upper === 'SHORT' ? upper : 'NO_TRADE';
}

function upper(value) {
  return String(value || '').toUpperCase();
}

function directionTrend(direction) {
  return direction === 'LONG' ? 'bullish' : direction === 'SHORT' ? 'bearish' : null;
}

function pctDistance(price, reference) {
  const p = num(price, 0);
  const r = num(reference, 0);
  if (p <= 0 || r <= 0) return null;
  return Math.abs(p - r) / r;
}

function favorableMoveFromEntry(direction, currentPrice, plannedEntry) {
  const price = num(currentPrice, 0);
  const entry = num(plannedEntry, 0);
  if (price <= 0 || entry <= 0) return 0;
  return direction === 'LONG' ? price - entry : entry - price;
}

function nearestOperationalDistance(metrics = {}) {
  const values = [
    metrics.entryZoneDistancePct,
    metrics.orderBlockDistancePct,
    metrics.fvgDistancePct
  ].map(value => num(value, null)).filter(value => value !== null && value >= 0);
  return values.length ? Math.min(...values) : null;
}

function hasModuleFilter(module = {}, name) {
  return Array.isArray(module?.filters) &&
    module.filters.some(filter => filter?.name === name && filter.passed === true);
}

function riskRatioFromMove(move, plannedEntry, stopLoss) {
  const entry = num(plannedEntry, 0);
  const stop = num(stopLoss, 0);
  const risk = Math.abs(entry - stop);
  if (!risk || move <= 0) return 0;
  return move / risk;
}

function atrRatioFromMove(move, atr) {
  const atrValue = num(atr, 0);
  if (!atrValue || move <= 0) return 0;
  return move / atrValue;
}

function buildTimingPresentation(phase, overrides = {}) {
  const map = {
    NO_DIRECTION: {
      tag: 'NO_DIRECTION',
      label: 'Sem direcao',
      radarTone: 'neutral',
      priority: 0,
      shouldHighlight: false,
      nextAction: 'Aguardar uma tese direcional clara.'
    },
    REVERSAL_WAIT_CONFIRMATION: {
      tag: 'REVERSAL_FORMING',
      label: 'Reversao formando',
      radarTone: 'amber',
      priority: 62,
      shouldHighlight: true,
      nextAction: 'Aguardar sweep, reclaim e CHOCH antes de liberar entrada.'
    },
    TOO_LATE_WAIT_PULLBACK: {
      tag: 'CONTINUATION_EXTENDED',
      label: 'Continuacao esticada',
      radarTone: 'red',
      priority: 18,
      shouldHighlight: false,
      nextAction: 'Nao perseguir candle. Esperar pullback, VWAP/EMA segurando ou reteste.'
    },
    EARLY_CONTINUATION_WAIT_PULLBACK: {
      tag: 'WAIT_PULLBACK',
      label: 'Aguardar pullback',
      radarTone: 'amber',
      priority: 38,
      shouldHighlight: false,
      nextAction: 'Tese boa, mas ainda longe da zona. Esperar respiracao ou suporte virar base.'
    },
    EARLY_CONTINUATION_SCOUT: {
      tag: 'EARLY_CONTINUATION_SCOUT',
      label: 'Scout inicial',
      radarTone: 'amber',
      priority: 84,
      shouldHighlight: true,
      nextAction: 'Movimento nascendo. Liberar apenas scout pequeno se o micro gatilho confirmar.'
    },
    SLIGHTLY_LATE_REDUCED_SIZE: {
      tag: 'REDUCED_SIZE_SCOUT',
      label: 'Entrada reduzida',
      radarTone: 'amber',
      priority: 56,
      shouldHighlight: false,
      nextAction: 'Timing um pouco atrasado. So aceitar tamanho reduzido e RR limpo.'
    },
    IDEAL_PULLBACK_ENTRY: {
      tag: 'PULLBACK_READY',
      label: 'Pullback pronto',
      radarTone: 'green',
      priority: 96,
      shouldHighlight: true,
      nextAction: 'Pullback em zona operacional. Prioridade para confirmar retomada no trigger.'
    },
    STANDARD_CONFIRMATION: {
      tag: 'STANDARD_CONFIRMATION',
      label: 'Confirmacao padrao',
      radarTone: 'neutral',
      priority: 50,
      shouldHighlight: false,
      nextAction: 'Aguardar gatilho tecnico completo.'
    }
  };

  return {
    ...(map[phase] || map.STANDARD_CONFIRMATION),
    ...overrides
  };
}

function classifySetup({ tradeContext = {}, marketRegime = {}, directionalDecision = {}, stage1 = {} } = {}) {
  const tradeType = upper(tradeContext.tradeType || directionalDecision.setupType || marketRegime.action);
  const dominantRegime = upper(marketRegime.dominantRegime);
  const setupType = upper(directionalDecision.setupType);
  return {
    tradeType,
    dominantRegime,
    isContinuation: /CONTINUATION|PULLBACK|REJECTION/.test(tradeType) ||
      dominantRegime === 'TREND' ||
      /CONTINUATION|PULLBACK/.test(setupType) ||
      setupType.includes('CONTINUATION'),
    isBreakout: /BREAKOUT|BREAKDOWN/.test(tradeType) || dominantRegime === 'BREAKOUT' || setupType.includes('BREAKOUT'),
    isReversal: /REVERSAL/.test(tradeType) || dominantRegime === 'REVERSAL' || setupType.includes('REVERSAL'),
    trendAligned: stage1.trend === directionTrend(directionalDecision.signal || tradeContext.direction)
  };
}

export function classifyEntryTiming({
  signal = 'NO_TRADE',
  klines = [],
  stages = {},
  currentPrice = 0,
  plannedEntry = 0,
  stopLoss = 0,
  atr = 0,
  executionQuality = {},
  tradeContext = {},
  marketRegime = {},
  directionalDecision = {},
  options = {}
} = {}) {
  const direction = normalizeDirection(signal);
  if (direction === 'NO_TRADE') {
    return {
      version: 'entry-timing-v1',
      available: false,
      phase: 'NO_DIRECTION',
      action: 'WAIT',
      sizeMultiplierCap: 0,
      scoreAdjustment: 0,
      blocked: false,
      blockers: [],
      warnings: [],
      reasons: ['sem_direcao'],
      presentation: buildTimingPresentation('NO_DIRECTION')
    };
  }

  const stage1 = stages?.stage1 || {};
  const stage2 = stages?.stage2 || {};
  const earlyMove = stages?.earlyMove || {};
  const movementLifecycle = stages?.movementLifecycle || {};
  const modules = marketRegime?.modules || {};
  const setup = classifySetup({ tradeContext, marketRegime, directionalDecision: { ...directionalDecision, signal }, stage1 });
  const metrics = executionQuality?.metrics || {};
  const warnings = [...(executionQuality?.warnings || [])];
  const reasons = [];
  const blockers = [];
  const favorableMove = favorableMoveFromEntry(direction, currentPrice, plannedEntry);
  const movedInFavor = favorableMove > 0;
  const riskUsed = riskRatioFromMove(favorableMove, plannedEntry, stopLoss);
  const atrUsed = atrRatioFromMove(favorableMove, atr);
  const operationalDistance = nearestOperationalDistance(metrics) ?? pctDistance(currentPrice, plannedEntry);
  const earlyMoveAligned = earlyMove?.direction === direction && Number(earlyMove?.score || 0) >= 50;
  const earlyMoveScout = earlyMove?.direction === direction && earlyMove?.scoutBias === true;
  const earlyMoveExtended = earlyMove?.metrics?.extended === true ||
    (Array.isArray(earlyMove?.reasons) && earlyMove.reasons.includes('movimento_ja_estendido'));
  const lifecycleAligned = movementLifecycle?.direction === direction && movementLifecycle?.shouldWatch === true;
  const lifecycleScout = movementLifecycle?.direction === direction && movementLifecycle?.allowsScout === true;
  const lifecycleLate = movementLifecycle?.direction === direction && movementLifecycle?.blocksChase === true;
  const lifecyclePhase = String(movementLifecycle?.phase || '').toUpperCase();
  const lifecycleLateEntryRisk = Number(movementLifecycle?.scores?.lateEntryRisk || 0);
  const trendAligned = stage1.trend === directionTrend(direction);
  const healthyPullback = stage1.phase === 'pullback' ||
    hasModuleFilter(modules.trend, 'healthy_pullback_or_impulse');
  const structureSupportsContinuation = trendAligned ||
    stage1.bos === true ||
    hasModuleFilter(modules.trend, 'bos_confirmed') ||
    hasModuleFilter(modules.trend, 'ema_stack');
  const reversalConfirmed = stage1.choch === true &&
    (stage2.sweeps || []).length > 0 &&
    hasModuleFilter(modules.reversal, 'liquidity_sweep');
  const nearOperationalZone = operationalDistance !== null && operationalDistance <= 0.015;
  const veryNearOperationalZone = operationalDistance !== null && operationalDistance <= 0.006;
  const farFromOperationalZone = operationalDistance !== null && operationalDistance > 0.03;
  const needsContinuationPullback = (setup.isContinuation || setup.isBreakout) &&
    (earlyMoveAligned || lifecycleAligned) &&
    structureSupportsContinuation &&
    !healthyPullback &&
    !veryNearOperationalZone &&
    operationalDistance !== null &&
    (
      operationalDistance > 0.012 ||
      riskUsed >= 0.12 ||
      atrUsed >= 0.45
    );
  const chaseWarning = warnings.some(w => /CHASE|LATE|EXTENDED|FAR_FROM/i.test(String(w)));
  const slightlyLate = movedInFavor && (
    riskUsed >= 0.25 ||
    atrUsed >= 0.9 ||
    (farFromOperationalZone && riskUsed >= 0.15) ||
    chaseWarning
  );
  const tooLate = movedInFavor && (
    (riskUsed >= 0.65 && atrUsed >= 1.0) ||
    atrUsed >= 1.75 ||
    (farFromOperationalZone && riskUsed >= 0.35) ||
    earlyMoveExtended ||
    lifecycleLate
  );
  const timingMetrics = {
    riskUsed,
    atrUsed,
    operationalDistance,
    earlyMoveAligned,
    earlyMoveScout,
    lifecycleAligned,
    lifecycleScout,
    lifecyclePhase: movementLifecycle?.phase || null,
    lifecycleLateEntryRisk,
    trendAligned,
    healthyPullback,
    nearOperationalZone,
    veryNearOperationalZone,
    farFromOperationalZone,
    structureSupportsContinuation,
    needsContinuationPullback
  };

  if (setup.isReversal && !reversalConfirmed) {
    reasons.push('reversao_precisa_confirmar_sweep_choch');
    return {
      version: 'entry-timing-v1',
      available: true,
      phase: 'REVERSAL_WAIT_CONFIRMATION',
      action: 'WAIT_CONFIRMATION',
      sizeMultiplierCap: 0.25,
      scoreAdjustment: -6,
      blocked: false,
      blockers,
      warnings: [...new Set([...warnings, 'REVERSAL_WAIT_CONFIRMATION'])],
      reasons,
      metrics: timingMetrics,
      presentation: buildTimingPresentation('REVERSAL_WAIT_CONFIRMATION')
    };
  }

  if (tooLate) {
    const isHunter = options.operationalMode === 'HUNTER_STANDARD';
    const flowScore = direction === 'LONG' ? (stages?.institutionalFlow?.score || 0) : (stages?.institutionalFlowShort?.score || 0);
    const isExhausted = stages?.stage6?.isWeakening === true;
    const structureOk = stage1.bos || stage1.choch || setup?.isContinuation || setup?.isBreakout;
    
    if (isHunter && flowScore >= 6 && structureOk && !isExhausted && riskUsed < 0.35 && atrUsed < 1.0) {
      warnings.push('HUNTER_LATE_ENTRY_ACCEPTED');
      reasons.push('hunter_mode_forca_institucional_ignora_atraso');
      return {
        version: 'entry-timing-v1',
        available: true,
        phase: 'SLIGHTLY_LATE_REDUCED_SIZE',
        action: 'SCOUT_ONLY',
        sizeMultiplierCap: 0.25,
        scoreAdjustment: -5,
        blocked: false,
        blockers,
        warnings: [...new Set([...warnings, 'ENTRY_SLIGHTLY_LATE_REDUCED_SIZE'])],
        reasons,
        metrics: timingMetrics,
        presentation: buildTimingPresentation('SLIGHTLY_LATE_REDUCED_SIZE')
      };
    }

    blockers.push('ENTRY_TOO_LATE_WAIT_PULLBACK');
    reasons.push('preco_ja_andou_demais_esperar_pullback');
    return {
      version: 'entry-timing-v1',
      available: true,
      phase: 'TOO_LATE_WAIT_PULLBACK',
      action: 'WAIT_PULLBACK',
      sizeMultiplierCap: 0,
      scoreAdjustment: isHunter ? -10 : -14,
      blocked: true,
      blockers,
      warnings: [...new Set([...warnings, 'ENTRY_TOO_LATE_WAIT_PULLBACK'])],
      reasons,
      metrics: timingMetrics,
      presentation: buildTimingPresentation('TOO_LATE_WAIT_PULLBACK')
    };
  }

  if (needsContinuationPullback) {
    blockers.push('ENTRY_NEEDS_PULLBACK_OR_VWAP_HOLD');
    reasons.push('movimento_bom_mas_precisa_respirar_ou_confirmar_suporte');
    return {
      version: 'entry-timing-v1',
      available: true,
      phase: 'EARLY_CONTINUATION_WAIT_PULLBACK',
      action: 'WAIT_PULLBACK',
      sizeMultiplierCap: 0,
      scoreAdjustment: -6,
      blocked: true,
      blockers,
      warnings: [...new Set([...warnings, 'ENTRY_NEEDS_PULLBACK_OR_VWAP_HOLD'])],
      reasons,
      metrics: timingMetrics,
      presentation: buildTimingPresentation('EARLY_CONTINUATION_WAIT_PULLBACK')
    };
  }

  if ((setup.isContinuation || setup.isBreakout) && (earlyMoveAligned || lifecycleAligned) && structureSupportsContinuation && !slightlyLate && !lifecycleLate) {
    reasons.push(earlyMoveScout || lifecycleScout ? 'movimento_nascendo_com_scout_bias' : 'movimento_nascendo_a_favor_da_tese');
    if (lifecycleAligned) reasons.push(`ciclo_do_movimento_${String(movementLifecycle.phase || '').toLowerCase()}`);
    if (healthyPullback) reasons.push('pullback_ou_impulso_saudavel');
    return {
      version: 'entry-timing-v1',
      available: true,
      phase: 'EARLY_CONTINUATION_SCOUT',
      action: 'SCOUT_ALLOWED',
      sizeMultiplierCap: 0.25,
      scoreAdjustment: 6,
      blocked: false,
      blockers,
      warnings,
      reasons,
      metrics: timingMetrics,
      presentation: buildTimingPresentation('EARLY_CONTINUATION_SCOUT', {
        priority: healthyPullback ? 90 : 84,
        label: healthyPullback ? 'Pullback com scout' : 'Scout inicial'
      })
    };
  }

  if ((setup.isContinuation || setup.isBreakout) && slightlyLate) {
    reasons.push('entrada_um_pouco_atrasada_reduzir_tamanho');
    return {
      version: 'entry-timing-v1',
      available: true,
      phase: 'SLIGHTLY_LATE_REDUCED_SIZE',
      action: 'SCOUT_ONLY',
      sizeMultiplierCap: 0.25,
      scoreAdjustment: -4,
      blocked: false,
      blockers,
      warnings: [...new Set([...warnings, 'ENTRY_SLIGHTLY_LATE_REDUCED_SIZE'])],
      reasons,
      metrics: timingMetrics,
      presentation: buildTimingPresentation('SLIGHTLY_LATE_REDUCED_SIZE')
    };
  }

  if ((setup.isContinuation || setup.isBreakout) && healthyPullback && (nearOperationalZone || veryNearOperationalZone)) {
    reasons.push('ponto_de_pullback_ou_zona_operacional');
    return {
      version: 'entry-timing-v1',
      available: true,
      phase: 'IDEAL_PULLBACK_ENTRY',
      action: 'FULL_ALLOWED',
      sizeMultiplierCap: 1,
      scoreAdjustment: 7,
      blocked: false,
      blockers,
      warnings,
      reasons,
      metrics: timingMetrics,
      presentation: buildTimingPresentation('IDEAL_PULLBACK_ENTRY')
    };
  }

  return {
    version: 'entry-timing-v1',
    available: true,
    phase: 'STANDARD_CONFIRMATION',
    action: 'WAIT_STANDARD_TRIGGER',
    sizeMultiplierCap: 1,
    scoreAdjustment: 0,
    blocked: false,
    blockers,
    warnings,
    reasons: ['timing_padrao'],
    metrics: timingMetrics,
    presentation: buildTimingPresentation('STANDARD_CONFIRMATION')
  };
}

export function applyEntryTimingToExecutionQuality(executionQuality = {}, entryTiming = {}) {
  if (!entryTiming?.available) return executionQuality;
  const baseTiming = num(executionQuality.timingScore, 0) || 0;
  const adjustment = num(entryTiming.scoreAdjustment, 0) || 0;
  const timingScore = Math.round(clamp(baseTiming + adjustment, 0, 100));
  const riskRewardScore = num(executionQuality.riskRewardScore, 0) || 0;
  const label = entryTiming.phase === 'TOO_LATE_WAIT_PULLBACK'
    ? 'poor_timing'
    : entryTiming.phase === 'SLIGHTLY_LATE_REDUCED_SIZE'
      ? 'late_or_fragile'
      : entryTiming.phase === 'EARLY_CONTINUATION_SCOUT'
        ? 'early_scout'
        : timingScore >= 80 && riskRewardScore >= 75
          ? 'institutional_timing'
          : timingScore >= 65 && riskRewardScore >= 60
            ? 'acceptable'
            : timingScore >= 45
              ? 'late_or_fragile'
              : 'poor_timing';

  return {
    ...executionQuality,
    timingScore,
    label,
    warnings: [...new Set([...(executionQuality.warnings || []), ...(entryTiming.warnings || [])])],
    reasons: [...new Set([...(executionQuality.reasons || []), ...(entryTiming.reasons || [])])],
    entryTimingPhase: entryTiming.phase,
    metrics: {
      ...(executionQuality.metrics || {}),
      entryTiming: entryTiming.metrics || {}
    }
  };
}
