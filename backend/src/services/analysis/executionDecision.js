import { recheckInputFreshness } from './marketDataContract.js';

const SEVERITY_ORDER = Object.freeze({ critical: 0, block: 1, wait: 2, watch: 3, info: 4 });

const blocker = (code, category, severity, sourceAuthority, userMessage, suggestedNextAction) => Object.freeze({
  code,
  category,
  severity,
  sourceAuthority,
  userMessage,
  suggestedNextAction
});

export const EXECUTION_BLOCKERS = Object.freeze({
  DATA_QUALITY_BLOCKED: blocker('DATA_QUALITY_BLOCKED', 'DATA', 'critical', 'data_quality', 'Dados insuficientes ou desalinhados para confirmar a entrada.', 'Aguardar candles fechados e dados completos.'),
  PRE_EXPLOSION_WAIT_TRIGGER: blocker('PRE_EXPLOSION_WAIT_TRIGGER', 'TIMING', 'wait', 'canonical_market_state', 'Possivel expansao em preparacao, mas ainda falta confirmacao.', 'Aguardar fechamento fora da faixa e possivel reteste.'),
  BLOCK_CHASE_EXHAUSTION: blocker('BLOCK_CHASE_EXHAUSTION', 'TIMING', 'block', 'canonical_market_state', 'O movimento esta esticado ou perdendo eficiencia.', 'Aguardar pullback, estabilizacao ou nova estrutura.'),
  REVERSAL_FORMING_WAIT_CONFIRMATION: blocker('REVERSAL_FORMING_WAIT_CONFIRMATION', 'TIMING', 'wait', 'canonical_market_state', 'A reversao esta em formacao, ainda sem confirmacao suficiente.', 'Aguardar CHOCH, reclaim, sweep confirmado ou primeira reacao.'),
  DEAD_RANGE_NO_EDGE: blocker('DEAD_RANGE_NO_EDGE', 'REGIME', 'block', 'canonical_market_state', 'O mercado esta lateral e sem pressao direcional suficiente.', 'Aguardar volume, pressao de borda ou rompimento aceito.'),
  ENTRY_TOO_LATE_WAIT_PULLBACK: blocker('ENTRY_TOO_LATE_WAIT_PULLBACK', 'TIMING', 'block', 'entry_timing', 'O preco ja se afastou da zona de entrada.', 'Aguardar pullback ou reteste.'),
  IGNITION_LATE_RISK_WAIT_PULLBACK: blocker('IGNITION_LATE_RISK_WAIT_PULLBACK', 'TIMING', 'block', 'entry_timing', 'A ignicao ocorreu, mas a entrada ja ficou atrasada.', 'Aguardar retorno para a zona de valor.'),
  MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK: blocker('MOVEMENT_LIFECYCLE_LATE_ENTRY_WAIT_PULLBACK', 'TIMING', 'block', 'movement_lifecycle', 'O ciclo do movimento indica risco de perseguir preco.', 'Aguardar novo pullback.'),
  TRADE_QUALITY_POOR: blocker('TRADE_QUALITY_POOR', 'RISK', 'block', 'risk_plan', 'O plano ainda nao possui qualidade suficiente.', 'Reavaliar entrada, stop, alvo e risco-retorno.'),
  PLAN_EXECUTION_NOT_APPROVED: blocker('PLAN_EXECUTION_NOT_APPROVED', 'RISK', 'critical', 'trade_plan', 'O plano nao possui entrada, stop e alvo aprovados para execucao.', 'Aguardar um plano estrutural ou setup-aware valido.'),
  MATHEMATICAL_TARGET_DIAGNOSTIC_ONLY: blocker('MATHEMATICAL_TARGET_DIAGNOSTIC_ONLY', 'TARGET', 'block', 'trade_plan', 'O alvo disponivel e apenas uma projecao matematica.', 'Aguardar alvo estrutural ou setup-aware aprovado.'),
  RISK_GUARD_BLOCKED: blocker('RISK_GUARD_BLOCKED', 'EXTERNAL_GUARD', 'critical', 'risk_guard', 'A execucao foi pausada pela guarda de risco.', 'Aguardar liberacao da guarda de risco.')
});

