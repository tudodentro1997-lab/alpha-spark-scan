const SETUP_STATS = Object.freeze({
  PULLBACK_LONG: { targetPct: 47.39, sample: 7778, reliability: 'medium' },
  PULLBACK_SHORT: { targetPct: 45.10, sample: 7344, reliability: 'medium' },
  BREAKDOWN: { targetPct: 49.70, sample: 2189, reliability: 'medium' },
  BREAKOUT: { targetPct: 44.96, sample: 1855, reliability: 'medium' },
  BEARISH_CONTINUATION: { targetPct: 34.31, sample: 1839, reliability: 'low' },
  BULLISH_CONTINUATION: { targetPct: 40.25, sample: 1816, reliability: 'low' },
  SQUEEZE_BREAKOUT: { targetPct: 53.13, sample: 32, reliability: 'small_sample' },
  BULLISH_REVERSAL: { targetPct: 40.00, sample: 25, reliability: 'small_sample' },
  BEARISH_REVERSAL: { targetPct: 90.00, sample: 10, reliability: 'small_sample' },
  CHOP_NO_TRADE: { targetPct: 22.58, sample: 31, reliability: 'bad' }
});

const SYMBOL_STATS = Object.freeze({
  'LINK/USDT': 53.41,
  'ETH/USDT': 49.17,
  'PEPE/USDT': 48.19,
  'AVAX/USDT': 45.33,
  'SOL/USDT': 44.78,
  'XRP/USDT': 43.89,
  'DOGE/USDT': 43.51,
  'SHIB/USDT': 42.06,
  'BNB/USDT': 41.05,
  'BTC/USDT': 38.35
});

const WEAK_SETUP_BLOCKLIST = new Set([
  'BEARISH_CONTINUATION',
  'BULLISH_CONTINUATION',
  'CHOP_NO_TRADE'
]);

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function normalizeSymbol(symbol = '') {
  const raw = String(symbol || '').toUpperCase().replace(':USDT', '');
  if (raw.includes('/')) return raw;
  if (raw.endsWith('USDT')) return `${raw.slice(0, -4)}/USDT`;
  return raw;
}

