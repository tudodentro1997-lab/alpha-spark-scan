import fs from 'fs';
import path from 'path';
import { createHash } from 'node:crypto';
import axios from 'axios';
import { evaluateFrozenPlan, num, normalizeReplaySignal } from '../services/sharedEvaluator.js';
import { analyzeAsset } from '../services/analysis/index.js';
import { buildExecutionWatcherDecision } from '../services/scanner/executionWatcher.js';
import { buildHybridTriggerDecision, detectRegimeMicroTrigger } from '../services/scanner/hybridTrigger.js';
import { applyRegimeExecutionPlanToSignal } from '../services/scanner/regimeExecutionPlanBuilder.js';
import { TradeSimulator } from './tradeSimulator.js';
import { buildRejectedRecord, evaluateRejectedTrades } from './rejectedTradesAnalyzer.js';
import { TF_MS, candleOpenTime, candleCloseTime, maxClosedCandleCloseTime, validateReplayInput, lookaheadStatus } from './noLookaheadValidator.js';
import { buildMarkdownReport, summarizeByKey, summarizeTrades, buildAuditMarkdownReport, buildRejectedStats, buildSlTpStats, buildErrorClassification } from './performanceReport.js';
import { compareAnalyses, evaluateComparisonOutcome, aggregateComparisons } from './nexusVsManualAuditor.js';
import { buildDecisionAuditTrail, buildAuditTrailSummary, compactAuditTrail } from './replayAuditTrail.js';
import { compareReplayWithProduction } from './productionReplayComparator.js';
import { analyzeMovementCapture, compareMovementCapture } from './movementCaptureAnalyzer.js';
import { PRODUCTION_BLOCKED_ENTRY_UTC_HOURS } from '../services/operationalRiskPolicy.js';
import { INDICATOR_VERSIONS } from '../services/analysis/indicators.js';
import { buildReplayClockTimeline, invokeReplayAnalysis, normalizeReplayClocks } from './replayClock.js';
import { buildReplayDerivatives, normalizeDerivativesMode } from './replayDerivatives.js';
import { promoteEarlyMoveForRadar } from '../services/scanner/radarPromotions.js';

const DEFAULT_SYMBOLS = [
  { display: 'BTC/USDT', alternatives: ['BTCUSDT'] },
  { display: 'ETH/USDT', alternatives: ['ETHUSDT'] },
  { display: 'SOL/USDT', alternatives: ['SOLUSDT'] },
  { display: 'PEPE/USDT', alternatives: ['1000PEPEUSDT', 'PEPEUSDT'] },
  { display: 'AVAX/USDT', alternatives: ['AVAXUSDT'] },
  { display: 'SHIB/USDT', alternatives: ['1000SHIBUSDT', 'SHIBUSDT'] },
];