function descriptorFor(code) {
  if (/^DATA_(INTEGRITY|STALE|IDENTITY|MISSING|RECEIVED_AFTER_DECISION|DECISION_TIME|FRESHNESS)/.test(code)) {
    return blocker(code, 'DATA', 'critical', 'input_data_quality', 'Dados de mercado incompletos, antigos ou inconsistentes.', 'Aguardar uma nova coleta valida.');
  }
  return EXECUTION_BLOCKERS[code] || blocker(
    code,
    'RISK',
    'block',
    'legacy',
    'Existe uma condicao tecnica que impede a entrada agora.',
    'Reavaliar quando a condicao deixar de existir.'
  );
}

export function normalizeExecutionBlockers(codes = []) {
  const unique = [...new Set((codes || []).filter(Boolean).map(String))];
  return unique
    .map(descriptorFor)
    .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 99) - (SEVERITY_ORDER[b.severity] ?? 99));
}

const PHASE_MAP = Object.freeze({
  DEAD_RANGE: 'DEAD_RANGE',
  PRE_EXPLOSION: 'PRE_EXPLOSION',
  IGNITION: 'IGNITION',
  TREND_CONTINUATION: 'CONTINUATION',
  CONTINUATION_ENTRY: 'CONTINUATION',
  HEALTHY_PULLBACK: 'HEALTHY_PULLBACK',
  EXTENDED_MOVE: 'EXTENDED',
  EXHAUSTION: 'EXHAUSTION',
  REVERSAL_WATCH: 'REVERSAL_FORMING',
  REVERSAL_FORMING: 'REVERSAL_FORMING',
  COMPRESSION: 'COMPRESSION'
});

export function resolveCanonicalMarketState({
  marketRegime = {},
  movementLifecycle = {},
  preMoveIntelligence = {},
  reversalContext = {},
  earlyMove = {},
  structure = {}
} = {}) {
  const lifecyclePhase = PHASE_MAP[String(movementLifecycle.phase || '').toUpperCase()] || null;
  const preMovePhase = PHASE_MAP[String(preMoveIntelligence.phase || '').toUpperCase()] || null;
  const earlyPhase = PHASE_MAP[String(earlyMove.phase || '').toUpperCase()] || null;
  const candidates = [lifecyclePhase, preMovePhase, earlyPhase].filter(Boolean);
  const conflicts = [...new Set(candidates)].length > 1 ? [...new Set(candidates)] : [];
  const phase = preMovePhase || lifecyclePhase || earlyPhase || 'NO_DATA';
  const directionBias = preMoveIntelligence.directionBias
    || movementLifecycle.direction
    || marketRegime.direction
    || structure.trend
    || 'NEUTRAL';
  const reasons = [
    ...(preMoveIntelligence.reasons || []),
    ...(movementLifecycle.reasons || []),
    ...(marketRegime.reasons || [])
  ];
  return {
    regime: marketRegime.dominantRegime || structure.regime || 'UNKNOWN',
    phase,
    directionBias: String(directionBias).toUpperCase(),
    confidence: conflicts.length ? 'CONFLICTED' : marketRegime.confidence || 'OBSERVATIONAL',
    authority: preMovePhase ? 'pre_move_intelligence' : lifecyclePhase ? 'movement_lifecycle' : earlyPhase ? 'early_move' : 'none',
    reasons: [...new Set(reasons.filter(Boolean))],
    conflicts,
    reversalEvidenceOnly: reversalContext.isWeakening === true && phase !== 'REVERSAL_FORMING'
  };
}

function validDirectionLevel(signal, entry, value, kind) {
  if (!Number.isFinite(entry) || !Number.isFinite(value) || !(entry > 0) || !(value > 0)) return false;
  if (signal === 'LONG') return kind === 'stop' ? value < entry : value > entry;
  if (signal === 'SHORT') return kind === 'stop' ? value > entry : value < entry;
  return false;
}

function planNumber(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return NaN;
  return Number(value);
}

function integrityFailed(gate = {}) {
  return [...(gate.hardBlockers || []), ...(gate.softBlockers || [])].some(code => /INTEGRITY/.test(code)) ||
    Object.values(gate.timeframes || {}).some(row => row.available === true && row.integritySafe === false);
}

