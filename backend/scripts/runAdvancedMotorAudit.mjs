import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runLiveReplayBinance30d } from '../src/backtest/liveReplayEngine.js';
import { createMotorReplayAdapter } from '../src/backtest/advancedAudit/motorAdapters.js';
import {
  applyCostScenario,
  classifyAuditError,
  classifyMissedOpportunity,
  groupPerformance,
  simulatePortfolio,
  summarizePerformance
} from '../src/backtest/advancedAudit/advancedAuditMetrics.js';
import { validateAuditEvent } from '../src/backtest/advancedAudit/auditTaxonomy.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const AVAILABLE_SYMBOLS = [
  { display: 'BTC/USDT', alternatives: ['BTCUSDT'] },
  { display: 'ETH/USDT', alternatives: ['ETHUSDT'] },
  { display: 'SOL/USDT', alternatives: ['SOLUSDT'] },
  { display: 'DOGE/USDT', alternatives: ['DOGEUSDT'] },
  { display: 'XRP/USDT', alternatives: ['XRPUSDT'] },
  { display: 'BNB/USDT', alternatives: ['BNBUSDT'] },
  { display: 'PEPE/USDT', alternatives: ['1000PEPEUSDT', 'PEPEUSDT'] },
  { display: 'WIF/USDT', alternatives: ['WIFUSDT', '1000WIFUSDT'] },
  { display: 'LINK/USDT', alternatives: ['LINKUSDT'] },
  { display: 'AVAX/USDT', alternatives: ['AVAXUSDT'] }
];

function parseArgs(argv) {
  const args = {
    engine: 'MANUAL',
    mode: 'conservative',
    decisionTimeframe: '15m',
    days: 90,
    warmupDays: 60,
    endTime: null,
    seed: 0,
    refresh: false,
    symbolNames: AVAILABLE_SYMBOLS.flatMap(item => item.alternatives.slice(0, 1)),
    outputDir: null
  };
  for (const arg of argv) {
    if (arg === '--refresh') args.refresh = true;
    else if (arg.startsWith('--engine=')) args.engine = arg.split('=')[1].toUpperCase();
    else if (arg.startsWith('--mode=')) args.mode = arg.split('=')[1].toLowerCase();
    else if (arg.startsWith('--decision-timeframe=')) args.decisionTimeframe = arg.split('=')[1];
    else if (arg.startsWith('--days=')) args.days = Number(arg.split('=')[1]);
    else if (arg.startsWith('--warmup-days=')) args.warmupDays = Number(arg.split('=')[1]);
    else if (arg.startsWith('--end-time=')) args.endTime = Number(arg.split('=')[1]);
    else if (arg.startsWith('--seed=')) args.seed = Number(arg.split('=')[1]);
    else if (arg.startsWith('--symbols=')) args.symbolNames = arg.split('=')[1].split(',').map(item => item.trim().toUpperCase()).filter(Boolean);
    else if (arg.startsWith('--output-dir=')) args.outputDir = path.resolve(arg.slice('--output-dir='.length));
  }
  if (!['MANUAL', 'AUTOMATIC', 'NEXUS'].includes(args.engine)) throw new Error(`ADVANCED_AUDIT_ENGINE_INVALID:${args.engine}`);
  if (!['conservative', 'hunter'].includes(args.mode)) throw new Error(`ADVANCED_AUDIT_MODE_INVALID:${args.mode}`);
  if (!['5m', '15m', '1h', '4h'].includes(args.decisionTimeframe)) throw new Error(`ADVANCED_AUDIT_TIMEFRAME_INVALID:${args.decisionTimeframe}`);
  if (!(args.days > 0) || !(args.warmupDays >= 0)) throw new Error('ADVANCED_AUDIT_WINDOW_INVALID');
  if (!(Number.isFinite(args.endTime) && args.endTime > 0)) throw new Error('ADVANCED_AUDIT_FIXED_END_TIME_REQUIRED');
  args.outputDir ||= path.join(ROOT, 'audit_results', 'advanced_motor_audit', 'historical', `${args.engine.toLowerCase()}_${args.decisionTimeframe}_${args.mode}`);
  return args;
}

