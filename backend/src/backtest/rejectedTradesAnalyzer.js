function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function sideOf(analysis = {}, plan = {}) {
  const raw = String(analysis.rawSignal || analysis.signal || plan.direction || '').toUpperCase();
  if (raw.includes('LONG')) return 'LONG';
  if (raw.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

export function buildRejectedRecord({
  timestamp,
  symbol,
  analysis = {},
  plan = {},
  reasonBlocked = '',
  filter = '',
  dataUsedUntil = null,
  replayAudit = null
} = {}) {
  const side = sideOf(analysis, plan);
  return {
    timestamp: new Date(timestamp).toISOString(),
    timestampMs: timestamp,
    symbol,
    sideCandidate: side,
    score: num(analysis.score100, num(analysis.confidenceScore, num(plan.score, 0))),
    reasonBlocked: reasonBlocked || plan?.scout?.blockers?.[0] || plan?.reasons?.[0] || analysis.noTradeReason || 'NO_TRADE',
    filter: filter || plan?.state || analysis.signalStage || 'UNKNOWN',
    wouldHaveWon: false,
    wouldHaveLost: false,
    wasCorrectBlock: null,
    notes: '',
    dataUsedUntil,
    replayAudit
  };
}

export function evaluateRejectedTrades(rejected = [], marketBySymbol = {}, options = {}) {
  const horizonCandles = Math.max(1, Math.round(num(options.horizonCandles, 48)));
  const defaultRiskPct = num(options.defaultRiskPct, 0.01);
  for (const record of rejected) {
    if (record.sideCandidate !== 'LONG' && record.sideCandidate !== 'SHORT') {
      record.wasCorrectBlock = null;
      record.notes = 'Inconclusivo: sem direcao operacional para avaliar.';
      continue;
    }
    const candles = marketBySymbol[record.symbol]?.byTimeframe?.['5m']
      || marketBySymbol[record.symbol]?.['5m']
      || [];
    const startIndex = candles.findIndex(candle => num(candle.openTime ?? candle.time ?? candle.timestamp) >= record.timestampMs);
    if (startIndex < 0) {
      record.notes = 'Sem candles futuros suficientes para auditoria posterior.';
      continue;
    }
    const entryCandle = candles[startIndex];
    const entry = num(entryCandle.close);
    const risk = Math.max(entry * defaultRiskPct, averageRange(candles.slice(Math.max(0, startIndex - 20), startIndex)) || entry * defaultRiskPct);
    const stop = record.sideCandidate === 'LONG' ? entry - risk : entry + risk;
    const target = record.sideCandidate === 'LONG' ? entry + risk : entry - risk;
    const future = candles.slice(startIndex + 1, startIndex + 1 + horizonCandles);
    for (const candle of future) {
      if (record.sideCandidate === 'LONG') {
        if (num(candle.low) <= stop && num(candle.high) >= target) {
          record.wouldHaveLost = true;
          break;
        }
        if (num(candle.low) <= stop) {
          record.wouldHaveLost = true;
          break;
        }
        if (num(candle.high) >= target) {
          record.wouldHaveWon = true;
          break;
        }
      } else {
        if (num(candle.high) >= stop && num(candle.low) <= target) {
          record.wouldHaveLost = true;
          break;
        }
        if (num(candle.high) >= stop) {
          record.wouldHaveLost = true;
          break;
        }
        if (num(candle.low) <= target) {
          record.wouldHaveWon = true;
          break;
        }
      }
    }
    record.wasCorrectBlock = record.wouldHaveWon
      ? false
      : record.wouldHaveLost
        ? true
        : null;
    record.notes = record.wouldHaveWon
      ? 'Bloqueio possivelmente perdeu 1R bruto nos candles seguintes.'
      : record.wouldHaveLost
        ? 'Bloqueio evitou perda provavel.'
        : 'Inconclusivo: sem 1R claro dentro da janela de auditoria.';
  }
  return rejected;
}

function averageRange(candles = []) {
  const ranges = candles.map(candle => num(candle.high) - num(candle.low)).filter(value => value > 0);
  if (!ranges.length) return 0;
  return ranges.reduce((sum, value) => sum + value, 0) / ranges.length;
}
