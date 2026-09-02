export const AGENT_STATUSES = Object.freeze([
  'NO_SIGNAL',
  'WATCHING',
  'PRE_MOVEMENT',
  'SCOUT_READY',
  'WAIT_CONFIRMATION',
  'SETUP',
  'ENTRY',
  'EXECUTABLE',
  'BLOCKED'
]);

export const AGENT_DIRECTIONS = Object.freeze(['LONG', 'SHORT', 'NEUTRAL']);
export const RADAR_MODES = Object.freeze(['PRE_MOVEMENT', 'CONFIRMATION_PENDING', 'CONFIRMED']);

export const FINAL_STATUSES = Object.freeze([
  'NO_SIGNAL',
  'WATCHING',
  'PRE_MOVEMENT',
  'SCOUT_READY',
  'WAIT_CONFIRMATION',
  'SETUP',
  'ENTRY',
  'EXECUTABLE',
  'CONFLICT',
  'BLOCKED'
]);

const STATUS_SET = new Set(AGENT_STATUSES);
const DIRECTION_SET = new Set(AGENT_DIRECTIONS);
const RADAR_MODE_SET = new Set(RADAR_MODES);

export function createAgentOutput(agent, input = {}, overrides = {}) {
  const currentPrice = Number(
    overrides.currentPrice ??
    input.indicators?.currentPrice ??
    input.marketContext?.currentPrice ??
    input.candles?.[input.candles.length - 1]?.close
  );
  return normalizeAgentOutput({
    agent,
    symbol: input.symbol || '',
    market: input.market || input.marketType || 'crypto',
    timeframe: input.timeframe || '15m',
    radarMode: 'PRE_MOVEMENT',
    status: 'NO_SIGNAL',
    direction: 'NEUTRAL',
    confirmed: false,
    confidence: 0,
    score: null,
    weight: null,
    bias: null,
    riskLevel: null,
    explain: [],
    uiLabel: null,
    phase: 'invalidated',
    pattern: null,
    currentPrice: Number.isFinite(currentPrice) ? currentPrice : null,
    confirmationPlan: null,
    earlyEntryPlan: null,
    invalidationPlan: null,
    missingConfirmations: [],
    entryZone: null,
    triggerPrice: null,
    stopLoss: null,
    takeProfit: [],
    invalidationPrice: null,
    riskReward: null,
    blockers: [],
    confirmations: [],
    warnings: [],
    reason: '',
    sendToRadar: false,
    sendToAutoSignals: false,
    sendToNexus: false,
    radarOnly: false,
    executionCandidate: false,
    rawEvidence: {},
    ...overrides
  });
}

export function normalizeAgentOutput(output = {}) {
  const status = STATUS_SET.has(output.status) ? output.status : 'NO_SIGNAL';
  const direction = DIRECTION_SET.has(output.direction) ? output.direction : 'NEUTRAL';
  const confirmed = output.confirmed === true || ['ENTRY', 'EXECUTABLE'].includes(status);
  const radarMode = RADAR_MODE_SET.has(output.radarMode)
    ? output.radarMode
    : confirmed
      ? 'CONFIRMED'
      : status === 'WAIT_CONFIRMATION'
        ? 'CONFIRMATION_PENDING'
        : 'PRE_MOVEMENT';
  const confidence = clampInt(output.confidence, 0, 100);
  const score = clampInt(output.score ?? confidence, 0, 100);
  const weight = normalizeWeight(output.weight, output.agent);
  const bias = normalizeBias(output.bias, direction);
  const takeProfit = Array.isArray(output.takeProfit)
    ? output.takeProfit.filter(Number.isFinite)
    : Number.isFinite(output.takeProfit)
      ? [output.takeProfit]
      : [];
  const confirmationPlan = normalizeConfirmationPlan(output, status, confirmed);
  const invalidationPlan = normalizeInvalidationPlan(output, direction);
  const earlyEntryPlan = normalizeEarlyEntryPlan(output, status, confirmed);
  const missingConfirmations = uniqueStrings(output.missingConfirmations?.length ? output.missingConfirmations : inferMissingConfirmations(status, output));
  const sendToRadar = output.sendToRadar ?? shouldSendToRadar(status, radarMode);
  const sendToAutoSignals = output.sendToAutoSignals ?? (confirmed && status === 'EXECUTABLE' && output.executionCandidate === true && !output.blockers?.length);
  const riskLevel = normalizeRiskLevel(output.riskLevel ?? output.earlyEntryPlan?.risk, status, output);
  const explain = normalizeExplain(output.explain, output);

  return {
    ...output,
    radarMode,
    status,
    direction,
    confirmed,
    confidence,
    score,
    weight,
    bias,
    riskLevel,
    explain,
    uiLabel: output.uiLabel || friendlyAgentName(output.agent),
    confirmationPlan,
    earlyEntryPlan,
    invalidationPlan,
    missingConfirmations,
    takeProfit,
    blockers: uniqueStrings(output.blockers),
    confirmations: uniqueStrings(output.confirmations),
    warnings: uniqueStrings(output.warnings),
    sendToRadar: Boolean(sendToRadar),
    sendToAutoSignals: Boolean(sendToAutoSignals),
    sendToNexus: Boolean(output.sendToNexus),
    radarOnly: Boolean(output.radarOnly),
    executionCandidate: Boolean(output.executionCandidate),
    rawEvidence: output.rawEvidence && typeof output.rawEvidence === 'object' ? output.rawEvidence : {}
  };
}

