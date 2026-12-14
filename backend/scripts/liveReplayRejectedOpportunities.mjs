import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const availableSymbols = [
  { display: 'BTC/USDT', alternatives: ['BTCUSDT'] },
  { display: 'ETH/USDT', alternatives: ['ETHUSDT'] },
  { display: 'SOL/USDT', alternatives: ['SOLUSDT'] },
  { display: 'PEPE/USDT', alternatives: ['1000PEPEUSDT', 'PEPEUSDT'] },
  { display: 'AVAX/USDT', alternatives: ['AVAXUSDT'] },
  { display: 'SHIB/USDT', alternatives: ['1000SHIBUSDT', 'SHIBUSDT'] },
  { display: 'BNB/USDT', alternatives: ['BNBUSDT'] },
  { display: 'XRP/USDT', alternatives: ['XRPUSDT'] },
  { display: 'LINK/USDT', alternatives: ['LINKUSDT'] },
  { display: 'DOGE/USDT', alternatives: ['DOGEUSDT'] }
];

function parseArgs(argv) {
  const args = {
    days: 180,
    warmupDays: 60,
    decisionTimeframe: '15m',
    analysisTargetTimeframe: null,
    executionTimeframe: '5m',
    decisionSampleStep: 1,
    modes: ['conservative', 'hunter'],
    marketType: 'spot',
    targetAuditHorizonCandles: 576,
    captureHorizonCandles: 576,
    captureMinMovePct: 0.8,
    endTime: null,
    derivativesMode: 'disabled',
    ablationStudy: false,
    seed: 0,
    symbolNames: null,
    refresh: false,
    keepEngineJson: false,
    outputDir: path.join(ROOT, 'audit_results', 'rejected_opportunity_replay_v1')
  };

  for (const arg of argv) {
    if (arg === '--refresh') args.refresh = true;
    else if (arg === '--ablation') args.ablationStudy = true;
    else if (arg === '--keep-engine-json') args.keepEngineJson = true;
    else if (arg.startsWith('--days=')) args.days = Number(arg.split('=')[1]);
    else if (arg.startsWith('--warmup-days=')) args.warmupDays = Number(arg.split('=')[1]);
    else if (arg.startsWith('--decision-timeframe=')) args.decisionTimeframe = arg.split('=')[1];
    else if (arg.startsWith('--analysis-target-timeframe=')) args.analysisTargetTimeframe = arg.split('=')[1];
    else if (arg.startsWith('--execution-timeframe=')) args.executionTimeframe = arg.split('=')[1];
    else if (arg.startsWith('--decision-sample-step=')) args.decisionSampleStep = Number(arg.split('=')[1]);
    else if (arg.startsWith('--modes=')) args.modes = arg.split('=')[1].split(',').map(item => item.trim()).filter(Boolean);
    else if (arg.startsWith('--market=')) args.marketType = arg.split('=')[1];
    else if (arg.startsWith('--end-time=')) args.endTime = Number(arg.split('=')[1]);
    else if (arg.startsWith('--derivatives-mode=')) args.derivativesMode = arg.split('=')[1];
    else if (arg.startsWith('--seed=')) args.seed = Number(arg.split('=')[1]);
    else if (arg.startsWith('--symbols=')) args.symbolNames = arg.split('=')[1].split(',').map(item => item.trim().toUpperCase()).filter(Boolean);
    else if (arg.startsWith('--target-audit-horizon-candles=')) args.targetAuditHorizonCandles = Number(arg.split('=')[1]);
    else if (arg.startsWith('--capture-horizon-candles=')) args.captureHorizonCandles = Number(arg.split('=')[1]);
    else if (arg.startsWith('--capture-min-move-pct=')) args.captureMinMovePct = Number(arg.split('=')[1]);
    else if (arg.startsWith('--output-dir=')) args.outputDir = path.resolve(arg.slice('--output-dir='.length));
  }

  if (!['5m', '15m', '1h'].includes(args.decisionTimeframe)) {
    throw new Error(`DECISION_TIMEFRAME_INVALID:${args.decisionTimeframe}`);
  }
  args.analysisTargetTimeframe ||= args.decisionTimeframe;
  if (args.analysisTargetTimeframe !== args.decisionTimeframe) {
    throw new Error(`DECLARED_ANALYSIS_TIMEFRAME_MISMATCH:${args.decisionTimeframe}/${args.analysisTargetTimeframe}`);
  }
  if (args.executionTimeframe !== '5m') throw new Error(`EXECUTION_TIMEFRAME_MUST_BE_5M:${args.executionTimeframe}`);
  if (!['disabled', 'synthetic-ablation', 'historical-real'].includes(args.derivativesMode)) {
    throw new Error(`DERIVATIVES_MODE_INVALID:${args.derivativesMode}`);
  }
  if (args.derivativesMode === 'synthetic-ablation' && !args.ablationStudy) {
    throw new Error('SYNTHETIC_DERIVATIVES_REQUIRE_EXPLICIT_ABLATION');
  }
  if (!args.modes.length) throw new Error('AT_LEAST_ONE_MODE_REQUIRED');
  if (!(args.days > 0) || !(args.warmupDays >= 0)) throw new Error('REPLAY_WINDOW_INVALID');
  return args;
}

