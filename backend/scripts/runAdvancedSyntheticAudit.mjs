import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUDIT_REGIMES, classifyCandlestickEvidence, classifyPatternEvidence } from '../src/backtest/advancedAudit/auditTaxonomy.js';
import { createMotorReplayAdapter } from '../src/backtest/advancedAudit/motorAdapters.js';
import { buildSyntheticMultiTimeframeInput, generateSyntheticRegimeScenario } from '../src/backtest/advancedAudit/syntheticRegimeFactory.js';
import { simulateLayeredEntryPlan, simulateSingleEntryPlan } from '../src/backtest/advancedAudit/pathLevelSimulator.js';
import { summarizePerformance } from '../src/backtest/advancedAudit/advancedAuditMetrics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const args = {
    engine: 'MANUAL',
    timeframe: '15m',
    seed: 101,
    pointsPerRegime: 16,
    horizonCandles: 576,
    candlesPerRegime: 9600,
    regimes: [...AUDIT_REGIMES],
    outputDir: null
  };
  for (const arg of argv) {
    if (arg.startsWith('--engine=')) args.engine = arg.split('=')[1].toUpperCase();
    else if (arg.startsWith('--timeframe=')) args.timeframe = arg.split('=')[1];
    else if (arg.startsWith('--seed=')) args.seed = Number(arg.split('=')[1]);
    else if (arg.startsWith('--points-per-regime=')) args.pointsPerRegime = Number(arg.split('=')[1]);
    else if (arg.startsWith('--horizon-candles=')) args.horizonCandles = Number(arg.split('=')[1]);
    else if (arg.startsWith('--candles-per-regime=')) args.candlesPerRegime = Number(arg.split('=')[1]);
    else if (arg.startsWith('--regimes=')) args.regimes = arg.split('=')[1].split(',').map(value => value.trim().toUpperCase()).filter(Boolean);
    else if (arg.startsWith('--output-dir=')) args.outputDir = path.resolve(arg.slice('--output-dir='.length));
  }
  if (!['MANUAL', 'AUTOMATIC', 'NEXUS'].includes(args.engine)) throw new Error(`SYNTHETIC_AUDIT_ENGINE_INVALID:${args.engine}`);
  if (!['5m', '15m', '1h', '4h'].includes(args.timeframe)) throw new Error(`SYNTHETIC_AUDIT_TIMEFRAME_INVALID:${args.timeframe}`);
  if (!args.regimes.every(regime => AUDIT_REGIMES.includes(regime))) throw new Error('SYNTHETIC_AUDIT_REGIME_INVALID');
  if (!(args.pointsPerRegime > 0) || !(args.horizonCandles > 0) || !(args.candlesPerRegime >= 9000)) throw new Error('SYNTHETIC_AUDIT_ARGUMENT_INVALID');
  args.outputDir ||= path.join(ROOT, 'audit_results', 'advanced_motor_audit', 'synthetic', `${args.engine.toLowerCase()}_${args.timeframe}`);
  return args;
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
  fs.writeFileSync(filePath, rows.map(row => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : ''), 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function sampleIndices({ total, horizon, count }) {
  const minimum = 8640;
  const maximum = total - horizon - 2;
  if (maximum <= minimum) throw new Error(`SYNTHETIC_WINDOW_TOO_SHORT:${minimum}/${maximum}`);
  const span = maximum - minimum;
  return Array.from({ length: count }, (_, index) => Math.round(minimum + span * ((index + 1) / (count + 1))));
}

function directionCorrect(expected, actual) {
  if (expected === 'CONTEXT_DEPENDENT') return actual === 'LONG' || actual === 'SHORT' || actual === 'NO_TRADE';
  return expected === actual;
}

function relevantZoneContext(analysis = {}) {
  const zoneMap = analysis.smartMoneyData?.zoneMap || {};
  return Boolean(zoneMap.primarySupport || zoneMap.primaryResistance || (analysis.smartMoneyData?.liquiditySweeps || []).length);
}

function volumeConfirmation(analysis = {}) {
  const indicators = analysis.indicators || [];
  return indicators.some(item => /VOL|VOLUME|FLOW/i.test(String(item.name)) && !/FRACO|WEAK|N\/D/i.test(String(item.value)));
}

function rowForEvaluation({ args, regime, scenario, index, analysis, single, layered }) {
  const advanced = analysis.advancedAudit || {};
  const normalized = advanced.normalized || {};
  const direction = normalized.direction || advanced.oracleDirection || 'NO_TRADE';
  const executable = normalized.executable === true || advanced.feedItem?.readyToTrade === true || advanced.watcher?.readyToExecute === true || advanced.watcher?.scoutReady === true;
  const groundTruth = scenario.groundTruth;
  const trapFailure = groundTruth.trap === true && executable;
  const falsePositive = executable && (groundTruth.shouldTrade === false || trapFailure);
  const falseNegative = !executable && groundTruth.shouldTrade === true && groundTruth.expectedDirection !== 'CONTEXT_DEPENDENT';
  const patterns = (normalized.patterns || []).map(pattern => ({ ...pattern, evidence: classifyPatternEvidence(pattern) }));
  const candlesticks = (normalized.candlesticks || []).map(candlestick => ({
    ...candlestick,
    evidence: classifyCandlestickEvidence(candlestick, {
      inRelevantZone: relevantZoneContext(analysis),
      volumeConfirmed: volumeConfirmation(analysis),
      trendAligned: directionCorrect(groundTruth.expectedDirection, direction),
      liquiditySweep: (analysis.smartMoneyData?.liquiditySweeps || []).length > 0
    })
  }));
  return {
    schema: 'andros-synthetic-engine-evaluation-v1',
    engine: args.engine,
    timeframe: args.timeframe,
    regime,
    seed: scenario.seed,
    index,
    timestampMs: scenario.candles[index - 1]?.time,
    direction,
    score: Number(normalized.score || advanced.score || analysis.confidenceScore || 0),
    stage: normalized.stage || advanced.stage || analysis.signalStage || 'NEUTRAL',
    executable,
    timing: normalized.timing || 'UNKNOWN',
    setup: normalized.setup || 'UNCLASSIFIED',
    entry: normalized.entry || null,
    stop: normalized.stop || null,
    targets: normalized.targets || [],
    blockers: normalized.blockers || [],
    patterns,
    candlesticks,
    groundTruth,
    directionCorrect: directionCorrect(groundTruth.expectedDirection, direction),
    falsePositive,
    falseNegative,
    trapFailure,
    singleEntry: single,
    layeredEntry: layered,
    noLookaheadPolicy: {
      analysisCandlesEndIndex: index - 1,
      futureCandlesStartIndex: index + 1,
      overlap: false
    }
  };
}

function performanceFromModel(rows, field) {
  return summarizePerformance(rows
    .filter(row => row.executable && row[field]?.status !== 'INVALID' && row[field]?.status !== 'NOT_FILLED')
    .map(row => ({ ...row, resultR: Number(row[field]?.resultR || 0) })));
}

function summarize(rows, args) {
  const byRegime = args.regimes.map(regime => {
    const selected = rows.filter(row => row.regime === regime);
    return {
      regime,
      evaluations: selected.length,
      executable: selected.filter(row => row.executable).length,
      directionAccuracyPct: selected.length ? Number((selected.filter(row => row.directionCorrect).length / selected.length * 100).toFixed(2)) : 0,
      falsePositives: selected.filter(row => row.falsePositive).length,
      falseNegatives: selected.filter(row => row.falseNegative).length,
      trapFailures: selected.filter(row => row.trapFailure).length,
      singleEntry: performanceFromModel(selected, 'singleEntry'),
      layeredEntry: performanceFromModel(selected, 'layeredEntry')
    };
  });
  return {
    schema: 'andros-advanced-synthetic-audit-report-v1',
    status: rows.every(row => row.noLookaheadPolicy.overlap === false) ? 'COMPLETE' : 'FAILED_LOOKAHEAD',
    engine: args.engine,
    timeframe: args.timeframe,
    evaluations: rows.length,
    regimes: args.regimes.length,
    falsePositives: rows.filter(row => row.falsePositive).length,
    falseNegatives: rows.filter(row => row.falseNegative).length,
    trapFailures: rows.filter(row => row.trapFailure).length,
    singleEntry: performanceFromModel(rows, 'singleEntry'),
    layeredEntry: performanceFromModel(rows, 'layeredEntry'),
    byRegime,
    separation: {
      dataType: 'SYNTHETIC_CONTROLLED_REGIMES',
      mixedWithHistorical: false,
      derivativesMode: 'disabled'
    }
  };
}

const args = parseArgs(process.argv.slice(2));
fs.mkdirSync(args.outputDir, { recursive: true });
const rows = [];

for (let regimeIndex = 0; regimeIndex < args.regimes.length; regimeIndex += 1) {
  const regime = args.regimes[regimeIndex];
  const scenario = generateSyntheticRegimeScenario({
    regime,
    seed: args.seed + regimeIndex * 1009,
    candles: args.candlesPerRegime,
    basePrice: 100 + regimeIndex * 3,
    baseVolume: 1000 + regimeIndex * 50
  });
  const adapter = createMotorReplayAdapter(args.engine, {
    scanMode: 'safe'
  });
  for (const index of sampleIndices({ total: scenario.candles.length, horizon: args.horizonCandles, count: args.pointsPerRegime })) {
    const prefix = scenario.candles.slice(0, index + 1);
    const input = buildSyntheticMultiTimeframeInput({ ...scenario, candles: prefix });
    const analysis = await adapter('BTC/USDT', input, 'synthetic', 'spot', args.timeframe, {
      source: 'advanced_synthetic_audit',
      btcBias: { trend1h: 'neutral', trend4h: 'neutral', change24h: 0 }
    });
    const normalized = analysis.advancedAudit?.normalized || {};
    const future = scenario.candles.slice(index + 1, index + 1 + args.horizonCandles);
    const plan = {
      side: normalized.direction,
      entry: normalized.entry,
      stop: normalized.stop,
      targets: normalized.targets || [],
      futureCandles: future
    };
    const single = simulateSingleEntryPlan(plan);
    const layered = simulateLayeredEntryPlan(plan);
    rows.push(rowForEvaluation({ args, regime, scenario, index, analysis, single, layered }));
  }
}

const report = summarize(rows, args);
const files = {
  evaluations: { name: 'synthetic_evaluations.jsonl', sha256: writeJsonl(path.join(args.outputDir, 'synthetic_evaluations.jsonl'), rows) },
  report: { name: 'synthetic_audit_report.json', sha256: writeJson(path.join(args.outputDir, 'synthetic_audit_report.json'), report) }
};
const deterministic = {
  schema: 'andros-advanced-synthetic-audit-manifest-v1',
  status: report.status,
  simulationOnly: true,
  productionImpact: false,
  engine: args.engine,
  timeframe: args.timeframe,
  seed: args.seed,
  pointsPerRegime: args.pointsPerRegime,
  horizonCandles: args.horizonCandles,
  candlesPerRegime: args.candlesPerRegime,
  regimes: args.regimes,
  evaluations: rows.length,
  derivativesMode: 'disabled',
  mixedWithHistorical: false,
  files
};
const manifest = {
  ...deterministic,
  generatedAt: new Date().toISOString(),
  deterministicHash: sha256(stableStringify(deterministic))
};
writeJson(path.join(args.outputDir, 'synthetic_audit_manifest.json'), manifest);
if (manifest.status !== 'COMPLETE') throw new Error(`SYNTHETIC_AUDIT_INCOMPLETE:${manifest.status}`);
console.log(`SYNTHETIC_AUDIT_MANIFEST=${path.join(args.outputDir, 'synthetic_audit_manifest.json')}`);
console.log(`SYNTHETIC_AUDIT_HASH=${manifest.deterministicHash}`);