function gitValue(...args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function stableStringify(value) {
  if (value == null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function writeJsonl(filePath, rows) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const body = rows.map(row => JSON.stringify(row)).join('\n');
  fs.writeFileSync(filePath, body ? `${body}\n` : '', 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function resolveSymbols(names) {
  const selected = AVAILABLE_SYMBOLS.filter(item => {
    const compactDisplay = item.display.replace(/[^A-Z0-9]/g, '');
    return names.includes(compactDisplay) || item.alternatives.some(value => names.includes(value));
  });
  if (!selected.length) throw new Error('ADVANCED_AUDIT_NO_VALID_SYMBOLS');
  return selected;
}

function outcomeKey(row = {}) {
  return `${Number(row.timestampMs) || 0}|${row.symbol || ''}|${row.side || ''}`;
}

function decisionAuditRow({ adapterRow, decision, opportunity }) {
  const normalized = adapterRow?.advancedAudit?.normalized || {};
  const advanced = adapterRow?.advancedAudit || {};
  const side = normalized.direction || advanced.oracleDirection || decision.decision || 'NO_TRADE';
  const score = Number(normalized.score ?? advanced.score ?? decision.score ?? 0);
  const entry = Number(normalized.entry ?? decision.entry ?? opportunity?.entry ?? 0) || null;
  const stopLoss = Number(normalized.stop ?? decision.stopLoss ?? opportunity?.stopLoss ?? 0) || null;
  const targets = Array.isArray(normalized.targets) ? normalized.targets : [decision.takeProfit1, decision.takeProfit2, decision.takeProfit3].filter(Boolean);
  const externalExecutable = normalized.executable === true || advanced.feedItem?.readyToTrade === true || advanced.watcher?.readyToExecute === true || advanced.watcher?.scoutReady === true;
  const event = {
    schema: 'andros-advanced-engine-decision-v1',
    eventId: decision.eventId,
    engine: advanced.engine || adapterRow.engine,
    mode: decision.mode,
    symbol: decision.symbol,
    timestamp: decision.timestamp,
    timestampMs: decision.timestampMs,
    decisionTimeframe: decision.decisionTimeframe,
    engineAnalysisTargetTimeframe: advanced.engineAnalysisTargetTimeframe,
    executionTimeframe: decision.executionTimeframe,
    side,
    score,
    stage: normalized.stage || advanced.stage || decision.decision,
    externalExecutable,
    timing: normalized.timing || 'UNKNOWN',
    setup: normalized.setup || decision.setup || 'UNCLASSIFIED',
    regime: normalized.regime || decision.marketContext || 'UNKNOWN',
    entry,
    stopLoss,
    targets,
    blockers: normalized.blockers || decision.filtersBlocked || [],
    patterns: normalized.patterns || [],
    candlesticks: normalized.candlesticks || [],
    stageOne: advanced.stageOne || null,
    feedItem: advanced.feedItem || null,
    watcher: advanced.watcher || null,
    scoreAction: advanced.scoreAction || null,
    oracleDirection: advanced.oracleDirection || null,
    oracleScore: advanced.oracleScore ?? null,
    dataUsedUntil: decision.dataUsedUntil,
    lookaheadPass: decision.lookaheadCheck === 'PASS',
    openCandleUsed: false,
    outcomeAvailable: Boolean(opportunity),
    result: opportunity?.result || null,
    pnlR: opportunity ? Number(opportunity.pnlR) : null,
    maxFavorableR: opportunity ? Number(opportunity.maxFavorableR) : null,
    maxAdverseR: opportunity ? Number(opportunity.maxAdverseR) : null,
    candlesToResult: opportunity?.candlesToResult ?? null,
    invalidReason: opportunity?.invalidReason || (opportunity ? '' : 'NO_DIRECTIONAL_OUTCOME'),
    targetHit: opportunity?.targetHit === true,
    stopHit: opportunity?.stopHit === true,
    sourceIsolation: advanced.isolation || null
  };
  const validation = validateAuditEvent(event);
  return { ...event, validation };
}

function selectOpportunity({ decision, advancedAudit, opportunitiesByKey, opportunitiesByObservation }) {
  const normalized = advancedAudit?.normalized || {};
  const sides = [normalized.direction, advancedAudit?.oracleDirection, decision.decision]
    .filter(side => side === 'LONG' || side === 'SHORT');
  for (const side of sides) {
    const exact = opportunitiesByKey.get(`${decision.timestampMs}|${decision.symbol}|${side}`);
    if (exact) return exact;
  }
  return opportunitiesByObservation.get(`${decision.timestampMs}|${decision.symbol}`) || null;
}

function buildReport(rows, args) {
  const withRealisticCosts = rows.filter(row => row.externalExecutable && row.invalidReason === '').map(row => applyCostScenario(row, 'REALISTIC'));
  const missed = rows.map(row => ({ row, result: classifyMissedOpportunity(row) })).filter(item => item.result?.missed).map(item => ({ ...item.row, missedReason: item.result.reason, potentialR: item.result.potentialR }));
  const errors = withRealisticCosts.map(row => ({ ...row, errorCategory: classifyAuditError(row) })).filter(row => row.errorCategory);
  const portfolios = Object.fromEntries(['LOW', 'REALISTIC', 'AGGRESSIVE'].map(scenario => [scenario, simulatePortfolio(rows, { costScenario: scenario })]));
  return {
    schema: 'andros-advanced-motor-audit-report-v1',
    status: rows.every(row => row.validation.pass) ? 'COMPLETE' : 'FAILED_VALIDATION',
    engine: args.engine,
    mode: args.mode,
    decisionTimeframe: args.decisionTimeframe,
    decisions: rows.length,
    directionalDecisions: rows.filter(row => row.side === 'LONG' || row.side === 'SHORT').length,
    externallyExecutable: rows.filter(row => row.externalExecutable).length,
    opportunityOutcomes: rows.filter(row => row.outcomeAvailable).length,
    rawExecutablePerformance: summarizePerformance(rows.filter(row => row.externalExecutable && row.invalidReason === '')),
    realisticCostPerformance: summarizePerformance(withRealisticCosts),
    portfolio: Object.fromEntries(Object.entries(portfolios).map(([key, value]) => [key, value.summary])),
    missedOpportunities: {
      count: missed.length,
      potentialR: Number(missed.reduce((sum, row) => sum + Number(row.potentialR || 0), 0).toFixed(6))
    },
    errors: Object.entries(errors.reduce((acc, row) => {
      acc[row.errorCategory] = (acc[row.errorCategory] || 0) + 1;
      return acc;
    }, {})).map(([category, count]) => ({ category, count })),
    bySymbol: groupPerformance(withRealisticCosts, row => row.symbol),
    bySetup: groupPerformance(withRealisticCosts, row => row.setup),
    byRegime: groupPerformance(withRealisticCosts, row => row.regime),
    byTiming: groupPerformance(withRealisticCosts, row => row.timing),
    limitations: [
      'Historico real e sintetico permanecem separados.',
      'Modelo de entrada em camadas 30/30/40 exige simulador path-level dedicado e nao e inferido de um resultado congelado.',
      'Resultados nao autorizam producao nem operacao com dinheiro real.'
    ],
    _missed: missed,
    _errors: errors,
    _portfolios: portfolios
  };
}

const args = parseArgs(process.argv.slice(2));
const symbols = resolveSymbols(args.symbolNames);
fs.mkdirSync(args.outputDir, { recursive: true });

const adapter = createMotorReplayAdapter(args.engine, {
  scanMode: args.mode === 'hunter' ? 'aggressive' : 'safe'
});
const adapterRows = [];
let sequence = 0;
const collectingAdapter = async (...params) => {
  const analysis = await adapter(...params);
  adapterRows.push({
    sequence: sequence++,
    engine: args.engine,
    advancedAudit: analysis.advancedAudit || null
  });
  // O replay interno continua apenas como rotulador de caminho futuro.
  // Esta guarda impede o watcher interno de autorizar uma operacao de outro motor.
  return {
    ...analysis,
    blockedByGuard: true,
    guardReason: 'ADVANCED_AUDIT_EXTERNAL_MOTOR_DECISION_ONLY',
    executionBlockers: [...new Set([...(analysis.executionBlockers || []), 'RISK_GUARD_BLOCKED:ADVANCED_AUDIT_EXTERNAL_MOTOR_DECISION_ONLY'])]
  };
};

const runDir = path.join(args.outputDir, 'replay');
const { result, jsonPath, mdPath } = await runLiveReplayBinance30d({
  root: ROOT,
  outputDir: runDir,
  days: args.days,
  warmupDays: args.warmupDays,
  decisionTimeframe: args.decisionTimeframe,
  analysisTargetTimeframe: args.decisionTimeframe,
  executionTimeframe: '5m',
  decisionSampleStep: 1,
  symbols,
  refresh: args.refresh,
  modes: [args.mode],
  endTime: args.endTime,
  derivativesMode: 'disabled',
  seed: args.seed,
  reproducibility: {
    gitCommit: gitValue('rev-parse', 'HEAD'),
    branch: gitValue('branch', '--show-current'),
    nodeVersion: process.version,
    operatingSystem: `${os.platform()} ${os.release()} ${os.arch()}`,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UNKNOWN'
  },
  marketType: 'spot',
  opportunityAudit: true,
  targetAuditHorizonCandles: 576,
  captureHorizonCandles: 576,
  captureMinMovePct: 0.8,
  riskPct: 0.01,
  maxSimultaneous: 3,
  maxTradesPerDay: 5,
  partialModel: 'principal',
  progress: true,
  compactOutput: false,
  analyzeAssetFn: collectingAdapter
});

const modeResult = result.modes?.[0];
if (!modeResult) throw new Error('ADVANCED_AUDIT_MODE_RESULT_MISSING');
if (modeResult.decisions.length !== adapterRows.length) {
  throw new Error(`ADVANCED_AUDIT_ADAPTER_DECISION_MISMATCH:${adapterRows.length}/${modeResult.decisions.length}`);
}
if (Number(result.lookaheadFailures || 0) !== 0) throw new Error(`ADVANCED_AUDIT_LOOKAHEAD_FAILURE:${result.lookaheadFailures}`);

const opportunitiesByKey = new Map();
const opportunitiesByObservation = new Map();
for (const row of modeResult.opportunityAuditRows || []) {
  opportunitiesByKey.set(outcomeKey(row), row);
  opportunitiesByObservation.set(`${row.timestampMs}|${row.symbol}`, row);
}

const rows = modeResult.decisions.map((decision, index) => {
  const adapterRow = adapterRows[index];
  const opportunity = selectOpportunity({
    decision,
    advancedAudit: adapterRow.advancedAudit,
    opportunitiesByKey,
    opportunitiesByObservation
  });
  return decisionAuditRow({ adapterRow, decision, opportunity });
});
const report = buildReport(rows, args);
const missed = report._missed;
const errors = report._errors;
const portfolios = report._portfolios;
delete report._missed;
delete report._errors;
delete report._portfolios;

const files = {};
files.decisions = { path: path.join(args.outputDir, 'advanced_decisions.jsonl') };
files.missed = { path: path.join(args.outputDir, 'missed_opportunities.jsonl') };
files.errors = { path: path.join(args.outputDir, 'classified_errors.jsonl') };
files.report = { path: path.join(args.outputDir, 'advanced_audit_report.json') };
files.decisions.sha256 = writeJsonl(files.decisions.path, rows);
files.missed.sha256 = writeJsonl(files.missed.path, missed);
files.errors.sha256 = writeJsonl(files.errors.path, errors);
files.report.sha256 = writeJson(files.report.path, report);
for (const [scenario, portfolio] of Object.entries(portfolios)) {
  const filePath = path.join(args.outputDir, `portfolio_${scenario.toLowerCase()}.json`);
  files[`portfolio_${scenario.toLowerCase()}`] = { path: filePath, sha256: writeJson(filePath, portfolio) };
}

const deterministicManifest = {
  schema: 'andros-advanced-motor-audit-manifest-v1',
  status: report.status,
  simulationOnly: true,
  productionImpact: false,
  engine: args.engine,
  mode: args.mode,
  decisionTimeframe: args.decisionTimeframe,
  engineAnalysisTargetTimeframe: args.engine === 'MANUAL' ? args.decisionTimeframe : 'multi',
  executionTimeframe: '5m',
  window: { days: args.days, warmupDays: args.warmupDays, endTime: args.endTime },
  symbols: symbols.map(item => item.display),
  derivativesMode: 'disabled',
  indicatorVersions: result.indicatorVersions,
  counts: {
    adapterRows: adapterRows.length,
    decisions: rows.length,
    validEvents: rows.filter(row => row.validation.pass).length,
    lookaheadFailures: result.lookaheadFailures || 0,
    outcomeRows: rows.filter(row => row.outcomeAvailable).length,
    externalExecutable: rows.filter(row => row.externalExecutable).length
  },
  files: Object.fromEntries(Object.entries(files).map(([key, item]) => [key, { name: path.basename(item.path), sha256: item.sha256 }])),
  sourceReplayReport: path.relative(args.outputDir, mdPath),
  sourceReplayJson: path.relative(args.outputDir, jsonPath)
};
const manifest = {
  ...deterministicManifest,
  generatedAt: new Date().toISOString(),
  gitCommit: gitValue('rev-parse', 'HEAD'),
  branch: gitValue('branch', '--show-current'),
  deterministicHash: sha256(stableStringify(deterministicManifest))
};
writeJson(path.join(args.outputDir, 'advanced_audit_manifest.json'), manifest);

if (manifest.status !== 'COMPLETE') throw new Error(`ADVANCED_AUDIT_INCOMPLETE:${manifest.status}`);
console.log(`ADVANCED_AUDIT_MANIFEST=${path.join(args.outputDir, 'advanced_audit_manifest.json')}`);
console.log(`ADVANCED_AUDIT_HASH=${manifest.deterministicHash}`);