function normalizeSide(value = '') {
  const raw = String(value || '').toUpperCase();
  if (raw.includes('LONG')) return 'LONG';
  if (raw.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

function inferSetup(analysis = {}, executionPlan = {}) {
  const text = [
    analysis.setupType,
    analysis.rawSetupType,
    analysis.tradeContext?.tradeType,
    analysis.marketRegime?.dominantRegime,
    analysis.marketRegime?.action,
    executionPlan.thesis?.setupType,
    executionPlan.thesis?.dominantRegime,
    executionPlan.route?.key,
    executionPlan.route?.label,
    analysis.reason,
    analysis.signalReason
  ].filter(Boolean).join(' ').toUpperCase();
  const side = normalizeSide(analysis.rawSignal || analysis.signal || executionPlan.direction);

  if (/PULLBACK_SHORT|REJECTION_IN_DOWNTREND/.test(text)) return 'PULLBACK_SHORT';
  if (/PULLBACK_LONG|REJECTION_IN_UPTREND/.test(text)) return 'PULLBACK_LONG';
  if (/BREAKDOWN/.test(text) || (side === 'SHORT' && /BREAKOUT/.test(text))) return 'BREAKDOWN';
  if (/BREAKOUT/.test(text)) return 'BREAKOUT';
  if (/SQUEEZE|COMPRESSION|PRE_BREAKOUT/.test(text)) return 'SQUEEZE_BREAKOUT';
  if (/REVERSAL_SHORT|BEARISH_REVERSAL|SHORT_REVERSAL/.test(text)) return 'BEARISH_REVERSAL';
  if (/REVERSAL_LONG|BULLISH_REVERSAL|LONG_REVERSAL/.test(text)) return 'BULLISH_REVERSAL';
  if (/SHORT_CONTINUATION|BEARISH_CONTINUATION|CONTINUATION_SHORT/.test(text)) return 'BEARISH_CONTINUATION';
  if (/LONG_CONTINUATION|BULLISH_CONTINUATION|CONTINUATION_LONG/.test(text)) return 'BULLISH_CONTINUATION';
  if (/CHOP|RANGE|SIDEWAYS/.test(text)) return 'CHOP_NO_TRADE';
  return side === 'SHORT' ? 'BEARISH_CONTINUATION' : side === 'LONG' ? 'BULLISH_CONTINUATION' : 'UNKNOWN';
}

function getTradeLevels(analysis = {}, executionPlan = {}) {
  const entry = num(
    analysis.entryPrice,
    num(analysis.tradeStrategy?.plannedEntry, num(executionPlan.levels?.entry, num(analysis.analysisPrice, num(analysis.price))))
  );
  const stopLoss = num(analysis.tradeStrategy?.stopLoss, num(executionPlan.levels?.stopLoss));
  const takeProfit1 = num(analysis.tradeStrategy?.takeProfit, num(executionPlan.levels?.takeProfit1));
  const takeProfit2 = num(analysis.tradeStrategy?.takeProfit2);
  const takeProfit3 = num(analysis.tradeStrategy?.takeProfit3);
  return { entry, stopLoss, takeProfit1, takeProfit2, takeProfit3 };
}

function validateProtection({ side, entry, stopLoss, takeProfit1 }) {
  const blockers = [];
  if (side !== 'LONG' && side !== 'SHORT') blockers.push('Sem direcao clara.');
  if (!(entry > 0)) blockers.push('Sem preco de entrada confiavel.');
  if (!(stopLoss > 0)) blockers.push('Sem stop tecnico.');
  if (!(takeProfit1 > 0)) blockers.push('Sem alvo tecnico.');
  if (side === 'LONG' && stopLoss >= entry) blockers.push('Stop invalido para compra.');
  if (side === 'SHORT' && stopLoss <= entry) blockers.push('Stop invalido para venda.');
  if (side === 'LONG' && takeProfit1 <= entry) blockers.push('Alvo invalido para compra.');
  if (side === 'SHORT' && takeProfit1 >= entry) blockers.push('Alvo invalido para venda.');
  return blockers;
}

function riskReward(side, entry, stopLoss, takeProfit1) {
  const risk = Math.abs(entry - stopLoss);
  const reward = Math.abs(takeProfit1 - entry);
  if (!(risk > 0) || !(reward > 0)) return 0;
  return reward / risk;
}

function getTimingPenalty(analysis = {}, executionPlan = {}) {
  const text = [
    analysis.entryTiming?.action,
    analysis.entryTiming?.phase,
    ...(analysis.entryTiming?.blockers || []),
    ...(analysis.executionBlockers || []),
    ...(analysis.executionWarnings || []),
    ...(executionPlan.reasons || []),
    executionPlan.checks?.entryTimingAction,
    executionPlan.checks?.entryTimingPhase
  ].filter(Boolean).join(' ').toUpperCase();

  if (/ENTRY_TOO_LATE|LATE_ENTRY|EXTENDED_FROM_OPERATIONAL_ZONE|WAIT_PULLBACK|AWAY_FROM_OPERATIONAL_ZONE/.test(text)) return -18;
  if (/EARLY_CONTINUATION_SCOUT|SCOUT_ONLY|REDUCED_SIZE|MICRO_SCOUT/.test(text)) return -4;
  return 0;
}

function getSetupScoreAdjustment(setup) {
  const stats = SETUP_STATS[setup];
  if (!stats) return { points: -4, note: 'Setup sem estatistica suficiente no replay.' };
  if (stats.reliability === 'bad') return { points: -18, note: `Setup fraco no replay (${stats.targetPct.toFixed(1)}% de alvo).` };
  if (stats.reliability === 'small_sample') {
    const points = stats.targetPct >= 50 ? 4 : -6;
    return { points, note: `Setup com amostra pequena no replay (${stats.sample} casos).` };
  }
  if (stats.targetPct >= 48) return { points: 8, note: `Setup acima da media no replay (${stats.targetPct.toFixed(1)}% de alvo).` };
  if (stats.targetPct >= 44) return { points: 2, note: `Setup mediano no replay (${stats.targetPct.toFixed(1)}% de alvo).` };
  if (stats.targetPct >= 40) return { points: -8, note: `Setup abaixo do ideal no replay (${stats.targetPct.toFixed(1)}% de alvo).` };
  return { points: -15, note: `Setup ruim no replay (${stats.targetPct.toFixed(1)}% de alvo).` };
}

function getSymbolScoreAdjustment(symbol) {
  const targetPct = SYMBOL_STATS[normalizeSymbol(symbol)];
  if (!targetPct) return { points: 0, note: 'Ativo sem estatistica calibrada.' };
  if (targetPct >= 50) return { points: 6, note: `Ativo respeitou bem os alvos no replay (${targetPct.toFixed(1)}%).` };
  if (targetPct >= 45) return { points: 2, note: `Ativo com leitura aceitavel no replay (${targetPct.toFixed(1)}%).` };
  if (targetPct >= 41) return { points: -3, note: `Ativo com leitura mediana no replay (${targetPct.toFixed(1)}%).` };
  return { points: -8, note: `Ativo dificil no replay (${targetPct.toFixed(1)}%).` };
}

function stageFromScore(score, hardBlockers = [], softBlockers = []) {
  if (hardBlockers.length) {
    if (score >= 55) return 'AGUARDAR_ENTRADA';
    return 'OBSERVAR';
  }
  if (score >= 78 && softBlockers.length === 0) return 'SINAL_FORTE';
  if (score >= 66) return 'SETUP_BOM';
  if (score >= 52) return 'AGUARDAR_ENTRADA';
  if (score >= 38) return 'OBSERVAR';
  return 'RISCO_ALTO';
}

function labelForStage(stage) {
  const labels = {
    SINAL_FORTE: 'Sinal forte',
    SETUP_BOM: 'Setup bom',
    AGUARDAR_ENTRADA: 'Aguardando entrada',
    OBSERVAR: 'Observando',
    RISCO_ALTO: 'Risco alto'
  };
  return labels[stage] || 'Observando';
}

function actionForStage(stage, hardBlockers = [], softBlockers = []) {
  if (stage === 'SINAL_FORTE') return 'Pode ir para gatilho final. Entrada, stop e alvo estao coerentes.';
  if (stage === 'SETUP_BOM') return 'Boa tese, mas ainda precisa de gatilho limpo antes de sinal forte.';
  if (stage === 'AGUARDAR_ENTRADA') {
    return hardBlockers[0] || softBlockers[0] || 'Aguardar ponto melhor de entrada para nao perseguir movimento.';
  }
  if (stage === 'RISCO_ALTO') return hardBlockers[0] || softBlockers[0] || 'Risco alto. Nao transformar em sinal forte agora.';
  return hardBlockers[0] || softBlockers[0] || 'Manter no radar. Ainda nao tem qualidade suficiente para sinal forte.';
}

export function rankOpportunityQuality({ analysis = {}, executionPlan = {}, symbol = '', marketType = 'futures' } = {}) {
  const side = normalizeSide(analysis.rawSignal || analysis.signal || executionPlan.direction);
  const setup = inferSetup(analysis, executionPlan);
  const levels = getTradeLevels(analysis, executionPlan);
  const scoreTechnical = num(analysis.score100, num(analysis.confidenceScore, num(executionPlan.score, 0)));
  const routeScore = num(executionPlan.routeEvidence?.opportunityScore, num(executionPlan.score, 0));
  const baseScore = Math.max(scoreTechnical, routeScore);
  const rr = riskReward(side, levels.entry, levels.stopLoss, levels.takeProfit1);
  const protectionBlockers = validateProtection({ side, ...levels });
  const setupAdjustment = getSetupScoreAdjustment(setup);
  const symbolAdjustment = getSymbolScoreAdjustment(symbol || analysis.symbol || analysis.asset?.symbol);
  const timingAdjustment = getTimingPenalty(analysis, executionPlan);
  const softBlockers = [];
  const hardBlockers = [...protectionBlockers];
  const reasons = [setupAdjustment.note, symbolAdjustment.note].filter(Boolean);

  if (rr > 0 && rr < 0.85) hardBlockers.push('Risco/retorno muito baixo para virar sinal forte.');
  else if (rr > 0 && rr < 1.15) softBlockers.push('Risco/retorno ainda apertado.');
  else if (rr >= 1.4) reasons.push('Risco/retorno aceitavel.');

  const structuralTarget = analysis.tradeStrategy?.hasStructuralTarget === true ||
    analysis.tradeStrategy?.hasStructuralTP1 === true ||
    analysis.hasStructuralTarget === true ||
    executionPlan.checks?.structuralTarget === true;
  const operationalTarget = structuralTarget ||
    analysis.tradeStrategy?.hasOperationalTarget === true ||
    analysis.hasOperationalTarget === true ||
    analysis.tradeStrategy?.qualifiedSetupAwareTP === true ||
    analysis.tradeStrategy?.qualifiedMathematicalTP === true;
  if (!operationalTarget && levels.takeProfit1 > 0) {
    softBlockers.push('Alvo ainda parece matematico, nao estrutural.');
  }

  const route = String(executionPlan.route?.key || analysis.marketRegime?.dominantRegime || '').toUpperCase();
  if (route === 'RANGE' || setup === 'CHOP_NO_TRADE') {
    hardBlockers.push('Mercado lateral: so observar, nao sinal forte.');
  }
  if (WEAK_SETUP_BLOCKLIST.has(setup)) {
    softBlockers.push('Setup teve baixa taxa de alvo no replay. Precisa confirmacao extra.');
  }
  if (timingAdjustment < -10) {
    hardBlockers.push('Entrada atrasada ou longe da zona operacional. Aguardar pullback.');
  } else if (timingAdjustment < 0) {
    softBlockers.push('Timing pede tamanho menor ou mais confirmacao.');
  }

  const qualityScore = clamp(
    (baseScore * 0.55) +
    25 +
    setupAdjustment.points +
    symbolAdjustment.points +
    timingAdjustment +
    (rr >= 1.4 ? 8 : rr >= 1.15 ? 3 : rr > 0 ? -4 : -12) +
    (structuralTarget ? 5 : operationalTarget ? 1 : -4) -
    (hardBlockers.length * 12) -
    (softBlockers.length * 4)
  );
  const stage = stageFromScore(qualityScore, hardBlockers, softBlockers);
  const executionAllowed = stage === 'SINAL_FORTE' &&
    hardBlockers.length === 0 &&
    levels.entry > 0 &&
    levels.stopLoss > 0 &&
    levels.takeProfit1 > 0 &&
    rr >= 1.15;
  const neutralSoftBlockers = softBlockers.filter(reason =>
    reason !== 'Setup teve baixa taxa de alvo no replay. Precisa confirmacao extra.'
  );
  const neutralScore = clamp(
    (baseScore * 0.55) +
    25 +
    timingAdjustment +
    (rr >= 1.4 ? 8 : rr >= 1.15 ? 3 : rr > 0 ? -4 : -12) +
    (structuralTarget ? 5 : operationalTarget ? 1 : -4) -
    (hardBlockers.length * 12) -
    (neutralSoftBlockers.length * 4)
  );
  const neutralStage = stageFromScore(neutralScore, hardBlockers, neutralSoftBlockers);
  const neutralWouldAllow = neutralStage === 'SINAL_FORTE' &&
    hardBlockers.length === 0 &&
    levels.entry > 0 &&
    levels.stopLoss > 0 &&
    levels.takeProfit1 > 0 &&
    rr >= 1.15;

  return {
    version: 'opportunity-quality-ranker-v1',
    score: Math.round(qualityScore),
    stage,
    label: labelForStage(stage),
    action: actionForStage(stage, hardBlockers, softBlockers),
    executionAllowed,
    side,
    setup,
    marketType,
    route: route || 'UNKNOWN',
    levels,
    rr: Number(rr.toFixed(3)),
    baseScore: Math.round(baseScore),
    setupTargetPct: SETUP_STATS[setup]?.targetPct ?? null,
    setupSample: SETUP_STATS[setup]?.sample ?? null,
    symbolTargetPct: SYMBOL_STATS[normalizeSymbol(symbol || analysis.symbol || analysis.asset?.symbol)] ?? null,
    hardBlockers,
    softBlockers,
    reasons,
    recommendedState: stage === 'SINAL_FORTE'
      ? (executionPlan.state || 'READY_TO_EXECUTE')
      : stage === 'SETUP_BOM'
        ? 'SCOUT_CANDIDATE'
        : stage === 'AGUARDAR_ENTRADA'
          ? 'WAIT_ACCEPTANCE'
          : 'WATCHING',
    recommendedExecutionMode: executionAllowed ? executionPlan.executionMode || 'SCOUT' : 'WATCH',
    legacyPriorAudit: {
      source: 'LEGACY_UNVERIFIED',
      operational: true,
      setupPoints: setupAdjustment.points,
      symbolPoints: symbolAdjustment.points,
      warning: 'Percentuais legados ainda afetam o score operacional e precisam de replay reproduzivel para promocao definitiva.'
    },
    reproducibleShadow: {
      version: 'opportunity-quality-neutral-shadow-v1',
      operational: false,
      score: Math.round(neutralScore),
      stage: neutralStage,
      executionAllowed: false,
      wouldAllow: neutralWouldAllow,
      setupPoints: 0,
      symbolPoints: 0,
      hardBlockers: [...hardBlockers],
      softBlockers: neutralSoftBlockers,
      reason: 'Comparacao sem priors estaticos de setup ou ativo; nunca promove execucao.'
    }
  };
}

export function evaluateQualityExecutionGate(opportunityQuality = {}, executionMode = 'FULL') {
  const mode = String(executionMode || 'FULL').toUpperCase();
  if (mode !== 'SCOUT') {
    return {
      allowed: opportunityQuality?.executionAllowed === true,
      mode: 'FULL',
      reason: opportunityQuality?.executionAllowed === true
        ? 'QUALITY_FULL_ALLOWED'
        : 'QUALITY_FULL_REQUIRES_STRONG_SIGNAL'
    };
  }

  const stage = String(opportunityQuality?.stage || '').toUpperCase();
  const hardBlockers = Array.isArray(opportunityQuality?.hardBlockers)
    ? opportunityQuality.hardBlockers
    : [];
  const levels = opportunityQuality?.levels || {};
  const hasValidLevels = num(levels.entry) > 0 &&
    num(levels.stopLoss) > 0 &&
    num(levels.takeProfit1) > 0;
  const rr = num(opportunityQuality?.rr);
  const allowed = hardBlockers.length === 0 &&
    hasValidLevels &&
    rr >= 1 &&
    (stage === 'SETUP_BOM' || stage === 'SINAL_FORTE');

  return {
    allowed,
    mode: 'SCOUT',
    reason: allowed ? 'QUALITY_SCOUT_ALLOWED' : 'QUALITY_SCOUT_REQUIREMENTS_NOT_MET'
  };
}

export function buildOpportunityQualityFields(quality = {}) {
  return {
    qualityScore: num(quality.score),
    qualityStage: quality.stage || '',
    qualityLabel: quality.label || '',
    qualityAction: quality.action || '',
    opportunityQuality: quality
  };
}