export function buildTradePlanContract({ signal, plan = {} } = {}) {
  const entryPrice = planNumber(plan.entry ?? plan.plannedEntry);
  const stopPrice = planNumber(plan.stopLoss);
  const targetPrices = [plan.takeProfit1, plan.takeProfit2, plan.takeProfit3];
  const mathematicalOnly = plan.qualifiedMathematicalTP === true
    && plan.hasStructuralTP !== true
    && plan.qualifiedSetupAwareTP !== true;
  const targetSource = plan.hasStructuralTP === true || plan.hasStructuralTP1 === true
    ? 'STRUCTURAL_LIQUIDITY'
    : plan.qualifiedSetupAwareTP === true
      ? 'SETUP_AWARE'
      : mathematicalOnly
        ? 'MATHEMATICAL_PROJECTION'
        : 'UNKNOWN';
  const entryApproved = Number.isFinite(entryPrice) && entryPrice > 0;
  const stopExecutionApproved = validDirectionLevel(signal, entryPrice, stopPrice, 'stop');
  const targets = targetPrices.map((value, index) => {
    const price = planNumber(value);
    const candidate = plan.targetMetadata?.[index];
    const evidence = candidate?.price === price ? candidate : {};
    const source = evidence.source || (index === 0 ? targetSource : 'UNVERIFIED_PROJECTION');
    const diagnosticOnly = evidence.diagnosticOnly === true || mathematicalOnly;
    return ({
    level: index + 1,
    price,
    source,
    sourceId: evidence.sourceId || null,
    sourceTimeframe: evidence.sourceTimeframe || null,
    observedLevel: evidence.observedLevel ?? null,
    structural: source === 'STRUCTURAL_LIQUIDITY',
    mathematical: evidence.mathematical === true || ['MATHEMATICAL_PROJECTION', 'SETUP_AWARE', 'UNVERIFIED_PROJECTION'].includes(source),
    diagnosticOnly,
    executable: !diagnosticOnly && Number.isFinite(price) && validDirectionLevel(signal, entryPrice, price, 'target'),
    riskReward: stopExecutionApproved && Number.isFinite(price) ? Math.abs(price - entryPrice) / Math.abs(entryPrice - stopPrice) : null,
    reason: evidence.reason || plan.tpReason || null
  }); });
  const providedTargets = targets.filter(target => target.price !== null);
  const ordered = providedTargets.every((target, index) => target.level === index + 1 && target.executable &&
    (index === 0 || (signal === 'LONG' ? target.price > providedTargets[index - 1].price : target.price < providedTargets[index - 1].price)));
  const targetExecutionApproved = targets[0].executable && ordered;
  const planExecutionApproved = entryApproved
    && stopExecutionApproved
    && targetExecutionApproved
    && plan.valid !== false;
  const blockers = [];
  if (mathematicalOnly) blockers.push('MATHEMATICAL_TARGET_DIAGNOSTIC_ONLY');
  if (!targetExecutionApproved) blockers.push('PRIMARY_TARGET_OR_SEQUENCE_INVALID');
  if (!planExecutionApproved) blockers.push('PLAN_EXECUTION_NOT_APPROVED');
  return {
    entry: { price: entryPrice || null, zone: plan.entryZone || null, source: plan.entrySource || 'LEGACY_PLAN', status: entryApproved ? 'VALID' : 'MISSING' },
    stop: { price: stopPrice || null, source: plan.slAnchor || 'LEGACY_PLAN', structural: /structur/i.test(String(plan.slAnchor || '')), valid: stopExecutionApproved, distancePct: entryPrice > 0 && stopPrice > 0 ? Math.abs(entryPrice - stopPrice) / entryPrice * 100 : null, reason: plan.slReason || null },
    targets,
    targetExecutionApproved,
    stopExecutionApproved,
    planExecutionApproved,
    planQuality: plan.tradeQuality?.grade || plan.riskPlanQuality?.label || 'unknown',
    blockers,
    warnings: [...new Set(plan.executionWarnings || plan.warnings || [])]
  };
}

