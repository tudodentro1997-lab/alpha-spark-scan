import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = { inputRoot: null, outputDir: null };
  for (const arg of argv) {
    if (arg.startsWith('--input-root=')) args.inputRoot = path.resolve(arg.slice('--input-root='.length));
    else if (arg.startsWith('--output-dir=')) args.outputDir = path.resolve(arg.slice('--output-dir='.length));
  }
  if (!args.inputRoot) throw new Error('EVIDENCE_SUPPLEMENT_INPUT_ROOT_REQUIRED');
  args.outputDir ||= path.join(args.inputRoot, 'final_evidence_supplement');
  return args;
}

function walk(dir, output = []) {
  if (!fs.existsSync(dir)) return output;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, output);
    else output.push(full);
  }
  return output;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function stableStringify(value) {
  if (value == null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function csvEscape(value) {
  if (value == null) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function writeCsv(file, rows) {
  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  const lines = [columns.join(','), ...rows.map(row => columns.map(column => csvEscape(row[column])).join(','))];
  fs.writeFileSync(file, `${lines.join('\n')}\n`, 'utf8');
  return sha256(fs.readFileSync(file));
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return sha256(fs.readFileSync(file));
}

function writeText(file, value) {
  fs.writeFileSync(file, value, 'utf8');
  return sha256(fs.readFileSync(file));
}

function siblingUp(file, name, maxLevels = 3) {
  let dir = path.dirname(file);
  for (let level = 0; level <= maxLevels; level += 1) {
    const candidate = path.join(dir, name);
    if (fs.existsSync(candidate)) return candidate;
    dir = path.dirname(dir);
  }
  return null;
}

function safePf(value) {
  return value == null ? null : Number(value);
}

const args = parseArgs(process.argv.slice(2));
const files = walk(args.inputRoot);
const patternFiles = files.filter(file => path.basename(file) === 'pattern_recognition_report.json');
const pathFiles = files.filter(file => path.basename(file) === 'historical_path_model_report.json');
const regimeFiles = files.filter(file => path.basename(file) === 'historical_regime_report.json');
if (!patternFiles.length || !pathFiles.length || !regimeFiles.length) {
  throw new Error(`EVIDENCE_SUPPLEMENT_MISSING:patterns=${patternFiles.length}:paths=${pathFiles.length}:regimes=${regimeFiles.length}`);
}

const patterns = patternFiles.map(file => ({ file, ...readJson(file) }));
const pathModels = pathFiles.map(file => {
  const report = readJson(file);
  const manifestFile = siblingUp(file, 'advanced_audit_manifest.json');
  const manifest = manifestFile ? readJson(manifestFile) : {};
  return {
    file,
    engine: manifest.engine || 'UNKNOWN',
    mode: manifest.mode || 'UNKNOWN',
    timeframe: manifest.decisionTimeframe || 'UNKNOWN',
    ...report
  };
});
const regimes = regimeFiles.map(file => {
  const report = readJson(file);
  const manifestFile = siblingUp(file, 'advanced_audit_manifest.json');
  const manifest = manifestFile ? readJson(manifestFile) : {};
  return {
    file,
    engine: manifest.engine || 'UNKNOWN',
    mode: manifest.mode || 'UNKNOWN',
    timeframe: manifest.decisionTimeframe || 'UNKNOWN',
    ...report
  };
});

const patternTable = patterns.map(row => ({
  engine: row.engine,
  timeframe: row.timeframe,
  chartScenarios: row.chartPatterns.total,
  chartDetectionPct: row.chartPatterns.detectionAccuracyPct,
  chartConfirmationPct: row.chartPatterns.confirmationPassPct,
  chartTradabilityPct: row.chartPatterns.tradabilityPassPct,
  fakeoutScenarios: row.chartPatterns.fakeoutScenarios,
  fakeoutRecognized: row.chartPatterns.fakeoutRecognized,
  chartFalsePositives: row.chartPatterns.falsePositiveDetections,
  candleScenarios: row.candlesticks.total,
  candleDetectionPct: row.candlesticks.detectionAccuracyPct,
  candleContextSafetyPct: row.candlesticks.contextualSafetyPct,
  isolatedCandleTriggerRisks: row.candlesticks.isolatedTriggerRisks,
  candleFalsePositives: row.candlesticks.falsePositiveDetections
}));

const pathTable = pathModels.flatMap(row => ['LOW', 'REALISTIC', 'AGGRESSIVE'].map(cost => {
  const single = row.comparisons[cost]?.singleEntry || {};
  const layered = row.comparisons[cost]?.layeredEntry || {};
  return {
    engine: row.engine,
    mode: row.mode,
    timeframe: row.timeframe,
    costScenario: cost,
    completePaths: row.completePaths,
    singleTrades: single.trades || 0,
    singleWinRate: single.winRate || 0,
    singleProfitFactor: safePf(single.profitFactor),
    singleExpectancyR: single.expectancyR || 0,
    singleTotalR: single.totalR || 0,
    layeredTrades: layered.trades || 0,
    layeredWinRate: layered.winRate || 0,
    layeredProfitFactor: safePf(layered.profitFactor),
    layeredExpectancyR: layered.expectancyR || 0,
    layeredTotalR: layered.totalR || 0,
    expectancyDeltaLayeredMinusSingle: Number(((layered.expectancyR || 0) - (single.expectancyR || 0)).toFixed(6)),
    totalRDeltaLayeredMinusSingle: Number(((layered.totalR || 0) - (single.totalR || 0)).toFixed(6)),
    preferredModel: (layered.expectancyR || 0) > (single.expectancyR || 0) ? 'LAYERED_30_30_40' : 'SINGLE_100'
  };
}));

const regimeTable = regimes.map(row => ({
  engine: row.engine,
  mode: row.mode,
  timeframe: row.timeframe,
  decisions: row.decisions,
  labelsAvailable: row.labelsAvailable,
  classificationAccuracyPct: row.classificationAccuracyPct,
  unavailable: row.decisions - row.labelsAvailable
}));
const regimeDetail = regimes.flatMap(row => (row.byTruthRegime || []).map(item => ({
  engine: row.engine,
  mode: row.mode,
  timeframe: row.timeframe,
  ...item
})));

const engineSummary = ['MANUAL', 'AUTOMATIC', 'NEXUS'].map(engine => {
  const p = patternTable.filter(row => row.engine === engine);
  const r = regimeTable.filter(row => row.engine === engine);
  const paths = pathTable.filter(row => row.engine === engine && row.costScenario === 'REALISTIC');
  const average = (rows, field) => rows.length ? rows.reduce((sum, row) => sum + Number(row[field] || 0), 0) / rows.length : 0;
  return {
    engine,
    chartDetectionPct: Number(average(p, 'chartDetectionPct').toFixed(2)),
    chartTradabilityPct: Number(average(p, 'chartTradabilityPct').toFixed(2)),
    fakeoutRecognitionPct: p.reduce((sum, row) => sum + row.fakeoutScenarios, 0)
      ? Number((p.reduce((sum, row) => sum + row.fakeoutRecognized, 0) / p.reduce((sum, row) => sum + row.fakeoutScenarios, 0) * 100).toFixed(2))
      : 0,
    candlestickDetectionPct: Number(average(p, 'candleDetectionPct').toFixed(2)),
    candlestickContextSafetyPct: Number(average(p, 'candleContextSafetyPct').toFixed(2)),
    historicalRegimeAccuracyPct: Number(average(r, 'classificationAccuracyPct').toFixed(2)),
    singleRealisticExpectancyR: Number(average(paths, 'singleExpectancyR').toFixed(6)),
    layeredRealisticExpectancyR: Number(average(paths, 'layeredExpectancyR').toFixed(6)),
    preferredEntryModel: average(paths, 'layeredExpectancyR') > average(paths, 'singleExpectancyR') ? 'LAYERED_30_30_40' : 'SINGLE_100'
  };
});

fs.mkdirSync(args.outputDir, { recursive: true });
const outputFiles = {};
outputFiles.patternRecognition = writeCsv(path.join(args.outputDir, 'pattern_and_candlestick_evidence.csv'), patternTable);
outputFiles.entryModels = writeCsv(path.join(args.outputDir, 'entry_model_comparison.csv'), pathTable);
outputFiles.regimeAccuracy = writeCsv(path.join(args.outputDir, 'historical_regime_accuracy.csv'), regimeTable);
outputFiles.regimeDetail = writeCsv(path.join(args.outputDir, 'historical_regime_detail.csv'), regimeDetail);
outputFiles.engineSummary = writeCsv(path.join(args.outputDir, 'engine_evidence_summary.csv'), engineSummary);
const report = {
  schema: 'andros-advanced-evidence-supplement-v1',
  status: [...patterns, ...pathModels, ...regimes].every(row => row.status === 'COMPLETE') ? 'COMPLETE' : 'INCOMPLETE',
  separation: { historicalPath: true, historicalRegimeTruth: true, controlledPatterns: true, mixed: false },
  sourceCounts: { patternReports: patterns.length, pathReports: pathModels.length, regimeReports: regimes.length },
  engineSummary,
  files: outputFiles
};
outputFiles.report = writeJson(path.join(args.outputDir, 'ADVANCED_EVIDENCE_SUPPLEMENT.json'), report);
const markdown = `# Evidencias Complementares da Auditoria Avancada\n\n## Resumo por motor\n\n| Motor | Padroes detectados | Padroes tradaveis | Fakeouts reconhecidos | Candles detectados | Seguranca contextual do candle | Regime historico correto | Entrada preferida |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |\n${engineSummary.map(row => `| ${row.engine} | ${row.chartDetectionPct}% | ${row.chartTradabilityPct}% | ${row.fakeoutRecognitionPct}% | ${row.candlestickDetectionPct}% | ${row.candlestickContextSafetyPct}% | ${row.historicalRegimeAccuracyPct}% | ${row.preferredEntryModel} |`).join('\n')}\n\nOs resultados historicos, sinteticos e controlados permanecem separados. Entrada em camadas so e preferida quando supera a entrada unica no cenario de custos realistas.\n`;
outputFiles.markdown = writeText(path.join(args.outputDir, 'ADVANCED_EVIDENCE_SUPPLEMENT.md'), markdown);
const deterministic = {
  schema: 'andros-advanced-evidence-supplement-manifest-v1',
  status: report.status,
  sourceFiles: [...patternFiles, ...pathFiles, ...regimeFiles].map(file => path.relative(args.inputRoot, file)).sort(),
  files: outputFiles
};
const manifest = { ...deterministic, generatedAt: new Date().toISOString(), deterministicHash: sha256(stableStringify(deterministic)) };
writeJson(path.join(args.outputDir, 'ADVANCED_EVIDENCE_SUPPLEMENT_MANIFEST.json'), manifest);
if (report.status !== 'COMPLETE') throw new Error(`ADVANCED_EVIDENCE_SUPPLEMENT_INCOMPLETE:${report.status}`);
console.log(`ADVANCED_EVIDENCE_SUPPLEMENT=${path.join(args.outputDir, 'ADVANCED_EVIDENCE_SUPPLEMENT.md')}`);
console.log(`ADVANCED_EVIDENCE_HASH=${manifest.deterministicHash}`);
