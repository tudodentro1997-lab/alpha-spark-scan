import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const JOURNAL_PATH = path.join(DATA_DIR, 'signal_journal.json');

const MIN_VALIDATED_SAMPLE = 100;

function ensureDataFile() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(JOURNAL_PATH)) fs.writeFileSync(JOURNAL_PATH, '[]', 'utf8');
}

function readJournal() {
  try {
    ensureDataFile();
    const raw = fs.readFileSync(JOURNAL_PATH, 'utf8');
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    logger.warn(`[SIGNAL JOURNAL] Falha ao ler journal: ${error.message}`);
    return [];
  }
}

function writeJournal(records) {
  ensureDataFile();
  fs.writeFileSync(JOURNAL_PATH, JSON.stringify(records.slice(-5000), null, 2), 'utf8');
}

export function normalizeJournalSymbol(symbol = '') {
  const cleaned = String(symbol)
    .toUpperCase()
    .replace(':USDT', '')
    .replace('-', '/')
    .replace('_', '/')
    .replace(/USDT$/, '/USDT')
    .replace('//', '/');
  if (!cleaned) return 'UNKNOWN';
  return cleaned.includes('/') ? cleaned : `${cleaned}/USDT`;
}

export function getScoreBucket(score = 0) {
  const s = Number(score) || 0;
  if (s >= 95) return '95-100';
  if (s >= 85) return '85-95';
  if (s >= 75) return '75-85';
  if (s >= 65) return '65-75';
  if (s >= 50) return '50-65';
  return '0-50';
}

function extractReasons(analysis) {
  return (analysis?.scoreBreakdown || [])
    .slice(0, 12)
    .map(item => item.reason || String(item))
    .filter(Boolean);
}

