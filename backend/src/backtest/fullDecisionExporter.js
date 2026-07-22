import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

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

function stableStringify(value) {
  return JSON.stringify(value, (_key, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.keys(item).sort().reduce((out, key) => {
      out[key] = item[key];
      return out;
    }, {});
  });
}

function hashRows(rows) {
  const hash = crypto.createHash('sha256');
  for (const row of rows) hash.update(`${stableStringify(row)}\n`);
  return hash.digest('hex');
}

function writeJsonl(filePath, rows) {
  const fd = fs.openSync(filePath, 'w');
  try {
    for (const row of rows) fs.writeSync(fd, `${JSON.stringify(row)}\n`);
  } finally {
    fs.closeSync(fd);
  }
}

function decisionKey(row = {}) {
  return `${num(row.timestampMs, 0)}|${row.symbol || ''}`;
}

function outcomeKey(row = {}) {
  return `${decisionKey(row)}|${normalizeSide(row.side || row.candidateSide || row.decision)}`;
}

function dedupeKey(row = {}) {
  return [
    row.symbol || '',
    row.marketType || '',
    row.decisionTimeframe || '',
    row.mode || '',
    row.closedCandleTimestamp || row.timestamp || '',
    row.candidateSetup || '',
    row.candidateSide || ''
  ].join('|');
}

function riskReward(entry, stop, target) {
  const e = num(entry);
  const s = num(stop);
  const t = num(target);
  if (e == null || s == null || t == null) return null;
  const risk = Math.abs(e - s);
  return risk > 0 ? Number((Math.abs(t - e) / risk).toFixed(6)) : null;
}

function chooseRejection(items = [], side = 'NO_TRADE') {
  return items.find(item => normalizeSide(item.sideCandidate) === side) || items[0] || null;
}

function normalizeOutcome(outcome = null, decision = {}, lookaheadPass = null) {
  if (!outcome) {
    return {
      labelingMode: 'NO_PLAN_OUTCOME_AVAILABLE',
      firstTriggerTimestamp: null,
      entryWouldFill: null,
      entryFillTimestamp: null,
      entryFillPrice: null,
      maxFavorableR: null,
      maxAdverseR: null,
      targetHits: [],
      stopHit: null,
      expirationHit: null,
      exitTimestamp: null,
      resultR: null,
      feesR: null,
      slippageR: null,
      lookaheadPass,
      result: null,
      candlesToResult: null
    };
  }

  return {
    labelingMode: 'FROZEN_PLAN_IMMEDIATE_ENTRY_5M_PATH',
    firstTriggerTimestamp: null,
    entryWouldFill: !outcome.invalidReason && num(outcome.entry, num(decision.entry)) > 0,
    entryFillTimestamp: decision.timestamp || null,
    entryFillPrice: num(outcome.entry, num(decision.entry)),
    maxFavorableR: num(outcome.maxFavorableR),
    maxAdverseR: num(outcome.maxAdverseR),
    targetHits: outcome.targetHit && outcome.targetLevel ? [outcome.targetLevel] : [],
    stopHit: outcome.stopHit === true,
    expirationHit: String(outcome.result || '').includes('EXPIRED'),
    exitTimestamp: null,
    resultR: num(outcome.pnlR),
    feesR: null,
    slippageR: null,
    lookaheadPass,
    result: outcome.result || null,
    candlesToResult: num(outcome.candlesToResult)
  };
}