export function pendingReversalBlocker(entryTiming) {
  return entryTiming?.action === 'WAIT_CONFIRMATION' || entryTiming?.phase === 'REVERSAL_WAIT_CONFIRMATION'
    ? 'REVERSAL_FORMING_WAIT_CONFIRMATION'
    : null;
}

export function buildFinalExecutionDecision({
  dataQuality = {},
  canonicalMarketState = {},
  directionalDecision = {},
  entryTiming = {},
  tradePlan = {},
  riskGuard = {},
  executionBlockers = [],
  score = 0,
  requiredMinScore = 100,
  reducedToScoutOnly = false,
  requestedMode = 'FULL',
  scoutConfirmed = false
} = {}) {
  const direction = directionalDecision.signal || 'NO_TRADE';
  const directional = direction === 'LONG' || direction === 'SHORT';
  const dataBlocked = dataQuality.executionAllowed !== true || integrityFailed(dataQuality);
  const reversalBlocker = pendingReversalBlocker(entryTiming);
  const blockers = normalizeExecutionBlockers([
    ...executionBlockers,
    ...(tradePlan.blockers || []),
    ...(dataBlocked ? ['DATA_QUALITY_BLOCKED'] : []),
    ...(riskGuard.blocked === true ? ['RISK_GUARD_BLOCKED'] : []),
    reversalBlocker
  ]);
  let status = 'NO_OPPORTUNITY';
  if (!directional) {
    status = ['PRE_EXPLOSION', 'COMPRESSION', 'IGNITION'].includes(canonicalMarketState.phase) ? 'WATCHING' : 'NO_OPPORTUNITY';
  } else if (riskGuard.blocked || dataBlocked) {
    status = 'BLOCKED';
  } else if (!tradePlan.planExecutionApproved) {
    status = 'BLOCKED';
  } else if (entryTiming.action === 'WAIT_PULLBACK' || blockers.some(item => /LATE|CHASE|EXHAUSTION/.test(item.code))) {
    status = 'WAIT_PULLBACK';
  } else if (canonicalMarketState.phase === 'PRE_EXPLOSION' || entryTiming.action === 'WAIT') {
    status = 'WAIT_TRIGGER';
  } else if (reversalBlocker && entryTiming.blocked !== true && blockers.every(item => item.code === reversalBlocker)) {
    status = 'WAIT_TRIGGER';
  } else if (blockers.length || entryTiming.blocked === true) {
    status = 'BLOCKED';
  } else if (!['FULL', 'SCOUT'].includes(requestedMode)) {
    status = 'WATCHING';
  } else if (requestedMode === 'SCOUT' && scoutConfirmed && Number(score) >= Number(requiredMinScore)) {
    status = 'SCOUT_RELEASED';
  } else if (requestedMode === 'SCOUT' || reducedToScoutOnly || ['SCOUT_ONLY', 'SCOUT_ALLOWED'].includes(entryTiming.action)) {
    status = 'SCOUT_ONLY';
  } else if (Number(score) >= Number(requiredMinScore)) {
    status = 'ENTRY_RELEASED';
  } else {
    status = 'SETUP_FORMING';
  }
  return {
    status,
    direction,
    isExecutable: ['ENTRY_RELEASED', 'SCOUT_RELEASED'].includes(status),
    authorizedMode: status === 'ENTRY_RELEASED' ? 'FULL' : status === 'SCOUT_RELEASED' ? 'SCOUT' : null,
    fullAuthorized: status === 'ENTRY_RELEASED',
    scoutAuthorized: status === 'SCOUT_RELEASED',
    primaryBlocker: blockers[0] || null,
    secondaryBlockers: blockers.slice(1),
    nextRequiredTrigger: blockers[0]?.suggestedNextAction || entryTiming.triggerNeeded || null,
    authority: 'final_execution_decision'
  };
}

