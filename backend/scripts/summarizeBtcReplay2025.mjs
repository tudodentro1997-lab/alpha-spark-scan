import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const replayRoot = path.resolve(root, 'audit_results', 'live_replay_btc_2025');
const parts = ['q1', 'q2', 'q3', 'q4'];

function latestReplay(part) {
  const dir = path.join(replayRoot, part);
  const file = fs.readdirSync(dir)
    .filter(name => name.startsWith('live_replay_binance_30d_') && name.endsWith('.json'))
    .sort()
    .at(-1);
  if (!file) throw new Error(`Replay missing for ${part}`);
  return { file: path.join(dir, file), data: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) };
}

function increment(target, key, amount = 1) {
  const normalized = String(key ?? 'UNKNOWN');
  target[normalized] = (target[normalized] || 0) + amount;
}

function sortedCounts(counts) {
  return Object.entries(counts)
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

function createModeSummary(key) {
  return {
    key,
    decisions: 0,
    executionTicks: 0,
    executionCandlesProcessed: 0,
    trades: 0,
    directionCounts: {},
    setupCounts: {},
    watcherStateCounts: {},
    outcomeCounts: {},
    validPlans: 0,
    invalidPlans: 0,
    filledPlans: 0,
    notFilledPlans: 0,
    targetHits: 0,
    stopHits: 0,
    hypotheticalPnlR: 0,
    hypotheticalGrossProfitR: 0,
    hypotheticalGrossLossR: 0,
    hypotheticalPnlSamples: 0,
    rejected: { total: 0, correct: 0, missed: 0, unresolved: 0, missedEpisodes: 0 },
    blockerCounts: {},
    blockerOutcomes: {},
    movement: { opportunities: 0, executed: 0, missed: 0, largeMissed: 0 },
    movementBySetup: {},
    planGroups: { bySetup: {}, bySide: {}, byQuarter: {} },
    lookaheadFailures: 0,
    auditRecords: 0,
  };
}

function addPlanGroup(container, key, row) {
  const normalized = String(key || 'UNKNOWN');
  container[normalized] ||= {
    plans: 0,
    filled: 0,
    targetHits: 0,
    stopHits: 0,
    expired: 0,
    pnlSamples: 0,
    pnlR: 0,
    grossProfitR: 0,
    grossLossR: 0,
  };
  const group = container[normalized];
  group.plans += 1;
  if (row.filled === true) group.filled += 1;
  if (row.targetHit === true) group.targetHits += 1;
  if (row.stopHit === true) group.stopHits += 1;
  if (String(row.result || '').includes('EXPIRED')) group.expired += 1;
  const pnlR = Number(row.pnlR);
  if (row.pnlRAvailable === true && Number.isFinite(pnlR)) {
    group.pnlSamples += 1;
    group.pnlR += pnlR;
    if (pnlR > 0) group.grossProfitR += pnlR;
    if (pnlR < 0) group.grossLossR += Math.abs(pnlR);
  }
}

function finalizePlanGroups(container) {
  return Object.entries(container).map(([key, group]) => ({
    key,
    ...group,
    pnlR: Number(group.pnlR.toFixed(4)),
    targetHitPct: group.plans ? Number((group.targetHits * 100 / group.plans).toFixed(2)) : null,
    stopHitPct: group.plans ? Number((group.stopHits * 100 / group.plans).toFixed(2)) : null,
    expectancyR: group.pnlSamples ? Number((group.pnlR / group.pnlSamples).toFixed(4)) : null,
    profitFactor: group.grossLossR > 0 ? Number((group.grossProfitR / group.grossLossR).toFixed(4)) : null,
  })).sort((a, b) => b.plans - a.plans || a.key.localeCompare(b.key));
}

const reports = parts.map(part => ({ part, ...latestReplay(part) }));
const modeSummaries = new Map();
const integrity = {
  quarters: reports.length,
  sourceManifestsComplete: 0,
  fixedEndTime: true,
  derivativesDisabled: true,
  syntheticDerivativesUsed: false,
  decisionTimeframe: new Set(),
  analysisTargetTimeframe: new Set(),
  executionTimeframe: new Set(),
  decisionSampleStep: new Set(),
  indicatorVersions: new Set(),
  gitCommits: new Set(),
  gitRefs: new Set(),
  configHashes: new Set(),
  decisionsAfterTimestamp: 0,
  replayLookaheadFailures: 0,
};

const quarterRows = [];
for (const { part, file, data } of reports) {
  const cacheManifestPath = path.join(replayRoot, part, 'cache_manifest.json');
  const cacheManifest = JSON.parse(fs.readFileSync(cacheManifestPath, 'utf8'));
  if (cacheManifest.status === 'COMPLETE') integrity.sourceManifestsComplete += 1;
  integrity.fixedEndTime &&= data.provenance?.fixedEndTime === true;
  integrity.derivativesDisabled &&= data.derivativesMode === 'disabled';
  integrity.syntheticDerivativesUsed ||= data.syntheticDerivativesUsed === true;
  integrity.decisionTimeframe.add(data.decisionTimeframe);
  integrity.analysisTargetTimeframe.add(data.analysisTargetTimeframe);
  integrity.executionTimeframe.add(data.executionTimeframe);
  integrity.decisionSampleStep.add(data.decisionSampleStep);
  integrity.indicatorVersions.add(JSON.stringify(data.indicatorVersions));
  integrity.gitCommits.add(data.provenance?.gitCommit || null);
  integrity.gitRefs.add(data.provenance?.gitRef || null);
  integrity.configHashes.add(data.provenance?.configHash || null);
  integrity.replayLookaheadFailures += Number(data.lookaheadFailures || 0);

  for (const mode of data.modes || []) {
    const aggregate = modeSummaries.get(mode.key) || createModeSummary(mode.key);
    aggregate.decisions += Number(mode.decisionsCount || mode.decisions?.length || 0);
    aggregate.executionTicks += Number(mode.replayClock?.executionTicks || 0);
    aggregate.executionCandlesProcessed += Number(mode.replayClock?.executionCandlesProcessed || 0);
    aggregate.trades += Number(mode.summary?.trades || 0);
    aggregate.lookaheadFailures += Number(mode.auditTrailSummary?.lookaheadFails || 0);
    aggregate.auditRecords += Number(mode.auditTrailSummary?.auditRecords || 0);

    for (const decision of mode.decisions || []) {
      increment(aggregate.directionCounts, decision.decision);
      increment(aggregate.setupCounts, decision.setup);
      const decisionTime = Number(decision.timestampMs || Date.parse(decision.timestamp));
      const dataTime = Date.parse(decision.replayAudit?.dataUsedUntil || decision.dataUsedUntil);
      if (Number.isFinite(dataTime) && Number.isFinite(decisionTime) && dataTime > decisionTime) {
        integrity.decisionsAfterTimestamp += 1;
      }
      if (decision.replayAudit?.lookaheadPass === false) aggregate.lookaheadFailures += 1;
    }

    for (const row of mode.opportunityAuditRows || []) {
      increment(aggregate.outcomeCounts, row.result);
      if (row.result !== 'INVALID_PROTECTION') {
        addPlanGroup(aggregate.planGroups.bySetup, row.setup, row);
        addPlanGroup(aggregate.planGroups.bySide, row.side, row);
        addPlanGroup(aggregate.planGroups.byQuarter, part, row);
      }
      const pnlR = Number(row.pnlR);
      if (row.pnlRAvailable === true && Number.isFinite(pnlR)) {
        aggregate.hypotheticalPnlR += pnlR;
        aggregate.hypotheticalPnlSamples += 1;
        if (pnlR > 0) aggregate.hypotheticalGrossProfitR += pnlR;
        if (pnlR < 0) aggregate.hypotheticalGrossLossR += Math.abs(pnlR);
      }
    }

    const opportunity = mode.opportunityAuditSummary || {};
    for (const field of ['validPlans', 'invalidPlans', 'filledPlans', 'notFilledPlans', 'targetHits', 'stopHits']) {
      aggregate[field] += Number(opportunity[field] || 0);
    }

    const rejectedSummary = mode.rejectedSummary || {};
    for (const field of ['total', 'correct', 'missed', 'unresolved', 'missedEpisodes']) {
      aggregate.rejected[field] += Number(rejectedSummary[field] || 0);
    }
    for (const rejected of mode.rejected || []) {
      increment(aggregate.blockerCounts, rejected.reasonBlocked);
      increment(aggregate.watcherStateCounts, rejected.filter);
      const key = String(rejected.reasonBlocked || 'UNKNOWN');
      aggregate.blockerOutcomes[key] ||= { total: 0, correct: 0, missed: 0, unresolved: 0 };
      const bucket = aggregate.blockerOutcomes[key];
      bucket.total += 1;
      if (rejected.wasCorrectBlock === true) bucket.correct += 1;
      else if (rejected.wasCorrectBlock === false) bucket.missed += 1;
      else bucket.unresolved += 1;
    }

    const movement = mode.movementCapture?.summary || {};
    for (const field of ['opportunities', 'executed', 'missed', 'largeMissed']) {
      aggregate.movement[field] += Number(movement[field] || 0);
    }
    for (const setup of mode.movementCapture?.bySetup || []) {
      const key = String(setup.key || 'UNKNOWN');
      aggregate.movementBySetup[key] ||= { opportunities: 0, executed: 0, missed: 0, largeMissed: 0 };
      for (const field of ['opportunities', 'executed', 'missed', 'largeMissed']) {
        aggregate.movementBySetup[key][field] += Number(setup[field] || 0);
      }
    }
    modeSummaries.set(mode.key, aggregate);

    quarterRows.push({
      part,
      mode: mode.key,
      file: path.relative(root, file),
      start: data.window?.startIso,
      end: data.window?.endIso,
      decisions: mode.decisionsCount,
      executionTicks: mode.replayClock?.executionTicks,
      trades: mode.summary?.trades,
      validPlans: opportunity.validPlans,
      targetHits: opportunity.targetHits,
      stopHits: opportunity.stopHits,
      unresolvedRejected: rejectedSummary.unresolved,
      missedEpisodes: rejectedSummary.missedEpisodes,
      lookaheadFailures: mode.auditTrailSummary?.lookaheadFails || 0,
    });
  }
}

const modes = [...modeSummaries.values()].map(mode => ({
  ...mode,
  directionCounts: sortedCounts(mode.directionCounts),
  setupCounts: sortedCounts(mode.setupCounts),
  watcherStateCounts: sortedCounts(mode.watcherStateCounts),
  outcomeCounts: sortedCounts(mode.outcomeCounts),
  blockerCounts: sortedCounts(mode.blockerCounts),
  blockerOutcomes: Object.entries(mode.blockerOutcomes)
    .map(([reason, counts]) => ({ reason, ...counts, netUtilityResolved: counts.correct - counts.missed }))
    .sort((a, b) => b.total - a.total || a.reason.localeCompare(b.reason)),
  movementBySetup: Object.entries(mode.movementBySetup)
    .map(([key, counts]) => ({ key, ...counts }))
    .sort((a, b) => b.opportunities - a.opportunities || a.key.localeCompare(b.key)),
  planGroups: {
    bySetup: finalizePlanGroups(mode.planGroups.bySetup),
    bySide: finalizePlanGroups(mode.planGroups.bySide),
    byQuarter: finalizePlanGroups(mode.planGroups.byQuarter),
  },
  hypotheticalPnlR: Number(mode.hypotheticalPnlR.toFixed(4)),
  hypotheticalExpectancyR: mode.hypotheticalPnlSamples
    ? Number((mode.hypotheticalPnlR / mode.hypotheticalPnlSamples).toFixed(4))
    : null,
  hypotheticalProfitFactor: mode.hypotheticalGrossLossR > 0
    ? Number((mode.hypotheticalGrossProfitR / mode.hypotheticalGrossLossR).toFixed(4))
    : null,
  targetHitPctOfValidPlans: mode.validPlans
    ? Number((mode.targetHits * 100 / mode.validPlans).toFixed(2))
    : null,
  stopHitPctOfValidPlans: mode.validPlans
    ? Number((mode.stopHits * 100 / mode.validPlans).toFixed(2))
    : null,
}));

const normalizedIntegrity = {
  ...integrity,
  decisionTimeframe: [...integrity.decisionTimeframe],
  analysisTargetTimeframe: [...integrity.analysisTargetTimeframe],
  executionTimeframe: [...integrity.executionTimeframe],
  decisionSampleStep: [...integrity.decisionSampleStep],
  indicatorVersions: [...integrity.indicatorVersions].map(value => JSON.parse(value)),
  gitCommits: [...integrity.gitCommits],
  gitRefs: [...integrity.gitRefs],
  configHashes: [...integrity.configHashes],
};
normalizedIntegrity.pass = (
  normalizedIntegrity.sourceManifestsComplete === 4
  && normalizedIntegrity.fixedEndTime
  && normalizedIntegrity.derivativesDisabled
  && !normalizedIntegrity.syntheticDerivativesUsed
  && normalizedIntegrity.decisionTimeframe.length === 1
  && normalizedIntegrity.decisionTimeframe[0] === '1h'
  && normalizedIntegrity.analysisTargetTimeframe.length === 1
  && normalizedIntegrity.analysisTargetTimeframe[0] === '1h'
  && normalizedIntegrity.executionTimeframe.length === 1
  && normalizedIntegrity.executionTimeframe[0] === '5m'
  && normalizedIntegrity.decisionSampleStep.length === 1
  && normalizedIntegrity.decisionSampleStep[0] === 1
  && normalizedIntegrity.decisionsAfterTimestamp === 0
  && normalizedIntegrity.replayLookaheadFailures === 0
  && modes.every(mode => mode.lookaheadFailures === 0 && mode.executionTicks === mode.executionCandlesProcessed)
);

const result = {
  version: 'btc-replay-2025-consolidated-v1',
  generatedAt: new Date().toISOString(),
  integrity: normalizedIntegrity,
  quarters: quarterRows,
  modes,
  interpretation: {
    financialPerformanceMeasurable: modes.some(mode => mode.trades > 0),
    blockedWinnerMetricsAreCounterfactual: true,
    note: 'Opportunity rows measure frozen plans counterfactually; they are not executed portfolio trades and must not be reported as live profit.',
  },
};

const jsonPath = path.join(replayRoot, 'BTC_REPLAY_2025_CONSOLIDATED.json');
const mdPath = path.join(replayRoot, 'BTC_REPLAY_2025_CONSOLIDATED.md');
fs.writeFileSync(jsonPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8');

const lines = [
  '# Replay BTC/USDT 2025 - Consolidado Corrigido',
  '',
  `- Integridade: **${normalizedIntegrity.pass ? 'PASS' : 'FAIL'}**`,
  '- Fonte: Binance Vision Futures UM, candles BTCUSDT 5m oficiais.',
  '- Relogios: execucao 5m; decisao e analise 1h; sample step 1.',
  '- Derivativos historicos auxiliares: desabilitados.',
  '- Regra: os planos bloqueados sao contrafactuais; nao representam trades executados.',
  '',
  '## Resultado por modo',
  '',
  '| Modo | Decisoes | LONG | SHORT | NO_TRADE | Planos validos | Alvo tocado | Stop tocado | Trades executados | R contrafactual | PF contrafactual |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
];
for (const mode of modes) {
  const directions = Object.fromEntries(mode.directionCounts.map(row => [row.key, row.count]));
  lines.push(`| ${mode.key} | ${mode.decisions} | ${directions.LONG || 0} | ${directions.SHORT || 0} | ${directions.NO_TRADE || 0} | ${mode.validPlans} | ${mode.targetHits} | ${mode.stopHits} | ${mode.trades} | ${mode.hypotheticalPnlR.toFixed(2)} | ${mode.hypotheticalProfitFactor ?? 'N/A'} |`);
}
lines.push('', '## Trimestres', '', '| Periodo | Modo | Decisoes | Ticks 5m | Planos validos | Alvos | Stops | Trades | Lookahead |', '|---|---|---:|---:|---:|---:|---:|---:|---:|');
for (const row of quarterRows) {
  lines.push(`| ${row.part} | ${row.mode} | ${row.decisions} | ${row.executionTicks} | ${row.validPlans} | ${row.targetHits} | ${row.stopHits} | ${row.trades} | ${row.lookaheadFailures} |`);
}
lines.push('', '## Veredito', '');
lines.push(modes.every(mode => mode.trades === 0)
  ? '**O replay nao demonstra lucro nem prejuizo operacional: nenhum trade foi executado. O achado principal e um bloqueio sistematico entre tese/plano e execucao.**'
  : '**Existem trades executados; avaliar PF, expectancy, drawdown e estabilidade antes de qualquer recalibracao.**');
lines.push('', 'Os alvos e stops de planos bloqueados medem poder direcional/qualidade do plano em contrafactual. Eles nao podem ser somados como PnL de carteira sem simular selecao, simultaneidade e risco operacional.', '');
fs.writeFileSync(mdPath, `${lines.join('\n')}\n`, 'utf8');

console.log(JSON.stringify({ jsonPath, mdPath, integrity: normalizedIntegrity.pass, modes: modes.map(mode => ({
  key: mode.key,
  decisions: mode.decisions,
  trades: mode.trades,
  validPlans: mode.validPlans,
  targetHits: mode.targetHits,
  stopHits: mode.stopHits,
  hypotheticalPnlR: mode.hypotheticalPnlR,
  hypotheticalProfitFactor: mode.hypotheticalProfitFactor,
  missedEpisodes: mode.rejected.missedEpisodes,
})) }, null, 2));
