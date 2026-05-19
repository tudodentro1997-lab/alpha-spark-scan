import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeAsset } from '../analysis/index.js';
import { buildExecutionWatcherDecision } from '../scanner/executionWatcher.js';
import { detectMicroReversalTrigger } from '../scanner/hybridTrigger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../../../..');
const CACHE_DIR = path.join(ROOT, 'backtest_cache');
const OUTPUT_DIR = path.join(ROOT, 'audit_results', 'advanced_operational');

const REQUIRED_ASSETS = [
  { requested: 'BTC/USDT', cache: 'BTC/USDT', real: true },
  { requested: 'ETH/USDT', cache: 'ETH/USDT', real: true },
  { requested: 'SOL/USDT', cache: 'SOL/USDT', real: true },
  { requested: 'DOGE/USDT', cache: 'DOGE/USDT', real: true },
  { requested: 'XRP/USDT', cache: 'XRP/USDT', real: true },
  { requested: 'BNB/USDT', cache: 'BNB/USDT', real: true },
  { requested: 'PEPE/USDT', cache: '1000PEPE/USDT', real: true, note: 'Cache real disponivel como contrato 1000PEPE/USDT.' },
  { requested: 'WIF/USDT', cache: 'WIF/USDT', real: true },
  { requested: 'LINK/USDT', cache: 'LINK/USDT', real: true },
  { requested: 'AVAX/USDT', cache: 'AVAX/USDT', real: true },
];