export function buildDecisionTrace({ auditTrace = false, ...input } = {}) {
  const summary = {
    version: 'decision-trace-v1',
    dataState: input.dataState || null,
    canonicalMarketState: input.canonicalMarketState || null,
    directionalDecision: input.directionalDecision || null,
    setupDecision: input.setupDecision || null,
    timingDecision: input.timingDecision || null,
    tradePlanDecision: input.tradePlanDecision || null,
    guardDecision: input.guardDecision || null,
    finalDecision: input.finalDecision || null,
    primaryBlocker: input.finalDecision?.primaryBlocker || null,
    secondaryBlockers: input.finalDecision?.secondaryBlockers || [],
    scoreBeforeCaps: input.scoreBeforeCaps ?? null,
    scoreAfterCaps: input.scoreAfterCaps ?? null,
    appliedCaps: input.appliedCaps || [],
    warnings: input.warnings || [],
    androsIntelligentUsed: false
  };
  if (auditTrace) return summary;
  return {
    version: summary.version,
    canonicalMarketState: summary.canonicalMarketState,
    finalDecision: summary.finalDecision,
    primaryBlocker: summary.primaryBlocker,
    scoreBeforeCaps: summary.scoreBeforeCaps,
    scoreAfterCaps: summary.scoreAfterCaps,
    androsIntelligentUsed: false
  };
}

export function validateExecutionAuthority(signal = {}, mode = 'FULL') {
  const freshnessBlockers = signal.inputDataQuality
    ? recheckInputFreshness(signal, Date.now())
    : ['DATA_FRESHNESS_UNVERIFIABLE'];
  const decision = signal.finalExecutionDecision || {};
  const direction = signal.rawSignal || signal.direction || decision.direction;
  const fullApproved = decision.status === 'ENTRY_RELEASED' && decision.fullAuthorized === true;
  const scoutApproved = decision.status === 'SCOUT_RELEASED' && decision.scoutAuthorized === true;
  const authorized = decision.authority === 'final_execution_decision' && decision.isExecutable === true &&
    decision.direction === direction && (mode === 'SCOUT' ? scoutApproved || fullApproved : fullApproved);
  const plan = signal.tradePlan || {};
  const gate = signal.dataQualityGate || signal.dataState || {};
  const integrityBlocked = integrityFailed(gate);
  const softDataOnly = gate.allowDegradedHtfForScout === true && !integrityBlocked &&
    (gate.hardBlockers || []).every(code => ['HTF_DATA_INSUFFICIENT', 'HTF_DATA_DEGRADED_SCOUT_ONLY'].includes(code));
  const dataAllowed = !integrityBlocked && (gate.executionAllowed === true || mode === 'SCOUT' && decision.scoutAuthorized && softDataOnly);
  const reversalBlocker = pendingReversalBlocker(signal.entryTiming);
  const blocked = freshnessBlockers.length > 0 || (signal.executionBlockers || []).length > 0 || signal.blockedByGuard === true || signal.entryTiming?.blocked === true || reversalBlocker !== null || !dataAllowed || signal.setupReadiness?.canEvaluateSetup === false;
  const entry = planNumber(signal.entryPrice ?? signal.entry ?? signal.tradeStrategy?.entry ?? plan.entry?.price);
  const stop = planNumber(signal.stopLoss ?? signal.tradeStrategy?.stopLoss ?? plan.stop?.price);
  const values = [signal.takeProfit1 ?? signal.tradeStrategy?.takeProfit ?? plan.targets?.[0]?.price,
    signal.takeProfit2 ?? signal.tradeStrategy?.takeProfit2 ?? plan.targets?.[1]?.price,
    signal.takeProfit3 ?? signal.tradeStrategy?.takeProfit3 ?? plan.targets?.[2]?.price];
  const primaryValid = validDirectionLevel(direction, entry, planNumber(values[0]), 'target');
  const provided = values.map((value, index) => ({ value, index })).filter(item => item.value != null);
  const geometry = primaryValid && validDirectionLevel(direction, entry, stop, 'stop') &&
    entry === plan.entry?.price && stop === plan.stop?.price && provided.every((item, index) => item.index === index &&
      planNumber(item.value) === plan.targets?.[index]?.price && validDirectionLevel(direction, entry, planNumber(item.value), 'target') &&
      (index === 0 || (direction === 'LONG' ? planNumber(item.value) > planNumber(provided[index - 1].value) : planNumber(item.value) < planNumber(provided[index - 1].value))));
  return { allowed: authorized && plan.planExecutionApproved === true && !blocked && geometry,
    reason: !authorized ? 'FINAL_AUTHORITY_NOT_GRANTED' : !plan.planExecutionApproved ? 'PLAN_EXECUTION_NOT_APPROVED' : blocked ? freshnessBlockers[0] || signal.executionBlockers?.[0] || reversalBlocker || 'EXECUTION_BLOCKED' : !geometry ? 'PLAN_LEVELS_CHANGED_OR_INVALID' : null };
}

