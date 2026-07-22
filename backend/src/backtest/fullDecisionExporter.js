import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { annotateEconomicEvents, buildObservationEventId } from './economicEventDeduplicator.js';

function num(value, fallback = null) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function normalizeSide(value = '') {
  const side = String(value || '').toUpperCase();
  if (side.includes('LONG')) return 'LONG';
  if (side.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

export function stableStringify(value) {
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hashObject(value) {
  return sha256(stableStringify(value));
}

function writeJsonl(filePath, rows) {
  const body = rows.map(row => JSON.stringify(row)).join('\n');
  fs.writeFileSync(filePath, body ? `${body}\n` : '', 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function riskReward(entry, stop, target) {
  const e = num(entry);
  const s = num(stop);
  const t = num(target);
  if (e == null || s == null || t == null) return null;
  const risk = Math.abs(e - s);
  return risk > 0 ? Number((Math.abs(t - e) / risk).toFixed(8)) : null;
}

function decisionLookupKey(row = {}, sideOverride = null) {
  return [
    num(row.timestampMs, num(row.signalTimestamp, 0)),
    row.symbol || '',
    normalizeSide(sideOverride || row.sideCandidate || row.side || row.decision)
  ].join('|');
}

function auditLookaheadPass(audit, fallback) {
  if (audit) {
    return audit.lookaheadPass !== false
      && audit.lookahead?.inputPass !== false
      && audit.lookahead?.auditPass !== false;
  }
  if (fallback === 'PASS' || fallback === true) return true;
  if (fallback === 'FAIL' || fallback === false) return false;
  return null;
}

function normalizeDecision({ decision, mode, result, rejection = null }) {
  const audit = decision.replayAudit || null;
  const side = normalizeSide(decision.decision);
  const targets = [decision.takeProfit1, decision.takeProfit2, decision.takeProfit3]
    .map(value => num(value))
    .filter(value => value != null && value > 0);
  const lookaheadPass = auditLookaheadPass(audit, decision.lookaheadCheck);
  const row = {
    schema: 'andros-replay-decision-v2',
    eventId: decision.eventId || null,
    economicEventId: null,
    isPrimaryObservation: null,
    duplicateOf: null,
    timestamp: decision.timestamp || null,
    timestampMs: num(decision.timestampMs),
    symbol: decision.symbol || null,
    marketType: result.marketType || decision.marketType || null,
    mode: mode.key || mode.label || null,
    decisionTimeframe: result.decisionTimeframe || decision.decisionTimeframe || null,
    analysisTargetTimeframe: result.analysisTargetTimeframe || decision.analysisTargetTimeframe || null,
    executionTimeframe: result.executionTimeframe || decision.executionTimeframe || null,
    setup: decision.setup || audit?.analysisSummary?.setupType || 'UNKNOWN',
    side,
    score: num(decision.score),
    decision: decision.decision || 'NO_TRADE',
    approved: decision.approved ?? null,
    rejected: Boolean(rejection),
    rejectionReason: rejection?.reasonBlocked || null,
    rejectionFilter: rejection?.filter || null,
    entryTimingPhase: audit?.analysisSummary?.entryTimingPhase || decision.movementLifecycle?.phase || null,
    marketRegime: audit?.analysisSummary?.dominantRegime || decision.marketContext || null,
    movementLifecycle: decision.movementLifecycle || null,
    earlyMove: decision.earlyMove || null,
    btcContext: decision.btcContext || audit?.btcBias || null,
    indicators: audit?.indicators || null,
    indicatorVersions: result.indicatorVersions || null,
    entry: num(decision.entry),
    stop: num(decision.stopLoss),
    targets,
    targetSource: decision.targetSource || null,
    riskReward: riskReward(decision.entry, decision.stopLoss, targets[0]),
    filtersPassed: Array.isArray(decision.filtersPassed) ? decision.filtersPassed : [],
    filtersBlocked: Array.isArray(decision.filtersBlocked) ? decision.filtersBlocked : [],
    dataUsedUntil: audit?.dataUsedUntil || decision.dataUsedUntil || null,
    maxCandleUsed: audit?.dataUsedUntil || decision.dataUsedUntil || null,
    lookaheadPass,
    engineHash: audit?.engineHash || audit?.engineFingerprint?.hash || null,
    configHash: audit?.configHash || audit?.configFingerprint?.hash || null,
    proofHash: audit?.proofHash || null
  };
  row.eventId = row.eventId || buildObservationEventId(row);
  return row;
}

export function buildFullDecisionRows({ mode, result, decisions = [], rejected = [] } = {}) {
  const rejectionBuckets = new Map();
  for (const item of rejected) {
    const key = decisionLookupKey(item);
    if (!rejectionBuckets.has(key)) rejectionBuckets.set(key, []);
    rejectionBuckets.get(key).push(item);
  }
  const normalized = decisions.map(decision => {
    const side = normalizeSide(decision.decision);
    const exact = rejectionBuckets.get(decisionLookupKey(decision, side))?.[0];
    const neutral = side === 'NO_TRADE'
      ? rejected.find(item => num(item.timestampMs) === num(decision.timestampMs) && item.symbol === decision.symbol)
      : null;
    return normalizeDecision({ decision, mode, result, rejection: exact || neutral || null });
  });
  return annotateEconomicEvents(normalized);
}

function normalizeRejectedRows({ rejected, decisionRows, mode, result }) {
  const decisionsByKey = new Map(decisionRows.map(row => [decisionLookupKey(row), row]));
  return rejected.map(item => {
    const side = normalizeSide(item.sideCandidate);
    const matched = decisionsByKey.get(decisionLookupKey(item, side))
      || decisionRows.find(row => row.timestampMs === num(item.timestampMs) && row.symbol === item.symbol);
    const audit = item.replayAudit || null;
    const base = {
      schema: 'andros-replay-rejection-v2',
      eventId: matched?.eventId || null,
      timestamp: item.timestamp || null,
      timestampMs: num(item.timestampMs),
      symbol: item.symbol || null,
      marketType: result.marketType || null,
      mode: mode.key || mode.label || null,
      decisionTimeframe: result.decisionTimeframe || null,
      analysisTargetTimeframe: result.analysisTargetTimeframe || null,
      executionTimeframe: result.executionTimeframe || null,
      setup: matched?.setup || audit?.analysisSummary?.setupType || 'UNKNOWN',
      side,
      score: num(item.score),
      rejectionReason: item.reasonBlocked || null,
      rejectionFilter: item.filter || null,
      dataUsedUntil: audit?.dataUsedUntil || item.dataUsedUntil || null,
      maxCandleUsed: audit?.dataUsedUntil || item.dataUsedUntil || null,
      lookaheadPass: auditLookaheadPass(audit, item.lookaheadCheck),
      engineHash: audit?.engineHash || null,
      configHash: audit?.configHash || null,
      proofHash: audit?.proofHash || null
    };
    base.eventId = base.eventId || buildObservationEventId(base);
    return base;
  });
}

function normalizeOpportunities({ opportunities, decisionRows, mode, result }) {
  return opportunities.map(item => {
    const side = normalizeSide(item.side || item.sideCandidate);
    const matched = decisionRows.find(row => row.timestampMs === num(item.timestampMs)
      && row.symbol === item.symbol && row.side === side);
    const row = {
      schema: 'andros-replay-opportunity-v2',
      ...item,
      eventId: matched?.eventId || item.eventId || null,
      economicEventId: matched?.economicEventId || null,
      mode: mode.key || mode.label || item.mode || null,
      marketType: result.marketType || item.marketType || null,
      decisionTimeframe: result.decisionTimeframe || null,
      analysisTargetTimeframe: result.analysisTargetTimeframe || null,
      executionTimeframe: result.executionTimeframe || null,
      side
    };
    row.eventId = row.eventId || buildObservationEventId(row);
    return row;
  });
}

function tradeRisk(trade) {
  return num(trade.initialRiskUsd) || (num(trade.riskDistance) && num(trade.qty)
    ? num(trade.riskDistance) * num(trade.qty)
    : null);
}

function normalizeFills(trades = []) {
  return trades.map(trade => {
    const risk = tradeRisk(trade);
    const plannedEntry = num(trade.entry, num(trade.entryPrice));
    const fillPrice = num(trade.entryFill);
    const slippage = plannedEntry != null && fillPrice != null ? Math.abs(fillPrice - plannedEntry) : null;
    return {
      schema: 'andros-replay-fill-v2',
      eventId: trade.eventId || null,
      fillStatus: fillPrice != null ? 'FILLED' : 'NOT_FILLED',
      firstTriggerTimestamp: num(trade.signalTimestamp),
      fillTimestamp: num(trade.entryTimestamp),
      fillPrice,
      plannedEntry,
      slippage,
      slippageR: risk && num(trade.slippageCost) != null ? num(trade.slippageCost) / risk : null,
      fees: num(trade.entryFee),
      feesR: risk && num(trade.entryFee) != null ? num(trade.entryFee) / risk : null
    };
  });
}

function normalizeOutcomes(trades = []) {
  return trades.map(trade => {
    const risk = tradeRisk(trade);
    return {
      schema: 'andros-replay-outcome-v2',
      eventId: trade.eventId || null,
      maxFavorableR: num(trade.maxFavorableR),
      maxAdverseR: num(trade.maxAdverseR),
      targetHits: (trade.partials || []).map(partial => partial.label).filter(Boolean),
      stopHit: /STOP|SL_CONSERVADOR/.test(String(trade.closeReason || '')),
      expirationHit: /EXPIR/.test(String(trade.closeReason || '')),
      closeReason: trade.closeReason || null,
      exitTimestamp: num(trade.exitTimestamp),
      exitPrice: num(trade.exitPrice),
      partials: trade.partials || [],
      grossResultR: risk ? num(trade.grossPnl, 0) / risk : null,
      netResultR: num(trade.resultR),
      candlesHeld: num(trade.candlesHeld)
    };
  });
}

function findIntegrityErrors({ decisionRows, rejectedRows, opportunityRows, fills, outcomes, expected }) {
  const errors = [];
  if (decisionRows.length !== expected.decisions) errors.push(`DECISIONS_COUNT_MISMATCH:${decisionRows.length}/${expected.decisions}`);
  if (rejectedRows.length !== expected.rejected) errors.push(`REJECTED_COUNT_MISMATCH:${rejectedRows.length}/${expected.rejected}`);
  if (opportunityRows.length !== expected.opportunities) errors.push(`OPPORTUNITIES_COUNT_MISMATCH:${opportunityRows.length}/${expected.opportunities}`);

  const eventIds = new Set();
  for (const row of decisionRows) {
    if (!row.eventId) errors.push('DECISION_EVENT_ID_MISSING');
    else if (eventIds.has(row.eventId)) errors.push(`DUPLICATE_EVENT_ID:${row.eventId}`);
    else eventIds.add(row.eventId);
    if (row.lookaheadPass === false) errors.push(`LOOKAHEAD_FAILURE:${row.eventId}`);
  }
  for (const row of [...fills, ...outcomes]) {
    if (!row.eventId || !eventIds.has(row.eventId)) errors.push(`ORPHAN_EVENT_REFERENCE:${row.eventId || 'null'}`);
  }
  const proofs = new Map();
  for (const row of decisionRows) {
    if (!row.proofHash) continue;
    const existing = proofs.get(row.proofHash);
    if (existing && existing !== row.eventId) errors.push(`PROOF_HASH_REUSED:${row.proofHash}`);
    proofs.set(row.proofHash, row.eventId);
  }
  return [...new Set(errors)];
}

export function exportFullReplayDataset({ result, outputDir, prefix = 'andros_full_replay', strict = true } = {}) {
  if (!result || !Array.isArray(result.modes)) throw new Error('FULL_EXPORT_RESULT_INVALID');
  ensureDir(outputDir);
  const manifest = {
    schema: 'andros-full-replay-export-manifest-v2',
    generatedAt: new Date().toISOString(),
    status: 'INCOMPLETE',
    sourceReplayVersion: result.version || null,
    gitCommit: result.reproducibility?.gitCommit || null,
    branch: result.reproducibility?.branch || null,
    nodeVersion: result.reproducibility?.nodeVersion || process.version,
    operatingSystem: result.reproducibility?.operatingSystem || null,
    timezone: result.reproducibility?.timezone || null,
    startTime: result.window?.start ?? null,
    endTime: result.window?.end ?? null,
    warmupStart: result.window?.warmupStart ?? result.window?.warmupStartIso ?? null,
    symbols: result.symbols || [],
    market: result.marketType || null,
    seed: result.seed ?? 0,
    decisionTimeframe: result.decisionTimeframe || null,
    analysisTargetTimeframe: result.analysisTargetTimeframe || null,
    executionTimeframe: result.executionTimeframe || null,
    indicatorVersions: result.indicatorVersions || null,
    derivativesMode: result.derivativesMode || null,
    derivativesSource: result.derivativesSource || null,
    syntheticDerivativesUsed: result.syntheticDerivativesUsed === true,
    engineHash: null,
    configHash: null,
    windowHash: hashObject(result.window || null),
    symbolsHash: hashObject((result.symbols || []).map(item => item.symbol || item).sort()),
    modes: [],
    completenessPass: false,
    lookaheadFailures: num(result.lookaheadFailures, 0),
    limitations: [],
    errors: []
  };

  if (manifest.syntheticDerivativesUsed && manifest.derivativesMode !== 'synthetic-ablation') {
    manifest.errors.push('SYNTHETIC_DERIVATIVES_NOT_MARKED_AS_ABLATION');
  }

  const allEngineHashes = new Set();
  const allConfigHashes = new Set();
  for (const mode of result.modes) {
    const decisions = Array.isArray(mode.decisions) ? mode.decisions : [];
    const rejected = Array.isArray(mode.rejected) ? mode.rejected : [];
    const opportunities = Array.isArray(mode.opportunityAuditRows) ? mode.opportunityAuditRows : [];
    const trades = Array.isArray(mode.trades) ? mode.trades : [];
    const expected = {
      decisions: num(mode.decisionsCount, decisions.length),
      rejected: num(mode.rejectedSummary?.total, rejected.length),
      opportunities: num(mode.opportunitiesCount, opportunities.length)
    };
    const decisionRows = buildFullDecisionRows({ mode, result, decisions, rejected });
    const rejectedRows = normalizeRejectedRows({ rejected, decisionRows, mode, result });
    const opportunityRows = normalizeOpportunities({ opportunities, decisionRows, mode, result });
    const fills = normalizeFills(trades);
    const outcomes = normalizeOutcomes(trades);
    const errors = findIntegrityErrors({ decisionRows, rejectedRows, opportunityRows, fills, outcomes, expected });
    for (const row of decisionRows) {
      if (row.engineHash) allEngineHashes.add(row.engineHash);
      if (row.configHash) allConfigHashes.add(row.configHash);
    }
    if (decisionRows.some(row => row.proofHash == null)) manifest.limitations.push(`${mode.key}:NULL_PROOF_HASH_PRESENT`);
    if (fills.some(row => row.firstTriggerTimestamp == null)) manifest.limitations.push(`${mode.key}:FIRST_TRIGGER_TIMESTAMP_UNAVAILABLE`);
    if (outcomes.some(row => row.candlesHeld == null)) manifest.limitations.push(`${mode.key}:CANDLES_HELD_UNAVAILABLE`);

    const safeMode = String(mode.key || mode.label || 'mode').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const datasets = { decisions: decisionRows, opportunities: opportunityRows, rejected: rejectedRows, fills, outcomes };
    const files = {};
    const hashes = {};
    for (const [name, rows] of Object.entries(datasets)) {
      const filePath = path.join(outputDir, `${prefix}_${safeMode}_${name}.jsonl`);
      files[name] = filePath;
      hashes[`${name}Sha256`] = writeJsonl(filePath, rows);
    }
    manifest.modes.push({
      key: mode.key,
      label: mode.label,
      decisionsExpected: expected.decisions,
      decisionsExported: decisionRows.length,
      rejectedExpected: expected.rejected,
      rejectedExported: rejectedRows.length,
      opportunitiesExpected: expected.opportunities,
      opportunitiesExported: opportunityRows.length,
      fillsExported: fills.length,
      outcomesExported: outcomes.length,
      economicEvents: new Set(decisionRows.map(row => row.economicEventId)).size,
      primaryObservations: decisionRows.filter(row => row.isPrimaryObservation).length,
      files,
      hashes,
      errors
    });
    manifest.errors.push(...errors.map(error => `${mode.key}:${error}`));
  }

  manifest.engineHash = hashObject([...allEngineHashes].sort());
  manifest.configHash = hashObject([...allConfigHashes].sort());
  if (manifest.lookaheadFailures > 0) manifest.errors.push(`REPLAY_LOOKAHEAD_FAILURES:${manifest.lookaheadFailures}`);
  manifest.errors = [...new Set(manifest.errors)];
  manifest.limitations = [...new Set(manifest.limitations)];
  manifest.status = manifest.errors.length === 0 ? 'COMPLETE' : 'FAILED';
  manifest.completenessPass = manifest.status === 'COMPLETE';
  manifest.deterministicHash = hashObject({
    sourceReplayVersion: manifest.sourceReplayVersion,
    gitCommit: manifest.gitCommit,
    branch: manifest.branch,
    startTime: manifest.startTime,
    endTime: manifest.endTime,
    warmupStart: manifest.warmupStart,
    symbolsHash: manifest.symbolsHash,
    windowHash: manifest.windowHash,
    clocks: [manifest.executionTimeframe, manifest.decisionTimeframe, manifest.analysisTargetTimeframe],
    indicatorVersions: manifest.indicatorVersions,
    derivativesMode: manifest.derivativesMode,
    modes: manifest.modes.map(mode => ({ key: mode.key, hashes: mode.hashes }))
  });

  const manifestPath = path.join(outputDir, `${prefix}_manifest.json`);
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  if (strict && manifest.status !== 'COMPLETE') {
    const error = new Error(`FULL_EXPORT_INTEGRITY_FAILED:${manifest.errors.join(',')}`);
    error.manifest = manifest;
    error.manifestPath = manifestPath;
    throw error;
  }
  return { manifest, manifestPath };
}

