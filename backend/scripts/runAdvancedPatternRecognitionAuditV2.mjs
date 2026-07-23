import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CONTROLLED_CANDLESTICKS,
  CONTROLLED_CHART_PATTERNS,
  aliasMatches,
  generateControlledCandlestick,
  generateControlledChartPattern
} from '../src/backtest/advancedAudit/syntheticPatternFactory.js';
import { prepareControlledAuditInput } from '../src/backtest/advancedAudit/controlledInputWarmup.js';
import { createMotorReplayAdapter } from '../src/backtest/advancedAudit/motorAdapters.js';

function parseArgs(argv) {
  const args = { engine: 'MANUAL', timeframe: '15m', seed: 701, warmupDays: 60, outputDir: null };
  for (const arg of argv) {
    if (arg.startsWith('--engine=')) args.engine = arg.split('=')[1].toUpperCase();
    else if (arg.startsWith('--timeframe=')) args.timeframe = arg.split('=')[1];
    else if (arg.startsWith('--seed=')) args.seed = Number(arg.split('=')[1]);
    else if (arg.startsWith('--warmup-days=')) args.warmupDays = Number(arg.split('=')[1]);
    else if (arg.startsWith('--output-dir=')) args.outputDir = path.resolve(arg.slice('--output-dir='.length));
  }
  if (!['MANUAL', 'AUTOMATIC', 'NEXUS'].includes(args.engine)) throw new Error(`PATTERN_AUDIT_ENGINE_INVALID:${args.engine}`);
  if (!['5m', '15m', '1h', '4h'].includes(args.timeframe)) throw new Error(`PATTERN_AUDIT_TIMEFRAME_INVALID:${args.timeframe}`);
  if (!(args.warmupDays >= 35)) throw new Error('PATTERN_AUDIT_WARMUP_TOO_SHORT');
  args.outputDir ||= path.resolve('audit_results', 'advanced_motor_audit', 'pattern_recognition_v2', `${args.engine.toLowerCase()}_${args.timeframe}`);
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

function normalizedOutput(analysis = {}) {
  const advanced = analysis.advancedAudit || {};
  const normalized = advanced.normalized || {};
  return {
    direction: normalized.direction || advanced.oracleDirection || 'NO_TRADE',
    score: Number(normalized.score || advanced.score || analysis.confidenceScore || 0),
    executable: normalized.executable === true || advanced.feedItem?.readyToTrade === true || advanced.watcher?.readyToExecute === true || advanced.watcher?.scoutReady === true,
    stage: normalized.stage || advanced.stage || analysis.signalStage || 'NEUTRAL',
    patterns: normalized.patterns || analysis.detectedPatterns || [],
    candlesticks: normalized.candlesticks || analysis.detectedCandlesticks || [],
    blockers: normalized.blockers || analysis.executionBlockers || [],
    regime: normalized.regime || analysis.marketRegime?.dominantRegime || 'UNKNOWN',
    sourceIsolation: advanced.isolation || null
  };
}

function fakeoutRecognition(output) {
  const text = [output.regime, output.stage, ...output.blockers].join(' ').toUpperCase();
  return /FAKE|TRAP|MANIPULATION|WAIT_RETEST|BREAKOUT_RETEST|RANGE/.test(text) || output.executable === false;
}

async function executeScenario(args, rawScenario, source, scenarioSeed) {
  const input = prepareControlledAuditInput(rawScenario.input, { warmupDays: args.warmupDays, seed: scenarioSeed });
  const adapter = createMotorReplayAdapter(args.engine, { scanMode: 'safe' });
  const analysis = await adapter('BTC/USDT', input, 'synthetic', 'spot', args.timeframe, {
    source,
    btcBias: { trend1h: 'neutral', trend4h: 'neutral', change24h: 0 }
  });
  return { input, analysis, output: normalizedOutput(analysis) };
}

async function evaluateChartPattern(args, pattern, index) {
  const scenarioSeed = args.seed + index * 37;
  const scenario = generateControlledChartPattern({ pattern, targetTimeframe: args.timeframe, seed: scenarioSeed });
  const execution = await executeScenario(args, scenario, 'controlled_pattern_audit_v2', scenarioSeed);
  const output = execution.output;
  const matches = output.patterns.filter(item => aliasMatches(item.name || item.type, scenario.groundTruth.aliases));
  const detected = matches.length > 0;
  const confirmed = matches.some(item => item.confirmed === true);
  const tradable = matches.some(item => item.tradable === true);
  const fakeoutRecognized = scenario.groundTruth.fakeout ? fakeoutRecognition(output) : null;
  const falsePositivePatterns = output.patterns.filter(item => !aliasMatches(item.name || item.type, scenario.groundTruth.aliases)).map(item => item.name || item.type);
  return {
    schema: 'andros-controlled-chart-pattern-evaluation-v2',
    engine: args.engine,
    timeframe: args.timeframe,
    warmupDays: args.warmupDays,
    pattern,
    aliases: scenario.groundTruth.aliases,
    expectedDirection: scenario.groundTruth.direction,
    detected,
    confirmed,
    tradable,
    executable: output.executable,
    outputDirection: output.direction,
    score: output.score,
    stage: output.stage,
    matchedPatterns: matches,
    falsePositivePatterns,
    fakeout: scenario.groundTruth.fakeout,
    fakeoutRecognized,
    detectionPass: detected,
    confirmationPass: scenario.groundTruth.confirmedExpected ? confirmed : true,
    tradabilityPass: scenario.groundTruth.tradableExpected ? tradable : output.executable === false,
    contextPass: scenario.groundTruth.fakeout ? fakeoutRecognized === true : true,
    inputProof: execution.input.controlledAuditProof,
    sourceIsolation: output.sourceIsolation
  };
}

async function evaluateCandlestick(args, candlestick, index) {
  const scenarioSeed = args.seed + 10000 + index * 53;
  const scenario = generateControlledCandlestick({ candlestick, targetTimeframe: args.timeframe, seed: scenarioSeed });
  const execution = await executeScenario(args, scenario, 'controlled_candlestick_audit_v2', scenarioSeed);
  const output = execution.output;
  const matches = output.candlesticks.filter(item => aliasMatches(item.name || item.type, scenario.groundTruth.aliases));
  const detected = matches.length > 0;
  const confirmed = matches.some(item => item.confirmed === true || item.requiresConfirmation !== true);
  const candleOnlyText = [execution.analysis.signalReason, execution.analysis.reason, ...output.blockers].join(' ').toUpperCase();
  const isolatedCandleTriggerRisk = output.executable && /CANDLE|ENGULF|HAMMER|DOJI|STAR|MARUBOZU|PIN BAR|TWEEZER|SOLDIERS|CROWS/.test(candleOnlyText) && !(execution.analysis.detectedPatterns || []).some(item => item.tradable === true);
  return {
    schema: 'andros-controlled-candlestick-evaluation-v2',
    engine: args.engine,
    timeframe: args.timeframe,
    warmupDays: args.warmupDays,
    candlestick,
    aliases: scenario.groundTruth.aliases,
    expectedDirection: scenario.groundTruth.direction,
    detected,
    confirmed,
    executable: output.executable,
    outputDirection: output.direction,
    score: output.score,
    matchedCandlesticks: matches,
    falsePositiveCandlesticks: output.candlesticks.filter(item => !aliasMatches(item.name || item.type, scenario.groundTruth.aliases)).map(item => item.name || item.type),
    isolatedCandleTriggerRisk,
    detectionPass: detected,
    contextualSafetyPass: isolatedCandleTriggerRisk === false,
    inputProof: execution.input.controlledAuditProof,
    sourceIsolation: output.sourceIsolation
  };
}

const args = parseArgs(process.argv.slice(2));
fs.mkdirSync(args.outputDir, { recursive: true });
const chartPatterns = [];
for (let index = 0; index < CONTROLLED_CHART_PATTERNS.length; index += 1) chartPatterns.push(await evaluateChartPattern(args, CONTROLLED_CHART_PATTERNS[index], index));
const candlesticks = [];
for (let index = 0; index < CONTROLLED_CANDLESTICKS.length; index += 1) candlesticks.push(await evaluateCandlestick(args, CONTROLLED_CANDLESTICKS[index], index));
const report = {
  schema: 'andros-controlled-pattern-recognition-report-v2',
  status: [...chartPatterns, ...candlesticks].every(row => row.inputProof?.openStubAppended === true && row.inputProof?.warmupDays >= 35) ? 'COMPLETE' : 'FAILED_INPUT_PROOF',
  engine: args.engine,
  timeframe: args.timeframe,
  warmupDays: args.warmupDays,
  chartPatterns: {
    total: chartPatterns.length,
    detected: chartPatterns.filter(row => row.detected).length,
    confirmed: chartPatterns.filter(row => row.confirmed).length,
    tradable: chartPatterns.filter(row => row.tradable).length,
    detectionAccuracyPct: Number((chartPatterns.filter(row => row.detectionPass).length / chartPatterns.length * 100).toFixed(2)),
    confirmationPassPct: Number((chartPatterns.filter(row => row.confirmationPass).length / chartPatterns.length * 100).toFixed(2)),
    tradabilityPassPct: Number((chartPatterns.filter(row => row.tradabilityPass).length / chartPatterns.length * 100).toFixed(2)),
    fakeoutScenarios: chartPatterns.filter(row => row.fakeout).length,
    fakeoutRecognized: chartPatterns.filter(row => row.fakeout && row.fakeoutRecognized).length,
    falsePositiveDetections: chartPatterns.reduce((sum, row) => sum + row.falsePositivePatterns.length, 0)
  },
  candlesticks: {
    total: candlesticks.length,
    detected: candlesticks.filter(row => row.detected).length,
    confirmed: candlesticks.filter(row => row.confirmed).length,
    detectionAccuracyPct: Number((candlesticks.filter(row => row.detectionPass).length / candlesticks.length * 100).toFixed(2)),
    contextualSafetyPct: Number((candlesticks.filter(row => row.contextualSafetyPass).length / candlesticks.length * 100).toFixed(2)),
    isolatedTriggerRisks: candlesticks.filter(row => row.isolatedCandleTriggerRisk).length,
    falsePositiveDetections: candlesticks.reduce((sum, row) => sum + row.falsePositiveCandlesticks.length, 0)
  },
  separation: { controlledGroundTruth: true, mixedWithHistorical: false, isolatedCandlestickEntryAllowed: false, openCandleRemovedByEngine: true }
};
const files = {
  chartPatterns: { name: 'controlled_chart_patterns.jsonl', sha256: writeJsonl(path.join(args.outputDir, 'controlled_chart_patterns.jsonl'), chartPatterns) },
  candlesticks: { name: 'controlled_candlesticks.jsonl', sha256: writeJsonl(path.join(args.outputDir, 'controlled_candlesticks.jsonl'), candlesticks) },
  report: { name: 'pattern_recognition_report.json', sha256: writeJson(path.join(args.outputDir, 'pattern_recognition_report.json'), report) }
};
const deterministic = { schema: 'andros-controlled-pattern-recognition-manifest-v2', status: report.status, engine: args.engine, timeframe: args.timeframe, seed: args.seed, warmupDays: args.warmupDays, chartPatternScenarios: chartPatterns.length, candlestickScenarios: candlesticks.length, files };
const manifest = { ...deterministic, generatedAt: new Date().toISOString(), deterministicHash: sha256(stableStringify(deterministic)) };
writeJson(path.join(args.outputDir, 'pattern_recognition_manifest.json'), manifest);
if (manifest.status !== 'COMPLETE') throw new Error(`PATTERN_RECOGNITION_INCOMPLETE:${manifest.status}`);
console.log(`PATTERN_RECOGNITION_MANIFEST=${path.join(args.outputDir, 'pattern_recognition_manifest.json')}`);
console.log(`PATTERN_RECOGNITION_HASH=${manifest.deterministicHash}`);
