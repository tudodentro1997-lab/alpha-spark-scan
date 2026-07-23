import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { simulateLayeredEntryPlan, simulateSingleEntryPlan } from '../src/backtest/advancedAudit/pathLevelSimulator.js';
import { applyCostScenario, summarizePerformance } from '../src/backtest/advancedAudit/advancedAuditMetrics.js';

function parseArgs(argv) {
  const args = { runDir: null, horizonCandles: 576 };
  for (const arg of argv) {
    if (arg.startsWith('--run-dir=')) args.runDir = path.resolve(arg.slice('--run-dir='.length));
    else if (arg.startsWith('--horizon-candles=')) args.horizonCandles = Number(arg.split('=')[1]);
  }
  if (!args.runDir) throw new Error('HISTORICAL_PATH_RUN_DIR_REQUIRED');
  if (!(args.horizonCandles > 0)) throw new Error('HISTORICAL_PATH_HORIZON_INVALID');
  return args;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function stableStringify(value) {
  if (value == null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

function readJsonl(filePath) {
  return fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
}

function writeJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function writeJsonl(filePath, rows) {
  fs.writeFileSync(filePath, rows.map(row => JSON.stringify(row)).join('\n') + (rows.length ? '\n' : ''), 'utf8');
  return sha256(fs.readFileSync(filePath));
}

function normalizeSymbol(value) {
  return String(value || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

function cacheFiles(cacheDir) {
  if (!fs.existsSync(cacheDir)) throw new Error(`HISTORICAL_PATH_CACHE_MISSING:${cacheDir}`);
  return fs.readdirSync(cacheDir)
    .filter(name => /_5m_\d+_\d+\.json$/i.test(name))
    .map(name => path.join(cacheDir, name));
}

function cacheSymbolFromName(filePath) {
  const name = path.basename(filePath);
  const match = name.match(/^(?:spot|futures)_([^_]+)_5m_/i);
  return normalizeSymbol(match?.[1]);
}

function loadMarkets(cacheDir) {
  const result = new Map();
  for (const file of cacheFiles(cacheDir)) {
    const symbol = cacheSymbolFromName(file);
    if (!symbol) continue;
    const candles = JSON.parse(fs.readFileSync(file, 'utf8'));
    result.set(symbol, candles.sort((a, b) => Number(a.openTime) - Number(b.openTime)));
  }
  if (!result.size) throw new Error('HISTORICAL_PATH_NO_5M_MARKETS');
  return result;
}

function findCandles(markets, symbol) {
  const normalized = normalizeSymbol(symbol);
  if (markets.has(normalized)) return markets.get(normalized);
  const base = normalized.replace(/USDT$/, '');
  for (const [key, candles] of markets.entries()) {
    const keyBase = key.replace(/^1000/, '').replace(/USDT$/, '');
    if (keyBase === base.replace(/^1000/, '')) return candles;
  }
  return null;
}

function futureAfter(candles, timestampMs, horizon) {
  let low = 0;
  let high = candles.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const closeTime = Number(candles[mid].closeTime ?? candles[mid].openTime + 5 * 60 * 1000 - 1);
    if (closeTime <= timestampMs) low = mid + 1;
    else high = mid;
  }
  return candles.slice(low, low + horizon);
}

function validPlan(row) {
  const side = String(row.side || '').toUpperCase();
  const entry = Number(row.entry);
  const stop = Number(row.stopLoss ?? row.stop);
  const targets = (row.targets || []).map(Number).filter(value => Number.isFinite(value) && value > 0);
  return (side === 'LONG' || side === 'SHORT') && entry > 0 && stop > 0 && targets.length > 0;
}

function costed(model, row, scenario) {
  if (!model || ['INVALID', 'NOT_FILLED'].includes(model.status)) return null;
  return applyCostScenario({
    ...row,
    entry: model.averageEntry || row.entry,
    stopLoss: row.stopLoss ?? row.stop,
    pnlR: model.resultR
  }, scenario);
}

const args = parseArgs(process.argv.slice(2));
const decisionsPath = path.join(args.runDir, 'advanced_decisions.jsonl');
const cacheDir = path.join(args.runDir, 'replay', 'cache');
if (!fs.existsSync(decisionsPath)) throw new Error(`HISTORICAL_PATH_DECISIONS_MISSING:${decisionsPath}`);
const decisions = readJsonl(decisionsPath);
const markets = loadMarkets(cacheDir);
const rows = [];

for (const decision of decisions) {
  if (!validPlan(decision)) continue;
  const candles = findCandles(markets, decision.symbol);
  if (!candles) {
    rows.push({ ...decision, pathStatus: 'MARKET_CACHE_MISSING', singleEntry: null, layeredEntry: null });
    continue;
  }
  const futureCandles = futureAfter(candles, Number(decision.timestampMs), args.horizonCandles);
  const common = {
    side: decision.side,
    entry: decision.entry,
    stop: decision.stopLoss ?? decision.stop,
    targets: decision.targets,
    futureCandles
  };
  const singleEntry = simulateSingleEntryPlan(common);
  const layeredEntry = simulateLayeredEntryPlan(common);
  rows.push({
    ...decision,
    pathStatus: futureCandles.length ? 'COMPLETE' : 'NO_FUTURE_CANDLES',
    futureCandleCount: futureCandles.length,
    futureFirstCloseTime: futureCandles[0]?.closeTime ?? null,
    futureLastCloseTime: futureCandles.at(-1)?.closeTime ?? null,
    decisionDataUsedUntil: decision.dataUsedUntil,
    noLookaheadPass: futureCandles.every(candle => Number(candle.closeTime ?? 0) > Number(decision.timestampMs)),
    singleEntry,
    layeredEntry,
    costs: Object.fromEntries(['LOW', 'REALISTIC', 'AGGRESSIVE'].map(scenario => [scenario, {
      single: costed(singleEntry, decision, scenario),
      layered: costed(layeredEntry, decision, scenario)
    }]))
  });
}

const complete = rows.filter(row => row.pathStatus === 'COMPLETE' && row.noLookaheadPass === true);
const performanceFor = (model, scenario) => summarizePerformance(complete
  .map(row => row.costs?.[scenario]?.[model])
  .filter(Boolean)
  .map(row => ({ resultR: row.netR })));
const report = {
  schema: 'andros-historical-path-model-comparison-v1',
  status: rows.every(row => row.pathStatus !== 'COMPLETE' || row.noLookaheadPass === true) ? 'COMPLETE' : 'FAILED_LOOKAHEAD',
  decisionsWithValidPlan: rows.length,
  completePaths: complete.length,
  missingMarketCache: rows.filter(row => row.pathStatus === 'MARKET_CACHE_MISSING').length,
  noFutureCandles: rows.filter(row => row.pathStatus === 'NO_FUTURE_CANDLES').length,
  comparisons: Object.fromEntries(['LOW', 'REALISTIC', 'AGGRESSIVE'].map(scenario => [scenario, {
    singleEntry: performanceFor('single', scenario),
    layeredEntry: performanceFor('layered', scenario)
  }])),
  interpretation: {
    single: 'Entrada unica de 100 por cento quando o preco planejado e tocado.',
    layered: '30 por cento no toque, mais 30 por cento apos confirmacao e 40 por cento apos reteste ou continuacao.',
    sameCandlePolicy: 'STOP_FIRST_CONSERVATIVE',
    historicalAndSyntheticMixed: false
  }
};
fs.mkdirSync(args.runDir, { recursive: true });
const files = {
  rows: writeJsonl(path.join(args.runDir, 'historical_path_models.jsonl'), rows),
  report: writeJson(path.join(args.runDir, 'historical_path_model_report.json'), report)
};
const deterministic = {
  schema: 'andros-historical-path-model-manifest-v1',
  status: report.status,
  horizonCandles: args.horizonCandles,
  decisionRows: decisions.length,
  validPlanRows: rows.length,
  completePaths: complete.length,
  files
};
const manifest = {
  ...deterministic,
  generatedAt: new Date().toISOString(),
  deterministicHash: sha256(stableStringify(deterministic))
};
writeJson(path.join(args.runDir, 'historical_path_model_manifest.json'), manifest);
if (report.status !== 'COMPLETE') throw new Error(`HISTORICAL_PATH_ENRICHMENT_FAILED:${report.status}`);
console.log(`HISTORICAL_PATH_MANIFEST=${path.join(args.runDir, 'historical_path_model_manifest.json')}`);
console.log(`HISTORICAL_PATH_HASH=${manifest.deterministicHash}`);
