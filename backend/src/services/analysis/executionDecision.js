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
  if (!(entry > 0) || !(value > 0)) return false;
  if (signal === 'LONG') return kind === 'stop' ? value < entry : value > entry;
  if (signal === 'SHORT') return kind === 'stop' ? value > entry : value < entry;
  return false;
}

export function buildTradePlanContract({ signal, plan = {} } = {}) {
  const entryPrice = Number(plan.entry || plan.plannedEntry || 0);
  const stopPrice = Number(plan.stopLoss || 0);
  const targetPrices = [plan.takeProfit1, plan.takeProfit2, plan.takeProfit3].map(Number).filter(value => value > 0);
  const mathematicalOnly = plan.qualifiedMathematicalTP === true
    && plan.hasStructuralTP !== true
    && plan.qualifiedSetupAwareTP !== true;
  const targetSource = plan.hasStructuralTP === true || plan.hasStructuralTP1 === true
    ? 'STRUCTURAL_LIQUIDITY'
    : plan.qualifiedSetupAwareTP === true
      ? 'SETUP_AWARE'
      : mathematicalOnly
        ? 'MATHEMATICAL_PROJECTION'
        : 'OPERATIONAL_ZONE';
  const entryApproved = entryPrice > 0;
  const stopExecutionApproved = validDirectionLevel(signal, entryPrice, stopPrice, 'stop');
  const targets = targetPrices.map((price, index) => ({
    level: index + 1,
    price,
    source: targetSource,
    structural: targetSource === 'STRUCTURAL_LIQUIDITY',
    mathematical: targetSource === 'MATHEMATICAL_PROJECTION',
    diagnosticOnly: mathematicalOnly,
    executable: !mathematicalOnly && validDirectionLevel(signal, entryPrice, price, 'target'),
    riskReward: stopExecutionApproved ? Math.abs(price - entryPrice) / Math.abs(entryPrice - stopPrice) : null,
    reason: plan.tpReason || null
  }));
  const targetExecutionApproved = targets.some(target => target.executable);
  const planExecutionApproved = entryApproved
    && stopExecutionApproved
    && targetExecutionApproved
    && plan.valid !== false;
  const blockers = [];
  if (mathematicalOnly) blockers.push('MATHEMATICAL_TARGET_DIAGNOSTIC_ONLY');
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
  reducedToScoutOnly = false
} = {}) {
  const direction = directionalDecision.signal || 'NO_TRADE';
  const directional = direction === 'LONG' || direction === 'SHORT';
  const blockers = normalizeExecutionBlockers([
    ...executionBlockers,
    ...(tradePlan.blockers || []),
    ...(dataQuality.executionAllowed === false ? ['DATA_QUALITY_BLOCKED'] : []),
    ...(riskGuard.blocked === true ? ['RISK_GUARD_BLOCKED'] : [])
  ]);
  let status = 'NO_OPPORTUNITY';
  if (!directional) {
    status = ['PRE_EXPLOSION', 'COMPRESSION', 'IGNITION'].includes(canonicalMarketState.phase) ? 'WATCHING' : 'NO_OPPORTUNITY';
  } else if (riskGuard.blocked || dataQuality.executionAllowed === false) {
    status = 'BLOCKED';
  } else if (entryTiming.action === 'WAIT_PULLBACK' || blockers.some(item => /LATE|CHASE|EXHAUSTION/.test(item.code))) {
    status = 'WAIT_PULLBACK';
  } else if (canonicalMarketState.phase === 'PRE_EXPLOSION' || entryTiming.action === 'WAIT') {
    status = 'WAIT_TRIGGER';
  } else if (reducedToScoutOnly || ['SCOUT_ONLY', 'SCOUT_ALLOWED'].includes(entryTiming.action)) {
    status = 'SCOUT_ONLY';
  } else if (!tradePlan.planExecutionApproved || blockers.length) {
    status = 'BLOCKED';
  } else if (Number(score) >= Number(requiredMinScore)) {
    status = 'ENTRY_RELEASED';
  } else {
    status = 'SETUP_FORMING';
  }
  return {
    status,
    direction,
    isExecutable: status === 'ENTRY_RELEASED',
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
