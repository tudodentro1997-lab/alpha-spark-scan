import crypto from 'crypto';
import logger from '../utils/logger.js';
import { StopLossAudit } from '../models/StopLossAudit.js';
import { exchange } from './exchange.js';
import { evaluateFrozenPlan, normalizeReplaySignal, num } from './sharedEvaluator.js';

const MINUTE = 60 * 1000;
const POST_STOP_WINDOWS = [
  { key: '5m', ms: 5 * MINUTE },
  { key: '15m', ms: 15 * MINUTE },
  { key: '30m', ms: 30 * MINUTE },
  { key: '1h', ms: 60 * MINUTE }
];
const ATR_MULTIPLIERS = [1.5, 2, 2.5, 3];

export function buildStopLossAudit({
  signal = {},
  trade = null,
  candles = [],
  fineCandles = [],
  contextCandles = {},
  source = 'periodic_evaluator',
  timeframe = '15m',
  evaluationTimestamp = Date.now()
} = {}) {
  const plan = normalizePlan(signal, trade);
  if (!plan) return null;

  const orderedCandles = normalizeCandles(candles);
  const orderedFineCandles = normalizeCandles(fineCandles);
  const stopEvent = findStopEvent(plan, orderedFineCandles.length ? orderedFineCandles : orderedCandles);
  const stoppedAt = stopEvent?.time ? new Date(stopEvent.time) : null;
  const preStopCandles = orderedCandles.filter(candle => !stopEvent?.time || candleTime(candle) <= stopEvent.time);
  const postStopCandles = (orderedFineCandles.length ? orderedFineCandles : orderedCandles)
    .filter(candle => !stopEvent?.time || candleTime(candle) >= stopEvent.time);
  const atr = calculateAtr(preStopCandles.slice(-21));
  const risk = Math.abs(plan.entry - plan.stopLoss);
  const stopAudit = buildStopAudit({ plan, atr, candles: preStopCandles });
  const postStopWindows = buildPostStopWindows({ plan, stoppedAt: stopEvent?.time, candles: postStopCandles });
  const liquidityAudit = detectLiquiditySweep({ plan, stopEvent, preStopCandles, postStopWindows });
  const fakeBreakoutAudit = detectFakeBreakout({ plan, stopEvent, preStopCandles, postStopWindows });
  const volatilityAudit = detectMomentaryVolatility({ stopEvent, preStopCandles, postStopWindows });
  const entryAudit = auditEntry({ signal, plan, preStopCandles });
  const mtfAudit = auditMultiTimeframe({ signal, contextCandles });
  const simulation = simulateAlternativePlans({
    plan,
    atr,
    candles: orderedFineCandles.length ? orderedFineCandles : orderedCandles
  });
  const classifications = classifyLoss({
    liquidityAudit,
    fakeBreakoutAudit,
    volatilityAudit,
    entryAudit,
    stopAudit,
    mtfAudit,
    simulation,
    risk
  });
  const confidence = calculateOverallConfidence({
    liquidityAudit,
    fakeBreakoutAudit,
    volatilityAudit,
    stopAudit,
    entryAudit,
    mtfAudit
  });
  const probableCause = classifications[0] || 'Perda Normal';
  const indicatorsAtEntry = extractIndicatorsAtEntry(signal);

  return {
    auditId: makeAuditId({ plan, signal, trade, source, stoppedAt }),
    source,
    sourceId: String(signal.id || signal.eventId || trade?._id || ''),
    tradeId: trade?._id || null,
    signalId: signal.signalId || signal.id || null,
    symbol: plan.symbol,
    marketType: plan.marketType,
    exchange: plan.exchange,
    timeframe,
    direction: plan.direction,
    entry: plan.entry,
    stopLoss: plan.stopLoss,
    takeProfits: plan.takeProfits,
    score: plan.score,
    setupType: plan.setupType,
    routeKey: plan.routeKey,
    openedAt: plan.openedAt ? new Date(plan.openedAt) : null,
    stoppedAt,
    auditedAt: new Date(evaluationTimestamp),
    context: buildContext(signal, stopEvent, preStopCandles),
    indicatorsAtEntry,
    postStopWindows,
    stopAudit,
    entryAudit,
    liquidityAudit,
    fakeBreakoutAudit,
    volatilityAudit,
    mtfAudit,
    simulation,
    classifications,
    confidence,
    probableCause,
    report: buildReport({
      plan,
      probableCause,
      classifications,
      confidence,
      liquidityAudit,
      stopAudit,
      entryAudit,
      simulation,
      postStopWindows
    }),
    raw: {
      stopEvent,
      candleGranularity: orderedFineCandles.length ? 'fine' : timeframe,
      candlesAnalyzed: orderedCandles.length,
      fineCandlesAnalyzed: orderedFineCandles.length
    }
  };
}

