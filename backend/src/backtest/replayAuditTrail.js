import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  calcADX,
  calcATR,
  calcBollingerBands,
  calcEMA,
  calcMACD,
  calcRSI,
  calcVWAP,
  calcVolumeMomentum
} from '../services/analysis/indicators.js';
import { TF_MS, candleCloseTime, maxClosedCandleCloseTime } from './noLookaheadValidator.js';

const ENGINE_FINGERPRINT_FILES = [
  'backend/src/services/analysis/index.js',
  'backend/src/services/analysis/marketRegimeEngine.js',
  'backend/src/services/analysis/earlyMoveEngine.js',
  'backend/src/services/analysis/entryTimingEngine.js',
  'backend/src/services/analysis/decisionEngine.js',
  'backend/src/services/analysis/scoreCalibration.js',
  'backend/src/services/analysis/smartMoney.js',
  'backend/src/services/analysis/indicators.js',
  'backend/src/services/analysis/setupAwarePlanBuilder.js',
  'backend/src/services/analysis/zoneEngine.js',
  'backend/src/services/analysis/tradeContextClassifier.js',
  'backend/src/services/scanner/executionWatcher.js',
  'backend/src/services/scanner/hybridTrigger.js',
  'backend/src/services/scanner/entryTriggerEngine.js',
  'backend/src/services/scanner/regimeExecutionPlanBuilder.js',
  'backend/src/backtest/liveReplayEngine.js',
  'backend/src/backtest/tradeSimulator.js',
  'backend/src/backtest/noLookaheadValidator.js'
];

const engineFingerprintCache = new Map();

function num(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round(value, digits = 6) {
  const n = num(value);
  if (n == null) return null;
  const factor = 10 ** digits;
  return Math.round(n * factor) / factor;
}

function iso(ms) {
  const n = num(ms);
  return n == null || n <= 0 ? null : new Date(n).toISOString();
}

function hashJson(value) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(value, stableJsonReplacer))
    .digest('hex');
}

function stableJsonReplacer(_key, value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.keys(value).sort().reduce((out, key) => {
    out[key] = value[key];
    return out;
  }, {});
}

function lastFinite(values = []) {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    if (Number.isFinite(values[index])) return values[index];
  }
  return null;
}

function getCloses(candles = []) {
  return candles.map(candle => num(candle.close)).filter(value => value != null);
}

function getLast(arr) {
  return Array.isArray(arr) && arr.length ? arr[arr.length - 1] : null;
}

export function buildEngineFingerprint(root = process.cwd()) {
  if (engineFingerprintCache.has(root)) return engineFingerprintCache.get(root);

  const files = {};
  for (const relativePath of ENGINE_FINGERPRINT_FILES) {
    const filePath = path.join(root, relativePath);
    if (!fs.existsSync(filePath)) {
      files[relativePath] = { exists: false, hash: null };
      continue;
    }
    const content = fs.readFileSync(filePath);
    files[relativePath] = {
      exists: true,
      bytes: content.length,
      hash: crypto.createHash('sha256').update(content).digest('hex').slice(0, 16)
    };
  }

  const fingerprint = {
    hash: hashJson(files).slice(0, 16),
    files
  };
  engineFingerprintCache.set(root, fingerprint);
  return fingerprint;
}

export function buildReplayConfigFingerprint(config = {}) {
  return {
    hash: hashJson(config).slice(0, 16),
    config
  };
}

