import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { evaluateFrozenPlan, num, normalizeReplaySignal } from '../services/sharedEvaluator.js';
import { analyzeAsset } from '../services/analysis/index.js';
import { detectStructure } from '../services/analysis/smartMoney.js';
import { buildExecutionWatcherDecision } from '../services/scanner/executionWatcher.js';
import { buildHybridTriggerDecision, detectRegimeMicroTrigger } from '../services/scanner/hybridTrigger.js';
import { applyRegimeExecutionPlanToSignal } from '../services/scanner/regimeExecutionPlanBuilder.js';
import { TradeSimulator } from './tradeSimulator.js';
import { partialWeightsFor, managementStrategyFor } from './replayManagementPolicy.js';
import { buildRejectedRecord, evaluateRejectedTrades } from './rejectedTradesAnalyzer.js';
import { TF_MS, candleCloseTime, lookaheadStatus } from './noLookaheadValidator.js';
import { buildMarkdownReport, summarizeByKey, summarizeTrades, buildAuditMarkdownReport, buildRejectedStats, buildSlTpStats, buildErrorClassification, getReplayEvidenceVerdict } from './performanceReport.js';
import { compareAnalyses, evaluateComparisonOutcome, aggregateComparisons } from './nexusVsManualAuditor.js';
import { buildDecisionAuditTrail, buildAuditTrailSummary, compactAuditTrail } from './replayAuditTrail.js';
import { compareReplayWithProduction } from './productionReplayComparator.js';
import { analyzeMovementCapture, compareMovementCapture } from './movementCaptureAnalyzer.js';
import { PRODUCTION_BLOCKED_ENTRY_UTC_HOURS } from '../services/operationalRiskPolicy.js';
import {
  PRODUCTION_ANALYSIS_LIMITS,
  buildReplayInput,
  closedCandlesUntil
} from './replayInputBuilder.js';
import { buildReplayParityGate } from './historicalMarketContext.js';
import { describeOperationalReplayClocks } from './operationalReplayClock.js';
import { buildReplayClockTimeline, buildOperationalResearchTimeline, replayAnalysisEvents } from './replayClock.js';
import {
  SIGNAL_15M_5M_STATES,
  createSignal15mThesis,
  evaluateSignal5mTrigger,
  summarizeSignal15m5mShadow
} from './signal15m5mShadow.js';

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

