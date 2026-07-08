const MANUAL_TIMING_BLOCKERS = new Set([
  'ENTRY_TOO_LATE_WAIT_PULLBACK',
  'ENTRY_NEEDS_PULLBACK_OR_VWAP_HOLD',
  'LATE_ENTRY_SEVERE_RISK_EXCEEDED',
  'LATE_ENTRY_SEVERE_ATR_EXCEEDED',
  'IGNITION_LATE_RISK_WAIT_PULLBACK',
  'BLOCK_CHASE_EXHAUSTION'
]);

export function isManualTimingSource(options = {}) {
  return ['manual', 'screenshot_api_validation'].includes(String(options.source || '').toLowerCase()) ||
    Boolean(options.manualSelectedTimeframe);
}

export function hasTimingBlocker({ executionBlockers = [], entryTiming = {}, lateEntryResult = {}, movementLifecycle = {}, preMovePhase = '' } = {}) {
  return executionBlockers.some(blocker => MANUAL_TIMING_BLOCKERS.has(blocker)) ||
    entryTiming?.blocked === true ||
    lateEntryResult?.blocked === true ||
    movementLifecycle?.blocksChase === true ||
    String(preMovePhase || '').toUpperCase() === 'EXHAUSTION';
}

export function manualStageFromTiming({ hasDirectionalIntent, isExecutable, timingBlocked, entryTiming = {}, executionBlockers = [], movementLifecycle = {}, preMovePhase = '' }) {
  if (!hasDirectionalIntent) return 'NO_TRADE';
  if (!timingBlocked && isExecutable) return 'ENTRY_RELEASED';
  if (entryTiming?.action === 'SCOUT_ALLOWED' || entryTiming?.action === 'SCOUT_ONLY') return 'SCOUT_ONLY';
  if (executionBlockers.some(blocker => String(blocker).startsWith('LATE_ENTRY_SEVERE')) || entryTiming?.phase === 'TOO_LATE_WAIT_PULLBACK') return 'LATE_ENTRY_BLOCKED';
  if (executionBlockers.includes('ENTRY_TOO_LATE_WAIT_PULLBACK') ||
      executionBlockers.includes('ENTRY_NEEDS_PULLBACK_OR_VWAP_HOLD') ||
      executionBlockers.includes('IGNITION_LATE_RISK_WAIT_PULLBACK') ||
      movementLifecycle?.blocksChase === true ||
      String(preMovePhase || '').toUpperCase() === 'EXHAUSTION') return 'WAIT_PULLBACK';
  return 'DIRECTION_ONLY';
}

export function buildManualEntryVerdict({
  direction = 'NO_TRADE',
  hasDirectionalIntent = false,
  isExecutable = false,
  status = 'NO_TRADE',
  currentPrice = null,
  aiResult = {},
  entryTiming = {},
  lateEntryResult = {},
  executionBlockers = [],
  movementLifecycle = {},
  preMoveIntelligence = {},
  maContext = {},
  validationPlan = {}
} = {}) {
  const entryNow = hasDirectionalIntent && isExecutable && status === 'ENTRY_RELEASED';
  const waitReason = executionBlockers[0] ||
    entryTiming?.blockers?.[0] ||
    lateEntryResult?.reason ||
    (movementLifecycle?.blocksChase ? 'MOVEMENT_LIFECYCLE_BLOCKS_CHASE' : null) ||
    (preMoveIntelligence?.phase === 'EXHAUSTION' ? 'PRE_MOVE_EXHAUSTION' : null);
  const reason = !hasDirectionalIntent
    ? 'Sem direcao operacional clara.'
    : entryNow
      ? 'Entrada liberada pelo funil tecnico.'
      : humanizeTechnicalReason(waitReason || entryTiming?.presentation?.label || 'Direcao existe, mas entrada ainda nao esta liberada.');
  return {
    direction: hasDirectionalIntent ? direction : 'NO_TRADE',
    entryNow,
    status,
    reason,
    nextAction: entryNow
      ? 'Validar execucao e plano de risco antes da ordem.'
      : entryTiming?.presentation?.nextAction || validationPlan?.nextSteps?.[0] || 'Aguardar pullback/reteste e novo candle de confirmacao.',
    idealPullbackZone: buildIdealPullbackZone({ direction, currentPrice, aiResult, maContext, validationPlan }),
    invalidationPrice: Number(aiResult.stopLoss || validationPlan?.activeScenario?.invalidationPrice || null) || null,
    triggerPrice: Number(aiResult.entry || validationPlan?.activeScenario?.triggerPrice || null) || null,
    riskWarning: entryNow ? null : buildManualRiskWarning({ direction, status, waitReason, movementLifecycle, preMoveIntelligence })
  };
}

