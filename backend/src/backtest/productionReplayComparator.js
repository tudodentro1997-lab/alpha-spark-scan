import fs from 'fs';
import path from 'path';

function num(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeSymbol(symbol = '') {
  const cleaned = String(symbol)
    .toUpperCase()
    .replace(':USDT', '')
    .replace('-', '/')
    .replace('_', '/')
    .replace(/USDT$/, '/USDT')
    .replace('//', '/');
  if (!cleaned) return 'UNKNOWN';
  return cleaned.includes('/') ? cleaned : `${cleaned}/USDT`;
}

function normalizeSide(value = '') {
  const raw = String(value || '').toUpperCase();
  if (raw.includes('LONG') || raw.includes('BUY')) return 'LONG';
  if (raw.includes('SHORT') || raw.includes('SELL')) return 'SHORT';
  return 'NO_TRADE';
}

function timestampMs(record = {}) {
  const direct = num(
    record.timestampMs ??
    record.entryTimestamp ??
    record.createdAtMs ??
    record.timeMs
  );
  if (direct != null) return direct;
  const raw = record.timestamp || record.createdAt || record.entryTime || record.time || record.generatedAt;
  const parsed = raw ? Date.parse(raw) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function flattenRecords(value) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value.records)) return value.records;
  if (Array.isArray(value.signals)) return value.signals;
  if (Array.isArray(value.trades)) return value.trades;
  return Object.values(value).flatMap(item => Array.isArray(item) ? item : []);
}

export function loadProductionRecords({ root = process.cwd(), productionJournalPath = null } = {}) {
  const filePath = productionJournalPath || path.join(root, 'backend', 'data', 'signal_journal.json');
  if (!fs.existsSync(filePath)) {
    return {
      available: false,
      filePath,
      records: [],
      reason: 'PRODUCTION_JOURNAL_NOT_FOUND'
    };
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8') || '[]');
    const records = flattenRecords(parsed)
      .map(normalizeProductionRecord)
      .filter(record => record.symbol !== 'UNKNOWN' && record.timestampMs != null);
    return {
      available: true,
      filePath,
      records
    };
  } catch (error) {
    return {
      available: false,
      filePath,
      records: [],
      reason: `PRODUCTION_JOURNAL_READ_ERROR: ${error.message}`
    };
  }
}

function normalizeProductionRecord(record = {}) {
  const side = normalizeSide(record.direction || record.rawSignal || record.signal || record.side || record.action);
  return {
    source: 'production_journal',
    originalId: record.id || record._id || record.signalId || null,
    timestampMs: timestampMs(record),
    timestamp: timestampMs(record) != null ? new Date(timestampMs(record)).toISOString() : null,
    symbol: normalizeSymbol(record.symbol || record.pair || record.asset),
    side,
    score: num(record.score ?? record.score100 ?? record.confidenceScore),
    setup: record.setup || record.setupType || record.tradeType || record.regimeAction || null,
    status: record.executionOutcome || record.outcome || record.status || record.signalStage || null,
    reason: record.rejectionReason || record.executionReason || record.reason || record.signalReason || null
  };
}

export function compareReplayWithProduction({ modeResults = [], root = process.cwd(), productionJournalPath = null, toleranceMs = 10 * 60 * 1000, windowStart = null, windowEnd = null } = {}) {
  const loaded = loadProductionRecords({ root, productionJournalPath });
  if (!loaded.available) {
    return {
      available: false,
      filePath: loaded.filePath,
      reason: loaded.reason,
      modes: []
    };
  }

  const recordsInWindow = loaded.records.filter(record => {
    if (windowStart != null && record.timestampMs < windowStart) return false;
    if (windowEnd != null && record.timestampMs > windowEnd) return false;
    return true;
  });
  const modeComparisons = modeResults.map(mode => compareMode(mode, recordsInWindow, toleranceMs));
  return {
    available: true,
    filePath: loaded.filePath,
    productionRecords: loaded.records.length,
    productionRecordsInWindow: recordsInWindow.length,
    windowStart,
    windowEnd,
    toleranceMs,
    modes: modeComparisons
  };
}

function compareMode(mode = {}, productionRecords = [], toleranceMs) {
  const replayTrades = (mode.trades || []).map(normalizeReplayTrade).filter(trade => trade.timestampMs != null);
  const matches = [];
  const unmatchedReplay = [];
  const usedProductionIndexes = new Set();

  for (const replayTrade of replayTrades) {
    const match = findClosestProduction(replayTrade, productionRecords, usedProductionIndexes, toleranceMs);
    if (!match) {
      unmatchedReplay.push(replayTrade);
      continue;
    }
    usedProductionIndexes.add(match.index);
    matches.push({
      replay: replayTrade,
      production: match.record,
      deltaMs: Math.abs(replayTrade.timestampMs - match.record.timestampMs),
      sideMatches: replayTrade.side === match.record.side
    });
  }

  const unmatchedProduction = productionRecords.filter((_, index) => !usedProductionIndexes.has(index));
  return {
    key: mode.key,
    label: mode.label,
    replayTrades: replayTrades.length,
    matched: matches.length,
    matchPct: replayTrades.length ? (matches.length / replayTrades.length) * 100 : 0,
    sideMismatches: matches.filter(match => !match.sideMatches).length,
    missingFromProduction: unmatchedReplay.length,
    productionOnly: unmatchedProduction.length,
    samples: {
      matched: matches.slice(0, 10),
      missingFromProduction: unmatchedReplay.slice(0, 10),
      productionOnly: unmatchedProduction.slice(0, 10)
    }
  };
}

function normalizeReplayTrade(trade = {}) {
  return {
    source: 'replay',
    id: trade.id || null,
    timestampMs: num(trade.entryTimestamp),
    timestamp: num(trade.entryTimestamp) != null ? new Date(num(trade.entryTimestamp)).toISOString() : null,
    symbol: normalizeSymbol(trade.symbol),
    side: normalizeSide(trade.side),
    score: num(trade.analysisSnapshot?.score),
    setup: trade.setup || trade.analysisSnapshot?.setup || null,
    proofHash: trade.replayAudit?.proofHash || trade.analysisSnapshot?.replayAudit?.proofHash || null
  };
}

function findClosestProduction(replayTrade, productionRecords, usedIndexes, toleranceMs) {
  let best = null;
  for (let index = 0; index < productionRecords.length; index += 1) {
    if (usedIndexes.has(index)) continue;
    const record = productionRecords[index];
    if (record.symbol !== replayTrade.symbol) continue;
    const deltaMs = Math.abs(record.timestampMs - replayTrade.timestampMs);
    if (deltaMs > toleranceMs) continue;
    const score = deltaMs + (record.side === replayTrade.side ? 0 : toleranceMs / 2);
    if (!best || score < best.score) {
      best = { index, record, score };
    }
  }
  return best;
}