async function fetchSymbolMarket({ symbolConfig, startTime, endTime, cacheDir, refresh, marketType = 'futures', htfStartTime = null }) {
  let lastError = null;
  for (const exchangeSymbol of symbolConfig.alternatives) {
    try {
      const byTimeframe = {};
      for (const timeframe of TIMEFRAMES) {
        const historyStart = ['1d', '1w'].includes(timeframe) && Number.isFinite(htfStartTime) ? Math.min(startTime, htfStartTime) : startTime;
        byTimeframe[timeframe] = await fetchKlines({ exchangeSymbol, timeframe, startTime: historyStart, endTime, cacheDir, refresh, marketType });
        const minimumHistory = timeframe === '1w' ? 8 : timeframe === '1d' ? 30 : 20;
        if (byTimeframe[timeframe].length < minimumHistory) {
          throw new Error(`Historico curto para ${exchangeSymbol} ${timeframe}: ${byTimeframe[timeframe].length}`);
        }
      }
      return {
        display: symbolConfig.display,
        exchangeSymbol,
        byTimeframe,
        byClose1m: new Map(byTimeframe['1m'].map(candle => [candleCloseTime(candle, '1m'), candle])),
        byClose5m: new Map(byTimeframe['5m'].map(candle => [candleCloseTime(candle, '5m'), candle]))
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Falha ao baixar ${symbolConfig.display}: ${lastError?.message || 'sem detalhe'}`);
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

export function buildReplayBtcBias(btcMarket, decisionTime) {
  if (!btcMarket) return { trend1h: 'neutral', trend4h: 'neutral', change24h: 0, timestamp: decisionTime };
  const closed1h = closedCandlesUntil(btcMarket.byTimeframe['1h'], '1h', decisionTime, 59);
  const closed4h = closedCandlesUntil(btcMarket.byTimeframe['4h'], '4h', decisionTime, 59);
  const trend1h = detectStructure(closed1h, '1h').trend;
  const trend4h = detectStructure(closed4h, '4h').trend;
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
    source: 'official_detectStructure_closed59_historical_btc'
  };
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

export function resolveReplayBlockReason({
  canOpen = {},
  executionMode = 'WATCH',
  hasProtection = false,
  hybridReason = null,
  scoutBlocker = null,
  watcherReason = null,
  analysisBlocker = null
} = {}) {
  if (canOpen.allowed === false) return canOpen.reason || 'RISK_GUARD_BLOCKED';

  const genericWatcherState = /^EXECUTION_PLAN_(CONTEXT_BLOCKED|WAIT_PULLBACK|WAIT_RETEST|WAIT_RR|WAIT_VOLUME|WAIT_ACCEPTANCE)$/i.test(String(hybridReason || ''));
  const waitingReason = genericWatcherState
    ? watcherReason || scoutBlocker || analysisBlocker || hybridReason
    : hybridReason || scoutBlocker || watcherReason || analysisBlocker || 'WATCH';
  if (String(executionMode || 'WATCH').toUpperCase() === 'WATCH') return waitingReason;
  if (!hasProtection) return 'PLANO_SEM_SL_TP_VALIDO';
  return waitingReason;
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
  entryFillPolicy,
  executionMode,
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
    entryFillPolicy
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
    entryFillPolicy,
    entryFilled: outcome.entryFilled === true,
    entryFillTimestamp: outcome.entryFillTimestamp || '',
    hasProtection: hasProtection === true,
    executionMode: executionMode || 'WATCH',
    wouldBeExecutable: executionMode !== 'WATCH' && canOpen?.allowed === true && hasProtection === true,
    blockedBy: canOpen?.allowed === false ? canOpen.reason : blockReason || '',
    result: outcome.result,
    targetHit: outcome.targetHit,
    targetLevel: outcome.targetLevel,
    stopHit: outcome.stopHit,
    pnlR: '',
    pathReturnR: outcome.pathReturnR,
    measurementKind: outcome.measurementKind,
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
  const protectedPlans = rows.filter(row => row.invalidReason === '');
  const filled = protectedPlans.filter(row => row.entryFilled === true);
  const unfilled = protectedPlans.filter(row => row.result === 'NOT_FILLED');
  const ambiguousEntry = rows.filter(row => row.result === 'ENTRY_AMBIGUOUS_SAME_CANDLE');
  const targetHits = filled.filter(row => row.targetHit).length;
  const stopHits = filled.filter(row => row.stopHit && !row.targetHit).length;
  const executable = rows.filter(row => row.wouldBeExecutable).length;
  return {
    total: rows.length,
    validPlans: protectedPlans.length,
    invalidPlans: rows.length - protectedPlans.length,
    filled: filled.length,
    unfilled: unfilled.length,
    ambiguousEntry: ambiguousEntry.length,
    targetHits,
    targetHitPct: filled.length ? (targetHits / filled.length) * 100 : 0,
    stopHits,
    stopHitPct: filled.length ? (stopHits / filled.length) * 100 : 0,
    executable,
    watchOnly: rows.length - executable
  };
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
  const operationalCadence = options.operationalCadence === true;
  const managementTimeframe = options.managementTimeframe || '1m';
  if (!['1m', '5m'].includes(managementTimeframe)) throw new Error('Invalid managementTimeframe');
  if (operationalCadence && options.marketType !== 'spot') throw new Error('Operational replay currently supports Spot; Futures requires frozen thesis parity');
  const requestedEndTime = Number(options.endTime);
  const now = Number.isFinite(requestedEndTime) && requestedEndTime > 0 ? requestedEndTime : Date.now();
  const decisionStepMs = TF_MS[options.decisionTimeframe || '5m'] || TF_MS['5m'];
  const analysisTargetTimeframe = TF_MS[options.analysisTargetTimeframe]
    ? options.analysisTargetTimeframe
    : '15m';
  const executionTimeframe = options.executionTimeframe || '5m';
  if (executionTimeframe !== '5m') {
    throw new Error(`Replay atual suporta executionTimeframe=5m; recebido ${executionTimeframe}`);
  }
  const decisionSampleStep = Math.max(1, Math.round(num(options.decisionSampleStep, 1)));
  const endDecisionTime = Math.floor(now / decisionStepMs) * decisionStepMs;
  const days = num(options.days, 30);
  const warmupDays = num(options.warmupDays, 30);
  const testStart = endDecisionTime - days * DAY_MS;
  const fetchStart = testStart - warmupDays * DAY_MS;
  const fetchEnd = endDecisionTime - TF_MS['1m'];
  const root = options.root || process.cwd();
  const outputDir = options.outputDir || path.join(root, 'audit_results', 'live_replay_binance_30d');
  const cacheDir = options.cacheDir || path.join(outputDir, 'cache');
  const marketType = String(options.marketType || options.market || 'futures').toLowerCase() === 'spot' ? 'spot' : 'futures';
  const riskPct = Math.max(0.001, num(options.riskPct, 0.01));
  const maxSimultaneous = Math.max(1, Math.round(num(options.maxSimultaneous, 3)));
  const maxTradesPerDay = Math.max(1, Math.round(num(options.maxTradesPerDay, 5)));
  const feeRate = num(options.feeRate, 0.001);
  const defaultSlippage = num(options.defaultSlippage, 0.0005);
  const spreadRate = num(options.spreadRate, 0);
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
        cacheDir,
        refresh: options.refresh === true,
        marketType,
        htfStartTime: options.htfStartTime
      });
    markets[market.display] = market;
  }

  const replayTimeline = operationalCadence ? buildOperationalResearchTimeline({ startTime: testStart, endTime: endDecisionTime, marketType }) : buildReplayClockTimeline({
    startTime: testStart,
    endTime: endDecisionTime,
    decisionTimeframe: options.decisionTimeframe || '5m',
    executionTimeframe: managementTimeframe
  });
  const totalDecisionTicks = replayTimeline.filter(item => item.isDecisionTick).length;

  const modeResults = [];
  let totalLookaheadFailures = 0;
  let lastHistoricalContext = null;

  const auditCompare = options.auditCompare === true;
  const auditSampleInterval = Math.max(1, Math.round(num(options.auditSampleInterval, 12)));
  const opportunityAudit = options.opportunityAudit === true;
  const opportunityEntryFillPolicy = options.opportunityEntryFillPolicy || 'limit_touch_strict';
  const targetAuditHorizonCandles = Math.max(1, Math.round(num(options.targetAuditHorizonCandles, 288)));
  const signal15m5mShadowEnabled = options.signal15m5mShadow === true;
  const signal15m5mTtlMinutes = Math.max(5, Math.round(num(options.signal15m5mTtlMinutes, 60)));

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
      spreadRate,
      marketType,
      highSlippageMin,
      highSlippageMax
    });
    const rejected = [];
    const decisions = [];
    let decisionsCount = 0;
    const skippedRejections = new Map();
    const addRejected = record => {
      if (options.evaluateRejectedDiagnostics !== false) rejected.push(buildRejectedRecord(record));
      else skippedRejections.set(record.reasonBlocked, (skippedRejections.get(record.reasonBlocked) || 0) + 1);
    };
    const auditComparisons = [];
    const opportunityAuditRows = [];
    const btcMarket = markets['BTC/USDT'];
    const firstDetectionTime = new Map();
    const lastSeenTime = new Map();
    const watcherPlans = new Map();
    const signal15m5mActive = new Map();
    const signal15m5mTheses = [];
    const signal15m5mTransitions = [];
    const signal15m5mRejected = [];

    const progressStep = Math.max(1, Math.floor(totalDecisionTicks / 20));
    let decisionOrdinal = -1;
    for (const clockTick of replayTimeline) {
      const decisionTime = clockTick.timestamp;
      for (const [displaySymbol, market] of Object.entries(markets)) {
        const justClosedExecutionCandle = (managementTimeframe === '1m' ? market.byClose1m : market.byClose5m).get(decisionTime);
        if (justClosedExecutionCandle) simulator.onCandle(displaySymbol, justClosedExecutionCandle, decisionTime);

        if (signal15m5mShadowEnabled) {
          const active = signal15m5mActive.get(displaySymbol);
          if (active) {
            const closed5m = closedCandlesUntil(market.byTimeframe['5m'], '5m', decisionTime, 50);
            const microTrigger = detectRegimeMicroTrigger(closed5m, active.thesis.direction, {
              result: active.analysis,
              executionPlan: active.plan
            });
            const transition = evaluateSignal5mTrigger({
              thesis: active.thesis,
              candles5m: closed5m,
              microTrigger: {
                ...microTrigger,
                signal: active.thesis.direction
              },
              asOfTime: decisionTime
            });
            if (transition.state !== active.lastState) {
              signal15m5mTransitions.push(transition);
              active.lastState = transition.state;
            }
            if ([
              SIGNAL_15M_5M_STATES.ENTRY_5M_READY,
              SIGNAL_15M_5M_STATES.INVALIDATED,
              SIGNAL_15M_5M_STATES.EXPIRED
            ].includes(transition.state)) {
              signal15m5mActive.delete(displaySymbol);
            }
          }
        }
      }

      if (!clockTick.isDecisionTick) continue;
      decisionOrdinal += 1;

      if (options.progress !== false && (decisionOrdinal === 0 || decisionOrdinal % progressStep === 0)) {
        const completedPct = Math.floor((decisionOrdinal / totalDecisionTicks) * 100);
        console.log(`[LIVE REPLAY] ${mode.label}: ${completedPct}% (${decisionOrdinal}/${totalDecisionTicks} candles de decisao).`);
      }

      // Limpeza de oportunidades expiradas ha mais de 4 horas sem ver o sinal.
      for (const [key, lastTime] of lastSeenTime.entries()) {
        if (decisionTime - lastTime > 4 * 60 * 60 * 1000) {
          firstDetectionTime.delete(key);
          lastSeenTime.delete(key);
        }
      }

      if (decisionSampleStep > 1 && decisionOrdinal % decisionSampleStep !== 0) {
        continue;
      }

      for (const analysisEvent of replayAnalysisEvents(clockTick, { operationalCadence, analysisTargetTimeframe })) {
      for (const [displaySymbol, market] of Object.entries(markets)) {
        if (operationalCadence && analysisEvent.phase === 'trigger' && !watcherPlans.has(`${marketType}:${displaySymbol}`)) continue;
        const historicalProvider = options.marketContextProviders?.[displaySymbol] ||
          options.marketContextProviders?.[market.exchangeSymbol] ||
          options.marketContextProvider || null;
        const historicalContext = historicalProvider?.getSnapshot
          ? await historicalProvider.getSnapshot(decisionTime)
          : null;
        if (historicalContext?.integrity?.lookaheadPass === false) {
          totalLookaheadFailures += 1;
          continue;
        }
        if (historicalContext) lastHistoricalContext = historicalContext;
        const replay = buildReplayInput(market, decisionTime, PRODUCTION_ANALYSIS_LIMITS, historicalContext);
        if (!replay.validation.pass) {
          totalLookaheadFailures += replay.validation.failures.length;
          continue;
        }
        if ((replay.closedByTimeframe['15m'] || []).length < 30 || (replay.closedByTimeframe['1h'] || []).length < 30) {
          continue;
        }

        const btcUnstable = btcExtremeUnstable(btcMarket, decisionTime);
        const btcBias = buildReplayBtcBias(btcMarket, decisionTime);
        let analysis;
        try {
          analysis = await analyzeAsset(displaySymbol, replay.input, 'binance', marketType, analysisEvent.targetTimeframe, {
            ...mode.analysisOptions,
            ...(operationalCadence ? { source: `radar_${analysisEvent.phase}`, useMtfConfluence: true } : {}),
            btcBias,
            historicalCvdSnapshot: historicalContext?.cvdSnapshot || null,
            ...(historicalContext?.orderBookDepth ? { orderBookDepth: historicalContext.orderBookDepth } : {}),
            historicalNewsGuardResult: historicalContext?.newsGuardResult || null,
            historicalSessionSnapshot: historicalContext?.sessionSnapshot || null
          });
        } catch (error) {
          addRejected({
            timestamp: decisionTime,
            symbol: displaySymbol,
            reasonBlocked: `ANALYSIS_ERROR: ${error.message}`,
            filter: 'ANALYSIS_ERROR',
            dataUsedUntil: replay.analysisCandlesMaxTimestamp
          });
          continue;
        }

        // ── AUDIT COMPARE: Run manual mode (1h) analysis for comparison ──
        if (auditCompare && auditSampleInterval > 0 && decisionOrdinal % auditSampleInterval === 0) {
          try {
            const manualAnalysis = await analyzeAsset(displaySymbol, replay.input, 'binance', marketType, '1h', {
              ...mode.analysisOptions,
              btcBias,
              historicalCvdSnapshot: historicalContext?.cvdSnapshot || null,
              ...(historicalContext?.orderBookDepth ? { orderBookDepth: historicalContext.orderBookDepth } : {}),
              historicalNewsGuardResult: historicalContext?.newsGuardResult || null,
              historicalSessionSnapshot: historicalContext?.sessionSnapshot || null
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

        const watcherKey = `${marketType}:${displaySymbol}`;
        const previousPlan = watcherPlans.get(watcherKey) || null;
        const plan = buildExecutionWatcherDecision(analysis, previousPlan, {
          ...mode.watcherOptions,
          phase: analysisEvent.phase,
          decisionTime
        });
        if (plan.state === 'INVALIDATED') watcherPlans.delete(watcherKey);
        else watcherPlans.set(watcherKey, plan);
        const side = getSide(analysis);

        if (signal15m5mShadowEnabled) {
          const existingShadow = signal15m5mActive.get(displaySymbol);
          if (existingShadow && side !== 'NO_TRADE' && existingShadow.thesis.direction !== side) {
            signal15m5mTransitions.push({
              version: existingShadow.thesis.version,
              thesisId: existingShadow.thesis.thesisId,
              symbol: displaySymbol,
              marketType,
              direction: existingShadow.thesis.direction,
              setup: existingShadow.thesis.setup,
              state: SIGNAL_15M_5M_STATES.INVALIDATED,
              reason: 'OPPOSITE_15M_THESIS_DETECTED',
              timestampMs: decisionTime,
              timestamp: iso(decisionTime)
            });
            signal15m5mActive.delete(displaySymbol);
          }

          if (!signal15m5mActive.has(displaySymbol)) {
            const created = createSignal15mThesis({
              analysis,
              executionPlan: plan,
              symbol: displaySymbol,
              marketType,
              timestamp: decisionTime,
              ttlMinutes: signal15m5mTtlMinutes
            });
            if (created.accepted) {
              signal15m5mTheses.push(created.thesis);
              signal15m5mTransitions.push({
                version: created.thesis.version,
                thesisId: created.thesis.thesisId,
                symbol: displaySymbol,
                marketType,
                direction: created.thesis.direction,
                setup: created.thesis.setup,
                state: SIGNAL_15M_5M_STATES.SETUP_15M_DETECTED,
                reason: created.reason,
                timestampMs: decisionTime,
                timestamp: iso(decisionTime)
              });
              signal15m5mActive.set(displaySymbol, {
                thesis: created.thesis,
                analysis,
                plan,
                lastState: SIGNAL_15M_5M_STATES.SETUP_15M_DETECTED
              });
            } else if (side !== 'NO_TRADE') {
              signal15m5mRejected.push({
                timestampMs: decisionTime,
                timestamp: iso(decisionTime),
                symbol: displaySymbol,
                marketType,
                direction: side,
                setup: mapSetup(analysis),
                reason: created.reason
              });
            }
          }
        }

        const triggerSide = side !== 'NO_TRADE'
          ? side
          : normalizeReplaySignal(plan.direction || analysis.earlyMove?.direction || analysis.movementLifecycle?.direction);
        const microCandles = operationalCadence ? replay.closedByTimeframe['5m'] : replay.closedByTimeframe['1m'] || replay.closedByTimeframe['5m'] || [];
        const microTrigger = detectRegimeMicroTrigger(microCandles, triggerSide, {
          result: analysis,
          executionPlan: plan
        });
        const hybridTrigger = buildHybridTriggerDecision(analysis, { signal: triggerSide }, {
          phase: analysisEvent.phase,
          microTrigger,
          marketType,
          ...mode.watcherOptions,
          executionPlan: plan
        });
        analysis.hybridTrigger = {
          ...hybridTrigger,
          replayMicroTimeframe: operationalCadence ? '5m' : replay.closedByTimeframe['1m'] ? '1m' : '5m_proxy'
        };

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
              analysisHistoryPolicy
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
        record.replayPhase = analysisEvent.phase;
        record.targetTimeframe = analysisEvent.targetTimeframe;
        decisionsCount++;
        if (!compactOutput || options.captureDiagnostics !== false) decisions.push(record);

        const resolvedTradeSide = normalizeReplaySignal(analysis.rawSignal || analysis.direction || hybridTrigger.signal || side);
        const wantsTrade = resolvedTradeSide === 'LONG' || resolvedTradeSide === 'SHORT';
        const executionMode = hybridTrigger.allowed ? hybridTrigger.executionMode : 'WATCH';
        const canOpen = simulator.canOpen({ symbol: displaySymbol, timestamp: decisionTime, btcUnstable });
        const entry = num(analysis.entryPrice, num(analysis.tradeStrategy?.plannedEntry, num(analysis.analysisPrice, num(analysis.price))));
        const stopLoss = num(analysis.tradeStrategy?.stopLoss);
        const tps = takeProfitsFrom(analysis);
        const hasProtection = entry > 0 && stopLoss > 0 && tps.length > 0;
        const blockReason = resolveReplayBlockReason({
          canOpen,
          executionMode,
          hasProtection,
          hybridReason: hybridTrigger.reason,
          scoutBlocker: plan.scout?.blockers?.[0],
          watcherReason: plan.reasons?.[0],
          analysisBlocker: analysis.executionBlockers?.[0]
        });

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
              entryFillPolicy: opportunityEntryFillPolicy,
              executionMode,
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
            replayAudit: getAuditTrail(),
            entryFillPolicy: opportunityEntryFillPolicy
          });
          if (!opened.opened) {
            addRejected({
              timestamp: decisionTime,
              symbol: displaySymbol,
              analysis,
              plan,
              reasonBlocked: opened.reason,
              filter: 'SIMULATOR_EXECUTION',
              dataUsedUntil: replay.analysisCandlesMaxTimestamp,
              replayAudit: options.evaluateRejectedDiagnostics === false ? null : getAuditTrail()
            });
          }
        } else if (wantsTrade || plan.candidateReady || plan.scoutCandidate?.ready) {
          addRejected({
            timestamp: decisionTime,
            symbol: displaySymbol,
            analysis,
            plan,
            reasonBlocked: blockReason,
            filter: !canOpen.allowed ? 'RISK_GUARD_SIMULADO' : plan.state,
            dataUsedUntil: replay.analysisCandlesMaxTimestamp,
            replayAudit: options.evaluateRejectedDiagnostics === false ? null : getAuditTrail()
          });
        }
      }
      }
    }
    if (options.progress !== false) {
      console.log(`[LIVE REPLAY] ${mode.label}: 100% (${totalDecisionTicks}/${totalDecisionTicks} candles de decisao).`);
    }

    for (const [displaySymbol, market] of Object.entries(markets)) {
      for (const candle of market.byTimeframe['5m'].filter(c => candleCloseTime(c, '5m') > endDecisionTime).slice(0, 288)) {
        simulator.onCandle(displaySymbol, candle, candleCloseTime(candle, '5m'));
      }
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
    const rejectedSummary = options.evaluateRejectedDiagnostics !== false ? summarizeRejectedForOutput(auditedRejected) : {
      total: [...skippedRejections.values()].reduce((sum, count) => sum + count, 0),
      correct: null, missed: null, unresolved: null, missedEpisodes: null, diagnosticsStatus: 'NOT_EVALUATED',
      topReasons: [...skippedRejections].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count)
    };
    const summary = summarizeTrades(simulator.closedTrades, simulator.equityCurve, simulator.initialCapital);
    const auditTrailSummary = buildAuditTrailSummary(simulator.closedTrades, auditedRejected, compactOutput ? [] : decisions);
    const movementCapture = options.captureDiagnostics === false ? { status: 'NOT_EVALUATED', episodes: [] } : analyzeMovementCapture({
      decisions,
      trades: simulator.closedTrades,
      markets,
      horizonCandles: Math.max(12, Math.round(num(options.captureHorizonCandles, 288))),
      minMovePct: num(options.captureMinMovePct, 0.8)
    });
    const evaluatedSignal15m5mTransitions = signal15m5mShadowEnabled
      ? signal15m5mTransitions.map(transition => {
          if (transition.state !== SIGNAL_15M_5M_STATES.ENTRY_5M_READY || !transition.frozenPlan) return transition;
          const market = markets[transition.symbol];
          if (!market) return transition;
          const futureCandles = market.byTimeframe['5m']
            .filter(candle => candleCloseTime(candle, '5m') > transition.timestampMs)
            .slice(0, targetAuditHorizonCandles);
          return {
            ...transition,
            outcome: evaluateFrozenPlan({
              side: transition.direction,
              entry: transition.shadowEntryPrice,
              stopLoss: transition.frozenPlan.stopLoss,
              takeProfits: transition.frozenPlan.targets,
              futureCandles,
              maxCandles: targetAuditHorizonCandles
            })
          };
        })
      : [];
    modeResults.push({
      key: mode.key,
      label: mode.label,
      observation: mode.observation,
      summary,
      costs: {
        fees: simulator.totalFees,
        slippage: simulator.totalSlippageCost,
        spread: simulator.totalSpreadCost
      },
      orderMetrics: simulator.getOrderMetrics(),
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
      decisionsCount,
      auditTrailSummary,
      equityCurve: simulator.equityCurve,
      auditComparisons,
      opportunityAuditSummary: summarizeOpportunityAudit(opportunityAuditRows),
      opportunityAuditRows: compactOutput ? [] : opportunityAuditRows,
      _opportunityAuditRowsForCsv: opportunityAuditRows,
      signal15m5mShadow: signal15m5mShadowEnabled ? {
        summary: summarizeSignal15m5mShadow({
          theses: signal15m5mTheses,
          transitions: evaluatedSignal15m5mTransitions,
          rejected: signal15m5mRejected
        }),
        ttlMinutes: signal15m5mTtlMinutes,
        theses: compactOutput ? [] : signal15m5mTheses,
        transitions: evaluatedSignal15m5mTransitions,
        rejected: compactOutput ? [] : signal15m5mRejected
      } : null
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
    decisionTimeframe: options.decisionTimeframe || '5m',
    analysisTargetTimeframe,
    executionTimeframe,
    decisionSampleStep,
    marketType,
    riskConfig: {
      initialCapital: 100,
      riskPct,
      maxSimultaneous,
      maxTradesPerDay,
      blockedUtcHours: PRODUCTION_BLOCKED_ENTRY_UTC_HOURS,
      feeRate,
      defaultSlippage,
      spreadRate,
      highSlippageMin,
      highSlippageMax,
      partialModel,
      partialWeights: partialWeightsFor(partialModel) || 'regime_default'
    },
    analysisHistoryPolicy,
    replayParity: {
      watcherStatePersistent: true,
      microTimeframe: operationalCadence ? '5m' : '1m',
      managementTimeframe,
      intrabarPolicy: 'LOWER_TIMEFRAME_WHEN_AVAILABLE_CONSERVATIVE_NEW_STOP_CONFLICTS',
      pipelineMode: operationalCadence ? 'SPOT_MULTI_WATCHER_TRIGGER_5M_FIXED_UNIVERSE' : 'PAIRED_ANALYSIS_PROFILE',
      weeklyTimeframe: '1w',
      derivativesPolicy: lastHistoricalContext?.derivatives?.available
        ? 'HISTORICAL_REAL_AS_OF'
        : 'UNAVAILABLE_NOT_SYNTHESIZED',
      exactProductionTriggerCadence: operationalCadence,
      productionClocks: describeOperationalReplayClocks(marketType),
      gate: buildReplayParityGate(lastHistoricalContext || {
        integrity: { lookaheadPass: totalLookaheadFailures === 0 },
        derivatives: { available: false, orderFlow: { available: false } }
      }, {
        closedCandles: true,
        watcherMulti: operationalCadence,
        trigger5m: operationalCadence,
        ...(options.productionPipelineParity || {})
      })
    },
    replayConfig: options.replayConfig || null,
    experiments: {
      timingReentryCompare: options.timingReentryCompare === true,
      signal15m5mShadow: signal15m5mShadowEnabled,
      signal15m5mTtlMinutes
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
      'entryFillPolicy',
      'entryFilled',
      'entryFillTimestamp',
      'hasProtection',
      'executionMode',
      'wouldBeExecutable',
      'blockedBy',
      'result',
      'targetHit',
      'targetLevel',
      'stopHit',
      'pnlR',
      'pathReturnR',
      'measurementKind',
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
      const filePath = path.join(outputDir, `opportunity_target_audit_${days}d_${mode.key}_${stamp}.csv`);
      writeCsv(filePath, rows, columns);
      opportunityAuditFiles.push(filePath);
      delete mode._opportunityAuditRowsForCsv;
    }
  } else {
    for (const mode of modeResults) delete mode._opportunityAuditRowsForCsv;
  }

  if (auditCompare && allComparisons.length > 0) {
    manualAuditCsvPath = path.join(outputDir, `manual_vs_auto_target_audit_${days}d_${stamp}.csv`);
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
  const evidenceVerdict = getReplayEvidenceVerdict(s, best.label);
  if (evidenceVerdict) return evidenceVerdict;
  const pf = s.profitFactor;
  if (pf >= 1.25 && s.returnPct > 0 && s.maxDrawdownPct <= 12) {
    return `Resultado promissor sem lookahead. Melhor modo: ${best.label}. Ainda exige forward test real antes de dinheiro maior.`;
  }
  if (s.returnPct > 0) {
    return `Lucrou, mas com edge fraco/misto. Melhor modo: ${best.label}. Precisa corrigir filtros, entrada e saida antes de confiar.`;
  }
  return `Nao provou edge no periodo. Melhor modo: ${best.label}, mas o sistema ainda precisa melhorar antes de operar automatico real.`;
}

const DAY_MS = 24 * 60 * 60 * 1000;
