import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';
import logger from '../../utils/logger.js';
import {
  assessAutoscanPlanQuality,
  directionOfAnalysis,
  timeframeOfAnalysis
} from './autoSignalTimeframePolicy.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_AUDIT_DIR = path.resolve(__dirname, '../../../.data/autoscan-5m-shadow');
const DEFAULT_AUDIT_PATH = path.join(DEFAULT_AUDIT_DIR, 'snapshots.jsonl');

function positiveNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
  }
  return null;
}

function valuesOfTargets(analysis = {}) {
  const targets = analysis.tradePlan?.targets || [];
  return [
    positiveNumber(analysis.takeProfit1, analysis.takeProfit, analysis.tradeStrategy?.takeProfit, targets[0]?.price, targets[0]),
    positiveNumber(analysis.takeProfit2, targets[1]?.price, targets[1]),
    positiveNumber(analysis.takeProfit3, targets[2]?.price, targets[2])
  ].filter(Boolean);
}

function closedCandleTimestamp(analysis = {}) {
  const timeframe = timeframeOfAnalysis(analysis);
  return analysis.closedCandleTimestamp ||
    analysis.decisionCandleTimestamp ||
    analysis.antiRepaintLedger?.timeframes?.[timeframe]?.lastClosedTime ||
    analysis.antiRepaintLedger?.timeframes?.[timeframe]?.lastClosedTimestamp ||
    analysis.marketSnapshot?.asOfTime ||
    analysis.marketSnapshot?.timestamp ||
    analysis.timestamp ||
    null;
}

function stableSnapshotId({ symbol, market, candleTimestamp, capturedAt }) {
  const digest = createHash('sha256')
    .update([market, symbol, candleTimestamp || capturedAt].map(String).join('|'))
    .digest('hex')
    .slice(0, 24);
  return `autoscan5m_${digest}`;
}

function freezeAnalysis(analysis = {}) {
  const direction = directionOfAnalysis(analysis);
  const entry = positiveNumber(
    analysis.entryPrice,
    analysis.entry,
    analysis.tradeStrategy?.plannedEntry,
    analysis.tradePlan?.entry?.price
  );
  const stopLoss = positiveNumber(
    analysis.stopLoss,
    analysis.tradeStrategy?.stopLoss,
    analysis.tradePlan?.stop?.price
  );
  return {
    timeframe: timeframeOfAnalysis(analysis),
    direction,
    stage: analysis.signalStage || null,
    isExecutable: analysis.isExecutable === true,
    score: Number(analysis.confidenceScore || analysis.score100 || 0),
    regime: analysis.marketRegime?.dominantRegime || null,
    setup: analysis.setupType || analysis.tradeContext?.tradeType || null,
    currentPrice: positiveNumber(analysis.analysisPrice, analysis.currentPrice, analysis.marketSnapshot?.currentPrice, entry),
    entry,
    stopLoss,
    takeProfit: valuesOfTargets(analysis),
    riskReward: positiveNumber(analysis.riskReward, analysis.tradeStrategy?.riskReward, analysis.executionQuality?.riskReward),
    blockers: [...new Set((analysis.executionBlockers || []).map(String))],
    warnings: [...new Set((analysis.executionWarnings || []).map(String))],
    planQuality: assessAutoscanPlanQuality(analysis),
    entryTiming: {
      action: analysis.entryTiming?.action || null,
      phase: analysis.entryTiming?.phase || null,
      blocked: analysis.entryTiming?.blocked === true
    },
    dataQuality: {
      state: analysis.dataQualityGate?.state || analysis.dataQualityGate?.status || null,
      executionAllowed: analysis.dataQualityGate?.executionAllowed !== false
    },
    antiRepaint: {
      verdict: analysis.antiRepaintLedger?.verdict || null,
      warnings: analysis.antiRepaintLedger?.warnings || [],
      candleTimestamp: closedCandleTimestamp(analysis)
    }
  };
}

export function getAutoscan5mShadowPath(environment = process.env) {
  return path.resolve(environment?.AUTOSCAN_5M_SHADOW_PATH || DEFAULT_AUDIT_PATH);
}

export function buildAutoscan5mShadowSnapshot({
  candidate5m = {},
  baseline15m = {},
  market = 'futures',
  mode = 'shadow',
  source = 'rotating_scanner',
  capturedAt = new Date().toISOString()
} = {}) {
  const candidate = freezeAnalysis(candidate5m);
  const baseline = freezeAnalysis(baseline15m);
  const symbol = String(candidate5m.symbol || baseline15m.symbol || '').toUpperCase();
  const candleTimestamp = candidate.antiRepaint.candleTimestamp;
  const alignment = candidate.direction === 'NEUTRAL' || baseline.direction === 'NEUTRAL'
    ? 'UNRESOLVED'
    : candidate.direction === baseline.direction
      ? 'ALIGNED'
      : 'CONFLICT';

  return {
    version: 'autoscan-5m-shadow-v1',
    snapshotId: stableSnapshotId({ symbol, market, candleTimestamp, capturedAt }),
    capturedAt,
    source,
    mode,
    market,
    symbol,
    alignment,
    baseline15m: baseline,
    candidate5m: candidate,
    outcome: null,
    evaluation: {
      status: 'PENDING_FUTURE_CANDLES',
      evaluatedAt: null,
      horizons: {},
      mfe: null,
      mae: null,
      tp1BeforeStop: null,
      netResultR: null
    }
  };
}

export function recordAutoscan5mShadowSnapshot(input = {}, options = {}) {
  const snapshot = buildAutoscan5mShadowSnapshot(input);
  const filePath = path.resolve(options.filePath || getAutoscan5mShadowPath(options.environment));
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.appendFileSync(filePath, `${JSON.stringify(snapshot)}\n`, 'utf8');
    return { recorded: true, snapshotId: snapshot.snapshotId, filePath, snapshot };
  } catch (error) {
    logger.warn(`[AUTOSCAN-5M-SHADOW] Falha ao registrar snapshot: ${error.message}`);
    return { recorded: false, error: error.message, snapshot };
  }
}

export function summarizeAutoscan5mShadowSnapshots({ filePath = getAutoscan5mShadowPath() } = {}) {
  if (!fs.existsSync(filePath)) {
    return { available: false, totalRows: 0, independentSnapshots: 0, pendingOutcomes: 0, byMode: {}, byAlignment: {}, byStage: {} };
  }
  const records = fs.readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .flatMap(line => {
      try {
        return [JSON.parse(line)];
      } catch (_) {
        return [];
      }
    });
  const firstBySnapshotId = new Map();
  for (const record of records) {
    if (!firstBySnapshotId.has(record.snapshotId)) {
      firstBySnapshotId.set(record.snapshotId, record);
    }
  }
  const independent = [...firstBySnapshotId.values()];
  const countBy = (selector) => independent.reduce((acc, record) => {
    const key = selector(record) || 'UNKNOWN';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  return {
    available: true,
    totalRows: records.length,
    independentSnapshots: independent.length,
    pendingOutcomes: independent.filter(record => !record.outcome).length,
    firstCapturedAt: independent[0]?.capturedAt || null,
    lastCapturedAt: independent[independent.length - 1]?.capturedAt || null,
    byMode: countBy(record => record.mode),
    byAlignment: countBy(record => record.alignment),
    byStage: countBy(record => record.candidate5m?.stage),
    executableCandidates: independent.filter(record => record.candidate5m?.isExecutable === true).length,
    mathematicallyBlocked: independent.filter(record => record.candidate5m?.planQuality?.mathematicalOnly === true).length
  };
}