export function buildDataIntegritySnapshot({ closedByTimeframe = {}, decisionTime } = {}) {
  const byTimeframe = {};
  let maxClose = 0;
  let totalDuplicates = 0;
  let totalGaps = 0;

  for (const [timeframe, candles = []] of Object.entries(closedByTimeframe)) {
    const interval = TF_MS[timeframe] || TF_MS['5m'];
    const closeTimes = candles.map(candle => candleCloseTime(candle, timeframe));
    const unique = new Set(closeTimes);
    const duplicates = closeTimes.length - unique.size;
    const gaps = countGaps(closeTimes, interval);
    const tfMaxClose = maxClosedCandleCloseTime(candles, timeframe);
    maxClose = Math.max(maxClose, tfMaxClose);
    totalDuplicates += duplicates;
    totalGaps += gaps;

    byTimeframe[timeframe] = {
      candles: candles.length,
      firstClose: iso(closeTimes[0]),
      lastClose: iso(tfMaxClose),
      maxCloseMs: tfMaxClose,
      duplicates,
      gaps,
      closedOnly: tfMaxClose <= decisionTime
    };
  }

  return {
    decisionTime: iso(decisionTime),
    decisionTimeMs: decisionTime,
    maxAnalysisClose: iso(maxClose),
    maxAnalysisCloseMs: maxClose,
    pass: maxClose <= decisionTime && totalDuplicates === 0,
    warnings: [
      ...(maxClose > decisionTime ? ['ANALYSIS_USED_FUTURE_CANDLE'] : []),
      ...(totalDuplicates > 0 ? ['DUPLICATED_CANDLES'] : []),
      ...(totalGaps > 0 ? ['CANDLE_GAPS_DETECTED'] : [])
    ],
    byTimeframe
  };
}

function countGaps(closeTimes = [], interval) {
  let gaps = 0;
  for (let index = 1; index < closeTimes.length; index += 1) {
    const diff = closeTimes[index] - closeTimes[index - 1];
    if (diff > interval * 1.5) gaps += 1;
  }
  return gaps;
}

export function buildIndicatorAuditSnapshot(closedByTimeframe = {}) {
  const byTimeframe = {};
  for (const [timeframe, candles = []] of Object.entries(closedByTimeframe)) {
    byTimeframe[timeframe] = buildTimeframeIndicatorSnapshot(candles);
  }
  return byTimeframe;
}

function buildTimeframeIndicatorSnapshot(candles = []) {
  const closes = getCloses(candles);
  const last = getLast(candles) || {};
  const ema9 = calcEMA(closes, 9);
  const ema21 = calcEMA(closes, 21);
  const ema50 = calcEMA(closes, 50);
  const ema200 = calcEMA(closes, 200);
  const macd = calcMACD(closes);
  const rsi = calcRSI(closes);
  const atr = calcATR(candles);
  const adx = calcADX(candles);
  const vwap = calcVWAP(candles);
  const bollinger = calcBollingerBands(closes);
  const recentVolume = candles.slice(-20).map(candle => num(candle.volume, 0));
  const avgVolume20 = recentVolume.length
    ? recentVolume.reduce((sum, value) => sum + value, 0) / recentVolume.length
    : null;
  const lastVolume = num(last.volume);
  const close = num(last.close);
  const volumeRatio20 = avgVolume20 && lastVolume != null ? lastVolume / avgVolume20 : null;
  const atrPct = atr != null && close ? (atr / close) * 100 : null;
  const vwapDistancePct = vwap?.vwap && close ? ((close - vwap.vwap) / vwap.vwap) * 100 : null;
  const ema21Value = lastFinite(ema21 || []);
  const ema21DistancePct = ema21Value && close ? ((close - ema21Value) / ema21Value) * 100 : null;

  return {
    candles: candles.length,
    close: round(close),
    rsi14: round(rsi, 3),
    macd: macd ? {
      line: round(macd.macd, 8),
      signal: round(macd.signal, 8),
      histogram: round(macd.histogram, 8)
    } : null,
    adx14: adx ? {
      value: round(adx.value, 3),
      prevValue: round(adx.prevValue, 3),
      interpretation: adx.interpretation
    } : null,
    atr14: round(atr, 8),
    atrPct: round(atrPct, 4),
    ema: {
      ema9: round(lastFinite(ema9 || [])),
      ema21: round(ema21Value),
      ema50: round(lastFinite(ema50 || [])),
      ema200: round(lastFinite(ema200 || [])),
      distanceFromEma21Pct: round(ema21DistancePct, 4)
    },
    vwap: vwap ? {
      value: round(vwap.vwap, 8),
      distancePct: round(vwapDistancePct, 4),
      upperBand1: round(vwap.upperBand1, 8),
      lowerBand1: round(vwap.lowerBand1, 8)
    } : null,
    bollinger: bollinger ? {
      upper: round(bollinger.upper, 8),
      middle: round(bollinger.middle, 8),
      lower: round(bollinger.lower, 8),
      bandwidth: round(bollinger.bandwidth, 4),
      position: bollinger.position
    } : null,
    volume: {
      last: round(lastVolume, 4),
      avg20: round(avgVolume20, 4),
      ratio20: round(volumeRatio20, 4),
      momentumProxy: round(calcVolumeMomentum(candles.slice(-20)), 4)
    }
  };
}