const args = parseArgs(process.argv.slice(2));
process.env.CVD_DISABLE_AUTOSTART = 'true';
const { runLiveReplayBinance30d } = await import('../src/backtest/liveReplayEngine.js');
const { exportFullReplayDataset } = await import('../src/backtest/fullDecisionExporter.js');
const symbols = args.symbolNames
  ? availableSymbols.filter(item => {
      const compactDisplay = item.display.replace(/[^A-Z0-9]/g, '');
      return args.symbolNames.includes(compactDisplay)
        || item.alternatives.some(alternative => args.symbolNames.includes(alternative));
    })
  : availableSymbols;
if (!symbols.length) throw new Error('NO_VALID_SYMBOLS_SELECTED');
fs.mkdirSync(args.outputDir, { recursive: true });

function gitValue(...gitArgs) {
  try {
    return execFileSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

const reproducibility = {
  gitCommit: gitValue('rev-parse', 'HEAD'),
  branch: gitValue('branch', '--show-current'),
  nodeVersion: process.version,
  operatingSystem: `${os.platform()} ${os.release()} ${os.arch()}`,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UNKNOWN'
};

console.log('[REJECTED REPLAY] Export completo iniciado.');
console.log(`[REJECTED REPLAY] days=${args.days} warmup=${args.warmupDays} decision=${args.decisionTimeframe} analysis=${args.analysisTargetTimeframe} execution=${args.executionTimeframe} modes=${args.modes.join(',')} market=${args.marketType}`);
console.log('[REJECTED REPLAY] O motor real nao sera alterado. O script executa somente o laboratorio de replay.');

const runManifests = [];
for (const mode of args.modes) {
  const modeOutputDir = path.join(args.outputDir, `${args.decisionTimeframe}_${mode}`);
  fs.mkdirSync(modeOutputDir, { recursive: true });
  console.log(`[REJECTED REPLAY] Executando modo=${mode}.`);

  const { result, jsonPath, mdPath } = await runLiveReplayBinance30d({
    root: ROOT,
    outputDir: modeOutputDir,
    days: args.days,
    warmupDays: args.warmupDays,
    decisionTimeframe: args.decisionTimeframe,
    analysisTargetTimeframe: args.analysisTargetTimeframe,
    executionTimeframe: args.executionTimeframe,
    decisionSampleStep: args.decisionSampleStep,
    symbols,
    refresh: args.refresh,
    modes: [mode],
    endTime: args.endTime,
    derivativesMode: args.derivativesMode,
    ablationStudy: args.ablationStudy,
    seed: args.seed,
    reproducibility,
    marketType: args.marketType,
    opportunityAudit: true,
    targetAuditHorizonCandles: args.targetAuditHorizonCandles,
    captureHorizonCandles: args.captureHorizonCandles,
    captureMinMovePct: args.captureMinMovePct,
    riskPct: 0.01,
    maxSimultaneous: 3,
    maxTradesPerDay: 5,
    partialModel: 'principal',
    progress: true,
    compactOutput: false
  });

  const exportDir = path.join(modeOutputDir, 'full_export');
  const { manifest, manifestPath } = exportFullReplayDataset({
    result,
    outputDir: exportDir,
    prefix: `andros_rejected_replay_${args.decisionTimeframe}`
  });

  if (!args.keepEngineJson && fs.existsSync(jsonPath)) {
    fs.unlinkSync(jsonPath);
  }

  runManifests.push({
    mode,
    manifestPath,
    markdownReportPath: mdPath,
    engineJsonPath: args.keepEngineJson ? jsonPath : null,
    manifest
  });

  // Release the largest arrays before starting the next mode.
  for (const modeResult of result.modes || []) {
    modeResult.decisions = [];
    modeResult.rejected = [];
    modeResult.opportunityAuditRows = [];
  }
}

const topManifest = {
  schema: 'andros-rejected-opportunity-replay-run-v1',
  generatedAt: new Date().toISOString(),
  simulationOnly: true,
  productionFilesChanged: false,
  arguments: args,
  reproducibility,
  symbols: symbols.map(item => item.display),
  fixedEndTimeProvided: Number.isFinite(args.endTime) && args.endTime > 0,
  modes: runManifests.map(item => ({
    mode: item.mode,
    manifestPath: item.manifestPath,
    markdownReportPath: item.markdownReportPath,
    engineJsonPath: item.engineJsonPath,
    status: item.manifest.status,
    completenessPass: item.manifest.completenessPass,
    deterministicHash: item.manifest.deterministicHash,
    lookaheadFailures: item.manifest.lookaheadFailures,
    counts: item.manifest.modes.map(modeManifest => ({
      key: modeManifest.key,
      decisionsExpected: modeManifest.decisionsExpected,
      decisionsExported: modeManifest.decisionsExported,
      rejectedExpected: modeManifest.rejectedExpected,
      rejectedExported: modeManifest.rejectedExported,
      opportunitiesExported: modeManifest.opportunitiesExported
    }))
  }))
};
const topManifestPath = path.join(args.outputDir, `andros_rejected_replay_${args.decisionTimeframe}_run_manifest.json`);
fs.writeFileSync(topManifestPath, `${JSON.stringify(topManifest, null, 2)}\n`, 'utf8');

console.log('[REJECTED REPLAY] Concluido.');
console.log(`RUN_MANIFEST=${topManifestPath}`);
for (const item of runManifests) console.log(`MODE_MANIFEST=${item.manifestPath}`);