export function buildSignalRecord(analysis, meta = {}) {
  const timestamp = meta.timestamp || Date.now();
  const symbol = normalizeJournalSymbol(analysis?.symbol || meta.symbol || 'UNKNOWN');
  const direction = analysis?.rawSignal || analysis?.signal || 'NO_TRADE';
  const score = Number(analysis?.confidenceScore || 0);
  const id = `${timestamp}-${symbol.replace('/', '')}-${direction}-${score}`;

  return {
    id,
    timestamp,
    source: meta.source || 'unknown',
    symbol,
    marketType: analysis?.marketType || meta.marketType || null,
    exchangeSource: analysis?.exchangeSource || null,
    direction,
    signalStage: analysis?.signalStage || 'NEUTRAL',
    isExecutable: analysis?.isExecutable === true,
    score,
    scoreBucket: getScoreBucket(score),
    setupQuality: analysis?.setupQuality || null,
    decisionStatus: meta.decisionStatus || (analysis?.isExecutable === true ? 'EXECUTABLE' : 'PUBLISHED'),
    rejectionReason: meta.rejectionReason || null,
    executionTF: analysis?.executionTF || null,
    analysisMode: analysis?.analysisMode || null,
    dominantRegime: analysis?.marketRegime?.dominantRegime || null,
    regimeAction: analysis?.marketRegime?.action || null,
    regimeConfidence: analysis?.marketRegime?.confidence ?? null,
    regimeScore: analysis?.marketRegime?.regimeScore ?? null,
    regimeExecutionScore: analysis?.marketRegime?.executionScore ?? null,
    entry: Number(analysis?.entryPrice || analysis?.price || 0),
    stopLoss: Number(analysis?.tradeStrategy?.stopLoss || 0),
    takeProfit1: Number(analysis?.tradeStrategy?.takeProfit || 0),
    takeProfit2: Number(analysis?.tradeStrategy?.takeProfit2 || 0),
    takeProfit3: Number(analysis?.tradeStrategy?.takeProfit3 || 0),
    riskReward: Number(analysis?.tradeStrategy?.riskReward || 0),
    tpSource: analysis?.tradeStrategy?.tpSource || null,
    blockedByGuard: !!analysis?.blockedByGuard,
    executionBlockers: analysis?.executionBlockers || [],
    executionWarnings: analysis?.executionWarnings || [],
    features: {
      scoreFamilies: analysis?.scoreFamilies || {},
      scoreComponents: analysis?.scoreComponents || {},
      scoreCalibration: analysis?.scoreCalibration ? {
        version: analysis.scoreCalibration.version,
        preCapScore: analysis.scoreCalibration.preCapScore,
        finalConfidence: analysis.scoreCalibration.finalConfidence,
        caps: analysis.scoreCalibration.caps || []
      } : null,
      reasons: extractReasons(analysis),
      smc: {
        trend: analysis?.smartMoneyData?.trend || null,
        bos: !!analysis?.smartMoneyData?.bosDetected,
        choch: !!analysis?.smartMoneyData?.chochDetected,
        orderBlocks: analysis?.smartMoneyData?.orderBlocks?.length || 0,
        fvgs: analysis?.smartMoneyData?.fvgs?.length || 0,
        liquidityZones: analysis?.smartMoneyData?.liquidityZones?.length || 0,
      },
      htf: analysis?.multiTFConfluence?.htfBias || {},
      volume24h: Number(analysis?.volume24h || 0),
      institutionalFlow: {
        longScore: analysis?.institutionalFlow?.long?.score ?? null,
        shortScore: analysis?.institutionalFlow?.short?.score ?? null,
        volumeMomentum: analysis?.institutionalFlow?.volumeMomentum ?? null,
        orderFlowAvailable: analysis?.institutionalFlow?.orderFlow?.available === true,
      },
      marketRegime: analysis?.marketRegime ? {
        version: analysis.marketRegime.version,
        dominantRegime: analysis.marketRegime.dominantRegime,
        action: analysis.marketRegime.action,
        confidence: analysis.marketRegime.confidence,
        regimeScore: analysis.marketRegime.regimeScore,
        executionScore: analysis.marketRegime.executionScore,
        direction: analysis.marketRegime.direction,
        scoreVector: analysis.marketRegime.scoreVector || {},
        conflicts: (analysis.marketRegime.conflicts || []).map(conflict => conflict.type || conflict),
        policy: analysis.marketRegime.executionPolicy ? {
          version: analysis.marketRegime.executionPolicy.version,
          suggestedRouter: analysis.marketRegime.executionPolicy.suggestedRouter,
          regimeAllowsExecution: analysis.marketRegime.executionPolicy.regimeAllowsExecution,
          requiredTrigger: analysis.marketRegime.executionPolicy.requiredTrigger,
          blockers: analysis.marketRegime.executionPolicy.blockers || [],
          hardBlockers: analysis.marketRegime.executionPolicy.hardBlockers || [],
          softBlockers: analysis.marketRegime.executionPolicy.softBlockers || [],
          scoreCaps: analysis.marketRegime.executionPolicy.scoreCaps || []
        } : null
      } : null,
      decision: {
        setupType: analysis?.setupType || null,
        longScore: analysis?.directionalScores?.long ?? null,
        shortScore: analysis?.directionalScores?.short ?? null,
        edgeDelta: analysis?.directionalScores?.edgeDelta ?? null,
        noTradeReason: analysis?.noTradeReason || null,
      },
    },
    outcome: meta.outcome || 'PENDING',
    pnl: meta.pnl ?? null,
    mfe: meta.mfe ?? null,
    mae: meta.mae ?? null,
    timeToTargetMs: meta.timeToTargetMs ?? null,
    resolvedAt: meta.resolvedAt || null,
  };
}

export function recordSignal(analysis, meta = {}) {
  try {
    const record = buildSignalRecord(analysis, meta);
    const records = readJournal();
    const exists = records.some(item =>
      item.symbol === record.symbol &&
      item.direction === record.direction &&
      item.source === record.source &&
      Math.abs(item.timestamp - record.timestamp) < 60_000
    );
    if (!exists) {
      records.push(record);
      writeJournal(records);
    }
    return record;
  } catch (error) {
    logger.warn(`[SIGNAL JOURNAL] Falha ao registrar sinal: ${error.message}`);
    return null;
  }
}