export function buildDecisionAuditTrail({
  root = process.cwd(),
  mode = {},
  symbol,
  decisionTime,
  replay = {},
  analysis = {},
  plan = {},
  btcBias = null,
  riskConfig = {},
  analysisHistoryPolicy = {},
  replayConfig = {}
} = {}) {
  const dataIntegrity = buildDataIntegritySnapshot({
    closedByTimeframe: replay.closedByTimeframe,
    decisionTime
  });
  const indicators = buildIndicatorAuditSnapshot(replay.closedByTimeframe || {});
  const engineFingerprint = buildEngineFingerprint(root);
  const configFingerprint = buildReplayConfigFingerprint({
    modeKey: mode.key,
    modeLabel: mode.label,
    watcherOptions: mode.watcherOptions,
    analysisOptions: mode.analysisOptions,
    analysisHistoryPolicy,
    replayConfig,
    riskConfig
  });

  const audit = {
    schema: 'replay-decision-audit-v1',
    symbol,
    timestamp: iso(decisionTime),
    timestampMs: decisionTime,
    dataUsedUntil: iso(replay.analysisCandlesMaxTimestamp),
    dataUsedUntilMs: replay.analysisCandlesMaxTimestamp,
    candlePolicy: {
      closedCandlesOnly: true,
      openCandleStubInjectedThenDroppedByEngine: true,
      decisionAfterClose: true
    },
    lookahead: {
      inputPass: replay.validation?.pass !== false,
      inputFailures: replay.validation?.failures || [],
      auditPass: dataIntegrity.pass,
      auditWarnings: dataIntegrity.warnings
    },
    dataIntegrity,
    indicators,
    engineFingerprint,
    configFingerprint,
    btcBias,
    analysisSummary: compactAnalysisSummary(analysis),
    executionDecision: compactExecutionPlan(plan),
    proofHash: null
  };

  audit.proofHash = hashJson({
    symbol: audit.symbol,
    timestampMs: audit.timestampMs,
    dataUsedUntilMs: audit.dataUsedUntilMs,
    lookahead: audit.lookahead,
    dataIntegrity: audit.dataIntegrity,
    indicators: audit.indicators,
    engineHash: audit.engineFingerprint.hash,
    configHash: audit.configFingerprint.hash,
    analysisSummary: audit.analysisSummary,
    executionDecision: audit.executionDecision
  }).slice(0, 24);

  return audit;
}

