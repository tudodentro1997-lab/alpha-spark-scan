import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { analyzeAsset } from '../services/analysis/index.js';
import { buildExecutionWatcherDecision } from '../services/scanner/executionWatcher.js';
import { TradeSimulator } from './tradeSimulator.js';
import { buildRejectedRecord, evaluateRejectedTrades } from './rejectedTradesAnalyzer.js';
import { TF_MS, candleOpenTime, candleCloseTime, maxClosedCandleCloseTime, validateReplayInput, lookaheadStatus } from './noLookaheadValidator.js';
import { buildMarkdownReport, summarizeByKey, summarizeTrades, buildAuditMarkdownReport, buildRejectedStats, buildSlTpStats, buildErrorClassification } from './performanceReport.js';
import { compareAnalyses, evaluateComparisonOutcome, aggregateComparisons } from './nexusVsManualAuditor.js';

const DEFAULT_SYMBOLS = [
  { display: 'BTC/USDT', alternatives: ['BTCUSDT'] },
  { display: 'ETH/USDT', alternatives: ['ETHUSDT'] },
  { display: 'SOL/USDT', alternatives: ['SOLUSDT'] },
  { display: 'PEPE/USDT', alternatives: ['1000PEPEUSDT', 'PEPEUSDT'] },
  { display: 'AVAX/USDT', alternatives: ['AVAXUSDT'] },
  { display: 'SHIB/USDT', alternatives: ['1000SHIBUSDT', 'SHIBUSDT'] },
];

const TIMEFRAMES = ['5m', '15m', '1h', '4h', '1d'];
const BINANCE_FAPI = 'https://fapi.binance.com/fapi/v1/klines';
const LIMIT = 1500;
const PRODUCTION_ANALYSIS_LIMITS = Object.freeze({
  '5m': 50,
  '15m': 50,
  '1h': 150,
  '4h': 150,
  '1d': 200
});

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function iso(ms) {
  return new Date(ms).toISOString();
}

function cacheName(symbol, timeframe, start, end) {
  return `${symbol}_${timeframe}_${start}_${end}.json`;
}

