export const AGENT_STATUSES = Object.freeze([
  'NO_SIGNAL',
  'WATCHING',
  'SETUP',
  'ENTRY',
  'EXECUTABLE',
  'BLOCKED'
]);

export const AGENT_DIRECTIONS = Object.freeze(['LONG', 'SHORT', 'NEUTRAL']);

export const FINAL_STATUSES = Object.freeze([
  'NO_SIGNAL',
  'WATCHING',
  'SETUP',
  'ENTRY',
  'EXECUTABLE',
  'CONFLICT',
  'BLOCKED'
]);

const STATUS_SET = new Set(AGENT_STATUSES);
const DIRECTION_SET = new Set(AGENT_DIRECTIONS);

export function createAgentOutput(agent, input = {}, overrides = {}) {
  return normalizeAgentOutput({
    agent,
    symbol: input.symbol || '',
    market: input.market || input.marketType || 'crypto',
    timeframe: input.timeframe || '15m',
    status: 'NO_SIGNAL',
    direction: 'NEUTRAL',
    confidence: 0,
    phase: 'invalidated',
    pattern: null,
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
  const confidence = clampInt(output.confidence, 0, 100);
  const takeProfit = Array.isArray(output.takeProfit)
    ? output.takeProfit.filter(Number.isFinite)
    : Number.isFinite(output.takeProfit)
      ? [output.takeProfit]
      : [];

  return {
    ...output,
    status,
    direction,
    confidence,
    takeProfit,
    blockers: uniqueStrings(output.blockers),
    confirmations: uniqueStrings(output.confirmations),
    warnings: uniqueStrings(output.warnings),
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
    SETUP: 2,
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

function uniqueStrings(values) {
  return [...new Set((Array.isArray(values) ? values : [])
    .map(value => String(value || '').trim())
    .filter(Boolean))];
}