function compactAnalysisSummary(analysis = {}) {
  const hybrid = analysis.hybridTrigger || {};
  const timing = analysis.entryTiming || {};
  return {
    side: normalizeSide(analysis.rawSignal || analysis.signal),
    signal: analysis.signal || null,
    rawSignal: analysis.rawSignal || null,
    score100: round(num(analysis.score100, num(analysis.confidenceScore)), 3),
    confidenceScore: round(num(analysis.confidenceScore), 3),
    setupType: analysis.setupType || analysis.rawSetupType || null,
    tradeType: analysis.tradeContext?.tradeType || null,
    marketContext: analysis.tradeContext?.marketContext || null,
    dominantRegime: analysis.marketRegime?.dominantRegime || null,
    regimeAction: analysis.marketRegime?.action || null,
    entryTimingPhase: timing.phase || timing.entryPhase || null,
    entryTimingAction: timing.action || null,
    entryTimingBlocked: timing.blocked === true,
    entryTimingMetrics: timing.metrics || timing.details || null,
    flowConfirmation: round(num(analysis.scoreComponents?.flowConfirmation), 3),
    flowDataAvailable: analysis.scoreComponents?.flowDataAvailable ?? null,
    earlyMove: analysis.earlyMove ? {
      available: analysis.earlyMove.available === true,
      direction: analysis.earlyMove.direction || null,
      score: round(num(analysis.earlyMove.score), 3),
      phase: analysis.earlyMove.phase || null,
      extended: analysis.earlyMove.extended === true
    } : null,
    entry: round(num(analysis.entryPrice, num(analysis.tradeStrategy?.plannedEntry))),
    plannedEntry: round(num(analysis.tradeStrategy?.plannedEntry, num(analysis.plannedEntry))),
    analysisPrice: round(num(analysis.analysisPrice, num(analysis.price))),
    stopLoss: round(num(analysis.tradeStrategy?.stopLoss)),
    takeProfit1: round(num(analysis.tradeStrategy?.takeProfit)),
    takeProfit2: round(num(analysis.tradeStrategy?.takeProfit2)),
    takeProfit3: round(num(analysis.tradeStrategy?.takeProfit3)),
    hasStructuralTP1: analysis.hasStructuralTP1 === true || analysis.tradeStrategy?.hasStructuralTP1 === true,
    executionBlockers: (analysis.executionBlockers || []).slice(0, 8),
    executionWarnings: (analysis.executionWarnings || []).slice(0, 8),
    hybridTrigger: hybrid.version ? {
      allowed: hybrid.allowed === true,
      executionMode: hybrid.executionMode || null,
      signal: normalizeSide(hybrid.signal),
      triggerScore: round(num(hybrid.triggerScore), 3),
      reason: hybrid.reason || null,
      fullBlockReason: hybrid.fullBlockReason || null,
      scoutBlockReason: hybrid.scoutBlockReason || null,
      blockers: (hybrid.blockers || []).slice(0, 8),
      checks: hybrid.checks || null,
      replayMicroTimeframe: hybrid.replayMicroTimeframe || null
    } : null,
    reason: analysis.reason || analysis.signalReason || analysis.noTradeReason || ''
  };
}

function compactExecutionPlan(plan = {}) {
  return {
    state: plan.state || null,
    direction: normalizeSide(plan.direction),
    readyToExecute: plan.readyToExecute === true,
    scoutReady: plan.scoutReady === true,
    candidateReady: plan.candidateReady === true,
    positionSizeMultiplier: round(num(plan.positionSizeMultiplier), 4),
    score: round(num(plan.score), 3),
    reasons: (plan.reasons || plan.displayReasons || []).slice(0, 8),
    blockers: [
      ...(plan.scout?.blockers || []),
      ...(plan.scoutDisplay?.blockers || [])
    ].slice(0, 8)
  };
}

function normalizeSide(value) {
  const raw = String(value || '').toUpperCase();
  if (raw.includes('LONG')) return 'LONG';
  if (raw.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

export function compactAuditTrail(audit = {}) {
  return {
    schema: audit.schema,
    proofHash: audit.proofHash,
    timestamp: audit.timestamp,
    dataUsedUntil: audit.dataUsedUntil,
    engineHash: audit.engineFingerprint?.hash || null,
    configHash: audit.configFingerprint?.hash || null,
    lookaheadPass: audit.lookahead?.inputPass !== false && audit.lookahead?.auditPass !== false,
    dataWarnings: audit.dataIntegrity?.warnings || [],
    candlesUsed: Object.fromEntries(
      Object.entries(audit.dataIntegrity?.byTimeframe || {})
        .map(([timeframe, value]) => [timeframe, value.candles])
    ),
    indicators: audit.indicators,
    analysisSummary: audit.analysisSummary,
    executionDecision: audit.executionDecision
  };
}

export function buildAuditTrailSummary(trades = [], rejected = [], decisions = []) {
  const all = [
    ...trades.map(item => item.replayAudit || item.analysisSnapshot?.replayAudit),
    ...rejected.map(item => item.replayAudit),
    ...decisions.map(item => item.replayAudit)
  ].filter(Boolean);

  const lookaheadFails = all.filter(audit => audit.lookaheadPass === false || audit.lookahead?.inputPass === false || audit.lookahead?.auditPass === false).length;
  const warningCounts = {};
  for (const audit of all) {
    const warnings = audit.dataWarnings || audit.dataIntegrity?.warnings || [];
    for (const warning of warnings) warningCounts[warning] = (warningCounts[warning] || 0) + 1;
  }

  return {
    auditRecords: all.length,
    lookaheadFails,
    warningCounts,
    sampleProofHashes: all.slice(0, 10).map(audit => audit.proofHash).filter(Boolean)
  };
}
