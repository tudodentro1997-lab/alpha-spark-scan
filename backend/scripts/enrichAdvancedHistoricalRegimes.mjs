import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { compareEngineRegimeToTruth, labelHistoricalRegime } from '../src/backtest/advancedAudit/historicalRegimeLabeler.js';

function parseArgs(argv) {
  const args = { runDir: null, pastCandles: 96, futureCandles: 96 };
  for (const arg of argv) {
    if (arg.startsWith('--run-dir=')) args.runDir = path.resolve(arg.slice('--run-dir='.length));
    else if (arg.startsWith('--past-candles=')) args.pastCandles = Number(arg.split('=')[1]);
    else if (arg.startsWith('--future-candles=')) args.futureCandles = Number(arg.split('=')[1]);
  }
  if (!args.runDir) throw new Error('HISTORICAL_REGIME_RUN_DIR_REQUIRED');
  if (!(args.pastCandles >= 24) || !(args.futureCandles >= 12)) throw new Error('HISTORICAL_REGIME_WINDOW_INVALID');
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

function loadMarkets(cacheDir) {
  if (!fs.existsSync(cacheDir)) throw new Error(`HISTORICAL_REGIME_CACHE_MISSING:${cacheDir}`);
  const markets = new Map();
  for (const name of fs.readdirSync(cacheDir).filter(value => /_5m_\d+_\d+\.json$/i.test(value))) {
    const match = name.match(/^(?:spot|futures)_([^_]+)_5m_/i);
    const symbol = normalizeSymbol(match?.[1]);
    if (!symbol) continue;
    const candles = JSON.parse(fs.readFileSync(path.join(cacheDir, name), 'utf8'))
      .sort((a, b) => Number(a.openTime) - Number(b.openTime));
    markets.set(symbol, candles);
  }
  if (!markets.size) throw new Error('HISTORICAL_REGIME_NO_MARKETS');
  return markets;
}

function findMarket(markets, symbol) {
  const normalized = normalizeSymbol(symbol);
  if (markets.has(normalized)) return markets.get(normalized);
  const base = normalized.replace(/^1000/, '').replace(/USDT$/, '');
  for (const [key, candles] of markets.entries()) {
    const keyBase = key.replace(/^1000/, '').replace(/USDT$/, '');
    if (keyBase === base) return candles;
  }
  return null;
}

function closeTime(candle) {
  return Number(candle.closeTime ?? Number(candle.openTime) + 5 * 60 * 1000 - 1);
}

function splitAround(candles, timestampMs, pastCount, futureCount) {
  let low = 0;
  let high = candles.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (closeTime(candles[mid]) <= timestampMs) low = mid + 1;
    else high = mid;
  }
  const futureStart = low;
  return {
    past: candles.slice(Math.max(0, futureStart - pastCount), futureStart),
    future: candles.slice(futureStart, futureStart + futureCount)
  };
}

const args = parseArgs(process.argv.slice(2));
const decisionsPath = path.join(args.runDir, 'advanced_decisions.jsonl');
const cacheDir = path.join(args.runDir, 'replay', 'cache');
if (!fs.existsSync(decisionsPath)) throw new Error(`HISTORICAL_REGIME_DECISIONS_MISSING:${decisionsPath}`);
const decisions = readJsonl(decisionsPath);
const markets = loadMarkets(cacheDir);
const rows = decisions.map(decision => {
  const market = findMarket(markets, decision.symbol);
  if (!market) return { ...decision, truth: { available: false, primary: 'MARKET_CACHE_MISSING', labels: [] }, regimeComparison: { available: false, correct: false } };
  const windows = splitAround(market, Number(decision.timestampMs), args.pastCandles, args.futureCandles);
  const truth = labelHistoricalRegime({ pastCandles: windows.past, futureCandles: windows.future });
  const comparison = compareEngineRegimeToTruth(decision.regime, truth);
  return {
    eventId: decision.eventId,
    engine: decision.engine,
    mode: decision.mode,
    symbol: decision.symbol,
    timestamp: decision.timestamp,
    timestampMs: decision.timestampMs,
    timeframe: decision.decisionTimeframe,
    engineRegime: decision.regime,
    setup: decision.setup,
    externalExecutable: decision.externalExecutable,
    pnlR: decision.pnlR,
    truth,
    regimeComparison: comparison,
    noLookaheadProof: {
      pastLastCloseTime: windows.past.at(-1) ? closeTime(windows.past.at(-1)) : null,
      futureFirstCloseTime: windows.future[0] ? closeTime(windows.future[0]) : null,
      pastAvailableAtDecision: windows.past.every(candle => closeTime(candle) <= Number(decision.timestampMs)),
      truthUsesFutureOnlyForEvaluation: windows.future.every(candle => closeTime(candle) > Number(decision.timestampMs))
    }
  };
});
const available = rows.filter(row => row.truth.available && row.regimeComparison.available);
const report = {
  schema: 'andros-historical-regime-evaluation-v1',
  status: rows.every(row => row.noLookaheadProof?.pastAvailableAtDecision !== false && row.noLookaheadProof?.truthUsesFutureOnlyForEvaluation !== false) ? 'COMPLETE' : 'FAILED_LOOKAHEAD',
  decisions: rows.length,
  labelsAvailable: available.length,
  classificationAccuracyPct: available.length ? Number((available.filter(row => row.regimeComparison.correct).length / available.length * 100).toFixed(2)) : 0,
  byTruthRegime: [...new Set(available.map(row => row.truth.primary))].map(regime => {
    const selected = available.filter(row => row.truth.primary === regime);
    return {
      regime,
      observations: selected.length,
      correct: selected.filter(row => row.regimeComparison.correct).length,
      accuracyPct: selected.length ? Number((selected.filter(row => row.regimeComparison.correct).length / selected.length * 100).toFixed(2)) : 0,
      executed: selected.filter(row => row.externalExecutable).length,
      totalExecutedR: Number(selected.filter(row => row.externalExecutable).reduce((sum, row) => sum + Number(row.pnlR || 0), 0).toFixed(6))
    };
  })
};
const files = {
  rows: writeJsonl(path.join(args.runDir, 'historical_regime_labels.jsonl'), rows),
  report: writeJson(path.join(args.runDir, 'historical_regime_report.json'), report)
};
const deterministic = {
  schema: 'andros-historical-regime-manifest-v1',
  status: report.status,
  pastCandles: args.pastCandles,
  futureCandles: args.futureCandles,
  decisions: rows.length,
  labelsAvailable: available.length,
  files
};
const manifest = {
  ...deterministic,
  generatedAt: new Date().toISOString(),
  deterministicHash: sha256(stableStringify(deterministic))
};
writeJson(path.join(args.runDir, 'historical_regime_manifest.json'), manifest);
if (report.status !== 'COMPLETE') throw new Error(`HISTORICAL_REGIME_ENRICHMENT_FAILED:${report.status}`);
console.log(`HISTORICAL_REGIME_MANIFEST=${path.join(args.runDir, 'historical_regime_manifest.json')}`);
console.log(`HISTORICAL_REGIME_HASH=${manifest.deterministicHash}`);