function buildIdealPullbackZone({ direction, currentPrice, aiResult = {}, maContext = {}, validationPlan = {} }) {
  const ema21 = Number(maContext?.values?.ema21);
  const ema50 = Number(maContext?.values?.ema50);
  const entry = Number(aiResult.entry || validationPlan?.activeScenario?.triggerPrice);
  if (Number.isFinite(ema21) && Number.isFinite(ema50)) {
    return { from: Math.min(ema21, ema50), to: Math.max(ema21, ema50), basedOn: 'EMA' };
  }
  if (Number.isFinite(entry)) {
    const width = Math.max(Math.abs(entry) * 0.002, Math.abs(Number(currentPrice || entry)) * 0.001);
    return { from: entry - width, to: entry + width, basedOn: direction === 'SHORT' ? 'resistance' : 'support' };
  }
  return { from: null, to: null, basedOn: 'unknown' };
}

function buildManualRiskWarning({ direction, status, waitReason, movementLifecycle = {}, preMoveIntelligence = {} }) {
  if (status === 'LATE_ENTRY_BLOCKED') return `${direction}: entrada bloqueada porque o movimento ja esta esticado.`;
  if (status === 'WAIT_PULLBACK') return `${direction}: tendencia provavel, mas venda/compra atrasada. Aguardar pullback/reteste e rejeicao.`;
  if (status === 'SCOUT_ONLY') return `${direction}: permitir no maximo scout pequeno, sem entrada cheia.`;
  if (movementLifecycle?.blocksChase) return 'Lifecycle bloqueia perseguir candle.';
  if (preMoveIntelligence?.phase === 'EXHAUSTION') return 'Pre-move marcou exaustao; risco de pullback contra a tese.';
  return waitReason ? humanizeTechnicalReason(waitReason) : null;
}

function humanizeTechnicalReason(reason = '') {
  const map = {
    ENTRY_TOO_LATE_WAIT_PULLBACK: 'Preco ja andou demais; aguardar pullback ou reteste.',
    ENTRY_NEEDS_PULLBACK_OR_VWAP_HOLD: 'Movimento precisa voltar para zona de valor, VWAP ou EMA antes da entrada.',
    LATE_ENTRY_SEVERE_RISK_EXCEEDED: 'Entrada atrasada: movimento consumiu risco demais desde a zona ideal.',
    LATE_ENTRY_SEVERE_ATR_EXCEEDED: 'Entrada atrasada: movimento ja passou do limite de ATR permitido.',
    IGNITION_LATE_RISK_WAIT_PULLBACK: 'Ignicao ja ficou atrasada; aguardar pullback.',
    BLOCK_CHASE_EXHAUSTION: 'Movimento em exaustao; nao perseguir.',
    MOVEMENT_LIFECYCLE_BLOCKS_CHASE: 'Ciclo do movimento bloqueia perseguir candle.',
    PRE_MOVE_EXHAUSTION: 'Pre-movimento em exaustao; risco de pullback contra a tese.'
  };
  return map[reason] || String(reason || 'Aguardar confirmacao de timing.');
}