export function buildFullDecisionRows({
  mode,
  marketType,
  decisionTimeframe,
  decisions = [],
  rejected = [],
  opportunityAuditRows = []
} = {}) {
  const rejectedByDecision = new Map();
  for (const item of rejected) {
    const key = decisionKey(item);
    if (!rejectedByDecision.has(key)) rejectedByDecision.set(key, []);
    rejectedByDecision.get(key).push(item);
  }

  const outcomesByDecision = new Map();
  for (const item of opportunityAuditRows) outcomesByDecision.set(outcomeKey(item), item);

  const rows = [];
  const seenDecisionKeys = new Set();
  for (const decision of decisions) {
    const baseKey = decisionKey(decision);
    seenDecisionKeys.add(baseKey);
    const audit = decision.replayAudit || null;
    const side = normalizeSide(decision.decision);
    const rejection = chooseRejection(rejectedByDecision.get(baseKey), side);
    const outcome = outcomesByDecision.get(`${baseKey}|${side}`) || null;
    const lookaheadPass = audit
      ? audit.lookahead?.inputPass !== false && audit.lookahead?.auditPass !== false
      : decision.lookaheadCheck === 'PASS';
    const proposedTargets = [decision.takeProfit1, decision.takeProfit2, decision.takeProfit3]
      .map(value => num(value))
      .filter(value => value != null && value > 0);
    const status = rejection
      ? 'REJECTED'
      : outcome?.wouldBeExecutable === true
        ? 'EXECUTABLE'
        : side === 'NO_TRADE'
          ? 'NO_TRADE'
          : 'WATCH_OR_NOT_OPENED';

    rows.push({
      schema: 'andros-replay-decision-export-v1',
      timestamp: decision.timestamp || null,
      timestampMs: num(decision.timestampMs),
      symbol: decision.symbol || null,
      marketType,
      decisionTimeframe,
      mode: mode.key || mode.label || String(mode),
      modeLabel: mode.label || mode.key || String(mode),
      candidateSetup: decision.setup || audit?.analysisSummary?.setupType || 'UNKNOWN',
      candidateSide: side,
      score: num(decision.score),
      decision: status,
      rejectionReason: rejection?.reasonBlocked || outcome?.blockedBy || '',
      rejectionFilter: rejection?.filter || '',
      entryTimingPhase: audit?.analysisSummary?.entryTimingPhase
        || decision.movementLifecycle?.phase
        || decision.earlyMove?.phase
        || null,
      closedCandleTimestamp: audit?.dataIntegrity?.byTimeframe?.[decisionTimeframe]?.lastClose
        || audit?.dataUsedUntil
        || decision.dataUsedUntil
        || null,
      indicators: audit?.indicators || null,
      marketContext: {
        label: decision.marketContext || audit?.analysisSummary?.marketContext || null,
        dominantRegime: audit?.analysisSummary?.dominantRegime || null,
        regimeAction: audit?.analysisSummary?.regimeAction || null,
        movementLifecycle: decision.movementLifecycle || null,
        earlyMove: decision.earlyMove || null,
        btcContext: decision.btcContext || audit?.btcBias || null
      },
      proposedEntry: num(decision.entry),
      proposedStop: num(decision.stopLoss),
      proposedTargets,
      riskReward: riskReward(decision.entry, decision.stopLoss, proposedTargets[0]),
      filtersPassed: decision.filtersPassed || [],
      filtersBlocked: decision.filtersBlocked || [],
      dataUsedUntil: audit?.dataUsedUntil || decision.dataUsedUntil || null,
      lookaheadPass,
      proofHash: audit?.proofHash || null,
      outcome: normalizeOutcome(outcome, decision, lookaheadPass)
    });
  }

  // Preserve analysis failures or rejected records created before a normal decision row existed.
  for (const rejection of rejected) {
    const baseKey = decisionKey(rejection);
    if (seenDecisionKeys.has(baseKey)) continue;
    const audit = rejection.replayAudit || null;
    const side = normalizeSide(rejection.sideCandidate);
    const lookaheadPass = audit
      ? audit.lookahead?.inputPass !== false && audit.lookahead?.auditPass !== false
      : null;
    const proposedTargets = [
      audit?.analysisSummary?.takeProfit1,
      audit?.analysisSummary?.takeProfit2,
      audit?.analysisSummary?.takeProfit3
    ].map(value => num(value)).filter(value => value != null && value > 0);

    rows.push({
      schema: 'andros-replay-decision-export-v1',
      timestamp: rejection.timestamp || null,
      timestampMs: num(rejection.timestampMs),
      symbol: rejection.symbol || null,
      marketType,
      decisionTimeframe,
      mode: mode.key || mode.label || String(mode),
      modeLabel: mode.label || mode.key || String(mode),
      candidateSetup: audit?.analysisSummary?.setupType || 'UNKNOWN',
      candidateSide: side,
      score: num(rejection.score),
      decision: 'REJECTED_WITHOUT_DECISION_ROW',
      rejectionReason: rejection.reasonBlocked || '',
      rejectionFilter: rejection.filter || '',
      entryTimingPhase: audit?.analysisSummary?.entryTimingPhase || null,
      closedCandleTimestamp: audit?.dataUsedUntil || rejection.dataUsedUntil || null,
      indicators: audit?.indicators || null,
      marketContext: {
        label: audit?.analysisSummary?.marketContext || null,
        dominantRegime: audit?.analysisSummary?.dominantRegime || null,
        regimeAction: audit?.analysisSummary?.regimeAction || null,
        movementLifecycle: null,
        earlyMove: null,
        btcContext: audit?.btcBias || null
      },
      proposedEntry: num(audit?.analysisSummary?.entry),
      proposedStop: num(audit?.analysisSummary?.stopLoss),
      proposedTargets,
      riskReward: riskReward(
        audit?.analysisSummary?.entry,
        audit?.analysisSummary?.stopLoss,
        proposedTargets[0]
      ),
      filtersPassed: [],
      filtersBlocked: [],
      dataUsedUntil: audit?.dataUsedUntil || rejection.dataUsedUntil || null,
      lookaheadPass,
      proofHash: audit?.proofHash || null,
      outcome: normalizeOutcome(null, rejection, lookaheadPass)
    });
  }

  const deduplicated = [];
  const seen = new Set();
  let duplicateRows = 0;
  for (const row of rows) {
    const key = dedupeKey(row);
    if (seen.has(key)) {
      duplicateRows += 1;
      continue;
    }
    seen.add(key);
    deduplicated.push(row);
  }

  return { rows: deduplicated, duplicateRows, rawRows: rows.length };
}