const TIMEFRAMES = ['5m', '15m', '1h', '4h'];
const TF_MS = { '1m': 60000, '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };
const TF_MIN_BARS = { '5m': 420, '15m': 260, '1h': 180, '4h': 90 };
const TF_MAX_HOLD = { '5m': 96, '15m': 72, '1h': 48, '4h': 30 };
const TF_STRIDE = { '5m': 36, '15m': 24, '1h': 8, '4h': 3 };
const MAX_POINTS_PER_ASSET_TF = Number(process.env.ADV_AUDIT_MAX_POINTS || 70);
const INITIAL_BALANCE = 10000;

const COST_SCENARIOS = {
  low: { fee: 0.00025, slippage: 0.00015, spread: 0.0001, delayCandles: 1 },
  realistic: { fee: 0.0004, slippage: 0.0005, spread: 0.00025, delayCandles: 1 },
  aggressive: { fee: 0.0007, slippage: 0.0012, spread: 0.0006, delayCandles: 2 },
};

const ENGINES = ['manual', 'automatic', 'nexus'];
const REGIME_SCENARIOS = [
  'strong_uptrend',
  'strong_downtrend',
  'trend_continuation',
  'top_reversal',
  'bottom_reversal',
  'clean_range',
  'dirty_chop',
  'true_breakout',
  'bull_trap',
  'bear_trap',
  'squeeze_before_expansion',
  'pump',
  'dump',
  'weak_move_low_volume',
  'strong_move_high_volume',
  'perfect_retest',
  'failed_retest',
  'institutional_absorption',
  'trend_exhaustion',
  'liquidity_sweep_reversal',
];

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function symbolKey(symbol) {
  return symbol.replace('/', '_');
}

function parseCacheName(fileName, symbol, timeframe) {
  const prefix = `${symbolKey(symbol)}_${timeframe}_`;
  if (!fileName.startsWith(prefix) || !fileName.endsWith('.json')) return null;
  const [start, end] = fileName.slice(prefix.length, -5).split('_').map(Number);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return { fileName, start, end };
}

function findCacheFile(symbol, timeframe) {
  if (!fs.existsSync(CACHE_DIR)) return null;
  const matches = fs.readdirSync(CACHE_DIR)
    .map(fileName => parseCacheName(fileName, symbol, timeframe))
    .filter(Boolean)
    .sort((a, b) => (b.end - b.start) - (a.end - a.start));
  return matches[0] || null;
}

function loadCachedCandles(symbol, timeframe, days = 90) {
  const entry = findCacheFile(symbol, timeframe);
  if (!entry) return { candles: [], source: null };
  const raw = JSON.parse(fs.readFileSync(path.join(CACHE_DIR, entry.fileName), 'utf8'));
  const end = raw[raw.length - 1]?.time ?? entry.end;
  const start = end - days * TF_MS['1d'];
  const candles = raw
    .filter(k => Number(k.time) >= start && Number(k.time) <= end)
    .map(normalizeCandle)
    .filter(Boolean);
  return { candles, source: entry.fileName, start, end };
}

function normalizeCandle(k) {
  const candle = {
    time: Number(k.time ?? k.openTime ?? k.timestamp),
    openTime: Number(k.openTime ?? k.time ?? k.timestamp),
    open: Number(k.open),
    high: Number(k.high),
    low: Number(k.low),
    close: Number(k.close),
    volume: Number(k.volume || 0),
  };
  return [candle.time, candle.open, candle.high, candle.low, candle.close, candle.volume].every(Number.isFinite)
    ? candle
    : null;
}

function buildDailyFromIntraday(candles = []) {
  const byDay = new Map();
  for (const candle of candles) {
    const day = new Date(candle.time).toISOString().slice(0, 10);
    const existing = byDay.get(day);
    if (!existing) {
      byDay.set(day, {
        time: Date.parse(`${day}T00:00:00Z`),
        openTime: Date.parse(`${day}T00:00:00Z`),
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
      });
    } else {
      existing.high = Math.max(existing.high, candle.high);
      existing.low = Math.min(existing.low, candle.low);
      existing.close = candle.close;
      existing.volume += candle.volume;
    }
  }
  return [...byDay.values()].sort((a, b) => a.time - b.time);
}

function sliceToTime(candles, time) {
  const idx = candles.findIndex(k => k.time > time);
  return idx === -1 ? candles : candles.slice(0, idx);
}

function indexAtOrBefore(candles, time) {
  let lo = 0;
  let hi = candles.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (candles[mid].time <= time) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

function average(values) {
  const clean = values.map(Number).filter(Number.isFinite);
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : 0;
}

function atr(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length < period + 2) return 0;
  const tr = [];
  for (let i = 1; i < candles.length; i += 1) {
    const c = candles[i];
    const p = candles[i - 1];
    tr.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
  }
  return average(tr.slice(-period));
}

function calcBtcBias(btcData, time) {
  if (!btcData) return null;
  const trend = (candles) => {
    const sample = sliceToTime(candles, time).slice(-30);
    if (sample.length < 20) return 'neutral';
    const ema = average(sample.slice(-20).map(k => k.close));
    return sample[sample.length - 1].close > ema ? 'bullish' : 'bearish';
  };
  return { trend1h: trend(btcData['1h'] || []), trend4h: trend(btcData['4h'] || []) };
}

function getAnalysisData(assetSymbol, allTf, currentTime, btcData) {
  const h1 = sliceToTime(allTf['1h'] || [], currentTime);
  const last = h1[h1.length - 1] || sliceToTime(allTf['5m'] || [], currentTime).at(-1);
  return {
    ticker: {
      lastPrice: last?.close || 0,
      priceChangePercent: 0,
      quoteVolume: last?.volume || 0,
    },
    klines5m: sliceToTime(allTf['5m'] || [], currentTime),
    klines15m: sliceToTime(allTf['15m'] || [], currentTime),
    klines1h: h1,
    klines4h: sliceToTime(allTf['4h'] || [], currentTime),
    klines1d: sliceToTime(allTf['1d'] || [], currentTime),
    derivatives: { fundingRate: 0, openInterest: 0, openInterestUsd: 0, oiHistory: [], oiChangePct: 0 },
    btcBias: calcBtcBias(btcData, currentTime),
    symbol: assetSymbol,
  };
}

function getDirection(analysis) {
  if (analysis?.rawSignal === 'LONG' || analysis?.rawSignal === 'SHORT') return analysis.rawSignal;
  const directional = analysis?.directionalDecision?.signal;
  if (directional === 'LONG' || directional === 'SHORT') return directional;
  const mtf = analysis?.multiTimeframeComposite?.direction;
  if (mtf === 'LONG' || mtf === 'SHORT') return mtf;
  return 'NO_TRADE';
}

function getAuditScore(analysis) {
  return Math.max(
    Number(analysis?.confidenceScore || analysis?.score100 || 0),
    Number(analysis?.directionalDecision?.selectedScore || 0),
    Number(analysis?.multiTimeframeComposite?.confidence || 0)
  );
}

function costAdjustedEntry(open, direction, costs) {
  const adverse = costs.slippage + costs.spread / 2;
  return direction === 'LONG' ? open * (1 + adverse) : open * (1 - adverse);
}

function exitWithCost(price, direction, costs) {
  const adverse = costs.slippage + costs.spread / 2;
  return direction === 'LONG' ? price * (1 - adverse) : price * (1 + adverse);
}

function inferStopsTargets(analysis, candles, currentIndex, direction, entry) {
  const strategy = analysis?.tradeStrategy || {};
  const recent = candles.slice(Math.max(0, currentIndex - 60), currentIndex + 1);
  const riskUnit = Math.max(atr(recent, 14), entry * 0.006);
  let stop = Number(strategy.stopLoss);
  if (!Number.isFinite(stop) || stop <= 0 || (direction === 'LONG' && stop >= entry) || (direction === 'SHORT' && stop <= entry)) {
    stop = direction === 'LONG' ? entry - riskUnit : entry + riskUnit;
  }
  const risk = Math.abs(entry - stop);
  const fallbackTp = (r) => direction === 'LONG' ? entry + risk * r : entry - risk * r;
  const targets = [
    Number(strategy.takeProfit),
    Number(strategy.takeProfit2),
    Number(strategy.takeProfit3),
  ].map((tp, index) => {
    const fallback = fallbackTp(index === 0 ? 1.2 : index === 1 ? 2 : 3);
    if (!Number.isFinite(tp) || tp <= 0) return fallback;
    if (direction === 'LONG' && tp <= entry) return fallback;
    if (direction === 'SHORT' && tp >= entry) return fallback;
    return tp;
  });
  return { stop, targets, risk };
}

function simulateTrade({ analysis, candles, currentIndex, timeframe, direction, costs, layered = false }) {
  const entryIndex = currentIndex + costs.delayCandles;
  const entryCandle = candles[entryIndex];
  if (!entryCandle || direction === 'NO_TRADE') return null;
  const entry = costAdjustedEntry(entryCandle.open ?? entryCandle.close, direction, costs);
  const { stop, targets, risk } = inferStopsTargets(analysis, candles, currentIndex, direction, entry);
  if (!Number.isFinite(risk) || risk <= 0) return null;

  const maxHold = TF_MAX_HOLD[timeframe] || 48;
  const feePenaltyR = ((entry * costs.fee * 2) / risk);
  const fills = layered
    ? [{ weight: 0.3, entryR: 0, active: true }, { weight: 0.3, entryR: 0.5, active: false }, { weight: 0.4, entryR: 1, active: false }]
    : [{ weight: 1, entryR: 0, active: true }];
  const targetWeights = [{ r: 1, weight: 0.4 }, { r: 2, weight: 0.3 }, { r: 3, weight: 0.3 }];
  let activeWeight = fills.filter(f => f.active).reduce((sum, f) => sum + f.weight, 0);
  let realizedR = 0;
  let bestR = 0;
  let worstR = 0;
  let hit = 'TIME';
  let exitPrice = entry;
  let exitTime = entryCandle.time;
  const activated = ['initial'];

  for (let i = entryIndex; i < Math.min(candles.length, entryIndex + maxHold); i += 1) {
    const c = candles[i];
    const highR = direction === 'LONG' ? (c.high - entry) / risk : (entry - c.low) / risk;
    const lowR = direction === 'LONG' ? (c.low - entry) / risk : (entry - c.high) / risk;
    bestR = Math.max(bestR, highR);
    worstR = Math.min(worstR, lowR);

    if (layered) {
      for (const fill of fills) {
        if (!fill.active && highR >= fill.entryR) {
          fill.active = true;
          activeWeight += fill.weight;
          activated.push(`layer_${fill.entryR}R`);
        }
      }
    }

    if (lowR <= -1 && activeWeight > 0) {
      realizedR += activeWeight * -1;
      hit = 'SL';
      exitPrice = stop;
      exitTime = c.time;
      activeWeight = 0;
      break;
    }

    for (const target of targetWeights) {
      if (highR >= target.r && activeWeight > 0) {
        const closeWeight = Math.min(activeWeight, target.weight);
        realizedR += closeWeight * target.r;
        activeWeight -= closeWeight;
        hit = `TP${target.r}`;
        exitPrice = targets[target.r - 1] || (direction === 'LONG' ? entry + risk * target.r : entry - risk * target.r);
        exitTime = c.time;
      }
    }

    if (activeWeight <= 0.0001) break;
  }

  if (activeWeight > 0) {
    const last = candles[Math.min(candles.length - 1, entryIndex + maxHold - 1)] || entryCandle;
    const mark = direction === 'LONG' ? (last.close - entry) / risk : (entry - last.close) / risk;
    realizedR += activeWeight * Math.max(-1, Math.min(3, mark));
    exitPrice = last.close;
    exitTime = last.time;
  }

  const costPenalty = feePenaltyR * fills.filter(f => f.active).reduce((sum, f) => sum + f.weight, 0);
  const netR = realizedR - costPenalty;
  const exitNet = exitWithCost(exitPrice, direction, costs);
  return {
    entry,
    stop,
    takeProfit1: targets[0],
    takeProfit2: targets[1],
    takeProfit3: targets[2],
    exitPrice: exitNet,
    entryTime: entryCandle.time,
    exitTime,
    hit,
    resultR: Number(netR.toFixed(3)),
    resultPct: Number((((exitNet - entry) / entry) * (direction === 'LONG' ? 1 : -1) * 100).toFixed(3)),
    bestR: Number(bestR.toFixed(3)),
    worstR: Number(worstR.toFixed(3)),
    durationBars: Math.max(1, Math.round((exitTime - entryCandle.time) / TF_MS[timeframe])),
    layered,
    activated,
  };
}

function classifyTiming(result) {
  if (!result) return 'not_executed';
  if (result.worstR <= -0.65 && result.bestR >= 1.2) return 'early_or_poor_stop';
  if (result.bestR < 0.8 && result.resultR < 0) return 'bad_from_origin';
  if (result.resultR > 0 && result.worstR > -0.25) return 'well_timed';
  return 'acceptable';
}

function classifyEngineDecision(engine, analysis, watcher) {
  const direction = getDirection(analysis);
  const score = getAuditScore(analysis);
  const blockers = analysis?.executionBlockers || [];
  const stage = String(analysis?.signalStage || 'NEUTRAL');
  const mtf = analysis?.multiTimeframeComposite || {};
  const hasTradablePattern = (analysis?.detectedPatterns || []).some(p => p.tradable === true && p.direction === direction);
  const hasConfirmedCandle = (analysis?.detectedCandlesticks || []).some(p => p.confirmed === true && p.direction === direction);
  const noHardBlock = blockers.length === 0 && !analysis?.blockedByGuard;

  if (engine === 'manual') {
    const contextual = direction !== 'NO_TRADE' && score >= 52 && mtf.opposingPct <= 55;
    return {
      execute: contextual && (stage !== 'NEUTRAL') && (hasTradablePattern || hasConfirmedCandle || score >= 58),
      stage: contextual ? 'Entrada liberada' : score >= 50 ? 'Oportunidade monitorada' : 'Ignorada',
      aggression: score >= 82 ? 'conservadora' : score >= 72 ? 'moderada' : 'agressiva',
      reason: contextual ? 'manual_context_score_pattern_or_candle' : blockers[0] || 'manual_filters_not_met',
    };
  }

  if (engine === 'automatic') {
    return {
      execute: direction !== 'NO_TRADE' && score >= 62 && stage !== 'NEUTRAL',
      stage: score >= 70 ? 'Setup confirmado' : score >= 55 ? 'Oportunidade monitorada' : 'Ignorada',
      aggression: 'conservadora',
      reason: noHardBlock ? 'automatic_strict_execution_gate' : blockers[0],
    };
  }

  const state = watcher?.state || 'WATCHING';
  const nexusAction = score < 50
    ? 'Ignorar'
    : score < 65
      ? 'Watchlist'
      : score < 75
        ? 'Entrada agressiva pequena'
        : score < 85
          ? 'Entrada moderada'
          : 'Entrada forte/conservadora';
  const flexibleStates = ['READY_TO_EXECUTE', 'WAIT_RETEST', 'WAIT_ACCEPTANCE', 'WATCHING', 'WAIT_BREAK', 'WAIT_VOLUME', 'WAIT_RR'];
  return {
    execute: direction !== 'NO_TRADE' && score >= 55 && flexibleStates.includes(state),
    stage: score >= 65 ? 'Entrada liberada' : score >= 50 ? 'Oportunidade monitorada' : 'Ignorada',
    aggression: score >= 85 ? 'conservadora' : score >= 75 ? 'moderada' : 'agressiva',
    reason: watcher?.reasons?.[0] || nexusAction,
    nexusAction,
    watcherState: state,
  };
}

function classifyError(trade) {
  if (trade.resultR >= 0) return null;
  const regime = String(trade.regime || '').toLowerCase();
  if (trade.timing === 'early_or_poor_stop') return 'erro de timing';
  if (/range|chop|lateral/.test(regime)) return 'erro de contexto';
  if (trade.patternVisualOnly) return 'padrão visual sem valor';
  if (trade.exitReason === 'SL' && trade.bestR > 1) return 'erro de take profit';
  if (trade.score < 70) return 'entrada antecipada';
  if (trade.mtfConflict) return 'erro multi-timeframe';
  return 'trade evitável';
}

function findMissedOpportunity({ analysis, candles, currentIndex, timeframe, costs }) {
  const recent = candles.slice(Math.max(0, currentIndex - 60), currentIndex + 1);
  const current = candles[currentIndex];
  if (!current) return null;
  const risk = Math.max(atr(recent, 14), current.close * 0.006);
  const future = candles.slice(currentIndex + 1, currentIndex + 1 + (TF_MAX_HOLD[timeframe] || 48));
  if (future.length < 5) return null;
  const longBest = Math.max(...future.map(k => k.high)) - current.close;
  const longWorst = current.close - Math.min(...future.map(k => k.low));
  const shortBest = current.close - Math.min(...future.map(k => k.low));
  const shortWorst = Math.max(...future.map(k => k.high)) - current.close;
  const longR = longBest / risk;
  const shortR = shortBest / risk;
  const direction = longR >= shortR ? 'LONG' : 'SHORT';
  const bestR = Math.max(longR, shortR) - ((current.close * (costs.fee * 2 + costs.slippage + costs.spread)) / risk);
  const adverseR = direction === 'LONG' ? longWorst / risk : shortWorst / risk;
  if (bestR < 1.4 || adverseR > 1.4) return null;

  const score = getAuditScore(analysis);
  const reason = (() => {
    if (getDirection(analysis) === 'NO_TRADE') return 'padrão não reconhecido';
    if (score < 65) return 'score baixo demais';
    if ((analysis?.multiTimeframeComposite?.opposingPct || 0) > 35) return 'conflito MTF exagerado';
    if ((analysis?.executionBlockers || []).length) return 'filtro rigoroso demais';
    if (String(analysis?.signalStage || '').toUpperCase() !== 'EXECUTABLE') return 'confirmação atrasada';
    return 'entrada perdida por delay';
  })();

  return {
    direction,
    potentialR: Number(bestR.toFixed(2)),
    reason,
    motorSignal: getDirection(analysis),
    score,
  };
}

function buildTradeRecord({ source, asset, cacheSymbol, timeframe, engine, analysis, decision, watcher, tradeA, tradeB, costsName, costs, currentTime }) {
  const direction = getDirection(analysis);
  const patterns = analysis?.detectedPatterns || [];
  const candles = analysis?.detectedCandlesticks || [];
  const mainPattern = patterns.find(p => p.direction === direction) || patterns[0] || null;
  const mainCandle = candles.find(p => p.direction === direction) || candles[0] || null;
  const result = tradeA;
  const trade = {
    source,
    asset,
    cacheSymbol,
    timeframe,
    motor: engine,
    type: direction,
    setup: analysis?.setupType || analysis?.setup?.name || 'N/A',
    chartPattern: mainPattern?.name || 'N/A',
    patternConfirmed: mainPattern?.confirmed === true,
    patternTradable: mainPattern?.tradable === true,
    patternVisualOnly: mainPattern ? mainPattern.tradable !== true : false,
    candleTrigger: mainCandle?.name || 'N/A',
    candleConfirmed: mainCandle?.confirmed === true,
    indicatorsUsed: (analysis?.indicators || []).map(i => i.name).join(', '),
    regime: analysis?.marketRegime?.dominantRegime || analysis?.smartMoneyData?.regime || 'UNKNOWN',
    regimeAction: analysis?.marketRegime?.action || null,
    btcContext: analysis?.guards?.btcRiskOff?.reason || 'neutral_or_base_btc',
    mtfContext: analysis?.multiTimeframeComposite?.agreement || 'unknown',
    mtfConflict: (analysis?.multiTimeframeComposite?.opposingPct || 0) > 35,
    entryPrice: result.entry,
    stopLoss: result.stop,
    takeProfit1: result.takeProfit1,
    takeProfit2: result.takeProfit2,
    takeProfit3: result.takeProfit3,
    resultR: result.resultR,
    layeredResultR: tradeB?.resultR ?? null,
    resultPct: result.resultPct,
    exitReason: result.hit,
    timeInTradeBars: result.durationBars,
    entryReason: decision.reason,
    exitReasonDetail: result.hit,
    timeframeConflict: (analysis?.multiTimeframeComposite?.opposingPct || 0) > 35,
    entryStyle: decision.aggression,
    avoidable: result.resultR < 0 && (decision.aggression === 'agressiva' || (analysis?.executionBlockers || []).length > 0),
    goodTradeBadExecution: result.resultR < 0 && result.bestR >= 1,
    badFromOrigin: result.resultR < 0 && result.bestR < 0.8,
    timing: classifyTiming(result),
    errorCategory: null,
    score: getAuditScore(analysis),
    signalStage: analysis?.signalStage || null,
    nexusAction: decision.nexusAction || null,
    watcherState: watcher?.state || null,
    watcherReason: watcher?.reasons?.[0] || null,
    costsName,
    costs,
    analysisTime: currentTime,
    entryTime: result.entryTime,
    exitTime: result.exitTime,
  };
  trade.errorCategory = classifyError(trade);
  return trade;
}

function initMetrics() {
  return {
    trades: 0,
    wins: 0,
    losses: 0,
    breakeven: 0,
    grossR: 0,
    grossWinR: 0,
    grossLossR: 0,
    layeredGrossR: 0,
    falsePositives: 0,
    falseNegatives: 0,
    earlySignals: 0,
    lateSignals: 0,
    avoidableTrades: 0,
    correctlyAvoided: 0,
    missed: 0,
  };
}

function addMetric(acc, trade) {
  acc.trades += 1;
  acc.grossR += trade.resultR;
  acc.layeredGrossR += Number(trade.layeredResultR || 0);
  if (trade.resultR > 0) {
    acc.wins += 1;
    acc.grossWinR += trade.resultR;
  } else if (trade.resultR < 0) {
    acc.losses += 1;
    acc.grossLossR += Math.abs(trade.resultR);
    acc.falsePositives += 1;
    if (trade.avoidable) acc.avoidableTrades += 1;
  } else {
    acc.breakeven += 1;
  }
  if (trade.timing === 'early_or_poor_stop') acc.earlySignals += 1;
  if (trade.signalStage !== 'EXECUTABLE' && trade.resultR > 0) acc.lateSignals += 1;
}

function finalizeMetrics(m) {
  const trades = m.trades || 0;
  return {
    ...m,
    winRate: trades ? Number(((m.wins / trades) * 100).toFixed(2)) : 0,
    profitFactor: m.grossLossR > 0 ? Number((m.grossWinR / m.grossLossR).toFixed(2)) : (m.grossWinR > 0 ? Infinity : 0),
    expectancyR: trades ? Number((m.grossR / trades).toFixed(3)) : 0,
    netR: Number(m.grossR.toFixed(2)),
    layeredNetR: Number(m.layeredGrossR.toFixed(2)),
  };
}

function groupBy(records, keyFn) {
  const map = new Map();
  for (const record of records) {
    const key = keyFn(record) || 'N/A';
    if (!map.has(key)) map.set(key, initMetrics());
    addMetric(map.get(key), record);
  }
  return Object.fromEntries([...map.entries()].map(([key, metrics]) => [key, finalizeMetrics(metrics)]));
}

function buildEquityCurve(trades, riskPerTrade = 0.01) {
  let equity = INITIAL_BALANCE;
  let peak = equity;
  let maxDrawdown = 0;
  const curve = [{ index: 0, equity, drawdownPct: 0 }];
  const ordered = [...trades].sort((a, b) => a.exitTime - b.exitTime);
  ordered.forEach((trade, index) => {
    equity += equity * riskPerTrade * trade.resultR;
    peak = Math.max(peak, equity);
    const drawdownPct = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
    maxDrawdown = Math.max(maxDrawdown, drawdownPct);
    curve.push({ index: index + 1, time: trade.exitTime, equity: Number(equity.toFixed(2)), drawdownPct: Number(drawdownPct.toFixed(2)) });
  });
  return { curve, maxDrawdown: Number(maxDrawdown.toFixed(2)), finalEquity: Number(equity.toFixed(2)), netPct: Number((((equity - INITIAL_BALANCE) / INITIAL_BALANCE) * 100).toFixed(2)) };
}

function loadRealAssetData(asset) {
  const loaded = {};
  const sources = {};
  for (const tf of TIMEFRAMES) {
    const { candles, source } = loadCachedCandles(asset.cache, tf, 90);
    loaded[tf] = candles;
    sources[tf] = source;
  }
  loaded['1d'] = buildDailyFromIntraday(loaded['1h'] || []);
  const missing = TIMEFRAMES.filter(tf => !loaded[tf]?.length);
  return { loaded, sources, missing };
}

function makeSeed(seedText) {
  let seed = 2166136261;
  for (const ch of seedText) {
    seed ^= ch.charCodeAt(0);
    seed = Math.imul(seed, 16777619);
  }
  return () => {
    seed += 0x6D2B79F5;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function syntheticParams(regime, i, count) {
  const p = i / Math.max(1, count - 1);
  const base = {
    strong_uptrend: { drift: 0.0018, vol: 0.006, volume: 1.4 },
    strong_downtrend: { drift: -0.0018, vol: 0.006, volume: 1.4 },
    trend_continuation: { drift: p < 0.45 ? 0.0012 : p < 0.65 ? -0.0006 : 0.0015, vol: 0.005, volume: 1.2 },
    top_reversal: { drift: p < 0.48 ? 0.0014 : -0.0021, vol: 0.007, volume: p > 0.45 ? 1.8 : 1.1 },
    bottom_reversal: { drift: p < 0.48 ? -0.0014 : 0.0021, vol: 0.007, volume: p > 0.45 ? 1.8 : 1.1 },
    clean_range: { drift: Math.sin(p * Math.PI * 8) * 0.0006, vol: 0.0028, volume: 0.8 },
    dirty_chop: { drift: Math.sin(p * Math.PI * 17) * 0.001, vol: 0.008, volume: 1.0 },
    true_breakout: { drift: p < 0.55 ? 0 : 0.0024, vol: p < 0.55 ? 0.002 : 0.006, volume: p < 0.55 ? 0.7 : 2.1 },
    bull_trap: { drift: p < 0.5 ? 0 : p < 0.6 ? 0.0032 : -0.0028, vol: 0.008, volume: p > 0.5 ? 2.0 : 0.8 },
    bear_trap: { drift: p < 0.5 ? 0 : p < 0.6 ? -0.0032 : 0.0028, vol: 0.008, volume: p > 0.5 ? 2.0 : 0.8 },
    squeeze_before_expansion: { drift: p < 0.65 ? 0.0001 : 0.0025, vol: p < 0.65 ? 0.0013 : 0.006, volume: p < 0.65 ? 0.55 : 2.2 },
    pump: { drift: p > 0.35 && p < 0.55 ? 0.006 : -0.0002, vol: 0.009, volume: p > 0.35 && p < 0.55 ? 3.5 : 1.0 },
    dump: { drift: p > 0.35 && p < 0.55 ? -0.006 : 0.0002, vol: 0.009, volume: p > 0.35 && p < 0.55 ? 3.5 : 1.0 },
    weak_move_low_volume: { drift: 0.0006, vol: 0.003, volume: 0.45 },
    strong_move_high_volume: { drift: 0.0016, vol: 0.006, volume: 2.0 },
    perfect_retest: { drift: p < 0.45 ? 0 : p < 0.58 ? 0.0025 : p < 0.7 ? -0.0009 : 0.0017, vol: 0.0045, volume: p > 0.45 ? 1.7 : 0.8 },
    failed_retest: { drift: p < 0.45 ? 0 : p < 0.58 ? 0.0025 : -0.0018, vol: 0.006, volume: p > 0.45 ? 1.6 : 0.8 },
    institutional_absorption: { drift: p < 0.6 ? -0.0007 : 0.0015, vol: 0.006, volume: p > 0.4 && p < 0.65 ? 2.2 : 1.0 },
    trend_exhaustion: { drift: p < 0.55 ? 0.0018 : 0.0001, vol: p < 0.55 ? 0.005 : 0.009, volume: p > 0.55 ? 1.8 : 1.0 },
    liquidity_sweep_reversal: { drift: p < 0.48 ? -0.0008 : p < 0.54 ? -0.0035 : 0.0022, vol: 0.007, volume: p > 0.45 ? 2.3 : 1.0 },
  };
  return base[regime] || base.dirty_chop;
}

function generateSyntheticCandles(regime, timeframe, startPrice = 100, count = 520) {
  const rand = makeSeed(`${regime}_${timeframe}`);
  const candles = [];
  let close = startPrice;
  const start = Date.parse('2026-01-01T00:00:00Z');
  for (let i = 0; i < count; i += 1) {
    const { drift, vol, volume } = syntheticParams(regime, i, count);
    const shock = (rand() - 0.5) * vol;
    const open = close;
    close = Math.max(0.00001, close * (1 + drift + shock));
    const range = Math.max(Math.abs(close - open), open * (vol * (0.4 + rand())));
    const high = Math.max(open, close) + range * (0.25 + rand() * 0.75);
    const low = Math.min(open, close) - range * (0.25 + rand() * 0.75);
    candles.push({
      time: start + i * TF_MS[timeframe],
      openTime: start + i * TF_MS[timeframe],
      open,
      high,
      low: Math.max(0.00001, low),
      close,
      volume: 100000 * volume * (0.6 + rand() * 0.8),
      expectedRegime: regime,
    });
  }
  return candles;
}

function buildSyntheticDataset(regime) {
  const data = {};
  for (const tf of TIMEFRAMES) data[tf] = generateSyntheticCandles(regime, tf, 100, 520);
  data['1d'] = generateSyntheticCandles(regime, '1d', 100, 180);
  return data;
}

async function auditDataset({ source, asset, cacheSymbol, allTf, btcData, expectedRegime = null, maxPoints = MAX_POINTS_PER_ASSET_TF }) {
  const trades = [];
  const missed = [];
  const stageCounters = {};
  const opportunityCounters = {};
  const costsName = 'realistic';
  const costs = COST_SCENARIOS[costsName];

  for (const timeframe of TIMEFRAMES) {
    const candles = allTf[timeframe] || [];
    const minBars = TF_MIN_BARS[timeframe] || 100;
    if (candles.length < minBars + 20) continue;
    const stride = TF_STRIDE[timeframe] || 10;
    const indices = [];
    for (let i = minBars; i < candles.length - (TF_MAX_HOLD[timeframe] || 48) - 3; i += stride) indices.push(i);
    const step = Math.max(1, Math.floor(indices.length / maxPoints));
    const sampled = indices.filter((_, idx) => idx % step === 0).slice(0, maxPoints);

    for (const currentIndex of sampled) {
      const current = candles[currentIndex];
      const analysisInput = getAnalysisData(cacheSymbol, allTf, current.time, btcData);
      const analysis = await analyzeAsset(cacheSymbol, analysisInput, 'binance', 'futures', timeframe, {
        skipAI: true,
        backtestMode: true,
        requestedTimeframe: timeframe,
        manualSelectedTimeframe: timeframe,
        btcBias: analysisInput.btcBias,
        source: 'advanced_operational_audit',
      });
      const direction = getDirection(analysis);
      const micro = detectMicroReversalTrigger(analysisInput.klines5m, direction);
      const watcher = buildExecutionWatcherDecision(analysis, null, { alphaEntryScore: 85, microTrigger: micro });
      const keyBase = `${source}:${asset}:${timeframe}`;
      opportunityCounters[keyBase] = (opportunityCounters[keyBase] || 0) + 1;

      let anyExecuted = false;
      for (const engine of ENGINES) {
        const decision = classifyEngineDecision(engine, analysis, watcher);
        stageCounters[`${engine}:${decision.stage}`] = (stageCounters[`${engine}:${decision.stage}`] || 0) + 1;
        if (!decision.execute) continue;

        const tradeA = simulateTrade({ analysis, candles, currentIndex, timeframe, direction, costs, layered: false });
        const tradeB = simulateTrade({ analysis, candles, currentIndex, timeframe, direction, costs, layered: true });
        if (!tradeA) continue;
        anyExecuted = true;
        const record = buildTradeRecord({
          source,
          asset,
          cacheSymbol,
          timeframe,
          engine,
          analysis,
          decision,
          watcher,
          tradeA,
          tradeB,
          costsName,
          costs,
          currentTime: current.time,
        });
        if (expectedRegime) record.expectedRegime = expectedRegime;
        trades.push(record);
      }

      if (!anyExecuted) {
        const missedOpportunity = findMissedOpportunity({ analysis, candles, currentIndex, timeframe, costs });
        if (missedOpportunity) {
          missed.push({
            source,
            asset,
            cacheSymbol,
            timeframe,
            time: current.time,
            price: current.close,
            regime: analysis?.marketRegime?.dominantRegime || expectedRegime || 'UNKNOWN',
            expectedRegime,
            ...missedOpportunity,
          });
        }
      }
    }
  }

  return { trades, missed, stageCounters, opportunityCounters };
}

function summarize(records, missed, stageCounters) {
  const overall = finalizeMetrics(records.reduce((acc, trade) => {
    addMetric(acc, trade);
    return acc;
  }, initMetrics()));
  overall.missedOpportunities = missed.length;
  overall.totalPotentialMissedR = Number(missed.reduce((sum, item) => sum + Number(item.potentialR || 0), 0).toFixed(2));
  const equity = buildEquityCurve(records);
  return {
    overall: { ...overall, maxDrawdownPct: equity.maxDrawdown, finalEquity: equity.finalEquity, netPct: equity.netPct },
    byMotor: groupBy(records, r => r.motor),
    byAsset: groupBy(records, r => r.asset),
    byTimeframe: groupBy(records, r => r.timeframe),
    byPattern: groupBy(records, r => r.chartPattern),
    byCandlestick: groupBy(records, r => r.candleTrigger),
    byRegime: groupBy(records, r => r.expectedRegime || r.regime),
    byError: Object.fromEntries(Object.entries(groupBy(records.filter(r => r.errorCategory), r => r.errorCategory))),
    stageCounters,
    equityCurve: equity.curve,
    drawdownCurve: equity.curve.map(p => ({ index: p.index, time: p.time, drawdownPct: p.drawdownPct })),
  };
}

function rankEngines(byMotor) {
  return Object.entries(byMotor)
    .map(([motor, m]) => ({
      motor,
      trades: m.trades,
      netR: m.netR,
      winRate: m.winRate,
      profitFactor: m.profitFactor,
      expectancyR: m.expectancyR,
      falsePositives: m.falsePositives,
      missedPenalty: m.falseNegatives || 0,
      score: Number((m.expectancyR * 3 + Math.min(3, m.profitFactor || 0) + m.winRate / 50 - m.falsePositives / Math.max(1, m.trades)).toFixed(2)),
    }))
    .sort((a, b) => b.score - a.score);
}

function scorecards(summary) {
  const cards = {};
  for (const [motor, m] of Object.entries(summary.byMotor || {})) {
    const pfScore = Math.max(0, Math.min(10, (Number.isFinite(m.profitFactor) ? m.profitFactor : 3) * 3));
    const winScore = Math.max(0, Math.min(10, m.winRate / 7));
    const expScore = Math.max(0, Math.min(10, 5 + m.expectancyR * 4));
    const falsePositivePenalty = Math.min(4, (m.falsePositives / Math.max(1, m.trades)) * 6);
    const frequencyScore = m.trades >= 250 ? 8 : m.trades >= 120 ? 7 : m.trades >= 60 ? 5 : 3;
    cards[motor] = {
      precisao: Number(Math.max(0, winScore - falsePositivePenalty).toFixed(1)),
      lucratividade: Number(((pfScore + expScore) / 2).toFixed(1)),
      robustez: Number(Math.max(0, Math.min(10, pfScore * 0.45 + winScore * 0.35 + frequencyScore * 0.2 - falsePositivePenalty)).toFixed(1)),
      leituraContexto: Number(Math.max(0, 8 - (m.avoidableTrades / Math.max(1, m.trades)) * 8).toFixed(1)),
      leituraPadroesGraficos: Number(Math.max(0, 7 - (m.falsePositives / Math.max(1, m.trades)) * 4).toFixed(1)),
      leituraCandlesticks: Number(Math.max(0, 6.5 - (m.earlySignals / Math.max(1, m.trades)) * 3).toFixed(1)),
      leituraVolume: Number(Math.max(0, 6.5 - (m.falsePositives / Math.max(1, m.trades)) * 2).toFixed(1)),
      rompimentoReteste: Number(Math.max(0, 7 - (m.earlySignals / Math.max(1, m.trades)) * 5).toFixed(1)),
      controleRisco: Number(Math.max(0, 8 - Math.min(6, m.grossLossR / Math.max(1, m.trades))).toFixed(1)),
      frequenciaOperacional: frequencyScore,
      comportamentoHumanoProfissional: Number(Math.max(0, Math.min(10, (pfScore + frequencyScore + Math.max(0, 8 - falsePositivePenalty)) / 3)).toFixed(1)),
    };
  }
  return cards;
}

function markdownTable(rows, columns) {
  if (!rows.length) return '_Sem dados._';
  const header = `| ${columns.map(c => c.label).join(' |')} |`;
  const sep = `| ${columns.map(() => '---').join(' |')} |`;
  const body = rows.map(row => `| ${columns.map(c => String(c.value(row) ?? '').replace(/\|/g, '/')).join(' |')} |`);
  return [header, sep, ...body].join('\n');
}

function topRows(records, n, sortFn) {
  return [...records].sort(sortFn).slice(0, n);
}

function objectMetricRows(obj) {
  return Object.entries(obj || {}).map(([name, m]) => ({ name, ...m })).sort((a, b) => (b.netR || 0) - (a.netR || 0));
}

function buildMarkdown(report) {
  const real = report.real.summary;
  const synthetic = report.synthetic.summary;
  const ranking = report.verdict.ranking;
  const cards = report.verdict.scorecards;
  const tradeColumns = [
    { label: 'Motor', value: r => r.motor },
    { label: 'Ativo', value: r => r.asset },
    { label: 'TF', value: r => r.timeframe },
    { label: 'Tipo', value: r => r.type },
    { label: 'Setup', value: r => r.setup },
    { label: 'Padrao', value: r => r.chartPattern },
    { label: 'Candle', value: r => r.candleTrigger },
    { label: 'Regime', value: r => r.expectedRegime || r.regime },
    { label: 'R', value: r => r.resultR },
    { label: 'Camadas R', value: r => r.layeredResultR },
  ];
  const metricColumns = [
    { label: 'Nome', value: r => r.name },
    { label: 'Trades', value: r => r.trades },
    { label: 'Win %', value: r => r.winRate },
    { label: 'PF', value: r => r.profitFactor },
    { label: 'Exp R', value: r => r.expectancyR },
    { label: 'Net R', value: r => r.netR },
    { label: 'FP', value: r => r.falsePositives },
  ];
  const scoreRows = Object.entries(cards).map(([motor, c]) => ({ motor, ...c }));

  return `# Auditoria Operacional Avancada - Alpha Spark Scan

Gerado em: ${report.generatedAt}

## Veredito direto

1. Motor Manual pronto para dinheiro real? **${report.verdict.ready.manual}**
2. Motor Automatico pronto para dinheiro real? **${report.verdict.ready.automatic}**
3. Nexus pronto para dinheiro real? **${report.verdict.ready.nexus}**
4. Melhor desempenho: **${ranking[0]?.motor || 'N/A'}**
5. Pior desempenho: **${ranking.at(-1)?.motor || 'N/A'}**
6. Melhor leitura de mercado: **${report.verdict.bestContextReader}**
7. Melhor controle de risco: **${report.verdict.bestRiskControl}**
8. Mais falsos positivos: **${report.verdict.mostFalsePositives}**
9. Mais oportunidades perdidas: **${report.verdict.mostMissedOpportunities}**
10. Nexus parece: **${report.verdict.nexusCharacter}**

## Nota brutal

${report.verdict.brutalHonesty}

## Performance geral - mercado real

${markdownTable([{ name: 'Real', ...real.overall }], metricColumns)}

## Performance geral - sintetico por regime

${markdownTable([{ name: 'Sintetico', ...synthetic.overall }], metricColumns)}

## Ranking dos motores

${markdownTable(ranking, [
  { label: 'Motor', value: r => r.motor },
  { label: 'Trades', value: r => r.trades },
  { label: 'Win %', value: r => r.winRate },
  { label: 'PF', value: r => r.profitFactor },
  { label: 'Exp R', value: r => r.expectancyR },
  { label: 'Net R', value: r => r.netR },
  { label: 'Score', value: r => r.score },
])}

## Notas 0 a 10

${markdownTable(scoreRows, [
  { label: 'Motor', value: r => r.motor },
  { label: 'Precisao', value: r => r.precisao },
  { label: 'Lucro', value: r => r.lucratividade },
  { label: 'Robustez', value: r => r.robustez },
  { label: 'Contexto', value: r => r.leituraContexto },
  { label: 'Padroes', value: r => r.leituraPadroesGraficos },
  { label: 'Candles', value: r => r.leituraCandlesticks },
  { label: 'Volume', value: r => r.leituraVolume },
  { label: 'Break/Retest', value: r => r.rompimentoReteste },
  { label: 'Risco', value: r => r.controleRisco },
  { label: 'Frequencia', value: r => r.frequenciaOperacional },
  { label: 'Humano', value: r => r.comportamentoHumanoProfissional },
])}

## Por motor - real

${markdownTable(objectMetricRows(real.byMotor), metricColumns)}

## Por ativo - real

${markdownTable(objectMetricRows(real.byAsset), metricColumns)}

## Por timeframe - real

${markdownTable(objectMetricRows(real.byTimeframe), metricColumns)}

## Por padrao grafico - real

${markdownTable(objectMetricRows(real.byPattern).slice(0, 25), metricColumns)}

## Por candlestick - real

${markdownTable(objectMetricRows(real.byCandlestick).slice(0, 25), metricColumns)}

## Por regime - sintetico

${markdownTable(objectMetricRows(synthetic.byRegime), metricColumns)}

## Erros por categoria - real

${markdownTable(objectMetricRows(real.byError), metricColumns)}

## 20 melhores trades

${markdownTable(topRows(report.real.trades, 20, (a, b) => b.resultR - a.resultR), tradeColumns)}

## 20 piores trades

${markdownTable(topRows(report.real.trades, 20, (a, b) => a.resultR - b.resultR), tradeColumns)}

## 20 melhores oportunidades perdidas

${markdownTable(topRows(report.real.missedOpportunities, 20, (a, b) => b.potentialR - a.potentialR), [
  { label: 'Ativo', value: r => r.asset },
  { label: 'TF', value: r => r.timeframe },
  { label: 'Direcao', value: r => r.direction },
  { label: 'Regime', value: r => r.regime },
  { label: 'Potencial R', value: r => r.potentialR },
  { label: 'Motivo', value: r => r.reason },
  { label: 'Score', value: r => r.score },
])}

## Modelo A vs Modelo B

Entrada unica A net R real: **${real.overall.netR}**. Entrada em camadas B net R real: **${real.overall.layeredNetR}**.

## Anti-repaint e lookahead

O replay chama o motor com janelas historicas cortadas ate o tempo de decisao e o proprio motor descarta a vela aberta via \`safeSlice\`. A execucao ocorre somente em vela posterior, com delay, spread, slippage e taxa. O script nao otimiza parametros no trecho de teste; esta auditoria e diagnostica, nao calibracao.

## Correcoes prioritarias

${report.verdict.recommendations.map((item, idx) => `${idx + 1}. ${item}`).join('\n')}

## Arquivos gerados

- JSON completo: \`${report.paths.json}\`
- Relatorio: \`${report.paths.markdown}\`
`;
}

function buildVerdict(realSummary, syntheticSummary, realTrades, missed) {
  const ranking = rankEngines(realSummary.byMotor || {});
  const cards = scorecards(realSummary);
  const byMotor = realSummary.byMotor || {};
  const readyFor = (motor) => {
    const m = byMotor[motor];
    if (!m || m.trades < 40) return 'Nao. Amostra/frequencia insuficiente.';
    if (m.expectancyR <= 0 || m.profitFactor < 1.15) return 'Nao. Edge liquido insuficiente no custo realista.';
    if ((m.avoidableTrades / Math.max(1, m.trades)) > 0.25) return 'Nao. Muitos trades evitaveis.';
    return 'Ainda nao. Promissor, mas precisa validacao forward/paper antes de dinheiro real.';
  };
  const mostFalsePositives = Object.entries(byMotor).sort((a, b) => b[1].falsePositives - a[1].falsePositives)[0]?.[0] || 'N/A';
  const bestRiskControl = Object.entries(byMotor).sort((a, b) => (a[1].grossLossR / Math.max(1, a[1].trades)) - (b[1].grossLossR / Math.max(1, b[1].trades)))[0]?.[0] || 'N/A';
  const bestContextReader = Object.entries(byMotor).sort((a, b) => (a[1].avoidableTrades / Math.max(1, a[1].trades)) - (b[1].avoidableTrades / Math.max(1, b[1].trades)))[0]?.[0] || 'N/A';
  const missedByReason = missed.reduce((acc, item) => {
    acc[item.reason] = (acc[item.reason] || 0) + 1;
    return acc;
  }, {});
  const nexus = byMotor.nexus;
  const nexusCharacter = !nexus
    ? 'scanner comum sem amostra suficiente'
    : nexus.trades < 80
      ? 'mais scanner comum/conservador do que trader profissional'
      : nexus.expectancyR > 0 && (nexus.avoidableTrades / Math.max(1, nexus.trades)) < 0.22
        ? 'mais proximo de trader profissional, mas ainda requer paper trading'
        : 'scanner comum com leitura contextual incompleta';

  const recommendations = [
    'Separar ainda mais padrao visual, padrao confirmado e padrao tradavel no score final; falso positivo visual ainda deve penalizar execucao.',
    'Recalibrar thresholds por regime: range/chop precisa exigir reteste/aceitacao, enquanto tendencia forte nao pode esperar confirmacao perfeita.',
    'Criar telemetria nativa de oportunidade perdida no radar: motivo, score no momento, movimento posterior em R e filtro responsavel.',
    'Adicionar avaliacao de armadilha/fake breakout como bloqueio explicito antes de EXECUTABLE.',
    'Rodar paper trading forward por pelo menos 4 semanas com os mesmos custos realistas antes de qualquer capital real.',
  ];

  const concentrated = realTrades.length
    ? topRows(realTrades, Math.max(1, Math.ceil(realTrades.length * 0.05)), (a, b) => b.resultR - a.resultR)
        .reduce((sum, trade) => sum + trade.resultR, 0) / Math.max(0.0001, realSummary.overall.netR)
    : 0;
  const brutalHonesty = [
    realSummary.overall.expectancyR <= 0
      ? 'O conjunto real nao demonstrou edge liquido suficiente em R no custo realista. Lucro percentual isolado seria maquiagem aqui.'
      : 'Existe edge positivo em parte da amostra real, mas ele ainda precisa sobreviver a forward test sem recalibracao.',
    missed.length > realSummary.overall.trades * 0.35
      ? 'A taxa de oportunidade perdida e alta: o sistema encontra contexto, mas deixa movimento passar por score/stage/filtros.'
      : 'A taxa de oportunidade perdida ficou controlada para uma auditoria diagnostica.',
    concentrated > 0.7
      ? 'A performance depende demais de poucos trades grandes; isso e fragilidade, nao robustez.'
      : 'O resultado nao parece depender exclusivamente de poucos outliers.',
    syntheticSummary.overall.expectancyR > realSummary.overall.expectancyR
      ? 'O desempenho sintetico ficou melhor que o real, sinal de que os motores leem regimes limpos melhor do que microestrutura real suja.'
      : 'O desempenho real nao ficou abaixo do sintetico, o que reduz suspeita de detector bonito apenas em cenario desenhado.',
  ].join(' ');

  return {
    ranking,
    scorecards: cards,
    ready: {
      manual: readyFor('manual'),
      automatic: readyFor('automatic'),
      nexus: readyFor('nexus'),
    },
    bestContextReader,
    bestRiskControl,
    mostFalsePositives,
    mostMissedOpportunities: Object.entries(missedByReason).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A',
    nexusCharacter,
    brutalHonesty,
    recommendations,
  };
}

async function main() {
  ensureDir(OUTPUT_DIR);
  const generatedAt = new Date().toISOString();
  const btcReal = loadRealAssetData({ cache: 'BTC/USDT' }).loaded;
  const realTrades = [];
  const realMissed = [];
  const realStageCounters = {};
  const realCoverage = [];

  for (const asset of REQUIRED_ASSETS) {
    const { loaded, sources, missing } = loadRealAssetData(asset);
    realCoverage.push({ requested: asset.requested, cacheSymbol: asset.cache, missing, sources, note: asset.note || null });
    if (missing.length) continue;
    const result = await auditDataset({
      source: 'real',
      asset: asset.requested,
      cacheSymbol: asset.cache,
      allTf: loaded,
      btcData: asset.cache.startsWith('BTC') ? null : btcReal,
    });
    realTrades.push(...result.trades);
    realMissed.push(...result.missed);
    for (const [key, value] of Object.entries(result.stageCounters)) realStageCounters[key] = (realStageCounters[key] || 0) + value;
  }

  const syntheticTrades = [];
  const syntheticMissed = [];
  const syntheticStageCounters = {};
  for (const regime of REGIME_SCENARIOS) {
    const dataset = buildSyntheticDataset(regime);
    const result = await auditDataset({
      source: 'synthetic',
      asset: `SYNTH_${regime}`,
      cacheSymbol: 'BTC/USDT',
      allTf: dataset,
      btcData: null,
      expectedRegime: regime,
      maxPoints: 18,
    });
    syntheticTrades.push(...result.trades);
    syntheticMissed.push(...result.missed);
    for (const [key, value] of Object.entries(result.stageCounters)) syntheticStageCounters[key] = (syntheticStageCounters[key] || 0) + value;
  }

  const realSummary = summarize(realTrades, realMissed, realStageCounters);
  const syntheticSummary = summarize(syntheticTrades, syntheticMissed, syntheticStageCounters);
  const verdict = buildVerdict(realSummary, syntheticSummary, realTrades, realMissed);

  const jsonPath = path.join(OUTPUT_DIR, 'advanced_operational_audit.json');
  const markdownPath = path.join(OUTPUT_DIR, 'ADVANCED_OPERATIONAL_AUDIT.md');
  const report = {
    generatedAt,
    config: {
      assets: REQUIRED_ASSETS,
      timeframes: TIMEFRAMES,
      periodDays: 90,
      maxPointsPerAssetTimeframe: MAX_POINTS_PER_ASSET_TF,
      costScenarios: COST_SCENARIOS,
      primaryCostScenario: 'realistic',
      antiLookahead: 'decision windows are sliced to as-of time; engine discards open candle; execution starts after delay candle',
    },
    coverage: { real: realCoverage, syntheticRegimes: REGIME_SCENARIOS },
    real: {
      summary: realSummary,
      trades: realTrades,
      missedOpportunities: realMissed,
    },
    synthetic: {
      summary: syntheticSummary,
      trades: syntheticTrades,
      missedOpportunities: syntheticMissed,
    },
    verdict,
    paths: { json: jsonPath, markdown: markdownPath },
  };
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');
  fs.writeFileSync(markdownPath, buildMarkdown(report), 'utf8');
  console.log(JSON.stringify({
    generatedAt,
    jsonPath,
    markdownPath,
    realTrades: realTrades.length,
    syntheticTrades: syntheticTrades.length,
    realMissed: realMissed.length,
    syntheticMissed: syntheticMissed.length,
    ranking: verdict.ranking,
    ready: verdict.ready,
  }, null, 2));
  process.exit(0);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
