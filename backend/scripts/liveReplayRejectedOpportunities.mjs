import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runLiveReplayBinance30d } from '../src/backtest/liveReplayEngine.js';
import { exportFullReplayDataset } from '../src/backtest/fullDecisionExporter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

const symbols = [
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
    decisionSampleStep: 1,
    modes: ['conservative', 'hunter'],
    marketType: 'spot',
    targetAuditHorizonCandles: 576,
    captureHorizonCandles: 576,
    captureMinMovePct: 0.8,
    endTime: null,
    refresh: false,
    keepEngineJson: false,
    outputDir: path.join(ROOT, 'audit_results', 'rejected_opportunity_replay_v1')
  };

  for (const arg of argv) {
    if (arg === '--refresh') args.refresh = true;
    else if (arg === '--keep-engine-json') args.keepEngineJson = true;
    else if (arg.startsWith('--days=')) args.days = Number(arg.split('=')[1]);
    else if (arg.startsWith('--warmup-days=')) args.warmupDays = Number(arg.split('=')[1]);
    else if (arg.startsWith('--decision-timeframe=')) args.decisionTimeframe = arg.split('=')[1];
    else if (arg.startsWith('--decision-sample-step=')) args.decisionSampleStep = Number(arg.split('=')[1]);
    else if (arg.startsWith('--modes=')) args.modes = arg.split('=')[1].split(',').map(item => item.trim()).filter(Boolean);
    else if (arg.startsWith('--market=')) args.marketType = arg.split('=')[1];
    else if (arg.startsWith('--end-time=')) args.endTime = Number(arg.split('=')[1]);
    else if (arg.startsWith('--target-audit-horizon-candles=')) args.targetAuditHorizonCandles = Number(arg.split('=')[1]);
    else if (arg.startsWith('--capture-horizon-candles=')) args.captureHorizonCandles = Number(arg.split('=')[1]);
    else if (arg.startsWith('--capture-min-move-pct=')) args.captureMinMovePct = Number(arg.split('=')[1]);
    else if (arg.startsWith('--output-dir=')) args.outputDir = path.resolve(arg.slice('--output-dir='.length));
  }

  if (!['5m', '15m', '1h'].includes(args.decisionTimeframe)) {
    throw new Error(`DECISION_TIMEFRAME_INVALID:${args.decisionTimeframe}`);
  }
  if (!args.modes.length) throw new Error('AT_LEAST_ONE_MODE_REQUIRED');
  if (!(args.days > 0) || !(args.warmupDays >= 0)) throw new Error('REPLAY_WINDOW_INVALID');
  return args;
}

const args = parseArgs(process.argv.slice(2));
fs.mkdirSync(args.outputDir, { recursive: true });

console.log('[REJECTED REPLAY] Export completo iniciado.');
console.log(`[REJECTED REPLAY] days=${args.days} warmup=${args.warmupDays} tf=${args.decisionTimeframe} modes=${args.modes.join(',')} market=${args.marketType}`);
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
    decisionSampleStep: args.decisionSampleStep,
    symbols,
    refresh: args.refresh,
    modes: [mode],
    endTime: args.endTime,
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
  modes: runManifests.map(item => ({
    mode: item.mode,
    manifestPath: item.manifestPath,
    markdownReportPath: item.markdownReportPath,
    engineJsonPath: item.engineJsonPath,
    completenessPass: item.manifest.completenessPass,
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
