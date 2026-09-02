import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readReplayRunConfig, replayOptionsFromConfig } from '../src/backtest/replayRunConfig.js';
import { createHistoricalMarketContextProvider } from '../src/backtest/historicalMarketContext.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const args = { config: null, refresh: false, help: false };
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') args.help = true;
    if (arg === '--refresh') args.refresh = true;
    else if (arg.startsWith('--config=')) args.config = arg.slice('--config='.length);
  }
  if (args.help) return args;
  if (!args.config) throw new Error('Uso: node backend/scripts/runReplayConfig.mjs --config=backend/backtest/configs/<perfil>.json [--refresh]');
  return args;
}

function gitValue(args) {
  try {
    return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log('Uso: node backend/scripts/runReplayConfig.mjs --config=backend/backtest/configs/<perfil>.json [--refresh]');
  console.log('O perfil precisa ser congelado, possuir fim fixo e decisionSampleStep=1.');
  process.exit(0);
}
const config = readReplayRunConfig(path.resolve(ROOT, args.config));
const runId = `${new Date().toISOString().replace(/[:.]/g, '-')}_${gitValue(['rev-parse', '--short', 'HEAD']) || 'no-git'}`;
const outputDir = path.join(ROOT, 'audit_results', 'replay_runs', config.id, runId);
const sourceCacheDir = path.join(ROOT, 'audit_results', 'live_replay_binance_30d', 'cache');
fs.mkdirSync(outputDir, { recursive: true });

const manifestPath = path.join(outputDir, 'run_manifest.json');
const manifest = {
  status: 'RUNNING',
  generatedAt: new Date().toISOString(),
  configPath: path.relative(ROOT, config.sourcePath),
  configHash: config.configHash,
  config: JSON.parse(fs.readFileSync(config.sourcePath, 'utf8')),
  gitCommit: gitValue(['rev-parse', 'HEAD']),
  gitBranch: gitValue(['branch', '--show-current']),
  nodeVersion: process.version,
  operatingSystem: `${os.platform()} ${os.release()}`,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  cacheDirectory: path.relative(ROOT, sourceCacheDir),
  refresh: args.refresh
};

function loadHistoricalProviders() {
  if (config.integrity.derivativesMode !== 'historical-real') return {};
  const datasetPath = path.resolve(ROOT, config.historicalData.datasetPath);
  if (!fs.existsSync(datasetPath)) {
    throw new Error(`Dataset historico nao encontrado: ${datasetPath}`);
  }
  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
  if (!dataset.metadata?.source || !dataset.metadata?.retrievedAt) {
    throw new Error('Dataset historico precisa declarar metadata.source e metadata.retrievedAt');
  }
  const providers = {};
  for (const [symbol, symbolDataset] of Object.entries(dataset.symbols || {})) {
    providers[symbol] = createHistoricalMarketContextProvider(symbolDataset, {
      source: dataset.metadata.source,
      flowWindowMs: config.historicalData.flowWindowMs,
      bookMaxAgeMs: config.historicalData.bookMaxAgeMs
    });
  }
  manifest.historicalDataset = {
    path: path.relative(ROOT, datasetPath),
    sha256: sha256File(datasetPath),
    source: dataset.metadata.source,
    retrievedAt: dataset.metadata.retrievedAt,
    symbols: Object.keys(providers)
  };
  return providers;
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

console.log(`[REPLAY CONFIG] ${config.id} | hash=${config.configHash.slice(0, 12)} | fim=${config.window.endTime}`);

try {
  const marketContextProviders = loadHistoricalProviders();
  const { runLiveReplayBinance30d } = await import('../src/backtest/liveReplayEngine.js');
  const replayOptions = replayOptionsFromConfig(config, {
    root: ROOT,
    outputDir,
    cacheDir: sourceCacheDir,
    refresh: args.refresh
  });
  replayOptions.marketContextProviders = marketContextProviders;
  const run = await runLiveReplayBinance30d(replayOptions);
  manifest.status = run.result.lookaheadFailures === 0 ? 'COMPLETE' : 'FAILED_LOOKAHEAD';
  manifest.completedAt = new Date().toISOString();
  manifest.artifacts = {
    resultJson: path.relative(ROOT, run.jsonPath),
    reportMarkdown: path.relative(ROOT, run.mdPath),
    resultJsonSha256: sha256File(run.jsonPath),
    reportMarkdownSha256: sha256File(run.mdPath),
    auditMarkdown: run.auditMdPath ? path.relative(ROOT, run.auditMdPath) : null,
    opportunityAudits: (run.result.opportunityAuditFiles || []).map(file => path.relative(ROOT, file))
  };
  manifest.summary = run.result.modes.map(mode => ({
    mode: mode.key,
    trades: mode.summary.trades,
    winRate: mode.summary.winRate,
    profitFactor: mode.summary.profitFactor,
    netR: mode.summary.netR,
    maxDrawdownPct: mode.summary.maxDrawdownPct
  }));
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`[REPLAY CONFIG] ${manifest.status}: ${manifestPath}`);
  process.exit(manifest.status === 'COMPLETE' ? 0 : 2);
} catch (error) {
  manifest.status = 'FAILED';
  manifest.completedAt = new Date().toISOString();
  manifest.error = error.message;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.error(`[REPLAY CONFIG] Falhou: ${error.stack || error.message}`);
  process.exit(1);
}