const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];
const BINANCE_FAPI = 'https://fapi.binance.com/fapi/v1/klines';
const BINANCE_SPOT_API = 'https://api.binance.com/api/v3/klines';
const LIMIT = 1500;
const PRODUCTION_ANALYSIS_LIMITS = Object.freeze({
  '1m': 30,
  '5m': 50,
  '15m': 50,
  '1h': 150,
  '4h': 150,
  '1d': 200,
  '1w': 52
});

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function csv(value) {
  if (value == null) return '';
  const text = String(value).replace(/\r?\n/g, ' ').trim();
  if (/[",]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function writeCsv(filePath, rows = [], columns = []) {
  const lines = [columns.join(',')];
  for (const row of rows) {
    lines.push(columns.map(column => csv(row[column])).join(','));
  }
  fs.writeFileSync(filePath, `${lines.join('\n')}\n`, 'utf8');
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}


function iso(ms) {
  return new Date(ms).toISOString();
}

function replayConfigHash(config = {}) {
  return createHash('sha256').update(JSON.stringify(config)).digest('hex');
}

export function shouldRunIntermediateWatcher(tick = {}) {
  return tick.shouldAnalyze !== true;
}

function cacheName(symbol, timeframe, start, end) {
  return `${symbol}_${timeframe}_${start}_${end}.json`;
}

async function fetchKlines({ exchangeSymbol, timeframe, startTime, endTime, cacheDir, refresh = false, marketType = 'futures' }) {
  ensureDir(cacheDir);
  const normalizedMarket = String(marketType || 'futures').toLowerCase() === 'spot' ? 'spot' : 'futures';
  const cacheFile = path.join(cacheDir, cacheName(`${normalizedMarket}_${exchangeSymbol}`, timeframe, startTime, endTime));
  if (!refresh && fs.existsSync(cacheFile)) {
    return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  }

  const out = [];
  let cursor = startTime;
  let failures = 0;
  while (cursor <= endTime) {
    try {
      const response = await axios.get(normalizedMarket === 'spot' ? BINANCE_SPOT_API : BINANCE_FAPI, {
        params: {
          symbol: exchangeSymbol,
          interval: timeframe,
          startTime: cursor,
          endTime,
          limit: LIMIT
        },
        timeout: 15000
      });
      const rows = Array.isArray(response.data) ? response.data : [];
      if (!rows.length) break;
      for (const row of rows) {
        out.push({
          openTime: Number(row[0]),
          time: Number(row[0]),
          timestamp: Number(row[0]),
          open: Number(row[1]),
          high: Number(row[2]),
          low: Number(row[3]),
          close: Number(row[4]),
          volume: Number(row[5]),
          closeTime: Number(row[6]),
          quoteVolume: Number(row[7]),
          trades: Number(row[8]),
          takerBuyBaseVolume: Number(row[9]),
          takerBuyQuoteVolume: Number(row[10])
        });
      }
      const last = Number(rows[rows.length - 1][0]);
      if (!Number.isFinite(last) || last <= cursor) break;
      cursor = last + TF_MS[timeframe];
      failures = 0;
      await sleep(60);
    } catch (error) {
      failures += 1;
      if (failures >= 3) throw error;
      await sleep(750 * failures);
    }
  }

  const unique = [...new Map(out.map(candle => [candle.openTime, candle])).values()]
    .filter(candle => candle.openTime >= startTime && candle.openTime <= endTime)
    .sort((a, b) => a.openTime - b.openTime);
  fs.writeFileSync(cacheFile, JSON.stringify(unique));
  return unique;
}

async function fetchSymbolMarket({
  symbolConfig,
  startTime,
  endTime,
  microStartTime = startTime,
  microEndTime = endTime,
  cacheDir,
  refresh,
  marketType = 'futures'
}) {
  let lastError = null;
  for (const exchangeSymbol of symbolConfig.alternatives) {
    try {
      const byTimeframe = {};
      for (const timeframe of TIMEFRAMES) {
        const timeframeStart = timeframe === '1m' ? microStartTime : startTime;
        const timeframeEnd = timeframe === '1m' ? microEndTime : endTime;
        byTimeframe[timeframe] = await fetchKlines({
          exchangeSymbol,
          timeframe,
          startTime: timeframeStart,
          endTime: timeframeEnd,
          cacheDir,
          refresh,
          marketType
        });
        if (byTimeframe[timeframe].length < 20 && timeframe !== '1d') {
          throw new Error(`Historico curto para ${exchangeSymbol} ${timeframe}: ${byTimeframe[timeframe].length}`);
        }
      }
      return {
        display: symbolConfig.display,
        exchangeSymbol,
        byTimeframe,
        byClose5m: new Map(byTimeframe['5m'].map(candle => [candleCloseTime(candle, '5m'), candle]))
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Falha ao baixar ${symbolConfig.display}: ${lastError?.message || 'sem detalhe'}`);
}

function closedCandlesUntil(candles = [], timeframe, decisionTime, maxCandles = null) {
  let low = 0;
  let high = candles.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (candleCloseTime(candles[mid], timeframe) <= decisionTime) low = mid + 1;
    else high = mid;
  }
  const end = low;
  const limit = Number(maxCandles);
  const start = Number.isFinite(limit) && limit > 0
    ? Math.max(0, end - Math.floor(limit))
    : 0;
  return candles.slice(start, end);
}

function withOpenStub(closed = [], timeframe, decisionTime) {
  if (!closed.length) return [];
  const last = closed[closed.length - 1];
  const stub = {
    openTime: decisionTime,
    time: decisionTime,
    timestamp: decisionTime,
    open: last.close,
    high: last.close,
    low: last.close,
    close: last.close,
    volume: 0,
    closeTime: decisionTime + (TF_MS[timeframe] || TF_MS['5m']) - 1,
    replayOpenStub: true
  };
  return [...closed, stub];
}

function buildReplayInput(
  market,
  decisionTime,
  analysisLimits = PRODUCTION_ANALYSIS_LIMITS,
  derivativesOptions = {}
) {
  const closedByTimeframe = {};
  const rawByTimeframe = {};
  for (const timeframe of TIMEFRAMES) {
    // Live analysis fetches N candles and drops the open candle before deciding.
    const rawLimit = Number(analysisLimits[timeframe]);
    const closedLimit = Number.isFinite(rawLimit) && rawLimit > 1 ? rawLimit - 1 : null;
    const closed = closedCandlesUntil(market.byTimeframe[timeframe], timeframe, decisionTime, closedLimit);
    closedByTimeframe[timeframe] = closed;
    rawByTimeframe[timeframe] = withOpenStub(closed, timeframe, decisionTime);
  }

  const closed5m = closedByTimeframe['5m'];
  const last = closed5m[closed5m.length - 1];
  const dayAgo = closed5m.find(candle => candle.openTime >= decisionTime - 24 * 60 * 60 * 1000) || closed5m[0];
  const volume24h = closed5m
    .filter(candle => candle.openTime >= decisionTime - 24 * 60 * 60 * 1000)
    .reduce((sum, candle) => sum + candle.volume * candle.close, 0);
  const ticker = {
    lastPrice: last?.close || 0,
    last: last?.close || 0,
    priceChangePercent: dayAgo?.close ? ((last.close - dayAgo.close) / dayAgo.close) * 100 : 0,
    quoteVolume: volume24h
  };

  const derivatives = buildReplayDerivatives({
    mode: derivativesOptions.mode,
    closed5m,
    historicalData: derivativesOptions.historicalData,
    ablationStudy: derivativesOptions.ablationStudy
  });
  return {
    input: {
      ticker,
      klines1m: rawByTimeframe['1m'],
      klines5m: rawByTimeframe['5m'],
      klines15m: rawByTimeframe['15m'],
      klines1h: rawByTimeframe['1h'],
      klines4h: rawByTimeframe['4h'],
      klines1d: rawByTimeframe['1d'],
      klines1w: rawByTimeframe['1w'],
      derivatives
    },
    closedByTimeframe,
    validation: validateReplayInput({ decisionTime, closedByTimeframe }),
    analysisCandlesMaxTimestamp: Math.max(...Object.entries(closedByTimeframe).map(([tf, candles]) => maxClosedCandleCloseTime(candles, tf)))
  };
}

function btcExtremeUnstable(btcMarket, decisionTime) {
  if (!btcMarket) return false;
  const closed = closedCandlesUntil(btcMarket.byTimeframe['5m'], '5m', decisionTime, 12);
  if (closed.length < 12) return false;
  const first = closed[0].open;
  const last = closed[closed.length - 1].close;
  const high = Math.max(...closed.map(candle => candle.high));
  const low = Math.min(...closed.map(candle => candle.low));
  const change = first > 0 ? Math.abs((last - first) / first) : 0;
  const range = first > 0 ? (high - low) / first : 0;
  return change >= 0.025 || range >= 0.035;
}

function buildReplayBtcBias(btcMarket, decisionTime) {
  if (!btcMarket) return { trend1h: 'neutral', trend4h: 'neutral', change24h: 0, timestamp: decisionTime };
  const closed1h = closedCandlesUntil(btcMarket.byTimeframe['1h'], '1h', decisionTime, 25);
  const closed4h = closedCandlesUntil(btcMarket.byTimeframe['4h'], '4h', decisionTime, 20);
  const trend1h = trendFromCandles(closed1h);
  const trend4h = trendFromCandles(closed4h);
  const last = closed1h[closed1h.length - 1];
  const previous24h = closed1h[closed1h.length - 25];
  const change24h = last?.close && previous24h?.close
    ? ((last.close - previous24h.close) / previous24h.close) * 100
    : 0;
  return {
    trend1h,
    trend4h,
    change24h,
    timestamp: decisionTime,
    source: 'live_replay_historical_btc'
  };
}

function trendFromCandles(candles = []) {
  if (candles.length < 20) return 'neutral';
  const last = candles[candles.length - 1];
  const sample = candles.slice(-20);
  const avg = sample.reduce((sum, candle) => sum + candle.close, 0) / sample.length;
  const change = sample[0]?.close ? (last.close - sample[0].close) / sample[0].close : 0;
  if (last.close > avg && change > 0.002) return 'bullish';
  if (last.close < avg && change < -0.002) return 'bearish';
  return 'ranging';
}

function mapSetup(analysis = {}) {
  const text = [
    analysis.setupType,
    analysis.rawSetupType,
    analysis.tradeContext?.tradeType,
    analysis.marketRegime?.dominantRegime,
    analysis.marketRegime?.action,
    analysis.signalReason,
    analysis.reason
  ].filter(Boolean).join(' ').toUpperCase();
  const side = String(analysis.rawSignal || '').toUpperCase();
  if (/PULLBACK_SHORT|REJECTION_IN_DOWNTREND/.test(text)) return 'PULLBACK_SHORT';
  if (/PULLBACK_LONG|REJECTION_IN_UPTREND/.test(text)) return 'PULLBACK_LONG';
  if (/SHORT_CONTINUATION|BEARISH_CONTINUATION|CONTINUATION_SHORT/.test(text)) return 'BEARISH_CONTINUATION';
  if (/LONG_CONTINUATION|BULLISH_CONTINUATION|CONTINUATION_LONG/.test(text)) return 'BULLISH_CONTINUATION';
  if (/REVERSAL_SHORT|BEARISH_REVERSAL/.test(text)) return 'BEARISH_REVERSAL';
  if (/REVERSAL_LONG|BULLISH_REVERSAL/.test(text)) return 'BULLISH_REVERSAL';
  if (/BREAKDOWN/.test(text) || (side === 'SHORT' && /BREAKOUT/.test(text))) return 'BREAKDOWN';
  if (/BREAKOUT/.test(text)) return 'BREAKOUT';
  if (/SQUEEZE/.test(text)) return 'SQUEEZE_BREAKOUT';
  if (/SWEEP|LIQUIDITY/.test(text)) return 'LIQUIDITY_SWEEP';
  if (/FAKEOUT|TRAP|MANIPULATION/.test(text)) return 'FAKEOUT';
  if (/CHOP|RANGE/.test(text)) return 'CHOP_NO_TRADE';
  if (/EXHAUST/.test(text)) return 'EXHAUSTION';
  return side === 'SHORT' ? 'BEARISH_CONTINUATION' : side === 'LONG' ? 'BULLISH_CONTINUATION' : 'UNKNOWN';
}

function getSide(analysis = {}) {
  const raw = String(analysis.rawSignal || analysis.signal || '').toUpperCase();
  if (raw.includes('LONG')) return 'LONG';
  if (raw.includes('SHORT')) return 'SHORT';
  return 'NO_TRADE';
}

export function resolveReplayTradeSide(analysis = {}, hybridTrigger = {}, fallback = 'NO_TRADE') {
  const hybridSide = normalizeReplaySignal(hybridTrigger.signal);
  if (hybridTrigger.allowed === true && hybridSide !== 'NO_TRADE') return hybridSide;
  return normalizeReplaySignal(analysis.rawSignal || analysis.direction || analysis.signal || fallback);
}

export function resolveReplayEntry(analysis = {}, setup = '') {
  const currentEntry = num(analysis.entryPrice, num(analysis.analysisPrice, num(analysis.price)));
  const plannedEntry = num(analysis.tradeStrategy?.plannedEntry, num(analysis.plannedEntry));
  if (/PULLBACK/i.test(String(setup || '')) && plannedEntry > 0) return plannedEntry;
  return currentEntry > 0 ? currentEntry : plannedEntry;
}


function takeProfitsFrom(analysis = {}) {
  return [
    analysis.tradeStrategy?.takeProfit,
    analysis.tradeStrategy?.takeProfit2,
    analysis.tradeStrategy?.takeProfit3
  ].map(Number).filter(value => Number.isFinite(value) && value > 0);
}

function classifyRadarSignal(side, score) {
  const normalizedSide = normalizeReplaySignal(side);
  const s = num(score);
  if (normalizedSide === 'LONG') return s >= 70 ? 'Forte alta provavel' : s >= 50 ? 'Alta provavel' : 'Alta em observacao';
  if (normalizedSide === 'SHORT') return s >= 70 ? 'Forte queda provavel' : s >= 50 ? 'Queda provavel' : 'Queda em observacao';
  return 'Neutro/lateral';
}

function stringifyReason(item) {
  if (item == null) return '';
  if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') return String(item);
  if (typeof item === 'object') {
    return item.message || item.reason || item.label || item.code || item.type || JSON.stringify(item);
  }
  return String(item);
}


function buildOpportunityAuditRow({
  mode,
  timestamp,
  symbol,
  analysis,
  plan,
  record,
  side,
  entry,
  stopLoss,
  takeProfits,
  futureCandles,
  horizonCandles,
  executionMode,
  partialWeights,
  canOpen,
  hasProtection,
  blockReason
} = {}) {
  const score = num(record?.score, num(analysis?.score100, num(analysis?.confidenceScore, num(plan?.score))));
  const outcome = evaluateFrozenPlan({
    side,
    entry,
    stopLoss,
    takeProfits,
    futureCandles,
    maxCandles: horizonCandles,
    partialWeights
  });
  return {
    timestamp: iso(timestamp),
    timestampMs: timestamp,
    mode: mode.label,
    symbol,
    radarClassification: classifyRadarSignal(side, score),
    side,
    score,
    setup: record?.setup || mapSetup(analysis),
    marketContext: record?.marketContext || analysis?.marketRegime?.dominantRegime || '',
    movementPhase: analysis?.movementLifecycle?.phase || analysis?.earlyMove?.phase || '',
    entry: num(entry),
    stopLoss: num(stopLoss),
    takeProfit1: num(takeProfits?.[0]),
    takeProfit2: num(takeProfits?.[1]),
    takeProfit3: num(takeProfits?.[2]),
    hasProtection: hasProtection === true,
    executionMode: executionMode || 'WATCH',
    wouldBeExecutable: executionMode !== 'WATCH' && canOpen?.allowed === true && hasProtection === true,
    blockedBy: canOpen?.allowed === false ? canOpen.reason : blockReason || '',
    result: outcome.result,
    targetHit: outcome.targetHit,
    targetLevel: outcome.targetLevel,
    stopHit: outcome.stopHit,
    filled: outcome.filled !== false,
    pnlR: outcome.pnlR == null ? null : Number(outcome.pnlR).toFixed(4),
    pnlRAvailable: outcome.pnlRAvailable !== false,
    maxFavorableR: num(outcome.maxFavorableR).toFixed(4),
    maxAdverseR: num(outcome.maxAdverseR).toFixed(4),
    candlesToResult: outcome.candlesToResult,
    invalidReason: outcome.invalidReason,
    reason: record?.reason || analysis?.reason || analysis?.signalReason || '',
    filtersBlocked: (record?.filtersBlocked || []).map(stringifyReason).join('; '),
    btcContext: record?.btcContext || '',
    dataUsedUntil: record?.dataUsedUntil || ''
  };
}

function summarizeOpportunityAudit(rows = []) {
  const valid = rows.filter(row => row.invalidReason === '');
  const filled = valid.filter(row => row.filled !== false);
  const targetHits = filled.filter(row => row.targetHit).length;
  const stopHits = filled.filter(row => row.stopHit && !row.targetHit).length;
  const executable = rows.filter(row => row.wouldBeExecutable).length;
  return {
    total: rows.length,
    validPlans: valid.length,
    invalidPlans: rows.length - valid.length,
    filledPlans: filled.length,
    notFilledPlans: valid.length - filled.length,
    targetHits,
    targetHitPct: filled.length ? (targetHits / filled.length) * 100 : 0,
    stopHits,
    stopHitPct: filled.length ? (stopHits / filled.length) * 100 : 0,
    executable,
    watchOnly: rows.length - executable
  };
}

function partialWeightsFor(model = null) {
  const normalized = String(model || '').toLowerCase();
  if (normalized === 'principal' || normalized === 'main') return { tp1_weight: 0.50, tp2_weight: 0.25, tp3_weight: 0.25 };
  if (normalized === 'conservador' || normalized === 'conservative') return { tp1_weight: 0.70, tp2_weight: 0.20, tp3_weight: 0.10 };
  if (normalized === 'agressivo' || normalized === 'aggressive') return { tp1_weight: 0.33, tp2_weight: 0.33, tp3_weight: 0.34 };
  return null;
}

function managementStrategyFor(setup, executionMode = 'FULL', partialModel = null) {
  const promptWeights = partialWeightsFor(partialModel);
  if (promptWeights) return promptWeights;

  const mode = String(executionMode || 'FULL').toUpperCase();
  const normalizedSetup = String(setup || '').toUpperCase();
  const isContinuation = /CONTINUATION|PULLBACK|BREAKOUT|BREAKDOWN/.test(normalizedSetup);
  if (isContinuation) {
    return mode === 'SCOUT'
      ? { tp1_weight: 0.30, tp2_weight: 0.25, tp3_weight: 0.20 }
      : { tp1_weight: 0.40, tp2_weight: 0.25, tp3_weight: 0.20 };
  }
  if (/REVERSAL/.test(normalizedSetup)) {
    return { tp1_weight: 0.50, tp2_weight: 0.25, tp3_weight: 0.15 };
  }
  return mode === 'SCOUT'
    ? { tp1_weight: 0.40, tp2_weight: 0.25, tp3_weight: 0.20 }
    : { tp1_weight: 0.50, tp2_weight: 0.30, tp3_weight: 0.20 };
}

function decisionRecord({ timestamp, symbol, analysis, plan, validation, replayAudit = null }) {
  return {
    timestamp: iso(timestamp),
    timestampMs: timestamp,
    symbol,
    timeframe: analysis.executionTF || '15m',
    decision: getSide(analysis),
    score: num(analysis.score100, num(analysis.confidenceScore)),
    setup: mapSetup(analysis),
    entry: num(analysis.entryPrice, num(analysis.tradeStrategy?.plannedEntry)),
    stopLoss: num(analysis.tradeStrategy?.stopLoss),
    takeProfit1: num(analysis.tradeStrategy?.takeProfit),
    takeProfit2: num(analysis.tradeStrategy?.takeProfit2),
    takeProfit3: num(analysis.tradeStrategy?.takeProfit3),
    riskPercent: 1,
    reason: analysis.reason || analysis.signalReason || '',
    filtersPassed: plan?.displayReasons || plan?.reasons || [],
    filtersBlocked: plan?.scoutDisplay?.blockers || plan?.scout?.blockers || analysis.executionBlockers || [],
    marketContext: analysis.marketRegime?.dominantRegime || analysis.smartMoneyData?.regime || '',
    btcContext: analysis.guards?.btcRiskOff?.reason || 'OK',
    dataUsedUntil: analysis.marketSnapshot?.asOfTime ? iso(analysis.marketSnapshot.asOfTime) : null,
    lookaheadCheck: lookaheadStatus(validation),
    movementLifecycle: analysis.movementLifecycle ? {
      available: analysis.movementLifecycle.available === true,
      direction: analysis.movementLifecycle.direction || 'NEUTRAL',
      phase: analysis.movementLifecycle.phase || null,
      scores: analysis.movementLifecycle.scores || {},
      shouldWatch: analysis.movementLifecycle.shouldWatch === true,
      allowsScout: analysis.movementLifecycle.allowsScout === true,
      blocksChase: analysis.movementLifecycle.blocksChase === true
    } : null,
    earlyMove: analysis.earlyMove ? {
      available: analysis.earlyMove.available === true,
      direction: analysis.earlyMove.direction || 'NEUTRAL',
      score: analysis.earlyMove.score || 0,
      phase: analysis.earlyMove.phase || null,
      shouldWatch: analysis.earlyMove.shouldWatch === true,
      scoutBias: analysis.earlyMove.scoutBias === true
    } : null,
    replayAudit
  };
}

export function modeDefinitions(options = {}) {
  const base = [
    {
      key: 'conservative',
      label: 'Conservador',
      analysisOptions: { skipAI: true, skipDnaProfile: true, skipAutoLearner: true, backtestMode: true, source: 'live_replay' },
      watcherOptions: { alphaEntryScore: 85, scoutMinScore: 62, microScoutMinScore: 55, scoutSizeMultiplier: 0.3, microScoutSizeMultiplier: 0.15 },
      observation: 'Parametros atuais/rigorosos do Nexus.'
    },
    {
      key: 'hunter',
      label: 'Cacador Standard',
      analysisOptions: { skipAI: true, skipDnaProfile: true, skipAutoLearner: true, backtestMode: true, source: 'live_replay', operationalMode: 'HUNTER_STANDARD' },
      watcherOptions: { operationalMode: 'HUNTER_STANDARD', alphaEntryScore: 75, scoutMinScore: 55, microScoutMinScore: 48, scoutSizeMultiplier: 0.3, microScoutSizeMultiplier: 0.15 },
      observation: 'Mais flexivel para scout/micro scout, mantendo stop e bloqueios fortes.'
    }
  ];
  let modes = options.lifecycleCompare !== true ? base : base.flatMap(mode => [
    {
      ...mode,
      key: `${mode.key}_legacy`,
      label: `${mode.label} Legacy sem ciclo`,
      analysisOptions: { ...mode.analysisOptions, disableMovementLifecycle: true },
      observation: `${mode.observation} Baseline com MovementLifecycle desligado.`
    },
    {
      ...mode,
      key: `${mode.key}_current`,
      label: `${mode.label} Atual com ciclo`,
      observation: `${mode.observation} Versao atual com MovementLifecycle ligado.`
    }
  ]);
  if (options.timingReentryCompare === true) {
    modes = modes.flatMap(mode => [
      {
        ...mode,
        key: `${mode.key}_timing_baseline`,
        label: `${mode.label} Timing baseline`,
        observation: `${mode.observation} Baseline sem espera obrigatoria para entrada levemente atrasada.`
      },
      {
        ...mode,
        key: `${mode.key}_timing_reentry`,
        label: `${mode.label} Timing reentry`,
        watcherOptions: { ...mode.watcherOptions, requirePullbackForSlightlyLateScout: true },
        observation: `${mode.observation} Candidato sombra: entrada levemente atrasada aguarda novo pullback/reteste.`
      }
    ]);
  }
  return modes;
}

export async function runLiveReplayBinance30d(options = {}) {
  const compactOutput = options.compactOutput === true;
  const requestedEndTime = Number(options.endTime);
  const now = Number.isFinite(requestedEndTime) && requestedEndTime > 0 ? requestedEndTime : Date.now();
  const clocks = normalizeReplayClocks(options);
  const {
    decisionStepMs,
    decisionSampleStep,
    decisionTimeframe,
    analysisTargetTimeframe,
    executionTimeframe
  } = clocks;
  const derivativesMode = normalizeDerivativesMode(options.derivativesMode);
  const syntheticDerivativesUsed = derivativesMode === 'synthetic-ablation';
  if (syntheticDerivativesUsed && options.ablationStudy !== true) {
    throw new Error('SYNTHETIC_DERIVATIVES_REQUIRE_EXPLICIT_ABLATION');
  }
  const endDecisionTime = Math.floor(now / decisionStepMs) * decisionStepMs;
  const days = num(options.days, 30);
  const warmupDays = num(options.warmupDays, 30);
  const testStart = endDecisionTime - days * DAY_MS;
  const fetchStart = testStart - warmupDays * DAY_MS;
  const fetchEnd = endDecisionTime - TF_MS['5m'];
  const microStart = testStart - DAY_MS;
  const microEnd = endDecisionTime - TF_MS['1m'];
  const root = options.root || process.cwd();
  const outputDir = options.outputDir || path.join(root, 'audit_results', 'live_replay_binance_30d');
  const cacheDir = options.cacheDir || path.join(outputDir, 'cache');
  const marketType = String(options.marketType || options.market || 'futures').toLowerCase() === 'spot' ? 'spot' : 'futures';
  const riskPct = Math.max(0.001, num(options.riskPct, 0.01));
  const maxSimultaneous = Math.max(1, Math.round(num(options.maxSimultaneous, 3)));
  const maxTradesPerDay = Math.max(1, Math.round(num(options.maxTradesPerDay, 5)));
  const feeRate = num(options.feeRate, 0.001);
  const defaultSlippage = num(options.defaultSlippage, 0.0005);
  const highSlippageMin = num(options.highSlippageMin, 0.0010);
  const highSlippageMax = num(options.highSlippageMax, 0.0025);
  const partialModel = options.partialModel || 'principal';
  const analysisHistoryPolicy = {
    source: 'same_limits_as_live_scanner',
    fetchedCandlesPerTimeframe: PRODUCTION_ANALYSIS_LIMITS,
    closedCandlesVisibleToEngine: Object.fromEntries(
      Object.entries(PRODUCTION_ANALYSIS_LIMITS).map(([timeframe, limit]) => [timeframe, limit - 1])
    )
  };
  ensureDir(outputDir);
  ensureDir(cacheDir);

  const symbols = options.symbols || DEFAULT_SYMBOLS;
  const markets = {};
  for (const symbolConfig of symbols) {
    const market = await fetchSymbolMarket({
      symbolConfig,
      startTime: fetchStart,
      endTime: fetchEnd,
      microStartTime: microStart,
      microEndTime: microEnd,
      cacheDir,
      refresh: options.refresh === true,
      marketType
    });
    markets[market.display] = market;
  }

  const replayClock = buildReplayClockTimeline({
    startTime: testStart,
    endTime: endDecisionTime,
    decisionTimeframe,
    analysisTargetTimeframe,
    executionTimeframe,
    decisionSampleStep
  });
  const executionTimeline = replayClock.timeline;

  const modeResults = [];
  let totalLookaheadFailures = 0;

  const auditCompare = options.auditCompare === true;
  const auditSampleInterval = Math.max(1, Math.round(num(options.auditSampleInterval, 12)));
  const opportunityAudit = options.opportunityAudit === true;
  const targetAuditHorizonCandles = Math.max(1, Math.round(num(options.targetAuditHorizonCandles, 288)));

  for (const mode of modeDefinitions({
    lifecycleCompare: options.lifecycleCompare === true,
    timingReentryCompare: options.timingReentryCompare === true
  })) {
    if (Array.isArray(options.modes) && !options.modes.some(key => mode.key === key || mode.key.startsWith(`${key}_`))) continue;
    const simulator = new TradeSimulator({
      initialCapital: 100,
      riskPct,
      maxSimultaneous,
      maxTradesPerDay,
      blockedUtcHours: PRODUCTION_BLOCKED_ENTRY_UTC_HOURS,
      feeRate,
      defaultSlippage,
      highSlippageMin,
      highSlippageMax
    });
    const rejected = [];
    const decisions = [];
    const auditComparisons = [];
    const opportunityAuditRows = [];
    const btcMarket = markets['BTC/USDT'];
    const firstDetectionTime = new Map();
    const lastSeenTime = new Map();
    const trackedOpportunities = new Map();
    let watcherEvaluations = 0;
    let microTriggerEvaluations = 0;
    let intermediateTriggersAllowed = 0;
    let intermediateTradesOpened = 0;
    let intermediateMicroConfirmed = 0;
    let intermediateScoutReady = 0;
    let operationalTriggerAnalyses = 0;
    let operationalTriggerAnalysisErrors = 0;
    const intermediateFullBlockReasons = new Map();
    const intermediateScoutBlockReasons = new Map();
    const intermediatePlanStates = new Map();
    const intermediateExecutionBlockers = new Map();
    const intermediatePlanReasons = new Map();
    const intermediateScoutEvents = [];
    const increment = (map, key) => map.set(key || 'NONE', (map.get(key || 'NONE') || 0) + 1);
    const rankedCounts = map => [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([reason, count]) => ({ reason, count }));

    const decisionTicks = executionTimeline.filter(tick => tick.shouldAnalyze);
    const progressStep = Math.max(1, Math.floor(decisionTicks.length / 20));
    let analysisIndex = 0;
    const processedExecutionCandles = new Set();
    for (const tick of executionTimeline) {
      const decisionTime = tick.timestamp;
      for (const [displaySymbol, market] of Object.entries(markets)) {
        const justClosed5m = market.byClose5m.get(decisionTime);
        if (!justClosed5m) continue;
        const executionKey = `${displaySymbol}|${decisionTime}`;
        if (processedExecutionCandles.has(executionKey)) {
          throw new Error(`REPLAY_EXECUTION_CANDLE_DUPLICATED:${executionKey}`);
        }
        processedExecutionCandles.add(executionKey);
        simulator.onCandle(displaySymbol, justClosed5m, decisionTime);
      }

      // Recheck previously detected theses on every closed execution candle.
      // The macro analysis remains configurable; this clock only advances the
      // persistent watcher and the micro trigger without looking ahead.
      for (const [displaySymbol, tracked] of trackedOpportunities.entries()) {
        // On a decision tick the main path below refreshes the macro thesis and
        // evaluates the watcher once. Never trigger the stale thesis first.
        if (!shouldRunIntermediateWatcher(tick)) continue;
        if (decisionTime <= tracked.updatedAt) continue;
        if (decisionTime - tracked.detectedAt > 4 * 60 * 60 * 1000) {
          trackedOpportunities.delete(displaySymbol);
          continue;
        }
        const market = markets[displaySymbol];
        const triggerReplay = buildReplayInput(market, decisionTime, PRODUCTION_ANALYSIS_LIMITS, {
          mode: derivativesMode,
          historicalData: options.historicalDerivatives?.[displaySymbol]?.[decisionTime] || null,
          ablationStudy: options.ablationStudy === true
        });
        if (!triggerReplay.validation.pass) {
          totalLookaheadFailures += triggerReplay.validation.failures.length;
          continue;
        }

        let triggerAnalysis;
        try {
          operationalTriggerAnalyses += 1;
          triggerAnalysis = await invokeReplayAnalysis({
            analyzeFn: options.analyzeAssetFn || analyzeAsset,
            symbol: displaySymbol,
            input: triggerReplay.input,
            marketType,
            analysisTargetTimeframe: '5m',
            analysisOptions: {
              ...mode.analysisOptions,
              btcBias: buildReplayBtcBias(btcMarket, decisionTime),
              source: 'replay_operational_trigger'
            }
          });
          triggerAnalysis = promoteEarlyMoveForRadar(triggerAnalysis, { executionPlan: tracked.plan });
        } catch (error) {
          operationalTriggerAnalysisErrors += 1;
          continue;
        }
        watcherEvaluations += 1;
        const triggerPlan = buildExecutionWatcherDecision(triggerAnalysis, tracked.plan, mode.watcherOptions);
        increment(intermediatePlanStates, triggerPlan.state);
        for (const blocker of triggerAnalysis.executionBlockers || []) {
          increment(intermediateExecutionBlockers, blocker);
        }
        for (const reason of triggerPlan.reasons || []) {
          increment(intermediatePlanReasons, reason);
        }
        if (triggerPlan.scoutReady === true) intermediateScoutReady += 1;
        if (triggerPlan.state === 'INVALIDATED' || triggerPlan.direction === 'NO_TRADE') {
          trackedOpportunities.delete(displaySymbol);
          continue;
        }
        const triggerSide = normalizeReplaySignal(triggerPlan.direction || getSide(triggerAnalysis));
        const microCandles = triggerReplay.closedByTimeframe['1m'] || triggerReplay.closedByTimeframe['5m'] || [];
        microTriggerEvaluations += 1;
        const microTrigger = detectRegimeMicroTrigger(microCandles, triggerSide, {
          result: triggerAnalysis,
          executionPlan: triggerPlan,
          inputContract: 'CLOSED_ONLY'
        });
        const hybridTrigger = buildHybridTriggerDecision(triggerAnalysis, { signal: triggerSide }, {
          phase: 'trigger',
          microTrigger,
          marketType,
          ...mode.watcherOptions,
          executionPlan: triggerPlan
        });
        if (microTrigger.confirmed === true) intermediateMicroConfirmed += 1;
        increment(intermediateFullBlockReasons, hybridTrigger.fullBlockReason);
        increment(intermediateScoutBlockReasons, hybridTrigger.scoutBlockReason);
        if (triggerPlan.scoutReady === true) {
          const setup = mapSetup(triggerAnalysis);
          intermediateScoutEvents.push({
            timestamp: decisionTime,
            symbol: displaySymbol,
            side: triggerSide,
            setup,
            score: num(triggerAnalysis.score100, num(triggerAnalysis.confidenceScore)),
            flowScore: num(triggerAnalysis.scoreComponents?.flowConfirmation),
            timingScore: num(triggerAnalysis.executionQuality?.timingScore),
            entry: resolveReplayEntry(triggerAnalysis, setup),
            stopLoss: num(triggerAnalysis.tradeStrategy?.stopLoss),
            takeProfits: takeProfitsFrom(triggerAnalysis),
            microConfirmed: microTrigger.confirmed === true,
            microScore: num(microTrigger.score),
            fullBlockReason: hybridTrigger.fullBlockReason,
            scoutBlockReason: hybridTrigger.scoutBlockReason,
            executionBlockers: [...(triggerAnalysis.executionBlockers || [])],
            planReasons: [...(triggerPlan.reasons || [])]
          });
        }
        tracked.plan = triggerPlan;
        tracked.analysis = triggerAnalysis;
        tracked.updatedAt = decisionTime;
        if (!hybridTrigger.allowed) continue;

        intermediateTriggersAllowed += 1;
        const executionPlanPatch = applyRegimeExecutionPlanToSignal({
          analysis: triggerAnalysis,
          executionPlan: triggerPlan,
          hybridTrigger,
          preferredSignal: hybridTrigger.signal,
          klines5m: triggerReplay.closedByTimeframe['5m'],
          klines1m: triggerReplay.closedByTimeframe['1m']
        });
        const executableAnalysis = {
          ...executionPlanPatch.signal,
          hybridTrigger: {
            ...hybridTrigger,
            replayMicroTimeframe: triggerReplay.closedByTimeframe['1m'] ? '1m' : '5m_proxy'
          },
          regimeExecutionPlan: executionPlanPatch.plan
        };
        const side = resolveReplayTradeSide(executableAnalysis, hybridTrigger, triggerSide);
        const setup = mapSetup(executableAnalysis);
        const entry = resolveReplayEntry(executableAnalysis, setup);
        const stopLoss = num(executableAnalysis.tradeStrategy?.stopLoss);
        const takeProfits = takeProfitsFrom(executableAnalysis);
        const canOpen = simulator.canOpen({
          symbol: displaySymbol,
          timestamp: decisionTime,
          btcUnstable: btcExtremeUnstable(btcMarket, decisionTime)
        });
        if (!canOpen.allowed || !(entry > 0) || !(stopLoss > 0) || takeProfits.length === 0) continue;

        const audit = compactAuditTrail(buildDecisionAuditTrail({
          root,
          mode,
          symbol: displaySymbol,
          decisionTime,
          replay: triggerReplay,
          analysis: executableAnalysis,
          plan: triggerPlan,
          btcBias: buildReplayBtcBias(btcMarket, decisionTime),
          riskConfig: simulator.getRiskConfig(),
          analysisHistoryPolicy,
          replayConfig: {
            decisionTimeframe,
            analysisTargetTimeframe,
            executionTimeframe,
            decisionSampleStep,
            derivativesMode,
            marketType,
            operationalContext: 'PERSISTED_MACRO_THESIS_WITH_5M_TRIGGER'
          }
        }));
        const opened = simulator.openTrade({
          timestamp: decisionTime,
          symbol: displaySymbol,
          side,
          entry,
          stopLoss,
          takeProfits,
          analysis: {
            score: executableAnalysis.score100 ?? executableAnalysis.confidenceScore,
            setup,
            dataUsedUntil: triggerReplay.analysisCandlesMaxTimestamp,
            replayAudit: audit
          },
          mode: mode.key,
          executionMode: hybridTrigger.executionMode,
          sizeMultiplier: hybridTrigger.positionSizeMultiplier || triggerPlan.positionSizeMultiplier || 1,
          setup,
          reason: hybridTrigger.reason,
          analysisCandlesMaxTimestamp: triggerReplay.analysisCandlesMaxTimestamp,
          managementStrategy: managementStrategyFor(setup, hybridTrigger.executionMode, partialModel),
          replayAudit: audit
        });
        if (opened.opened) {
          intermediateTradesOpened += 1;
          trackedOpportunities.delete(displaySymbol);
        }
      }

      if (!tick.shouldAnalyze) continue;

      const decisionIndex = tick.decisionOrdinal;
      if (options.progress !== false && (analysisIndex === 0 || analysisIndex % progressStep === 0)) {
        const completedPct = Math.floor((analysisIndex / Math.max(decisionTicks.length, 1)) * 100);
        console.log(`[LIVE REPLAY] ${mode.label}: ${completedPct}% (${analysisIndex}/${decisionTicks.length} analises; execucao 5m continua).`);
      }
      analysisIndex += 1;

      // Limpeza de oportunidades expiradas ha mais de 4 horas sem ver o sinal
      for (const [key, lastTime] of lastSeenTime.entries()) {
        if (decisionTime - lastTime > 4 * 60 * 60 * 1000) {
          firstDetectionTime.delete(key);
          lastSeenTime.delete(key);
        }
      }

      for (const [displaySymbol, market] of Object.entries(markets)) {
        const replay = buildReplayInput(market, decisionTime, PRODUCTION_ANALYSIS_LIMITS, {
          mode: derivativesMode,
          historicalData: options.historicalDerivatives?.[displaySymbol]?.[decisionTime] || null,
          ablationStudy: options.ablationStudy === true
        });
        if (!replay.validation.pass) {
          totalLookaheadFailures += replay.validation.failures.length;
          continue;
        }
        if ((replay.closedByTimeframe['15m'] || []).length < 30 || (replay.closedByTimeframe['1h'] || []).length < 30) {
          continue;
        }

        const btcUnstable = btcExtremeUnstable(btcMarket, decisionTime);
        const btcBias = buildReplayBtcBias(btcMarket, decisionTime);
        const previousTracked = trackedOpportunities.get(displaySymbol);
        let analysis;
        try {
          analysis = await invokeReplayAnalysis({
            analyzeFn: options.analyzeAssetFn || analyzeAsset,
            symbol: displaySymbol,
            input: replay.input,
            marketType,
            analysisTargetTimeframe,
            analysisOptions: { ...mode.analysisOptions, btcBias }
          });
          analysis = promoteEarlyMoveForRadar(analysis, previousTracked || null);
        } catch (error) {
          rejected.push(buildRejectedRecord({
            timestamp: decisionTime,
            symbol: displaySymbol,
            reasonBlocked: `ANALYSIS_ERROR: ${error.message}`,
            filter: 'ANALYSIS_ERROR',
            dataUsedUntil: replay.analysisCandlesMaxTimestamp
          }));
          continue;
        }

        // ── AUDIT COMPARE: Run manual mode (1h) analysis for comparison ──
        if (auditCompare && auditSampleInterval > 0 && decisionIndex % auditSampleInterval === 0) {
          try {
            const manualAnalysis = await (options.analyzeAssetFn || analyzeAsset)(displaySymbol, replay.input, 'binance', marketType, '1h', {
              ...mode.analysisOptions,
              btcBias
            });
            const comparison = compareAnalyses(analysis, manualAnalysis, {
              symbol: displaySymbol,
              timestamp: decisionTime
            });
            // Get future candles for outcome evaluation
            const future5m = closedCandlesUntil(market.byTimeframe['5m'], '5m', decisionTime + 48 * TF_MS['5m'], null)
              .filter(c => c.openTime > decisionTime)
              .slice(0, 48);
            const evaluated = evaluateComparisonOutcome(comparison, future5m);
            evaluated.nexusPlanOutcome = evaluateFrozenPlan({
              side: evaluated.nexus?.side,
              entry: evaluated.nexus?.entry,
              stopLoss: evaluated.nexus?.stopLoss,
              takeProfits: [evaluated.nexus?.takeProfit],
              futureCandles: future5m,
              maxCandles: 48
            });
            evaluated.manualPlanOutcome = evaluateFrozenPlan({
              side: evaluated.manual?.side,
              entry: evaluated.manual?.entry,
              stopLoss: evaluated.manual?.stopLoss,
              takeProfits: [evaluated.manual?.takeProfit],
              futureCandles: future5m,
              maxCandles: 48
            });
            auditComparisons.push(evaluated);
          } catch { /* skip audit comparison on error */ }
        }

        const plan = buildExecutionWatcherDecision(analysis, previousTracked?.plan || null, mode.watcherOptions);
        watcherEvaluations += 1;
        const side = getSide(analysis);
        const triggerSide = side !== 'NO_TRADE'
          ? side
          : normalizeReplaySignal(plan.direction || analysis.earlyMove?.direction || analysis.movementLifecycle?.direction);
        const microCandles = replay.closedByTimeframe['1m'] || replay.closedByTimeframe['5m'] || [];
        const microTrigger = detectRegimeMicroTrigger(microCandles, triggerSide, {
          result: analysis,
          executionPlan: plan,
          inputContract: 'CLOSED_ONLY'
        });
        const hybridTrigger = buildHybridTriggerDecision(analysis, { signal: triggerSide }, {
          phase: 'trigger',
          microTrigger,
          marketType: 'futures',
          ...mode.watcherOptions,
          executionPlan: plan
        });
        analysis.hybridTrigger = {
          ...hybridTrigger,
          replayMicroTimeframe: replay.closedByTimeframe['1m'] ? '1m' : '5m_proxy'
        };

        const trackedDirection = normalizeReplaySignal(plan.direction || side);
        if (plan.state === 'INVALIDATED' || trackedDirection === 'NO_TRADE') {
          trackedOpportunities.delete(displaySymbol);
        } else {
          const setup = mapSetup(analysis);
          const sameThesis = previousTracked &&
            previousTracked.direction === trackedDirection &&
            previousTracked.setup === setup;
          trackedOpportunities.set(displaySymbol, {
            analysis,
            plan,
            direction: trackedDirection,
            setup,
            detectedAt: sameThesis ? previousTracked.detectedAt : decisionTime,
            updatedAt: decisionTime
          });
        }

        // ── SETUP TIME LIMIT GUARD ──
        if (hybridTrigger.allowed && (triggerSide === 'LONG' || triggerSide === 'SHORT')) {
          const setupKey = `${displaySymbol}_${triggerSide}`;
          if (!firstDetectionTime.has(setupKey)) {
            firstDetectionTime.set(setupKey, decisionTime);
          }
          lastSeenTime.set(setupKey, decisionTime);

          const elapsed = decisionTime - firstDetectionTime.get(setupKey);
          if (elapsed > 4 * 60 * 60 * 1000) {
            hybridTrigger.allowed = false;
            hybridTrigger.reason = 'SETUP_EXPIRED_TIME_LIMIT';
            analysis.hybridTrigger.allowed = false;
            analysis.hybridTrigger.reason = 'SETUP_EXPIRED_TIME_LIMIT';
          }
        }

        if (hybridTrigger.allowed) {
          const executionPlanPatch = applyRegimeExecutionPlanToSignal({
            analysis,
            executionPlan: plan,
            hybridTrigger,
            preferredSignal: hybridTrigger.signal,
            klines5m: replay.closedByTimeframe['5m'],
            klines1m: replay.closedByTimeframe['1m']
          });
          analysis = {
            ...executionPlanPatch.signal,
            regimeExecutionPlan: executionPlanPatch.plan
          };
        }
        let auditTrail = null;
        const getAuditTrail = () => {
          if (!auditTrail) {
            auditTrail = compactAuditTrail(buildDecisionAuditTrail({
              root,
              mode,
              symbol: displaySymbol,
              decisionTime,
              replay,
              analysis,
              plan,
              btcBias,
              riskConfig: simulator.getRiskConfig(),
              analysisHistoryPolicy,
              replayConfig: {
                decisionTimeframe,
                analysisTargetTimeframe,
                executionTimeframe,
                decisionSampleStep,
                derivativesMode,
                marketType
              }
            }));
          }
          return auditTrail;
        };
        const record = decisionRecord({
          timestamp: decisionTime,
          symbol: displaySymbol,
          analysis,
          plan,
          validation: replay.validation,
          replayAudit: compactOutput ? null : getAuditTrail()
        });
        decisions.push(record);

        const resolvedTradeSide = resolveReplayTradeSide(analysis, hybridTrigger, side);
        const wantsTrade = resolvedTradeSide === 'LONG' || resolvedTradeSide === 'SHORT';
        const executionMode = hybridTrigger.allowed ? hybridTrigger.executionMode : 'WATCH';
        const canOpen = simulator.canOpen({ symbol: displaySymbol, timestamp: decisionTime, btcUnstable });
        const entry = resolveReplayEntry(analysis, record.setup);
        const stopLoss = num(analysis.tradeStrategy?.stopLoss);
        const tps = takeProfitsFrom(analysis);
        const hasProtection = entry > 0 && stopLoss > 0 && tps.length > 0;
        const blockReason = !canOpen.allowed
          ? canOpen.reason
          : !hasProtection
            ? 'PLANO_SEM_SL_TP_VALIDO'
            : hybridTrigger.reason || plan.scout?.blockers?.[0] || plan.reasons?.[0] || analysis.executionBlockers?.[0] || 'WATCH';

        if (opportunityAudit) {
          const candidateSide = resolvedTradeSide !== 'NO_TRADE'
            ? resolvedTradeSide
            : normalizeReplaySignal(
              plan.direction
              || analysis.movementLifecycle?.direction
              || analysis.earlyMove?.direction
              || triggerSide
            );
          const shouldAuditOpportunity = candidateSide === 'LONG'
            || candidateSide === 'SHORT'
            || plan.candidateReady
            || plan.scoutCandidate?.ready
            || analysis.movementLifecycle?.shouldWatch
            || analysis.earlyMove?.shouldWatch;

          if (shouldAuditOpportunity && (candidateSide === 'LONG' || candidateSide === 'SHORT')) {
            const futureCandles = market.byTimeframe['5m']
              .filter(candle => candleCloseTime(candle, '5m') > decisionTime)
              .slice(0, targetAuditHorizonCandles);
            opportunityAuditRows.push(buildOpportunityAuditRow({
              mode,
              timestamp: decisionTime,
              symbol: displaySymbol,
              analysis,
              plan,
              record,
              side: candidateSide,
              entry,
              stopLoss,
              takeProfits: tps,
              futureCandles,
              horizonCandles: targetAuditHorizonCandles,
              executionMode,
              partialWeights: partialWeightsFor(partialModel)
                ? Object.values(partialWeightsFor(partialModel))
                : null,
              canOpen,
              hasProtection,
              blockReason
            }));
          }
        }

        if (wantsTrade && executionMode !== 'WATCH' && canOpen.allowed && hasProtection) {
          const setup = record.setup;
          const opened = simulator.openTrade({
            timestamp: decisionTime,
            symbol: displaySymbol,
            side: resolvedTradeSide,
            entry,
            stopLoss,
            takeProfits: tps,
            analysis: {
              score: record.score,
              setup: record.setup,
              marketContext: record.marketContext,
              dataUsedUntil: record.dataUsedUntil,
              replayAudit: getAuditTrail()
            },
            mode: mode.key,
            executionMode,
            sizeMultiplier: hybridTrigger.positionSizeMultiplier || plan.positionSizeMultiplier || 1,
            setup,
            reason: record.reason,
            analysisCandlesMaxTimestamp: replay.analysisCandlesMaxTimestamp,
            managementStrategy: managementStrategyFor(setup, executionMode, partialModel),
            replayAudit: getAuditTrail()
          });
          if (!opened.opened) {
            rejected.push(buildRejectedRecord({
              timestamp: decisionTime,
              symbol: displaySymbol,
              analysis,
              plan,
              reasonBlocked: opened.reason,
              filter: 'SIMULATOR_EXECUTION',
              dataUsedUntil: replay.analysisCandlesMaxTimestamp,
              replayAudit: getAuditTrail()
            }));
          }
        } else if (wantsTrade || plan.candidateReady || plan.scoutCandidate?.ready) {
          rejected.push(buildRejectedRecord({
            timestamp: decisionTime,
            symbol: displaySymbol,
            analysis,
            plan,
            reasonBlocked: !canOpen.allowed
              ? canOpen.reason
              : !hasProtection
                ? 'PLANO_SEM_SL_TP_VALIDO'
                : blockReason,
            filter: !canOpen.allowed ? 'RISK_GUARD_SIMULADO' : plan.state,
            dataUsedUntil: replay.analysisCandlesMaxTimestamp,
            replayAudit: getAuditTrail()
          }));
        }
      }
    }
    if (options.progress !== false) {
      console.log(`[LIVE REPLAY] ${mode.label}: 100% (${decisionTicks.length}/${decisionTicks.length} analises; ${executionTimeline.length} ticks de execucao).`);
    }

    const finalMarks = Object.entries(markets).map(([displaySymbol, market]) => {
      const lastCandle = market.byTimeframe['5m']
        .filter(candle => candleCloseTime(candle, '5m') <= endDecisionTime)
        .at(-1);
      return {
        symbol: displaySymbol,
        price: lastCandle?.close || 0,
        timestamp: lastCandle ? candleCloseTime(lastCandle, '5m') : endDecisionTime
      };
    });
    const finalPrices = Object.fromEntries(finalMarks.map(mark => [mark.symbol, mark.price]));
    const finalTimestamp = Math.max(...finalMarks.map(mark => mark.timestamp));
    simulator.closeAllOpen(finalPrices, finalTimestamp, 'MARCA_A_MERCADO_NO_FIM');

    const auditedRejected = evaluateRejectedTrades(rejected, markets, { horizonCandles: 48 });
    const evaluatedIntermediateScoutEvents = intermediateScoutEvents.map(event => {
      const market = markets[event.symbol];
      const futureCandles = (market?.byTimeframe?.['5m'] || [])
        .filter(candle => candleCloseTime(candle, '5m') > event.timestamp)
        .slice(0, 288);
      return {
        ...event,
        outcome24h: evaluateFrozenPlan({
          side: event.side,
          entry: event.entry,
          stopLoss: event.stopLoss,
          takeProfits: event.takeProfits,
          futureCandles,
          maxCandles: 288
        })
      };
    });
    const rejectedSummary = summarizeRejectedForOutput(auditedRejected);
    const summary = summarizeTrades(simulator.closedTrades, simulator.equityCurve, simulator.initialCapital);
    const auditTrailSummary = buildAuditTrailSummary(simulator.closedTrades, auditedRejected, compactOutput ? [] : decisions);
    const movementCapture = analyzeMovementCapture({
      decisions,
      trades: simulator.closedTrades,
      markets,
      horizonCandles: Math.max(12, Math.round(num(options.captureHorizonCandles, 288))),
      minMovePct: num(options.captureMinMovePct, 0.8)
    });
    modeResults.push({
      key: mode.key,
      label: mode.label,
      observation: mode.observation,
      summary,
      costs: {
        fees: simulator.totalFees,
        slippage: simulator.totalSlippageCost
      },
      bySymbol: summarizeByKey(simulator.closedTrades, trade => trade.symbol),
      bySetup: summarizeByKey(simulator.closedTrades, trade => trade.setup || 'UNKNOWN'),
      trades: simulator.closedTrades,
      openTrades: simulator.openTrades,
      rejected: compactOutput ? [] : auditedRejected,
      rejectedSummary,
      movementCapture: compactOutput
        ? { ...movementCapture, episodes: [], topMissed: movementCapture.topMissed, latestEntries: movementCapture.latestEntries }
        : movementCapture,
      decisions: compactOutput ? [] : decisions,
      decisionsCount: decisions.length,
      auditTrailSummary,
      equityCurve: simulator.equityCurve,
      auditComparisons,
      opportunityAuditSummary: summarizeOpportunityAudit(opportunityAuditRows),
      opportunityAuditRows: compactOutput ? [] : opportunityAuditRows,
      replayClock: {
        executionTicks: executionTimeline.length,
        executionCandlesProcessed: processedExecutionCandles.size,
        decisionTicks: decisionTicks.length,
        watcherEvaluations,
        microTriggerEvaluations,
        intermediateTriggersAllowed,
        intermediateTradesOpened,
        intermediateMicroConfirmed,
        intermediateScoutReady,
        operationalTriggerAnalyses,
        operationalTriggerAnalysisErrors,
        intermediateFullBlockReasons: rankedCounts(intermediateFullBlockReasons),
        intermediateScoutBlockReasons: rankedCounts(intermediateScoutBlockReasons),
        intermediatePlanStates: rankedCounts(intermediatePlanStates),
        intermediateExecutionBlockers: rankedCounts(intermediateExecutionBlockers),
        intermediatePlanReasons: rankedCounts(intermediatePlanReasons),
        intermediateScoutEvents: evaluatedIntermediateScoutEvents,
        trackedOpportunitiesAtEnd: trackedOpportunities.size
      },
      _opportunityAuditRowsForCsv: opportunityAuditRows
    });
  }

  // ── Build audit data from all mode comparisons ──
  const allComparisons = modeResults.flatMap(m => m.auditComparisons || []);
  const allRejected = modeResults.flatMap(m => m.rejected || []);
  const auditAggregate = aggregateComparisons(allComparisons);
  const productionComparison = compareReplayWithProduction({
    modeResults,
    root,
    productionJournalPath: options.productionJournalPath || null,
    toleranceMs: num(options.productionToleranceMs, 10 * 60 * 1000),
    windowStart: testStart,
    windowEnd: endDecisionTime
  });
  const auditData = {
    comparisons: allComparisons,
    aggregate: auditAggregate,
    rejectedStats: compactOutput ? buildRejectedStatsFromSummaries(modeResults) : buildRejectedStats(allRejected),
    slTpStats: buildSlTpStats(allComparisons),
    errorClassification: buildErrorClassification(allComparisons),
    movementCaptureComparison: compareMovementCapture(modeResults)
  };

  const result = {
    version: 'live-replay-binance-30d-v2',
    generatedAt: iso(Date.now()),
    window: {
      start: testStart,
      end: endDecisionTime,
      startIso: iso(testStart),
      endIso: iso(endDecisionTime),
      warmupStartIso: iso(fetchStart)
    },
    symbols: Object.values(markets).map(market => ({ symbol: market.display, exchangeSymbol: market.exchangeSymbol })),
    timeframes: TIMEFRAMES,
    decisionTimeframe,
    analysisTargetTimeframe,
    executionTimeframe,
    decisionSampleStep,
    indicatorVersions: INDICATOR_VERSIONS,
    derivativesMode,
    derivativesSource: derivativesMode === 'disabled'
      ? 'DISABLED_FOR_REPLAY'
      : derivativesMode === 'synthetic-ablation'
        ? 'SYNTHETIC_ABLATION'
        : 'HISTORICAL_REAL',
    syntheticDerivativesUsed,
    provenance: {
      gitCommit: options.gitCommit || process.env.GITHUB_SHA || null,
      gitRef: options.gitRef || process.env.GITHUB_REF_NAME || null,
      nodeVersion: process.version,
      platform: process.platform,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      fixedEndTime: Number.isFinite(requestedEndTime) && requestedEndTime > 0,
      configHash: replayConfigHash({
        days,
        warmupDays,
        endTime: endDecisionTime,
        symbols: symbols.map(symbol => symbol.display),
        marketType,
        decisionTimeframe,
        analysisTargetTimeframe,
        executionTimeframe,
        decisionSampleStep,
        derivativesMode,
        modes: options.modes || ['conservative', 'hunter'],
        riskPct,
        maxSimultaneous,
        maxTradesPerDay,
        feeRate,
        defaultSlippage,
        partialModel
      })
    },
    marketType,
    riskConfig: {
      initialCapital: 100,
      riskPct,
      maxSimultaneous,
      maxTradesPerDay,
      blockedUtcHours: PRODUCTION_BLOCKED_ENTRY_UTC_HOURS,
      feeRate,
      defaultSlippage,
      highSlippageMin,
      highSlippageMax,
      partialModel,
      partialWeights: partialWeightsFor(partialModel) || 'regime_default'
    },
    analysisHistoryPolicy,
    experiments: {
      timingReentryCompare: options.timingReentryCompare === true
    },
    lookaheadFailures: totalLookaheadFailures,
    modes: modeResults,
    auditData: auditCompare ? auditData : null,
    productionComparison,
    movementCaptureComparison: compareMovementCapture(modeResults),
    verdict: buildVerdict(modeResults, totalLookaheadFailures)
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const jsonPath = path.join(outputDir, `live_replay_binance_30d_${stamp}.json`);
  const mdPath = path.join(outputDir, `live_replay_binance_30d_${stamp}.md`);
  const opportunityAuditFiles = [];
  let manualAuditCsvPath = null;

  if (opportunityAudit) {
    const columns = [
      'timestamp',
      'mode',
      'symbol',
      'radarClassification',
      'side',
      'score',
      'setup',
      'marketContext',
      'movementPhase',
      'entry',
      'stopLoss',
      'takeProfit1',
      'takeProfit2',
      'takeProfit3',
      'hasProtection',
      'executionMode',
      'wouldBeExecutable',
      'blockedBy',
      'result',
      'targetHit',
      'targetLevel',
      'stopHit',
      'pnlR',
      'maxFavorableR',
      'maxAdverseR',
      'candlesToResult',
      'invalidReason',
      'reason',
      'filtersBlocked',
      'btcContext',
      'dataUsedUntil'
    ];
    for (const mode of modeResults) {
      const rows = mode._opportunityAuditRowsForCsv || [];
      if (!rows.length) continue;
      const filePath = path.join(outputDir, `opportunity_target_audit_90d_${mode.key}_${stamp}.csv`);
      writeCsv(filePath, rows, columns);
      opportunityAuditFiles.push(filePath);
      delete mode._opportunityAuditRowsForCsv;
    }
  } else {
    for (const mode of modeResults) delete mode._opportunityAuditRowsForCsv;
  }

  if (auditCompare && allComparisons.length > 0) {
    manualAuditCsvPath = path.join(outputDir, `manual_vs_auto_target_audit_90d_${stamp}.csv`);
    writeManualAuditCsv(manualAuditCsvPath, allComparisons);
  }

  result.opportunityAuditFiles = opportunityAuditFiles;
  result.manualAuditCsvPath = manualAuditCsvPath;
  fs.writeFileSync(jsonPath, JSON.stringify(result, null, 2));
  fs.writeFileSync(mdPath, buildMarkdownReport(result));

  // ── Generate audit report if comparison mode was enabled ──
  if (auditCompare && allComparisons.length > 0) {
    const auditMdPath = path.join(outputDir, `audit_nexus_vs_manual_${stamp}.md`);
    fs.writeFileSync(auditMdPath, buildAuditMarkdownReport(result, auditData));
    return { result, jsonPath, mdPath, auditMdPath };
  }

  return { result, jsonPath, mdPath };
}

function writeManualAuditCsv(filePath, comparisons = []) {
  const columns = [
    'timestamp',
    'symbol',
    'agree',
    'divergenceCount',
    'nexusSide',
    'nexusScore',
    'nexusSetup',
    'nexusEntry',
    'nexusStop',
    'nexusTp1',
    'nexusDirectionCorrect',
    'nexusTargetResult',
    'nexusTargetHit',
    'nexusStopHit',
    'nexusMaxFavorableR',
    'manualSide',
    'manualScore',
    'manualSetup',
    'manualEntry',
    'manualStop',
    'manualTp1',
    'manualDirectionCorrect',
    'manualTargetResult',
    'manualTargetHit',
    'manualStopHit',
    'manualMaxFavorableR',
    'winner',
    'criticalDivergence',
    'divergences'
  ];
  const rows = comparisons.map(item => {
    const nexus = item.nexusPlanOutcome || {};
    const manual = item.manualPlanOutcome || {};
    const winner = item.nexusCorrect === item.manualCorrect
      ? item.nexusCorrect ? 'AMBOS' : 'NENHUM'
      : item.nexusCorrect ? 'AUTO_NEXUS' : 'MANUAL';
    return {
      timestamp: iso(item.timestamp),
      symbol: item.symbol,
      agree: item.agree === true,
      divergenceCount: item.divergenceCount || 0,
      nexusSide: item.nexus?.side || '',
      nexusScore: item.nexus?.score ?? '',
      nexusSetup: item.nexus?.setup || '',
      nexusEntry: item.nexus?.entry || '',
      nexusStop: item.nexus?.stopLoss || '',
      nexusTp1: item.nexus?.takeProfit || '',
      nexusDirectionCorrect: item.nexusCorrect,
      nexusTargetResult: nexus.result || '',
      nexusTargetHit: nexus.targetHit ?? '',
      nexusStopHit: nexus.stopHit ?? '',
      nexusMaxFavorableR: nexus.maxFavorableR != null ? num(nexus.maxFavorableR).toFixed(4) : '',
      manualSide: item.manual?.side || '',
      manualScore: item.manual?.score ?? '',
      manualSetup: item.manual?.setup || '',
      manualEntry: item.manual?.entry || '',
      manualStop: item.manual?.stopLoss || '',
      manualTp1: item.manual?.takeProfit || '',
      manualDirectionCorrect: item.manualCorrect,
      manualTargetResult: manual.result || '',
      manualTargetHit: manual.targetHit ?? '',
      manualStopHit: manual.stopHit ?? '',
      manualMaxFavorableR: manual.maxFavorableR != null ? num(manual.maxFavorableR).toFixed(4) : '',
      winner,
      criticalDivergence: item.hasCriticalDivergence === true,
      divergences: (item.divergences || []).map(d => `${d.type}:${d.severity}:${d.detail}`).join('; ')
    };
  });
  writeCsv(filePath, rows, columns);
}

function summarizeRejectedForOutput(rejected = []) {
  const reasonCounts = {};
  let correct = 0;
  let missed = 0;
  let unresolved = 0;

  for (const item of rejected) {
    if (item.wasCorrectBlock === true) correct += 1;
    else if (item.wasCorrectBlock === false) missed += 1;
    else unresolved += 1;
    const reason = item.reasonBlocked || 'UNKNOWN';
    reasonCounts[reason] = (reasonCounts[reason] || 0) + 1;
  }

  const topReasons = Object.entries(reasonCounts)
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  return {
    total: rejected.length,
    correct,
    missed,
    unresolved,
    missedEpisodes: countRejectedOpportunityEpisodes(rejected),
    topReasons
  };
}

function countRejectedOpportunityEpisodes(rejected = []) {
  const profitableBlocks = rejected
    .filter(item => item.wasCorrectBlock === false)
    .sort((a, b) => num(a.timestampMs) - num(b.timestampMs));
  const latestByRoute = new Map();
  let episodes = 0;

  for (const item of profitableBlocks) {
    const key = `${item.symbol || ''}|${item.sideCandidate || ''}`;
    const timestamp = num(item.timestampMs);
    const lastTimestamp = latestByRoute.get(key);
    if (!Number.isFinite(lastTimestamp) || timestamp - lastTimestamp > 60 * 60 * 1000) {
      episodes += 1;
    }
    latestByRoute.set(key, timestamp);
  }

  return episodes;
}

function buildRejectedStatsFromSummaries(modeResults = []) {
  const totalRejected = modeResults.reduce((sum, mode) => sum + num(mode.rejectedSummary?.total), 0);
  const correctBlocks = modeResults.reduce((sum, mode) => sum + num(mode.rejectedSummary?.correct), 0);
  const missedOpportunities = modeResults.reduce((sum, mode) => sum + num(mode.rejectedSummary?.missed), 0);
  const unresolved = modeResults.reduce((sum, mode) => sum + num(mode.rejectedSummary?.unresolved), 0);
  const reasonCounts = {};

  for (const mode of modeResults) {
    for (const row of mode.rejectedSummary?.topReasons || []) {
      reasonCounts[row.reason] = (reasonCounts[row.reason] || 0) + num(row.count);
    }
  }

  const categorize = (reason) => {
    const r = String(reason).toUpperCase();
    if (/ENTRY_TOO_LATE|LATE_ENTRY|SLIPPAGE/.test(r)) return 'TIMING';
    if (/GUARD|RISK|DAILY_STOP|COOLDOWN|MAX_TRADES|MAX_SIMUL/.test(r)) return 'RISK_MANAGEMENT';
    if (/REGIME|RANGE|CHOP|SIDEWAYS|SQUEEZE/.test(r)) return 'REGIME_FILTER';
    if (/SCORE|DIRECTIONAL|EDGE/.test(r)) return 'SCORE_FILTER';
    if (/BTC|NEWS|MACRO/.test(r)) return 'CONTEXT_FILTER';
    if (/SL|TP|PLANO|TARGET/.test(r)) return 'STRUCTURE_FILTER';
    if (/SWEEP|FAKEOUT|MANIPULATION/.test(r)) return 'MANIPULATION_FILTER';
    return 'OTHER';
  };

  const topBlockReasons = Object.entries(reasonCounts)
    .map(([reason, count]) => ({ reason, count, category: categorize(reason) }))
    .sort((a, b) => b.count - a.count);

  return {
    totalRejected,
    correctBlocks,
    correctBlockPct: totalRejected > 0 ? (correctBlocks / totalRejected * 100).toFixed(1) : '0.0',
    missedOpportunities,
    missedPct: totalRejected > 0 ? (missedOpportunities / totalRejected * 100).toFixed(1) : '0.0',
    unresolved,
    topBlockReasons,
    lateEntryBlocks: topBlockReasons.filter(r => r.category === 'TIMING').reduce((s, r) => s + r.count, 0),
    manipulationBlocks: topBlockReasons.filter(r => r.category === 'MANIPULATION_FILTER').reduce((s, r) => s + r.count, 0),
    timingErrors: topBlockReasons.filter(r => r.category === 'TIMING').reduce((s, r) => s + r.count, 0)
  };
}

function buildVerdict(modeResults, lookaheadFailures) {
  if (lookaheadFailures > 0) return 'Teste invalido: houve falha anti-lookahead.';
  const best = [...modeResults].sort((a, b) => b.summary.finalCapital - a.summary.finalCapital)[0];
  if (!best) return 'Sem trades suficientes para veredito.';
  const s = best.summary;
  const pf = s.profitFactor;
  if (s.trades < 10) {
    return `Amostra pequena. Melhor modo: ${best.label}, capital final ${s.finalCapital.toFixed(2)} USDT, mas ainda nao prova edge.`;
  }
  if (pf >= 1.25 && s.returnPct > 0 && s.maxDrawdownPct <= 12) {
    return `Resultado promissor sem lookahead. Melhor modo: ${best.label}. Ainda exige forward test real antes de dinheiro maior.`;
  }
  if (s.returnPct > 0) {
    return `Lucrou, mas com edge fraco/misto. Melhor modo: ${best.label}. Precisa corrigir filtros, entrada e saida antes de confiar.`;
  }
  return `Nao provou edge no periodo. Melhor modo: ${best.label}, mas o sistema ainda precisa melhorar antes de operar automatico real.`;
}

const DAY_MS = 24 * 60 * 60 * 1000;