export function recordTradeOutcome({ symbol, direction, pnl, outcome, mfe = null, mae = null, timeToTargetMs = null }) {
  try {
    const normalized = normalizeJournalSymbol(symbol);
    const records = readJournal();
    const idx = [...records].reverse().findIndex(item =>
      normalizeJournalSymbol(item.symbol) === normalized &&
      String(item.direction).toUpperCase().includes(String(direction || '').toUpperCase()) &&
      item.outcome === 'PENDING'
    );

    if (idx === -1) return null;
    const actualIndex = records.length - 1 - idx;
    records[actualIndex] = {
      ...records[actualIndex],
      outcome: outcome || (Number(pnl) >= 0 ? 'WIN' : 'LOSS'),
      pnl: Number(pnl || 0),
      mfe,
      mae,
      timeToTargetMs,
      resolvedAt: Date.now(),
    };
    writeJournal(records);
    return records[actualIndex];
  } catch (error) {
    logger.warn(`[SIGNAL JOURNAL] Falha ao registrar outcome: ${error.message}`);
    return null;
  }
}

function calcClosedMetrics(records) {
  const terminalOutcomes = new Set(['TP', 'WIN', 'PROFIT', 'SL', 'LOSS']);
  const closed = records.filter(r => {
    const outcome = String(r.outcome || '').toUpperCase();
    const hasRealPnl = r.pnl !== null && r.pnl !== undefined && Number.isFinite(Number(r.pnl));
    return terminalOutcomes.has(outcome) || hasRealPnl;
  });
  const wins = closed.filter(r => ['TP', 'WIN', 'PROFIT'].includes(String(r.outcome).toUpperCase()) || Number(r.pnl) > 0);
  const losses = closed.filter(r => ['SL', 'LOSS'].includes(String(r.outcome).toUpperCase()) || Number(r.pnl) < 0);
  const grossProfit = wins.reduce((sum, r) => sum + Math.max(Number(r.pnl || 0), 0), 0);
  const grossLoss = Math.abs(losses.reduce((sum, r) => sum + Math.min(Number(r.pnl || 0), 0), 0));
  const totalPnl = closed.reduce((sum, r) => sum + Number(r.pnl || 0), 0);

  return {
    totalSignals: records.length,
    pendingSignals: records.length - closed.length,
    closedSignals: closed.length,
    wins: wins.length,
    losses: losses.length,
    winRate: closed.length ? (wins.length / closed.length) * 100 : null,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : null),
    expectancy: closed.length ? totalPnl / closed.length : null,
    avgWin: wins.length ? grossProfit / wins.length : null,
    avgLoss: losses.length ? grossLoss / losses.length : null,
  };
}

export function getSignalMetrics({ symbol = null } = {}) {
  const normalized = symbol ? normalizeJournalSymbol(symbol) : null;
  const records = readJournal().filter(r => !normalized || normalizeJournalSymbol(r.symbol) === normalized);
  const bucketNames = ['65-75', '75-85', '85-95', '95-100'];
  const buckets = {};
  const rejected = records.filter(r => r.decisionStatus === 'REJECTED');
  const rejectedByReason = rejected.reduce((acc, r) => {
    const key = r.rejectionReason || r.executionBlockers?.[0] || r.setupQuality || 'UNKNOWN';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  for (const bucket of bucketNames) {
    buckets[bucket] = calcClosedMetrics(records.filter(r => r.scoreBucket === bucket));
  }

  const summary = calcClosedMetrics(records);
  return {
    available: summary.closedSignals >= MIN_VALIDATED_SAMPLE,
    trusted: summary.closedSignals >= MIN_VALIDATED_SAMPLE,
    minimumSample: MIN_VALIDATED_SAMPLE,
    message: summary.closedSignals >= MIN_VALIDATED_SAMPLE
      ? 'Metricas reais calculadas a partir do journal de sinais fechados.'
      : `Sem amostra fechada suficiente para validar edge (${summary.closedSignals}/${MIN_VALIDATED_SAMPLE}).`,
    summary,
    rejected: {
      total: rejected.length,
      byReason: rejectedByReason,
    },
    buckets,
    recent: records.slice(-25).reverse(),
  };
}

export function getJournalPath() {
  ensureDataFile();
  return JOURNAL_PATH;
}