// A confirmed watcher trigger requests the same authority; labels never grant it.
export function authorizeTriggeredExecution(signal = {}, trigger = {}, executionPlan = {}) {
  const mode = trigger.executionMode === 'SCOUT' ? 'SCOUT' : 'FULL';
  const direction = signal.rawSignal || signal.direction;
  const previous = signal.finalExecutionDecision;
  const previousConsistent = previous?.status === 'ENTRY_RELEASED'
    ? previous.isExecutable === true && previous.fullAuthorized === true
    : previous?.status === 'SCOUT_RELEASED'
      ? previous.isExecutable === true && previous.scoutAuthorized === true
      : previous?.isExecutable === false && previous.fullAuthorized !== true && previous.scoutAuthorized !== true;
  const safeToReevaluate = previous?.authority === 'final_execution_decision' &&
    previousConsistent && ['LONG', 'SHORT'].includes(direction) && previous.direction === direction &&
    ['WAIT_TRIGGER', 'WATCHING', 'SETUP_FORMING', 'SCOUT_ONLY', 'SCOUT_RELEASED', 'ENTRY_RELEASED'].includes(previous.status);
  if (!safeToReevaluate) {
    return { ...signal, isExecutable: false, scoutReady: false, signalStage: 'BLOCKED',
      executionBlockers: [...new Set([...(Array.isArray(signal.executionBlockers) ? signal.executionBlockers : []), 'OFFICIAL_DECISION_NOT_RELEASABLE'])] };
  }
  const tradePlan = buildTradePlanContract({ signal: direction, plan: {
    ...signal.tradeStrategy, ...signal,
    targetMetadata: signal.targetMetadata || signal.tradeStrategy?.targetMetadata || signal.tradePlan?.targets,
    entry: signal.entryPrice ?? signal.entry ?? signal.tradeStrategy?.entry,
    stopLoss: signal.stopLoss ?? signal.tradeStrategy?.stopLoss,
    takeProfit1: signal.takeProfit1 ?? signal.tradeStrategy?.takeProfit,
    takeProfit2: signal.takeProfit2 ?? signal.tradeStrategy?.takeProfit2,
    takeProfit3: signal.takeProfit3 ?? signal.tradeStrategy?.takeProfit3,
    hasStructuralTP: signal.tradeStrategy?.hasStructuralTP1 === true,
    qualifiedSetupAwareTP: signal.tradeStrategy?.qualifiedSetupAwareTP === true
  } });
  const finalExecutionDecision = buildFinalExecutionDecision({
    dataQuality: signal.dataQualityGate || signal.dataState || {}, tradePlan,
    directionalDecision: { signal: direction }, entryTiming: signal.entryTiming || {},
    executionBlockers: [...(signal.executionBlockers || []), ...(trigger.allowed === true ? [] : ['TRIGGER_NOT_CONFIRMED'])],
    riskGuard: { blocked: signal.blockedByGuard === true },
    score: signal.confidenceScore ?? signal.score100,
    requiredMinScore: mode === 'SCOUT' ? executionPlan.scout?.minScore ?? 62 : trigger.alphaEntryScore ?? 85,
    requestedMode: mode, scoutConfirmed: trigger.allowed === true,
    reducedToScoutOnly: mode === 'SCOUT'
  });
  return { ...signal, tradePlan, finalExecutionDecision, isExecutable: finalExecutionDecision.isExecutable,
    executionMode: mode, scoutReady: finalExecutionDecision.scoutAuthorized,
    signalStage: finalExecutionDecision.isExecutable ? 'EXECUTABLE' : 'BLOCKED' };
}