export function exportFullReplayDataset({
  result,
  outputDir,
  prefix = 'andros_full_replay'
} = {}) {
  if (!result || !Array.isArray(result.modes)) throw new Error('FULL_EXPORT_RESULT_INVALID');
  ensureDir(outputDir);

  const manifest = {
    schema: 'andros-full-replay-export-manifest-v1',
    generatedAt: new Date().toISOString(),
    sourceReplayVersion: result.version || null,
    window: result.window || null,
    marketType: result.marketType || null,
    decisionTimeframe: result.decisionTimeframe || null,
    lookaheadFailures: num(result.lookaheadFailures, 0),
    modes: [],
    completenessPass: true,
    warnings: []
  };

  for (const mode of result.modes) {
    const decisions = Array.isArray(mode.decisions) ? mode.decisions : [];
    const rejected = Array.isArray(mode.rejected) ? mode.rejected : [];
    const opportunityAuditRows = Array.isArray(mode.opportunityAuditRows) ? mode.opportunityAuditRows : [];
    const expectedDecisions = num(mode.decisionsCount, decisions.length);
    const expectedRejected = num(mode.rejectedSummary?.total, rejected.length);

    if (decisions.length !== expectedDecisions) {
      throw new Error(`FULL_EXPORT_DECISIONS_TRUNCATED:${mode.key}:${decisions.length}/${expectedDecisions}`);
    }
    if (rejected.length !== expectedRejected) {
      throw new Error(`FULL_EXPORT_REJECTED_TRUNCATED:${mode.key}:${rejected.length}/${expectedRejected}`);
    }

    const built = buildFullDecisionRows({
      mode,
      marketType: result.marketType,
      decisionTimeframe: result.decisionTimeframe,
      decisions,
      rejected,
      opportunityAuditRows
    });
    const candidateRows = built.rows.filter(row => row.candidateSide === 'LONG' || row.candidateSide === 'SHORT');
    const rejectedRows = built.rows.filter(row => row.decision.startsWith('REJECTED'));

    const safeMode = String(mode.key || mode.label || 'mode').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const decisionsPath = path.join(outputDir, `${prefix}_${safeMode}_decisions.jsonl`);
    const opportunitiesPath = path.join(outputDir, `${prefix}_${safeMode}_opportunities.jsonl`);
    const rejectedPath = path.join(outputDir, `${prefix}_${safeMode}_rejected.jsonl`);
    writeJsonl(decisionsPath, built.rows);
    writeJsonl(opportunitiesPath, candidateRows);
    writeJsonl(rejectedPath, rejectedRows);

    manifest.modes.push({
      key: mode.key,
      label: mode.label,
      decisionsExpected: expectedDecisions,
      decisionsExported: built.rows.length,
      rejectedExpected: expectedRejected,
      rejectedExported: rejectedRows.length,
      opportunitiesExported: candidateRows.length,
      opportunityAuditRows: opportunityAuditRows.length,
      duplicateRowsRemoved: built.duplicateRows,
      files: {
        decisions: decisionsPath,
        opportunities: opportunitiesPath,
        rejected: rejectedPath
      },
      hashes: {
        decisionsSha256: hashRows(built.rows),
        opportunitiesSha256: hashRows(candidateRows),
        rejectedSha256: hashRows(rejectedRows)
      }
    });
  }

  if (manifest.lookaheadFailures > 0) {
    manifest.completenessPass = false;
    manifest.warnings.push('LOOKAHEAD_FAILURES_PRESENT');
  }

  const manifestPath = path.join(outputDir, `${prefix}_manifest.json`);
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return { manifest, manifestPath };
}