export function statusRank(status) {
  return {
    NO_SIGNAL: 0,
    WATCHING: 1,
    PRE_MOVEMENT: 1,
    WAIT_CONFIRMATION: 2,
    SETUP: 2,
    SCOUT_READY: 2,
    BLOCKED: 2,
    ENTRY: 3,
    EXECUTABLE: 4
  }[status] ?? 0;
}

function clampInt(value, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return min;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

function normalizeWeight(weight, agent) {
  const parsed = Number(weight);
  if (Number.isFinite(parsed) && parsed > 0) return Math.min(2, Math.max(0.1, parsed));
  return {
    RiskPlanAgent: 1.25,
    BreakoutRetestAgent: 1.15,
    ChartPatternAgent: 1.05,
    PullbackAgent: 1.05,
    ContinuationAgent: 1.05,
    ReversalAgent: 1.05,
    LiquiditySweepAgent: 1.05,
    FalseBreakoutAgent: 1.05,
    VolumeConfirmationAgent: 0.9,
    MultiTimeframeBiasAgent: 0.85,
    MomentumConfirmationAgent: 0.8
  }[agent] || 1;
}

function normalizeBias(bias, direction) {
  const value = String(bias || '').toLowerCase();
  if (['bullish', 'bearish', 'neutral'].includes(value)) return value;
  if (direction === 'LONG') return 'bullish';
  if (direction === 'SHORT') return 'bearish';
  return 'neutral';
}

function normalizeRiskLevel(value, status, output) {
  const upper = String(value || '').toUpperCase();
  if (['LOW', 'MEDIUM', 'HIGH'].includes(upper)) return upper;
  if (output.blockers?.length || ['PRE_MOVEMENT', 'WATCHING'].includes(status)) return 'HIGH';
  if (['WAIT_CONFIRMATION', 'SETUP', 'SCOUT_READY'].includes(status)) return 'MEDIUM';
  return 'LOW';
}

function normalizeExplain(explain, output) {
  const lines = Array.isArray(explain) ? explain : [];
  const generated = [
    output.reason,
    ...(output.confirmations || []).slice(0, 2).map(item => `Confirmacao: ${item}`),
    ...(output.warnings || []).slice(0, 2).map(item => `Alerta: ${item}`),
    ...(output.blockers || []).slice(0, 2).map(item => `Bloqueio: ${item}`)
  ];
  return uniqueStrings([...lines, ...generated]).slice(0, 8);
}

function friendlyAgentName(agent) {
  return {
    ChartPatternAgent: 'Padroes graficos',
    BreakoutRetestAgent: 'Rompimento e reteste',
    PullbackAgent: 'Pullback',
    ContinuationAgent: 'Continuacao',
    ReversalAgent: 'Reversao',
    LiquiditySweepAgent: 'Liquidez',
    FalseBreakoutAgent: 'Falso rompimento',
    VolumeConfirmationAgent: 'Volume',
    MultiTimeframeBiasAgent: 'Multi-timeframe',
    MomentumConfirmationAgent: 'Momentum',
    RiskPlanAgent: 'Plano de risco'
  }[agent] || agent || 'Agente Nexus';
}

function uniqueStrings(values) {
  return [...new Set((Array.isArray(values) ? values : [])
    .map(value => String(value || '').trim())
    .filter(Boolean))];
}

function normalizeConfirmationPlan(output, status, confirmed) {
  const plan = output.confirmationPlan || {};
  const triggerPrice = Number(plan.triggerPrice ?? output.triggerPrice ?? output.entryZone?.midpoint);
  const triggerType = plan.triggerType || inferTriggerType(output);
  return {
    triggerPrice: Number.isFinite(triggerPrice) ? triggerPrice : null,
    triggerType,
    confirmationText: plan.confirmationText || buildConfirmationText(output.direction, triggerPrice, triggerType, status, confirmed),
    retestRequired: Boolean(plan.retestRequired ?? ['breakout_retest', 'chart_pattern'].includes(String(output.pattern || ''))),
    volumeRequired: Boolean(plan.volumeRequired ?? !confirmed)
  };
}

function normalizeInvalidationPlan(output, direction) {
  const plan = output.invalidationPlan || {};
  const invalidationPrice = Number(plan.invalidationPrice ?? output.invalidationPrice ?? output.stopLoss);
  return {
    invalidationPrice: Number.isFinite(invalidationPrice) ? invalidationPrice : null,
    invalidationText: plan.invalidationText || buildInvalidationText(direction, invalidationPrice)
  };
}

function normalizeEarlyEntryPlan(output, status, confirmed) {
  const plan = output.earlyEntryPlan || {};
  const earlyStatus = ['WATCHING', 'PRE_MOVEMENT', 'WAIT_CONFIRMATION', 'SETUP', 'SCOUT_READY'].includes(status);
  return {
    allowed: Boolean(plan.allowed ?? earlyStatus),
    risk: plan.risk || (confirmed ? 'LOW' : status === 'SCOUT_READY' ? 'MEDIUM' : 'HIGH'),
    warning: plan.warning || (confirmed ? '' : 'Entrada antecipada ainda nao tem confirmacao completa; risco maior que sinal automatico.'),
    suggestedBehavior: plan.suggestedBehavior || (confirmed ? 'Plano confirmado; seguir regras de execucao.' : 'Acompanhar no Radar ou entrar pequeno somente se aceitar risco antecipado.')
  };
}

function inferMissingConfirmations(status, output) {
  if (['ENTRY', 'EXECUTABLE'].includes(status)) return [];
  if (status === 'NO_SIGNAL') return [];
  const missing = [];
  const warnings = uniqueStrings(output.warnings);
  if (!output.confirmed) missing.push('CONFIRMATION_CLOSE');
  if (warnings.includes('WAIT_RETEST_BEFORE_ENTRY') || String(output.pattern || '').includes('breakout')) missing.push('RETEST');
  if (warnings.includes('BREAKOUT_WITHOUT_VOLUME') || output.confirmationPlan?.volumeRequired !== false) missing.push('VOLUME');
  if (!output.stopLoss || !output.takeProfit?.length) missing.push('RISK_PLAN');
  return missing;
}

function shouldSendToRadar(status, radarMode) {
  return ['WATCHING', 'PRE_MOVEMENT', 'WAIT_CONFIRMATION', 'SCOUT_READY', 'SETUP', 'ENTRY', 'EXECUTABLE'].includes(status)
    || radarMode === 'PRE_MOVEMENT'
    || radarMode === 'CONFIRMATION_PENDING';
}

function inferTriggerType(output) {
  const phase = String(output.phase || '').toLowerCase();
  const pattern = String(output.pattern || '').toLowerCase();
  if (phase.includes('retest')) return 'RETEST_CONFIRMATION';
  if (phase.includes('pullback')) return 'PULLBACK_RESUME';
  if (pattern.includes('sweep')) return 'SWEEP_RECLAIM';
  if (pattern.includes('false')) return 'RANGE_RECLAIM';
  if (pattern.includes('reversal')) return 'CHOCH_OR_RECLAIM';
  return 'CLOSED_BREAKOUT';
}

function buildConfirmationText(direction, triggerPrice, triggerType, status, confirmed) {
  if (confirmed) return 'Tese confirmada; validar apenas se o plano de risco continuar valido.';
  const priceText = Number.isFinite(triggerPrice) ? ` em ${formatNumber(triggerPrice)}` : '';
  if (direction === 'LONG') return `Confirmar LONG com ${triggerType.toLowerCase().replace(/_/g, ' ')}${priceText}, preferencialmente com volume e candle fechado.`;
  if (direction === 'SHORT') return `Confirmar SHORT com ${triggerType.toLowerCase().replace(/_/g, ' ')}${priceText}, preferencialmente com volume e candle fechado.`;
  return 'Aguardar rompimento direcional claro para confirmar a tese.';
}

function buildInvalidationText(direction, invalidationPrice) {
  const priceText = Number.isFinite(invalidationPrice) ? ` ${formatNumber(invalidationPrice)}` : ' a estrutura oposta';
  if (direction === 'LONG') return `Invalida se perder${priceText} ou devolver a zona sem volume.`;
  if (direction === 'SHORT') return `Invalida se recuperar acima de${priceText} ou devolver a perda do suporte.`;
  return `Invalida se continuar sem direcao ou romper falsamente os dois lados da faixa.`;
}

function formatNumber(value) {
  if (!Number.isFinite(value)) return '';
  if (Math.abs(value) >= 1000) return value.toFixed(2);
  if (Math.abs(value) >= 1) return value.toFixed(4);
  return value.toFixed(6);
}
