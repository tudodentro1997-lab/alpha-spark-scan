import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getSignalMetrics, normalizeJournalSymbol } from '../signalJournal.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../../..');
const RESULT_FILES = [
  path.join(BACKEND_ROOT, 'backtest_results_real.json'),
  path.join(BACKEND_ROOT, 'backtest_results.json'),
];

const MIN_BASIC_SAMPLE = 30;
const MIN_TRUSTED_SAMPLE = 100;

function readResultsFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8') || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeResultSymbol(symbol = '') {
  return normalizeJournalSymbol(symbol || '').replace(':USDT', '');
}

function findBacktestResult(symbol) {
  const normalized = normalizeResultSymbol(symbol);
  for (const file of RESULT_FILES) {
    const records = readResultsFile(file);
    const found = records.find(item => normalizeResultSymbol(item.symbol) === normalized);
    if (found) return { ...found, sourceFile: path.basename(file) };
  }
  return null;
}

function round(value, digits = 2) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return null;
  return Number(Number(value).toFixed(digits));
}

function buildWalkForward(trades = []) {
  const closed = trades
    .filter(t => Number.isFinite(Number(t.netPnl)))
    .sort((a, b) => Number(a.entryTime || 0) - Number(b.entryTime || 0));

  if (closed.length < MIN_BASIC_SAMPLE) {
    return {
      available: false,
      message: `Sem trades suficientes para walk-forward (${closed.length}/${MIN_BASIC_SAMPLE}).`,
    };
  }

  const splitIndex = Math.max(1, Math.floor(closed.length * 0.7));
  const inSample = closed.slice(0, splitIndex);
  const outOfSample = closed.slice(splitIndex);
  const metrics = (sample) => {
    const wins = sample.filter(t => Number(t.netPnl) > 0);
    const losses = sample.filter(t => Number(t.netPnl) < 0);
    const grossProfit = wins.reduce((sum, t) => sum + Number(t.netPnl), 0);
    const grossLoss = Math.abs(losses.reduce((sum, t) => sum + Number(t.netPnl), 0));
    const total = sample.reduce((sum, t) => sum + Number(t.netPnl), 0);
    return {
      trades: sample.length,
      winRate: round(sample.length ? (wins.length / sample.length) * 100 : null),
      profitFactor: round(grossLoss > 0 ? grossProfit / grossLoss : null),
      expectancy: round(sample.length ? total / sample.length : null),
    };
  };

  return {
    available: true,
    split: '70/30 chronological',
    inSample: metrics(inSample),
    outOfSample: metrics(outOfSample),
    passed: metrics(outOfSample).profitFactor !== null && metrics(outOfSample).profitFactor >= 1.1,
  };
}

export async function getBacktestStats(symbol) {
  const result = findBacktestResult(symbol);
  const signalMetrics = getSignalMetrics({ symbol });

  if (!result?.summary) {
    return {
      available: false,
      trusted: false,
      source: 'signal_journal',
      period: 'Sem backtest validado',
      totalSignals: signalMetrics.summary.totalSignals,
      closedSignals: signalMetrics.summary.closedSignals,
      winRate: signalMetrics.summary.winRate,
      profitFactor: signalMetrics.summary.profitFactor,
      expectancy: signalMetrics.summary.expectancy,
      alphaEliteWinRate: null,
      scoreBuckets: signalMetrics.buckets,
      message: signalMetrics.message,
    };
  }

  const summary = result.summary;
  const totalTrades = Number(summary.totalTrades || 0);
  const trusted = totalTrades >= MIN_TRUSTED_SAMPLE;
  const elite = signalMetrics.buckets['85-95'];
  const eliteWinRate = elite?.closedSignals > 0 ? elite.winRate : null;

  return {
    available: totalTrades >= MIN_BASIC_SAMPLE,
    trusted,
    source: result.sourceFile,
    period: 'Backtest real salvo',
    totalSignals: totalTrades,
    closedSignals: totalTrades,
    winRate: round(summary.winRate),
    avgProfit: round(summary.expectancy),
    profitFactor: round(summary.profitFactor),
    expectancy: round(summary.expectancy),
    maxDrawdown: round(summary.maxDrawdown),
    netProfitPct: round(summary.netProfitPct),
    alphaEliteWinRate: round(eliteWinRate),
    topPerformer: normalizeResultSymbol(symbol),
    sampleWarning: trusted
      ? null
      : `Amostra ainda pequena para confiar em edge (${totalTrades}/${MIN_TRUSTED_SAMPLE}).`,
    scoreBuckets: signalMetrics.buckets,
    walkForward: buildWalkForward(result.trades || []),
    recentSuccess: (result.trades || []).slice(-5).map(t => ({
      date: t.exitTime ? new Date(t.exitTime).toISOString().slice(0, 10) : null,
      symbol: result.symbol,
      type: t.direction,
      outcome: t.reason || 'UNKNOWN',
      profit: round(t.netPnl),
    })),
  };
}