async function fetchKlines({ exchangeSymbol, timeframe, startTime, endTime, cacheDir, refresh = false }) {
  ensureDir(cacheDir);
  const cacheFile = path.join(cacheDir, cacheName(exchangeSymbol, timeframe, startTime, endTime));
  if (!refresh && fs.existsSync(cacheFile)) {
    return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  }

  const out = [];
  let cursor = startTime;
  let failures = 0;
  while (cursor <= endTime) {
    try {
      const response = await axios.get(BINANCE_FAPI, {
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

async function fetchSymbolMarket({ symbolConfig, startTime, endTime, cacheDir, refresh }) {
  let lastError = null;
  for (const exchangeSymbol of symbolConfig.alternatives) {
    try {
      const byTimeframe = {};
      for (const timeframe of TIMEFRAMES) {
        byTimeframe[timeframe] = await fetchKlines({ exchangeSymbol, timeframe, startTime, endTime, cacheDir, refresh });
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

function buildReplayInput(market, decisionTime, analysisLimits = PRODUCTION_ANALYSIS_LIMITS) {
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

  const derivatives = buildDerivativeProxy(closed5m);
  return {
    input: {
      ticker,
      klines5m: rawByTimeframe['5m'],
      klines15m: rawByTimeframe['15m'],
      klines1h: rawByTimeframe['1h'],
      klines4h: rawByTimeframe['4h'],
      klines1d: rawByTimeframe['1d'],
      klines1w: rawByTimeframe['1d'],
      derivatives
    },
    closedByTimeframe,
    validation: validateReplayInput({ decisionTime, closedByTimeframe }),
    analysisCandlesMaxTimestamp: Math.max(...Object.entries(closedByTimeframe).map(([tf, candles]) => maxClosedCandleCloseTime(candles, tf)))
  };
}

function buildDerivativeProxy(closed5m = []) {
  const recent = closed5m.slice(-48);
  const recent12 = closed5m.slice(-12);
  const volume = recent12.reduce((sum, candle) => sum + num(candle.volume), 0);
  const avgVolume = recent.length ? recent.reduce((sum, candle) => sum + num(candle.volume), 0) / recent.length : 0;
  const delta = recent12.reduce((sum, candle) => {
    const range = Math.max(num(candle.high) - num(candle.low), 1e-12);
    const body = Math.abs(num(candle.close) - num(candle.open));
    return sum + num(candle.volume) * (body / range) * (num(candle.close) >= num(candle.open) ? 1 : -1);
  }, 0);
  const oiBase = 1_000_000 + volume * 10;
  const oiChangePct = avgVolume > 0 ? ((volume / Math.max(avgVolume * 12, 1)) - 1) * 10 : 0;
  return {
    fundingRate: 0,
    openInterest: oiBase,
    openInterestUsd: oiBase,
    oiHistory: [oiBase * 0.97, oiBase * 0.99, oiBase],
    oiChangePct,
    orderFlow: {
      available: true,
      delta,
      volume,
      deltaRatio: volume > 0 ? delta / volume : 0,
      imbalance: volume > avgVolume * 18 ? 0.65 : 0.2
    },
    replayProxy: true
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

function takeProfitsFrom(analysis = {}) {
  return [
    analysis.tradeStrategy?.takeProfit,
    analysis.tradeStrategy?.takeProfit2,
    analysis.tradeStrategy?.takeProfit3
  ].map(Number).filter(value => Number.isFinite(value) && value > 0);
}

function managementStrategyFor(setup, executionMode = 'FULL') {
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

function decisionRecord({ timestamp, symbol, analysis, plan, validation }) {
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
    lookaheadCheck: lookaheadStatus(validation)
  };
}

function modeDefinitions() {
  return [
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
}

export async function runLiveReplayBinance30d(options = {}) {
  const requestedEndTime = Number(options.endTime);
  const now = Number.isFinite(requestedEndTime) && requestedEndTime > 0 ? requestedEndTime : Date.now();
  const decisionStepMs = TF_MS[options.decisionTimeframe || '5m'] || TF_MS['5m'];
  const endDecisionTime = Math.floor(now / decisionStepMs) * decisionStepMs;
  const days = num(options.days, 30);
  const warmupDays = num(options.warmupDays, 30);
  const testStart = endDecisionTime - days * DAY_MS;
  const fetchStart = testStart - warmupDays * DAY_MS;
  const fetchEnd = endDecisionTime - TF_MS['5m'];
  const root = options.root || process.cwd();
  const outputDir = options.outputDir || path.join(root, 'audit_results', 'live_replay_binance_30d');
  const cacheDir = path.join(outputDir, 'cache');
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
      refresh: options.refresh === true
    });
    markets[market.display] = market;
  }

  const decisionsTimeline = [];
  for (let time = testStart + decisionStepMs; time <= endDecisionTime; time += decisionStepMs) {
    decisionsTimeline.push(time);
  }

  const modeResults = [];
  let totalLookaheadFailures = 0;

  const auditCompare = options.auditCompare === true;
  const auditSampleInterval = Math.max(1, Math.round(num(options.auditSampleInterval, 12)));

  for (const mode of modeDefinitions()) {
    if (Array.isArray(options.modes) && !options.modes.includes(mode.key)) continue;
    const simulator = new TradeSimulator({ initialCapital: 100 });
    const rejected = [];
    const decisions = [];
    const auditComparisons = [];
    const btcMarket = markets['BTC/USDT'];

    const progressStep = Math.max(1, Math.floor(decisionsTimeline.length / 20));
    for (let decisionIndex = 0; decisionIndex < decisionsTimeline.length; decisionIndex += 1) {
      const decisionTime = decisionsTimeline[decisionIndex];
      if (options.progress !== false && (decisionIndex === 0 || decisionIndex % progressStep === 0)) {
        const completedPct = Math.floor((decisionIndex / decisionsTimeline.length) * 100);
        console.log(`[LIVE REPLAY] ${mode.label}: ${completedPct}% (${decisionIndex}/${decisionsTimeline.length} candles de decisao).`);
      }
      for (const [displaySymbol, market] of Object.entries(markets)) {
        const justClosed5m = market.byClose5m.get(decisionTime);
        if (justClosed5m) simulator.onCandle(displaySymbol, justClosed5m, decisionTime);
      }

      for (const [displaySymbol, market] of Object.entries(markets)) {
        const replay = buildReplayInput(market, decisionTime);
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
          analysis = await analyzeAsset(displaySymbol, replay.input, 'binance', 'futures', '15m', {
            ...mode.analysisOptions,
            btcBias
          });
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
            const manualAnalysis = await analyzeAsset(displaySymbol, replay.input, 'binance', 'futures', '1h', {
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
            auditComparisons.push(evaluated);
          } catch { /* skip audit comparison on error */ }
        }

        const plan = buildExecutionWatcherDecision(analysis, null, mode.watcherOptions);
        const record = decisionRecord({ timestamp: decisionTime, symbol: displaySymbol, analysis, plan, validation: replay.validation });
        decisions.push(record);

        const side = getSide(analysis);
        const wantsTrade = side === 'LONG' || side === 'SHORT';
        const executionMode = plan.readyToExecute ? 'FULL' : plan.scoutReady ? 'SCOUT' : 'WATCH';
        const canOpen = simulator.canOpen({ symbol: displaySymbol, timestamp: decisionTime, btcUnstable });
        const entry = num(analysis.entryPrice, num(analysis.tradeStrategy?.plannedEntry, num(analysis.analysisPrice, num(analysis.price))));
        const stopLoss = num(analysis.tradeStrategy?.stopLoss);
        const tps = takeProfitsFrom(analysis);
        const hasProtection = entry > 0 && stopLoss > 0 && tps.length > 0;

        if (wantsTrade && executionMode !== 'WATCH' && canOpen.allowed && hasProtection) {
          const setup = record.setup;
          const opened = simulator.openTrade({
            timestamp: decisionTime,
            symbol: displaySymbol,
            side,
            entry,
            stopLoss,
            takeProfits: tps,
            analysis: {
              score: record.score,
              setup: record.setup,
              marketContext: record.marketContext,
              dataUsedUntil: record.dataUsedUntil
            },
            mode: mode.key,
            executionMode,
            sizeMultiplier: plan.positionSizeMultiplier || 1,
            setup,
            reason: record.reason,
            analysisCandlesMaxTimestamp: replay.analysisCandlesMaxTimestamp,
            managementStrategy: managementStrategyFor(setup, executionMode)
          });
          if (!opened.opened) {
            rejected.push(buildRejectedRecord({
              timestamp: decisionTime,
              symbol: displaySymbol,
              analysis,
              plan,
              reasonBlocked: opened.reason,
              filter: 'SIMULATOR_EXECUTION',
              dataUsedUntil: replay.analysisCandlesMaxTimestamp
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
                : plan.scout?.blockers?.[0] || plan.reasons?.[0] || analysis.executionBlockers?.[0] || 'WATCH',
            filter: !canOpen.allowed ? 'RISK_GUARD_SIMULADO' : plan.state,
            dataUsedUntil: replay.analysisCandlesMaxTimestamp
          }));
        }
      }
    }
    if (options.progress !== false) {
      console.log(`[LIVE REPLAY] ${mode.label}: 100% (${decisionsTimeline.length}/${decisionsTimeline.length} candles de decisao).`);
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
    const summary = summarizeTrades(simulator.closedTrades, simulator.equityCurve, simulator.initialCapital);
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
      rejected: auditedRejected,
      decisions,
      equityCurve: simulator.equityCurve,
      auditComparisons
    });
  }

  // ── Build audit data from all mode comparisons ──
  const allComparisons = modeResults.flatMap(m => m.auditComparisons || []);
  const allRejected = modeResults.flatMap(m => m.rejected || []);
  const auditAggregate = aggregateComparisons(allComparisons);
  const auditData = {
    comparisons: allComparisons,
    aggregate: auditAggregate,
    rejectedStats: buildRejectedStats(allRejected),
    slTpStats: buildSlTpStats(allComparisons),
    errorClassification: buildErrorClassification(allComparisons)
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
    analysisHistoryPolicy: {
      source: 'same_limits_as_live_scanner',
      fetchedCandlesPerTimeframe: PRODUCTION_ANALYSIS_LIMITS,
      closedCandlesVisibleToEngine: Object.fromEntries(
        Object.entries(PRODUCTION_ANALYSIS_LIMITS).map(([timeframe, limit]) => [timeframe, limit - 1])
      )
    },
    lookaheadFailures: totalLookaheadFailures,
    modes: modeResults,
    auditData: auditCompare ? auditData : null,
    verdict: buildVerdict(modeResults, totalLookaheadFailures)
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const jsonPath = path.join(outputDir, `live_replay_binance_30d_${stamp}.json`);
  const mdPath = path.join(outputDir, `live_replay_binance_30d_${stamp}.md`);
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
