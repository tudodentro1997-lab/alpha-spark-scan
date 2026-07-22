import crypto from 'node:crypto';

const DEFAULTS = Object.freeze({
  maxWindowMs: 4 * 60 * 60 * 1000,
  maxEntryDistancePct: 0.005,
  maxStructureDistancePct: 0.0075
});

function num(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function stableStringify(value) {
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function hash(value) {
  return crypto.createHash('sha256').update(stableStringify(value)).digest('hex');
}

function normalizeSide(value) {
  const side = String(value || '').toUpperCase();
  if (side.includes('LONG')) return 'LONG';
  if (side.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

function priceDistance(a, b) {
  const left = num(a);
  const right = num(b);
  if (left == null || right == null || left <= 0 || right <= 0) return null;
  return Math.abs(left - right) / Math.max(Math.abs(left), Math.abs(right));
}

export function buildObservationEventId(row = {}) {
  return hash({
    timestampMs: num(row.timestampMs),
    symbol: row.symbol || null,
    marketType: row.marketType || null,
    mode: row.mode || null,
    decisionTimeframe: row.decisionTimeframe || null,
    analysisTargetTimeframe: row.analysisTargetTimeframe || null,
    setup: row.setup || row.candidateSetup || null,
    side: normalizeSide(row.side || row.candidateSide || row.decision),
    entry: num(row.entry ?? row.proposedEntry),
    stop: num(row.stop ?? row.proposedStop),
    dataUsedUntil: row.dataUsedUntil || null,
    proofHash: row.proofHash || null
  }).slice(0, 32);
}

function sameEconomicMovement(left, right, options) {
  if (left.symbol !== right.symbol) return false;
  const leftSide = normalizeSide(left.side || left.candidateSide);
  const rightSide = normalizeSide(right.side || right.candidateSide);
  if (leftSide === 'NO_TRADE' || rightSide === 'NO_TRADE' || leftSide !== rightSide) return false;
  const leftSetup = String(left.setup || left.candidateSetup || 'UNKNOWN').toUpperCase();
  const rightSetup = String(right.setup || right.candidateSetup || 'UNKNOWN').toUpperCase();
  if (leftSetup === 'UNKNOWN' || rightSetup === 'UNKNOWN' || leftSetup !== rightSetup) return false;
  const timeDistance = Math.abs(num(left.timestampMs) - num(right.timestampMs));
  if (!Number.isFinite(timeDistance) || timeDistance > options.maxWindowMs) return false;

  const entryDistance = priceDistance(left.entry ?? left.proposedEntry, right.entry ?? right.proposedEntry);
  if (entryDistance != null && entryDistance > options.maxEntryDistancePct) return false;
  const structureDistance = priceDistance(left.stop ?? left.proposedStop, right.stop ?? right.proposedStop);
  if (structureDistance != null && structureDistance > options.maxStructureDistancePct) return false;
  return true;
}

function primaryRank(row) {
  const setup = String(row.setup || row.candidateSetup || '').toUpperCase();
  const timeframe = row.analysisTargetTimeframe || row.decisionTimeframe;
  const preferred = /BREAKOUT|BREAKDOWN|PULLBACK|REVERSAL/.test(setup) ? '15m' : '1h';
  return [
    num(row.timestampMs) ?? Number.MAX_SAFE_INTEGER,
    row.lookaheadPass === false ? 1 : 0,
    num(row.entryDelayMs) ?? 0,
    timeframe === preferred ? 0 : 1,
    buildObservationEventId(row)
  ];
}

function compareRank(left, right) {
  const a = primaryRank(left);
  const b = primaryRank(right);
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] < b[index]) return -1;
    if (a[index] > b[index]) return 1;
  }
  return 0;
}

export function annotateEconomicEvents(rows = [], overrides = {}) {
  const options = { ...DEFAULTS, ...overrides };
  const ordered = rows.map(row => ({ ...row, eventId: row.eventId || buildObservationEventId(row) }))
    .sort((left, right) => (num(left.timestampMs) ?? 0) - (num(right.timestampMs) ?? 0) || left.eventId.localeCompare(right.eventId));
  const groups = [];

  for (const row of ordered) {
    const group = groups.find(candidate => candidate.some(existing => sameEconomicMovement(existing, row, options)));
    if (group) group.push(row);
    else groups.push([row]);
  }

  const annotated = [];
  for (const group of groups) {
    const primary = [...group].sort(compareRank)[0];
    const economicEventId = hash({
      anchorEventId: primary.eventId,
      symbol: primary.symbol,
      side: normalizeSide(primary.side || primary.candidateSide),
      setup: primary.setup || primary.candidateSetup || 'UNKNOWN'
    }).slice(0, 32);
    for (const row of group) {
      annotated.push({
        ...row,
        economicEventId,
        isPrimaryObservation: row.eventId === primary.eventId,
        duplicateOf: row.eventId === primary.eventId ? null : primary.eventId
      });
    }
  }

  return annotated.sort((left, right) => (num(left.timestampMs) ?? 0) - (num(right.timestampMs) ?? 0) || left.eventId.localeCompare(right.eventId));
}

export const ECONOMIC_EVENT_DEDUPLICATION_POLICY = DEFAULTS;