export async function persistStopLossAudit(input = {}) {
  const audit = buildStopLossAudit(input);
  if (!audit) return null;
  try {
    return await StopLossAudit.findOneAndUpdate(
      { auditId: audit.auditId },
      audit,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
  } catch (error) {
    logger.warn(`[STOP AUDIT] Falha ao persistir auditoria de stop ${audit.symbol}: ${error.message}`);
    return null;
  }
}

export async function auditClosedTradeStopLoss(trade, {
  source = 'trade_close',
  exchangeName = null,
  evaluationTimestamp = Date.now()
} = {}) {
  if (!trade) return null;
  const pnl = Number(trade.pnl || 0);
  const closeReason = String(trade.closeReason || '').toUpperCase();
  const stopLike = pnl < 0 || /STOP|SL|LOSS/.test(closeReason);
  if (!stopLike) return null;

  const marketType = trade.marketType || 'futures';
  const ex = exchangeName || trade.exchange || 'binance';
  const symbol = exchange.normalizeSymbol(trade.symbol, marketType);
  const since = Number(new Date(trade.timestamp || trade.createdAt || Date.now()));
  const candles15m = await exchange.fetchOHLCV(symbol, '15m', 350, ex, marketType, since);
  const candles1m = await exchange.fetchOHLCV(symbol, '1m', 260, ex, marketType, since);

  return persistStopLossAudit({
    trade,
    signal: {
      symbol: trade.symbol,
      direction: trade.type,
      marketType,
      exchangeSource: ex,
      entry: trade.entryPrice,
      stopLoss: trade.stopLoss || trade.initialStopLoss,
      takeProfit1: trade.takeProfit,
      takeProfit2: trade.takeProfit2,
      takeProfit3: trade.takeProfit3,
      score: trade.score,
      setupType: trade.tradeContext?.tradeType || null,
      routeKey: trade.tradeContext?.routeKey || null,
      timestamp: since
    },
    candles: candles15m,
    fineCandles: candles1m,
    source,
    timeframe: '15m',
    evaluationTimestamp
  });
}

function normalizePlan(signal = {}, trade = null) {
  const direction = normalizeReplaySignal(trade?.type || signal.direction || signal.rawSignal || signal.signal);
  const entry = positiveNumber(trade?.entryPrice, signal.entry, signal.entryPrice, signal.frozenPlan?.entry);
  const stopLoss = positiveNumber(trade?.stopLoss, trade?.initialStopLoss, signal.stopLoss, signal.frozenPlan?.stopLoss);
  const takeProfits = [
    positiveNumber(trade?.takeProfit, signal.takeProfit1, signal.frozenPlan?.takeProfit1),
    positiveNumber(trade?.takeProfit2, signal.takeProfit2, signal.frozenPlan?.takeProfit2),
    positiveNumber(trade?.takeProfit3, signal.takeProfit3, signal.frozenPlan?.takeProfit3)
  ].filter(value => value > 0);
  const symbol = String(trade?.symbol || signal.symbol || '').toUpperCase();
  if (!symbol || direction === 'NO_TRADE' || !(entry > 0) || !(stopLoss > 0)) return null;
  if (direction === 'LONG' && stopLoss >= entry) return null;
  if (direction === 'SHORT' && stopLoss <= entry) return null;
  return {
    symbol,
    marketType: trade?.marketType || signal.marketType || 'unknown',
    exchange: trade?.exchange || signal.exchangeSource || 'binance',
    direction,
    entry,
    stopLoss,
    takeProfits,
    score: numberOrNull(trade?.score ?? signal.score ?? signal.score100 ?? signal.confidenceScore),
    setupType: signal.setupType || signal.features?.decision?.setupType || trade?.tradeContext?.tradeType || null,
    routeKey: signal.routeKey || signal.route || signal.features?.decision?.routeKey || null,
    openedAt: trade?.timestamp || signal.timestamp || signal.createdAt || null
  };
}

function buildStopAudit({ plan, atr, candles = [] }) {
  const risk = Math.abs(plan.entry - plan.stopLoss);
  const avgRange = average(candles.slice(-14).map(candle => candle.high - candle.low));
  const lastRange = candles.at(-1) ? Math.abs(candles.at(-1).high - candles.at(-1).low) : 0;
  const stopAtr = atr > 0 ? risk / atr : null;
  const stopVsAvgRange = avgRange > 0 ? risk / avgRange : null;
  const stopVsLastCandle = lastRange > 0 ? risk / lastRange : null;
  const alternativeStops = ATR_MULTIPLIERS.map(multiplier => ({
    multiplier,
    stop: plan.direction === 'LONG' ? plan.entry - atr * multiplier : plan.entry + atr * multiplier,
    wouldBeWider: atr > 0 ? atr * multiplier > risk : false
  }));
  const tooShort = (stopAtr !== null && stopAtr < 1.2) || (stopVsAvgRange !== null && stopVsAvgRange < 0.8);

  return {
    riskDistance: risk,
    riskPct: plan.entry > 0 ? risk / plan.entry * 100 : null,
    atr,
    stopAtr,
    stopVsAvgRange,
    stopVsLastCandle,
    tooShort,
    alternativeStops
  };
}

function buildPostStopWindows({ plan, stoppedAt, candles = [] }) {
  const result = {};
  if (!stoppedAt) {
    for (const window of POST_STOP_WINDOWS) result[window.key] = { available: false };
    return result;
  }
  for (const window of POST_STOP_WINDOWS) {
    const windowCandles = candles.filter(candle => candleTime(candle) <= stoppedAt + window.ms);
    result[window.key] = analyzePostStopWindow({ plan, candles: windowCandles, stoppedAt });
  }
  return result;
}

function analyzePostStopWindow({ plan, candles = [], stoppedAt }) {
  if (!candles.length) return { available: false };
  const target = plan.takeProfits[0] || null;
  let returnedToEntry = false;
  let reachedTp = false;
  let passedTp = false;
  let continuedAdverse = false;
  let returnToEntryMinutes = null;
  let maxFavorablePct = 0;
  let maxAdversePct = 0;

  for (const candle of candles) {
    const time = candleTime(candle);
    const favorable = plan.direction === 'LONG' ? candle.high - plan.entry : plan.entry - candle.low;
    const adverse = plan.direction === 'LONG' ? plan.entry - candle.low : candle.high - plan.entry;
    maxFavorablePct = Math.max(maxFavorablePct, plan.entry > 0 ? favorable / plan.entry * 100 : 0);
    maxAdversePct = Math.max(maxAdversePct, plan.entry > 0 ? adverse / plan.entry * 100 : 0);
    const entryHit = plan.direction === 'LONG' ? candle.high >= plan.entry : candle.low <= plan.entry;
    if (!returnedToEntry && entryHit) {
      returnedToEntry = true;
      returnToEntryMinutes = Math.max(0, Math.round((time - stoppedAt) / MINUTE));
    }
    if (target) {
      const tpHit = plan.direction === 'LONG' ? candle.high >= target : candle.low <= target;
      if (tpHit) reachedTp = true;
      const beyond = plan.direction === 'LONG' ? candle.high > target : candle.low < target;
      if (beyond) passedTp = true;
    }
    const adverseBreak = plan.direction === 'LONG' ? candle.low < plan.stopLoss : candle.high > plan.stopLoss;
    if (adverseBreak && !returnedToEntry) continuedAdverse = true;
  }

  return {
    available: true,
    candles: candles.length,
    returnedToEntry,
    returnToEntryMinutes,
    reachedTp,
    passedTp,
    continuedAdverse,
    maxFavorablePct,
    maxAdversePct,
    lastClose: candles.at(-1)?.close ?? null
  };
}

function detectLiquiditySweep({ plan, stopEvent, preStopCandles = [], postStopWindows = {} }) {
  const before = preStopCandles.slice(-20);
  const stopCandle = stopEvent?.candle;
  if (!stopCandle || before.length < 6) return { detected: false, confidence: 0, reasons: ['INSUFFICIENT_DATA'] };
  const avgRange = average(before.map(candle => candle.high - candle.low));
  const avgVolume = average(before.map(candle => candle.volume));
  const range = stopCandle.high - stopCandle.low;
  const volumeRatio = avgVolume > 0 ? stopCandle.volume / avgVolume : null;
  const recentHigh = Math.max(...before.slice(0, -1).map(candle => candle.high));
  const recentLow = Math.min(...before.slice(0, -1).map(candle => candle.low));
  const sweptLevel = plan.direction === 'LONG'
    ? stopCandle.low < recentLow || stopCandle.low <= plan.stopLoss
    : stopCandle.high > recentHigh || stopCandle.high >= plan.stopLoss;
  const closedBackInside = plan.direction === 'LONG'
    ? stopCandle.close > recentLow
    : stopCandle.close < recentHigh;
  const quickReturn = Boolean(postStopWindows['15m']?.returnedToEntry || postStopWindows['30m']?.returnedToEntry);
  const compressionBefore = detectCompression(before);
  const largeImpulse = avgRange > 0 && range >= avgRange * 1.8;
  const volumeSpike = volumeRatio !== null && volumeRatio >= 1.8;
  const reasons = [];
  if (compressionBefore) reasons.push('PRE_STOP_COMPRESSION');
  if (largeImpulse) reasons.push('STOP_CANDLE_LARGE_RANGE');
  if (volumeSpike) reasons.push('STOP_VOLUME_SPIKE');
  if (sweptLevel) reasons.push('LEVEL_SWEPT');
  if (closedBackInside) reasons.push('CLOSED_BACK_INSIDE_RANGE');
  if (quickReturn) reasons.push('QUICK_RETURN_TO_ENTRY');
  const score = [
    compressionBefore,
    largeImpulse,
    volumeSpike,
    sweptLevel,
    closedBackInside,
    quickReturn
  ].filter(Boolean).length / 6;
  return {
    detected: score >= 0.55,
    confidence: Number(score.toFixed(2)),
    reasons,
    rangeRatio: avgRange > 0 ? range / avgRange : null,
    volumeRatio,
    recentHigh,
    recentLow
  };
}

function detectFakeBreakout({ plan, stopEvent, preStopCandles = [], postStopWindows = {} }) {
  const before = preStopCandles.slice(-20);
  const candle = stopEvent?.candle;
  if (!candle || before.length < 8) return { detected: false, confidence: 0 };
  const recentHigh = Math.max(...before.slice(0, -1).map(item => item.high));
  const recentLow = Math.min(...before.slice(0, -1).map(item => item.low));
  const brokeRange = plan.direction === 'LONG' ? candle.low < recentLow : candle.high > recentHigh;
  const closedInside = plan.direction === 'LONG' ? candle.close > recentLow : candle.close < recentHigh;
  const returned = Boolean(postStopWindows['30m']?.returnedToEntry || postStopWindows['1h']?.returnedToEntry);
  const confidence = [brokeRange, closedInside, returned].filter(Boolean).length / 3;
  return {
    detected: confidence >= 0.67,
    confidence: Number(confidence.toFixed(2)),
    brokeRange,
    closedInside,
    returned
  };
}

function detectMomentaryVolatility({ stopEvent, preStopCandles = [], postStopWindows = {} }) {
  const candle = stopEvent?.candle;
  const before = preStopCandles.slice(-20);
  if (!candle || before.length < 5) return { detected: false, confidence: 0 };
  const avgRange = average(before.map(item => item.high - item.low));
  const avgVolume = average(before.map(item => item.volume));
  const rangeRatio = avgRange > 0 ? (candle.high - candle.low) / avgRange : 0;
  const volumeRatio = avgVolume > 0 ? candle.volume / avgVolume : 0;
  const returned = Boolean(postStopWindows['15m']?.returnedToEntry || postStopWindows['30m']?.returnedToEntry);
  const score = [
    rangeRatio >= 2.2,
    volumeRatio >= 2,
    returned
  ].filter(Boolean).length / 3;
  return {
    detected: score >= 0.67,
    confidence: Number(score.toFixed(2)),
    rangeRatio,
    volumeRatio,
    returned
  };
}

function auditEntry({ signal = {}, plan, preStopCandles = [] }) {
  const warnings = [
    ...(Array.isArray(signal.executionWarnings) ? signal.executionWarnings : []),
    ...(Array.isArray(signal.executionBlockers) ? signal.executionBlockers : []),
    ...(Array.isArray(signal.blockers) ? signal.blockers : [])
  ].map(String);
  const timingPhase = String(signal.entryTiming?.phase || signal.features?.entryTiming?.phase || '').toUpperCase();
  const setupText = [signal.setupType, signal.routeKey, signal.route, timingPhase, warnings.join(' ')].join(' ').toUpperCase();
  const recent = preStopCandles.slice(-12);
  const high = recent.length ? Math.max(...recent.map(candle => candle.high)) : null;
  const low = recent.length ? Math.min(...recent.map(candle => candle.low)) : null;
  const range = high !== null && low !== null ? high - low : null;
  const location = range > 0
    ? plan.direction === 'LONG'
      ? (plan.entry - low) / range
      : (high - plan.entry) / range
    : null;
  const enteredLate = /LATE|ATRAS|CHASE|SLIGHTLY/.test(setupText);
  const enteredBeforeConfirmation = /WAIT|RETEST|CONFIRM|WATCHING|SCOUT_CANDIDATE/.test(setupText);
  const enteredBreakout = /BREAKOUT|BREAKDOWN|BOS|ROMP/.test(setupText);
  const enteredInLiquidityZone = location !== null && location > 0.82;
  const notes = [];
  if (enteredLate) notes.push('Entrada atrasada ou chasing.');
  if (enteredBeforeConfirmation) notes.push('Entrada antes de confirmacao/reteste completo.');
  if (enteredBreakout) notes.push('Entrada em rompimento; exige validacao contra fakeout.');
  if (enteredInLiquidityZone) notes.push('Entrada perto de extremo/liquidez recente.');
  return {
    timingPhase,
    enteredLate,
    enteredBeforeConfirmation,
    enteredBreakout,
    enteredInLiquidityZone,
    rangeLocation: location,
    grade: notes.length >= 2 ? 'weak' : notes.length === 1 ? 'watch' : 'acceptable',
    notes
  };
}

function auditMultiTimeframe({ signal = {}, contextCandles = {} }) {
  const context = signal.features?.marketRegime || signal.marketRegime || {};
  const mtf = signal.features?.scoreFamilies?.multiTimeframe || signal.scoreFamilies?.multiTimeframe || null;
  const trend = String(context.dominantRegime || context.trend || signal.dominantRegime || '').toUpperCase();
  const conflict = /RANGE|CHOP|CONTRA|MIXED/.test(trend) || Number(mtf?.score || 0) < 45;
  const availableTimeframes = Object.entries(contextCandles || {})
    .filter(([, candles]) => Array.isArray(candles) && candles.length > 0)
    .map(([timeframe]) => timeframe);
  return {
    dominantRegime: context.dominantRegime || context.trend || signal.dominantRegime || null,
    conflict,
    multiTimeframeScore: numberOrNull(mtf?.score),
    availableTimeframes
  };
}

function simulateAlternativePlans({ plan, atr, candles = [] }) {
  const targets = plan.takeProfits;
  const original = evaluateFrozenPlan({
    side: plan.direction,
    entry: plan.entry,
    stopLoss: plan.stopLoss,
    takeProfits: targets,
    futureCandles: candles,
    maxCandles: candles.length
  });
  const atrStops = ATR_MULTIPLIERS.map(multiplier => {
    const stopLoss = atr > 0
      ? plan.direction === 'LONG' ? plan.entry - atr * multiplier : plan.entry + atr * multiplier
      : plan.stopLoss;
    const result = evaluateFrozenPlan({
      side: plan.direction,
      entry: plan.entry,
      stopLoss,
      takeProfits: targets,
      futureCandles: candles,
      maxCandles: candles.length
    });
    return {
      multiplier,
      stopLoss,
      result: result.result,
      pnlR: result.pnlR,
      targetHit: result.targetHit,
      stopHit: result.stopHit,
      maxFavorableR: result.maxFavorableR,
      maxAdverseR: result.maxAdverseR
    };
  });
  const firstWinningAtr = atrStops.find(item => item.targetHit || !item.stopHit) || null;
  return {
    original: {
      result: original.result,
      pnlR: original.pnlR,
      maxFavorableR: original.maxFavorableR,
      maxAdverseR: original.maxAdverseR
    },
    atrStops,
    stopThatWouldSurvive: firstWinningAtr ? firstWinningAtr.multiplier : null
  };
}

function classifyLoss({ liquidityAudit, fakeBreakoutAudit, volatilityAudit, entryAudit, stopAudit, mtfAudit, simulation }) {
  const labels = [];
  if (liquidityAudit.detected) labels.push('Liquidez');
  if (fakeBreakoutAudit.detected) labels.push('Fake Breakout');
  if (stopAudit.tooShort || simulation.stopThatWouldSurvive) labels.push('Stop Curto');
  if (volatilityAudit.detected) labels.push('Volatilidade');
  if (entryAudit.enteredBeforeConfirmation || entryAudit.enteredLate || entryAudit.enteredInLiquidityZone) labels.push('Erro de Entrada');
  if (mtfAudit.conflict) labels.push('Conflito Multi-Timeframe');
  if (!labels.length) labels.push('Perda Normal');
  if (labels.length >= 3 && !labels.includes('Erro do Motor')) labels.push('Erro do Motor');
  return labels;
}

function calculateOverallConfidence(audits) {
  const values = [
    audits.liquidityAudit?.confidence,
    audits.fakeBreakoutAudit?.confidence,
    audits.volatilityAudit?.confidence,
    audits.stopAudit?.tooShort ? 0.7 : 0,
    audits.entryAudit?.grade === 'weak' ? 0.65 : audits.entryAudit?.grade === 'watch' ? 0.4 : 0,
    audits.mtfAudit?.conflict ? 0.45 : 0
  ].map(Number).filter(Number.isFinite);
  return values.length ? Number(Math.max(...values).toFixed(2)) : 0;
}

function buildReport({ plan, probableCause, classifications, confidence, liquidityAudit, stopAudit, entryAudit, simulation, postStopWindows }) {
  const bestStop = simulation.stopThatWouldSurvive
    ? `${simulation.stopThatWouldSurvive} ATR`
    : stopAudit.stopAtr
      ? `${Number(stopAudit.stopAtr.toFixed(2))} ATR original`
      : 'nao comprovado';
  return {
    summary: `${plan.symbol} ${plan.direction} parou no stop. Classificacao principal: ${probableCause}.`,
    probableLossReason: probableCause,
    liquiditySweepProbability: liquidityAudit.confidence,
    bestStop,
    bestEntry: entryAudit.enteredBeforeConfirmation ? 'Aguardar reteste/confirmacao.' : entryAudit.enteredLate ? 'Evitar chasing; esperar pullback.' : 'Entrada aceitavel nos dados disponiveis.',
    bestConfirmation: entryAudit.enteredBreakout ? 'Fechamento + reteste/aceitacao apos rompimento.' : 'Confirmacao por candle fechado e volume coerente.',
    recalibrationCandidate: buildRecalibrationCandidate({ classifications, stopAudit, entryAudit }),
    expectedImpact: 'Nao estimado sem amostra estatistica suficiente. Usar apenas apos agrupamento de centenas de auditorias semelhantes.',
    postStopWindows
  };
}

function buildRecalibrationCandidate({ classifications, stopAudit, entryAudit }) {
  if (classifications.includes('Stop Curto')) return `Revisar stop minimo por ATR; stop original em ${stopAudit.stopAtr ? stopAudit.stopAtr.toFixed(2) : 'n/a'} ATR.`;
  if (classifications.includes('Erro de Entrada')) return entryAudit.notes.join(' ');
  if (classifications.includes('Liquidez')) return 'Adicionar penalizacao para sweep/liquidez antes de confirmar entrada.';
  return 'Sem recalibracao sugerida com confianca suficiente.';
}

function extractIndicatorsAtEntry(signal = {}) {
  return {
    scoreComponents: signal.scoreComponents || signal.features?.scoreComponents || {},
    scoreFamilies: signal.scoreFamilies || signal.features?.scoreFamilies || {},
    marketRegime: signal.marketRegime || signal.features?.marketRegime || {},
    executionQuality: signal.executionQuality || signal.features?.executionQuality || {},
    entryTiming: signal.entryTiming || signal.features?.entryTiming || {},
    warnings: signal.executionWarnings || [],
    blockers: signal.executionBlockers || signal.blockers || []
  };
}

function buildContext(signal = {}, stopEvent = null, preStopCandles = []) {
  return {
    sourceStage: signal.opportunityStage || signal.stage || signal.signalStage || null,
    decisionStatus: signal.decisionStatus || null,
    executionOutcome: signal.executionOutcome || null,
    stopCandle: stopEvent?.candle || null,
    preStopCandles: preStopCandles.length,
    route: signal.route || signal.routeKey || null,
    setupQuality: signal.setupQuality || null
  };
}

function findStopEvent(plan, candles = []) {
  for (const candle of candles) {
    const hit = plan.direction === 'LONG' ? candle.low <= plan.stopLoss : candle.high >= plan.stopLoss;
    if (hit) return { candle, time: candleTime(candle) };
  }
  return null;
}

function detectCompression(candles = []) {
  if (candles.length < 8) return false;
  const recent = candles.slice(-5).map(candle => candle.high - candle.low);
  const previous = candles.slice(-15, -5).map(candle => candle.high - candle.low);
  const recentAvg = average(recent);
  const previousAvg = average(previous);
  return previousAvg > 0 && recentAvg <= previousAvg * 0.72;
}

function calculateAtr(candles = []) {
  if (candles.length < 2) return 0;
  const trs = [];
  for (let i = 1; i < candles.length; i += 1) {
    const current = candles[i];
    const previous = candles[i - 1];
    trs.push(Math.max(
      current.high - current.low,
      Math.abs(current.high - previous.close),
      Math.abs(current.low - previous.close)
    ));
  }
  return average(trs.slice(-14));
}

function normalizeCandles(candles = []) {
  return (Array.isArray(candles) ? candles : [])
    .map(candle => ({
      time: Number(candle.time ?? candle.openTime ?? 0),
      openTime: Number(candle.openTime ?? candle.time ?? 0),
      open: num(candle.open),
      high: num(candle.high),
      low: num(candle.low),
      close: num(candle.close),
      volume: num(candle.volume)
    }))
    .filter(candle => candle.openTime > 0 && candle.high > 0 && candle.low > 0 && candle.close > 0)
    .sort((a, b) => candleTime(a) - candleTime(b));
}

function candleTime(candle = {}) {
  return Number(candle.openTime ?? candle.time ?? 0);
}

function positiveNumber(...values) {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

function numberOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function average(values = []) {
  const nums = values.map(Number).filter(Number.isFinite);
  return nums.length ? nums.reduce((sum, value) => sum + value, 0) / nums.length : 0;
}

function makeAuditId({ plan, signal = {}, trade = null, source, stoppedAt }) {
  const raw = [
    source,
    trade?._id || '',
    signal.id || signal.eventId || signal.signalId || '',
    plan.symbol,
    plan.direction,
    plan.entry,
    plan.stopLoss,
    stoppedAt?.toISOString?.() || ''
  ].join('|');
  return `stop_audit_${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24)}`;
}
