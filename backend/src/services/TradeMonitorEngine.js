import logger from '../utils/logger.js';
import { isObservationOnly, observationOrderRefusal } from './exchange/observationExecutionLock.js';
import { Trade } from '../models/Trade.js';
import { Settings } from '../models/Settings.js';
import { BotLog } from '../models/BotLog.js';
import { exchange } from './exchange.js';
import { binanceExecutor } from './binanceExecutor.js';
import { executionCoordinator } from './execution/executionCoordinator.js';
import { executionScopeKey, isTerminalOrder, lookupOrderByClientId } from './execution/durableOrderCoordinator.js';
import { riskGuard } from './riskGuard.js';
import { telegramService } from './telegramService.js';
import { recordTradeOutcome } from './signalJournal.js';
import { auditClosedTradeStopLoss } from './stopLossAuditService.js';
import {
  calcADX,
  calcATR,
  calcEMA,
  calcMACD,
  calcRSI,
  calcVWAP,
  calcVolumeMomentum
} from './analysis/indicators.js';
import {
  calculateSqueeze,
  detectDerivativesAndVolume,
  detectLiquidity,
  detectStructure
} from './analysis/smartMoney.js';
import {
  classifyTradeContext,
  isTrendContinuationContext
} from './analysis/tradeContextClassifier.js';
import { planPositionAddOn, positionAddOnEngine } from './positionAddOnEngine.js';
import { activeExposureFilter, confirmedExitFill, isActiveStopOrder, needsExposureRecovery, readPositionSnapshot } from './executionSafety.js';

const DEFAULT_CONFIG = {
  minActionIntervalMs: 10 * 60 * 1000,
  maxChangesPerTrade: 5,
  minAgeBeforeActionMs: 2 * 60 * 1000,
  reentryBlockMs: 45 * 60 * 1000,
  partialReducePct: 0.25,
  minReversalConfirmations: 2,
  minCloseConfirmations: 5,
  minContinuationConfirmations: 3,
  minStructuralConfirmations: 1,
  weakStopAtrMultiplier: 1.35,
  highRiskStopAtrMultiplier: 0.95,
  reversalCloseProbability: 90,
  protectedWinnerCloseProbability: 96,
  minRForDefensiveManagement: 0.55,
  maxNormalAdverseMoveR: -1.15,
  emergencyLossCloseProbability: 97,
  addOn: {
    enabled: true,
    maxLayers: 2,
    firstLayerMultiplier: 0.30,
    secondLayerMultiplier: 0.45,
    maxTotalMultiplier: 1.0
  }
};

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function numberOr(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min = 0, max = 100) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function average(values) {
  const nums = (values || []).filter(isFiniteNumber);
  if (!nums.length) return 0;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
}

function last(values) {
  return Array.isArray(values) && values.length ? values[values.length - 1] : null;
}

function sumWeights(signals) {
  return (signals || []).reduce((sum, signal) => sum + numberOr(signal.weight), 0);
}

function trendAlignsWithTrade(trend, type) {
  if (type === 'LONG') return trend === 'bullish';
  if (type === 'SHORT') return trend === 'bearish';
  return false;
}

function trendOpposesTrade(trend, type) {
  if (type === 'LONG') return trend === 'bearish';
  if (type === 'SHORT') return trend === 'bullish';
  return false;
}

function normalizeMarketType(value = 'futures') {
  const normalized = String(value || 'futures').toLowerCase();
  return normalized === 'spot' ? 'spot' : 'futures';
}

function inferTradeMarketType(trade = {}) {
  if (trade.marketType) return normalizeMarketType(trade.marketType);
  if (trade.tradeContext?.marketType) return normalizeMarketType(trade.tradeContext.marketType);
  if (trade.monitor?.marketType) return normalizeMarketType(trade.monitor.marketType);
  if (String(trade.symbol || '').includes(':')) return 'futures';
  if (trade.executionScope && trade.executionScope !== 'LEGACY_GLOBAL') return 'spot';
  return 'futures';
}

function favorableSigned(value, type) {
  const n = numberOr(value);
  return type === 'LONG' ? n : -n;
}

function directionLabel(type) {
  return type === 'LONG' ? 'bullish' : 'bearish';
}

function oppositeDirectionLabel(type) {
  return type === 'LONG' ? 'bearish' : 'bullish';
}

export function validateStoredProtection(trade = {}) {
  const entry = numberOr(trade.actualEntryPrice || trade.entryPrice);
  const stop = numberOr(trade.stopLoss);
  const tp = numberOr(trade.takeProfit);
  const type = String(trade.type || '').toUpperCase();

  if (!(entry > 0) || !(stop > 0) || !(tp > 0)) return false;
  // Stop dinamico pode passar da entrada apos parcial/breakeven. O que
  // continua obrigatorio e o TP ficar do lado lucrativo e o stop nao cruzar o alvo.
  if (type === 'LONG') return tp > entry && stop < tp;
  if (type === 'SHORT') return tp < entry && stop > tp;
  return false;
}

function getClosedCandles(candles, alreadyClosed = false) {
  if (!Array.isArray(candles)) return [];
  const valid = candles.filter(c =>
    isFiniteNumber(c.open) &&
    isFiniteNumber(c.high) &&
    isFiniteNumber(c.low) &&
    isFiniteNumber(c.close) &&
    isFiniteNumber(c.volume)
  );
  if (alreadyClosed) return valid;
  return valid.length > 1 ? valid.slice(0, -1) : [];
}

function getHealthState(score) {
  if (score >= 80) return 'Forte';
  if (score >= 60) return 'Saudavel';
  if (score >= 40) return 'Enfraquecendo';
  if (score >= 20) return 'Alto risco';
  return 'Reversao provavel';
}

function buildIndicators(klines) {
  const candles = Array.isArray(klines) ? klines : [];
  const current = last(candles);
  const previous = candles.length >= 2 ? candles[candles.length - 2] : null;
  const closes = candles.map(k => k.close).filter(isFiniteNumber);
  const volumes = candles.map(k => k.volume).filter(isFiniteNumber);
  const ema21Array = calcEMA(closes, 21);
  const ema50Array = calcEMA(closes, 50);
  const ema200Array = calcEMA(closes, 200);
  const rsiArray = calcRSI(closes, 14, true);
  const macdArrays = calcMACD(closes, true);
  const adx = calcADX(candles, 14);
  const previousAdx = calcADX(candles.slice(0, -1), 14);
  const atr = calcATR(candles, 14);
  const vwap = calcVWAP(candles);
  const avgVolume20 = average(volumes.slice(-20));
  const avgVolume5 = average(volumes.slice(-5));
  const avgRange10 = average(candles.slice(-10).map(k => k.high - k.low));

  const macdLast = macdArrays ? {
    macd: last(macdArrays.macd),
    signal: last(macdArrays.signal),
    histogram: last(macdArrays.histogram)
  } : null;

  return {
    current,
    previous,
    closes,
    ema21: last(ema21Array),
    ema50: last(ema50Array),
    ema200: last(ema200Array),
    rsi: last(rsiArray),
    rsiArray,
    macd: macdLast,
    macdArrays,
    adx,
    previousAdx,
    atr,
    vwap,
    avgVolume20,
    avgVolume5,
    avgRange10,
    volumeMomentum: calcVolumeMomentum(candles.slice(-30)),
    atrPct: current?.close ? (numberOr(atr) / current.close) * 100 : 0
  };
}

function findPivots(klines, oscillatorValues, mode = 'high', lookback = 3) {
  const pivots = [];
  if (!Array.isArray(klines) || klines.length < lookback * 2 + 5) return pivots;

  for (let i = lookback; i < klines.length - lookback; i++) {
    const value = mode === 'high' ? klines[i].high : klines[i].low;
    let isPivot = true;
    for (let j = 1; j <= lookback; j++) {
      if (mode === 'high') {
        if (klines[i - j].high >= value || klines[i + j].high > value) isPivot = false;
      } else if (klines[i - j].low <= value || klines[i + j].low < value) {
        isPivot = false;
      }
    }

    const oscillator = oscillatorValues?.[i];
    if (isPivot && isFiniteNumber(oscillator)) {
      pivots.push({ index: i, price: value, oscillator });
    }
  }

  return pivots;
}

function detectDivergence(klines, oscillatorValues, type, label) {
  const mode = type === 'LONG' ? 'high' : 'low';
  const pivots = findPivots(klines, oscillatorValues, mode)
    .filter(p => p.index >= klines.length - 55);

  if (pivots.length < 2) {
    return { detected: false, label };
  }

  const prev = pivots[pivots.length - 2];
  const curr = pivots[pivots.length - 1];
  const minPriceMove = prev.price * 0.001;
  const minOscMove = Math.max(Math.abs(prev.oscillator) * 0.05, label === 'RSI' ? 2 : 0.0001);

  const bearish = type === 'LONG'
    && curr.price > prev.price + minPriceMove
    && curr.oscillator < prev.oscillator - minOscMove;
  const bullish = type === 'SHORT'
    && curr.price < prev.price - minPriceMove
    && curr.oscillator > prev.oscillator + minOscMove;

  return {
    detected: bearish || bullish,
    label,
    kind: type === 'LONG' ? 'bearish_divergence' : 'bullish_divergence',
    previous: prev,
    current: curr
  };
}

function detectReversalCandle(klines, type) {
  const candle = last(klines);
  const previous = klines.length >= 2 ? klines[klines.length - 2] : null;
  if (!candle || !previous) return false;

  const range = Math.max(candle.high - candle.low, candle.close * 0.0001);
  const body = Math.abs(candle.close - candle.open);
  const upperWick = candle.high - Math.max(candle.open, candle.close);
  const lowerWick = Math.min(candle.open, candle.close) - candle.low;
  const midpoint = candle.low + range * 0.5;

  const bearishEngulfing = candle.close < candle.open
    && previous.close > previous.open
    && candle.open >= previous.close
    && candle.close <= previous.open;
  const bullishEngulfing = candle.close > candle.open
    && previous.close < previous.open
    && candle.open <= previous.close
    && candle.close >= previous.open;

  if (type === 'LONG') {
    return bearishEngulfing || (
      candle.close < candle.open &&
      upperWick >= body * 1.25 &&
      upperWick >= range * 0.35 &&
      candle.close < midpoint
    );
  }

  return bullishEngulfing || (
    candle.close > candle.open &&
    lowerWick >= body * 1.25 &&
    lowerWick >= range * 0.35 &&
    candle.close > midpoint
  );
}

function detectBreakoutConfirmed(klines, type) {
  if (!Array.isArray(klines) || klines.length < 30) return false;
  const candle = last(klines);
  const prior = klines.slice(-31, -1);
  const high = Math.max(...prior.map(k => k.high));
  const low = Math.min(...prior.map(k => k.low));
  const avgVolume = average(prior.slice(-20).map(k => k.volume));

  if (type === 'LONG') {
    return candle.close > high && candle.volume >= avgVolume * 1.1;
  }
  return candle.close < low && candle.volume >= avgVolume * 1.1;
}

function detectValidRetest(indicators, type) {
  const candle = indicators.current;
  if (!candle) return false;
  const ema21 = numberOr(indicators.ema21);
  const vwap = numberOr(indicators.vwap?.vwap);
  const reference = vwap > 0 ? vwap : ema21;
  if (!reference) return false;

  const tolerance = Math.max(reference * 0.0015, numberOr(indicators.atr) * 0.15);
  if (type === 'LONG') {
    return candle.low <= reference + tolerance
      && candle.close > reference
      && candle.close > candle.open;
  }
  return candle.high >= reference - tolerance
    && candle.close < reference
    && candle.close < candle.open;
}

function signal(key, label, weight, options = {}) {
  return {
    key,
    label,
    weight,
    structural: options.structural === true,
    timeframe: options.timeframe || null,
    evidence: options.evidence || null
  };
}

export function getStableRiskDistance(trade = {}) {
  const entry = numberOr(trade.actualEntryPrice || trade.entryPrice);
  if (!entry) return 0;

  const minRisk = entry * 0.0002;
  const initialRisk = numberOr(trade.initialRiskDistance || trade.riskUnitPrice);
  if (initialRisk > minRisk) return initialRisk;

  const initialStop = numberOr(trade.initialStopLoss);
  if (initialStop) {
    const distance = Math.abs(entry - initialStop);
    if (distance > minRisk) return distance;
  }

  const currentDistance = Math.abs(entry - numberOr(trade.stopLoss));
  const targetDistance = Math.abs(entry - numberOr(trade.takeProfit));

  if (targetDistance > minRisk && currentDistance > 0 && currentDistance < targetDistance * 0.35) {
    return targetDistance / 0.7;
  }

  if (currentDistance > minRisk) return currentDistance;
  if (targetDistance > minRisk) return targetDistance / 0.7;
  return currentDistance;
}

export function getRMultiple(trade, currentPrice) {
  const risk = getStableRiskDistance(trade);
  if (!risk) return 0;
  const move = trade.type === 'LONG'
    ? currentPrice - trade.entryPrice
    : trade.entryPrice - currentPrice;
  return move / risk;
}

function getAdverseSweeps(liquidity, type) {
  const adverseType = type === 'LONG' ? 'BEARISH_SWEEP' : 'BULLISH_SWEEP';
  return (liquidity?.sweeps || []).filter(sweep => sweep.type === adverseType);
}

function getFavorableSweeps(liquidity, type) {
  const favorableType = type === 'LONG' ? 'BULLISH_SWEEP' : 'BEARISH_SWEEP';
  return (liquidity?.sweeps || []).filter(sweep => sweep.type === favorableType);
}

function hasHardReversalThreat(assessment = {}) {
  const hardKeys = new Set([
    'choch',
    'adverse_bos',
    'liquidity_sweep',
    'volume_climax',
    'oi_explosive',
    'local_top_bottom'
  ]);
  const signals = Array.isArray(assessment.reversalSignals) ? assessment.reversalSignals : [];
  const hasMajorSignal = signals.some(signal => hardKeys.has(signal?.key));
  return hasMajorSignal &&
    Number(assessment.structuralConfirmations || 0) >= 1 &&
    Number(assessment.reversalConfirmations || 0) >= 2;
}

function hasTradeInvalidationThreat(assessment = {}) {
  const invalidationKeys = new Set([
    'choch',
    'adverse_bos',
    'liquidity_sweep'
  ]);
  const signals = Array.isArray(assessment.reversalSignals) ? assessment.reversalSignals : [];
  const hasInvalidation = signals.some(signal => invalidationKeys.has(signal?.key));
  return hasInvalidation &&
    Number(assessment.structuralConfirmations || 0) >= 1 &&
    Number(assessment.reversalConfirmations || 0) >= 2;
}

function shouldHoldNormalAdverseMove(trade, assessment = {}, config = DEFAULT_CONFIG) {
  const rMultiple = numberOr(assessment.rMultiple);
  if (rMultiple >= numberOr(config.minRForDefensiveManagement, 0.25)) return false;
  if (hasTradeInvalidationThreat(assessment)) return false;
  if (
    rMultiple <= numberOr(config.maxNormalAdverseMoveR, -0.75) &&
    Number(assessment.reversalProbability || 0) >= numberOr(config.emergencyLossCloseProbability, 92)
  ) {
    return false;
  }
  return true;
}

function shouldGiveContinuationRoom(trade, assessment = {}) {
  const context = assessment.tradeContext || trade?.tradeContext || {};
  if (!isTrendContinuationContext(context)) return false;
  if (assessment.state !== 'Enfraquecendo') return false;
  if (Number(assessment.reversalProbability || 0) >= 70) return false;
  if (hasHardReversalThreat(assessment)) return false;
  return true;
}

function buildSummary(assessment) {
  const state = assessment.state;
  const topReversal = assessment.reversalSignals.slice(0, 3).map(s => s.label);
  const topContinuation = assessment.continuationSignals.slice(0, 3).map(s => s.label);

  if (state === 'Reversao provavel') {
    const motivos = topReversal.length > 0 ? topReversal.join(', ') : 'perda severa de suporte/resistência e fluxo agressor contrário';
    return `Alerta crítico de reversão detectado. O trade perdeu o alinhamento institucional devido a: ${motivos}. Recomenda-se encerramento imediato para proteger capital.`;
  }

  if (state === 'Alto risco') {
    const motivos = topReversal.length > 0 ? topReversal.join(', ') : 'divergências de momentum e exaustão direcional';
    return `O trade encontra-se em alto risco operacional. Sinais de fadiga: ${motivos}. O stop loss deve ser aproximado ou a posição parcialmente reduzida.`;
  }

  if (state === 'Enfraquecendo') {
    if (isTrendContinuationContext(assessment.tradeContext) && !hasHardReversalThreat(assessment)) {
      return 'Repique normal contra uma operacao de continuidade. O monitor viu ruido de curto prazo, mas ainda nao ha reversao estrutural confirmada. Stop mantido na invalidacao real da tese.';
    }
    const motivos = topReversal.length > 0 ? topReversal.join(', ') : 'desaceleração do volume e perda de força intradiária';
    return `A tendência favorável está enfraquecendo. Fatores observados: ${motivos}. Monitoramento reforçado ativado com trailing stop mais defensivo.`;
  }

  if (state === 'Forte') {
    const motivos = topContinuation.length > 0 ? topContinuation.join(', ') : 'forte fluxo agressor, expansão de ADX e estrutura intacta';
    return `A tendência a favor do trade segue extremamente forte e acelerando. Impulsores: ${motivos}. Gestão focada na maximização de lucros e expansão de alvos (TP2/TP3).`;
  }

  const motivos = topContinuation.length > 0 ? topContinuation.join(', ') : 'médias móveis alinhadas e sustentação acima da VWAP';
  return `O trade permanece saudável e estruturalmente alinhado. Confluências ativas: ${motivos}. A posição segue gerida dentro dos parâmetros normais de trailing stop.`;
}

function buildCategoryScores({
  type,
  currentPrice,
  structures,
  indicators,
  btc,
  conditions,
  reversalSignals,
  continuationSignals
}) {
  const aligned15 = trendAlignsWithTrade(structures.s15?.trend, type);
  const aligned1h = trendAlignsWithTrade(structures.s1h?.trend, type);
  const adverse15 = trendOpposesTrade(structures.s15?.trend, type);
  const adverse1h = trendOpposesTrade(structures.s1h?.trend, type);
  const emaStackAligned = conditions.emaStackAligned;
  const emaLoss = conditions.emaLoss;
  const rsi = numberOr(indicators.i5.rsi, 50);
  const rsiAligned = type === 'LONG' ? rsi >= 52 && rsi <= 78 : rsi <= 48 && rsi >= 22;
  const rsiDanger = type === 'LONG' ? rsi < 42 || rsi > 82 : rsi > 58 || rsi < 18;
  const macdHist = numberOr(indicators.i5.macd?.histogram);
  const macdAligned = favorableSigned(macdHist, type) > 0;
  const adx = numberOr(indicators.i5.adx?.value);
  const adxExpanding = conditions.adxExpanding;
  const flowAligned = conditions.flowAligned;
  const btcAligned = btc.aligned;
  const btcAdverse = btc.adverse;
  const atrPct = numberOr(indicators.i5.atrPct);
  const rangeOk = atrPct >= 0.15 && atrPct <= 4.5;
  const lowVolNoise = conditions.lowVolNoise;
  const exhaustionPenalty = sumWeights(reversalSignals.filter(s =>
    ['volume_climax', 'rsi_divergence', 'macd_divergence', 'local_top_bottom', 'funding_extreme'].includes(s.key)
  ));

  return {
    estrutura: clamp(
      50
      + (aligned15 ? 14 : 0)
      + (aligned1h ? 12 : 0)
      + (conditions.alignedBos ? 12 : 0)
      - (adverse15 ? 18 : 0)
      - (adverse1h ? 16 : 0)
      - (conditions.adverseChoch ? 24 : 0)
    ),
    momentum: clamp(
      52
      + (rsiAligned ? 12 : 0)
      + (macdAligned ? 12 : 0)
      + (conditions.volumeRising ? 8 : 0)
      + (conditions.microMomentumAligned ? 6 : 0)
      - (rsiDanger ? 14 : 0)
      - (conditions.microMomentumAdverse ? 8 : 0)
      - (conditions.rsiDivergence ? 20 : 0)
      - (conditions.macdDivergence ? 18 : 0)
    ),
    tendencia: clamp(
      50
      + (emaStackAligned ? 18 : 0)
      + (adx >= 25 ? 12 : adx >= 18 ? 5 : -10)
      + (adxExpanding ? 10 : 0)
      - (emaLoss ? 20 : 0)
      - (conditions.adxWeakening ? 12 : 0)
    ),
    fluxo: clamp(
      50
      + (flowAligned ? 18 : 0)
      + (conditions.volumeRising ? 10 : 0)
      + (conditions.oiAligned ? 8 : 0)
      - (conditions.flowAdverse ? 18 : 0)
      - (conditions.oiExplosiveAdverse ? 14 : 0)
      - (conditions.fundingExtreme ? 10 : 0)
    ),
    liquidez: clamp(
      55
      + (conditions.favorableSweep ? 10 : 0)
      + (conditions.validRetest ? 8 : 0)
      - (conditions.adverseSweep ? 22 : 0)
      - (conditions.localTopBottom ? 16 : 0)
    ),
    btcContexto: clamp(55 + (btcAligned ? 18 : 0) - (btcAdverse ? 24 : 0)),
    volatilidade: clamp(55 + (rangeOk ? 12 : 0) + (conditions.squeezeExpansion ? 8 : 0) - (lowVolNoise ? 26 : 0)),
    exaustao: clamp(86 - exhaustionPenalty)
  };
}

function weightedHealthScore(scores) {
  const weights = {
    estrutura: 0.18,
    momentum: 0.16,
    tendencia: 0.16,
    fluxo: 0.12,
    liquidez: 0.12,
    btcContexto: 0.10,
    volatilidade: 0.08,
    exaustao: 0.08
  };

  return Math.round(Object.entries(weights).reduce((sum, [key, weight]) => {
    return sum + numberOr(scores[key], 50) * weight;
  }, 0));
}

function buildRecommendedActions(assessment) {
  if (assessment.state === 'Reversao provavel') {
    return ['fechar_trade', 'bloquear_reentrada_imediata'];
  }
  if (assessment.state === 'Alto risco') {
    return ['aproximar_stop', 'reduzir_posicao'];
  }
  if (assessment.state === 'Enfraquecendo') {
    if (isTrendContinuationContext(assessment.tradeContext) && !hasHardReversalThreat(assessment)) {
      return ['manter_stop_estrutural', 'monitorar_reversao_real'];
    }
    return ['aproximar_stop', 'trailing_mais_agressivo'];
  }
  if (assessment.state === 'Forte') {
    return ['expandir_tp2_tp3', 'trailing_mais_flexivel'];
  }
  return ['manter_gestao_atual'];
}

export function buildTradeMonitorAssessment(input = {}) {
  const trade = input.trade || {};
  const marketData = input.marketData || input;
  const alreadyClosed = input.closedCandleData === true;
  const type = trade.type === 'SHORT' ? 'SHORT' : 'LONG';

  const c1m = getClosedCandles(marketData.candles1m, alreadyClosed);
  const c5m = getClosedCandles(marketData.candles5m, alreadyClosed);
  const c15m = getClosedCandles(marketData.candles15m, alreadyClosed);
  const c1h = getClosedCandles(marketData.candles1h, alreadyClosed);
  const btc1hCandles = getClosedCandles(marketData.btc1h, alreadyClosed);
  const btc4hCandles = getClosedCandles(marketData.btc4h, alreadyClosed);

  const primary = c5m.length >= 60 ? c5m : c15m;
  const confirmation = c15m.length >= 60 ? c15m : c1h;
  const higher = c1h.length >= 60 ? c1h : confirmation;
  const currentPrice = numberOr(
    marketData.ticker?.last ?? marketData.ticker?.close ?? last(primary)?.close,
    numberOr(trade.entryPrice)
  );

  if (!primary.length || !confirmation.length || !currentPrice) {
    return {
      available: false,
      tradeHealthScore: 0,
      state: 'Dados insuficientes',
      reversalProbability: 0,
      continuationProbability: 0,
      trendStrength: 0,
      protectionReason: 'Dados insuficientes para monitorar o trade.',
      summary: 'Dados insuficientes para monitorar o trade.',
      categoryScores: {},
      reversalSignals: [],
      continuationSignals: [],
      recommendedActions: [],
      currentPrice,
      closedCandleOnly: true
    };
  }

  const i1m = buildIndicators(c1m);
  const i5 = buildIndicators(primary);
  const i15 = buildIndicators(confirmation);
  const i1h = buildIndicators(higher);
  const iBtc1h = buildIndicators(btc1hCandles);
  const iBtc4h = buildIndicators(btc4hCandles);

  const s15 = detectStructure(confirmation, '15m');
  const s1h = detectStructure(higher, '1h');
  const btcS1h = detectStructure(btc1hCandles, '1h');
  const btcS4h = detectStructure(btc4hCandles, '4h');
  const liquidity5m = detectLiquidity(primary);

  const rsiDivergence = detectDivergence(primary, i5.rsiArray, type, 'RSI');
  const macdDivergence = detectDivergence(primary, i5.macdArrays?.histogram, type, 'MACD');
  const reversalCandle = detectReversalCandle(primary, type);
  const adverseSweeps = getAdverseSweeps(liquidity5m, type);
  const favorableSweeps = getFavorableSweeps(liquidity5m, type);
  const derivativeVolume = detectDerivativesAndVolume(primary, marketData.ticker || {}, marketData.derivatives || {});

  const ema21 = numberOr(i5.ema21);
  const ema50 = numberOr(i5.ema50);
  const emaLoss = type === 'LONG'
    ? currentPrice < ema21 || currentPrice < ema50
    : currentPrice > ema21 || currentPrice > ema50;
  const emaStackAligned = type === 'LONG'
    ? currentPrice > ema21 && ema21 > ema50
    : currentPrice < ema21 && ema21 < ema50;

  const vwapPrice = numberOr(i5.vwap?.vwap);
  const vwapLoss = vwapPrice > 0
    ? (type === 'LONG' ? currentPrice < vwapPrice : currentPrice > vwapPrice)
    : false;
  const vwapHold = vwapPrice > 0
    ? (type === 'LONG' ? currentPrice >= vwapPrice : currentPrice <= vwapPrice)
    : false;

  const currentAdx = numberOr(i5.adx?.value);
  const previousAdx = numberOr(i5.previousAdx?.value);
  const adxWeakening = previousAdx > 0 && currentAdx < previousAdx - 2;
  const adxExpanding = currentAdx >= 20 && previousAdx > 0 && currentAdx > previousAdx + 2;
  const volumeRising = i5.avgVolume20 > 0 && i5.avgVolume5 >= i5.avgVolume20 * 1.12;
  const volumeClimax = i5.avgVolume20 > 0 && numberOr(i5.current?.volume) >= i5.avgVolume20 * 2 && reversalCandle;
  const microMomentumAdverse = c1m.length >= 40
    && favorableSigned(numberOr(i1m.current?.close) - numberOr(i1m.ema21), type) < 0
    && favorableSigned(numberOr(i1m.macd?.histogram), type) < 0;
  const microMomentumAligned = c1m.length >= 40
    && favorableSigned(numberOr(i1m.current?.close) - numberOr(i1m.ema21), type) > 0
    && favorableSigned(numberOr(i1m.macd?.histogram), type) > 0;
  const breakoutConfirmed = detectBreakoutConfirmed(primary, type);
  const validRetest = detectValidRetest(i5, type);
  const squeezeNow = calculateSqueeze(primary, 20);
  const squeezePrev = calculateSqueeze(primary.slice(0, -1), 20);
  const squeezeExpansion = squeezePrev.isSqueeze === true && squeezeNow.isSqueeze === false && numberOr(i5.atr) > 0;

  const fundingRate = numberOr(marketData.derivatives?.fundingRate);
  const fundingExtreme = type === 'LONG' ? fundingRate > 0.0007 : fundingRate < -0.0007;
  const oiChangePct = numberOr(marketData.derivatives?.oiChangePct ?? marketData.derivatives?.openInterestChangePct);
  const shortMove = type === 'LONG'
    ? currentPrice - numberOr(i5.previous?.close, currentPrice)
    : numberOr(i5.previous?.close, currentPrice) - currentPrice;
  const oiExplosiveAdverse = Math.abs(oiChangePct) >= 6 && shortMove < 0;
  const oiAligned = oiChangePct > 1.5 && shortMove > 0;

  const flowDeltaRatio = numberOr(marketData.aggressorFlow?.deltaRatio);
  const proxyFlow = i5.volumeMomentum;
  const flowAligned = marketData.aggressorFlow?.available
    ? favorableSigned(flowDeltaRatio, type) > 0.08
    : favorableSigned(proxyFlow, type) > 0;
  const flowAdverse = marketData.aggressorFlow?.available
    ? favorableSigned(flowDeltaRatio, type) < -0.08
    : favorableSigned(proxyFlow, type) < 0;

  const adverseChoch = (s15.choch && trendOpposesTrade(s15.trend, type))
    || (s1h.choch && trendOpposesTrade(s1h.trend, type));
  const adverseBos = (s15.bos && trendOpposesTrade(s15.trend, type))
    || (s1h.bos && trendOpposesTrade(s1h.trend, type));
  const alignedBos = (s15.bos && trendAlignsWithTrade(s15.trend, type))
    || (s1h.bos && trendAlignsWithTrade(s1h.trend, type));

  const btcTrendAdverse = trendOpposesTrade(btcS1h.trend, type) || trendOpposesTrade(btcS4h.trend, type);
  const btcTrendAligned = trendAlignsWithTrade(btcS1h.trend, type) || trendAlignsWithTrade(btcS4h.trend, type);
  const btcEmaAligned = type === 'LONG'
    ? numberOr(iBtc1h.current?.close) > numberOr(iBtc1h.ema50) || numberOr(iBtc4h.current?.close) > numberOr(iBtc4h.ema50)
    : numberOr(iBtc1h.current?.close) < numberOr(iBtc1h.ema50) || numberOr(iBtc4h.current?.close) < numberOr(iBtc4h.ema50);
  const btcAligned = btcTrendAligned || btcEmaAligned;
  const btcAdverse = btcTrendAdverse && !btcEmaAligned;

  const positionInZone = numberOr(s15.positionInZone, 0.5);
  const localTopBottom = type === 'LONG'
    ? positionInZone > 0.84 && (adverseSweeps.length > 0 || reversalCandle || volumeClimax)
    : positionInZone < 0.16 && (adverseSweeps.length > 0 || reversalCandle || volumeClimax);
  const lowVolNoise = numberOr(i5.atrPct) < 0.12 && currentAdx > 0 && currentAdx < 18 && !volumeRising;

  const reversalSignals = [];
  if (adverseChoch) reversalSignals.push(signal('choch', `CHOCH ${oppositeDirectionLabel(type)} em candle fechado`, 18, { structural: true, timeframe: '15m/1h' }));
  if (adverseBos) reversalSignals.push(signal('adverse_bos', `BOS contra ${directionLabel(type)}`, 14, { structural: true, timeframe: '15m/1h' }));
  if (rsiDivergence.detected) reversalSignals.push(signal('rsi_divergence', `divergencia ${oppositeDirectionLabel(type)} no RSI`, 12, { timeframe: '5m/15m' }));
  if (macdDivergence.detected) reversalSignals.push(signal('macd_divergence', `divergencia ${oppositeDirectionLabel(type)} no MACD`, 10, { timeframe: '5m/15m' }));
  if (adverseSweeps.length > 0) reversalSignals.push(signal('liquidity_sweep', 'liquidity sweep contra a posicao', 12, { structural: true, timeframe: '5m/15m' }));
  if (volumeClimax) reversalSignals.push(signal('volume_climax', 'volume climax com candle de reversao', 10, { timeframe: '5m/15m' }));
  if (fundingExtreme) reversalSignals.push(signal('funding_extreme', 'funding extremo contra o trade', 8));
  if (oiExplosiveAdverse) reversalSignals.push(signal('oi_explosive', 'OI explosivo com preco contra', 8));
  if (reversalCandle) reversalSignals.push(signal('reversal_candle', 'candle de reversao confirmado', 8, { timeframe: '5m/15m' }));
  if (microMomentumAdverse) reversalSignals.push(signal('micro_momentum_loss', '1m perdeu momentum a favor', 4, { timeframe: '1m' }));
  if (emaLoss) reversalSignals.push(signal('ema_loss', 'perda de EMA importante', 10, { structural: true, timeframe: '5m/15m' }));
  if (vwapLoss) reversalSignals.push(signal('vwap_loss', 'perda da VWAP', 8, { structural: true, timeframe: '5m/15m' }));
  if (adxWeakening) reversalSignals.push(signal('adx_weakening', 'ADX enfraquecendo', 6));
  if (btcAdverse) reversalSignals.push(signal('btc_context', 'BTC contra o trade', 6, { structural: true, timeframe: 'BTC 1h/4h' }));
  if (localTopBottom) reversalSignals.push(signal('local_top_bottom', type === 'LONG' ? 'topo local provavel' : 'fundo local provavel', 8, { structural: true }));

  const continuationSignals = [];
  if (alignedBos) continuationSignals.push(signal('bos', `novo BOS ${directionLabel(type)}`, 18, { structural: true, timeframe: '15m/1h' }));
  if (adxExpanding) continuationSignals.push(signal('adx_expanding', 'ADX expandindo', 12));
  if (volumeRising) continuationSignals.push(signal('volume_rising', 'volume crescente', 10));
  if (microMomentumAligned) continuationSignals.push(signal('micro_momentum_aligned', '1m acelerando a favor', 4, { timeframe: '1m' }));
  if (breakoutConfirmed) continuationSignals.push(signal('breakout_confirmed', 'breakout confirmado', 14, { structural: true, timeframe: '5m/15m' }));
  if (validRetest) continuationSignals.push(signal('valid_retest', 'reteste valido de EMA/VWAP', 12, { structural: true, timeframe: '5m/15m' }));
  if (squeezeExpansion) continuationSignals.push(signal('squeeze_expansion', 'squeeze expansion', 10));
  if (emaStackAligned) continuationSignals.push(signal('ema_stack', 'EMAs alinhadas com a tendencia', 10));
  if (vwapHold) continuationSignals.push(signal('vwap_hold', 'preco sustentando VWAP', 8));
  if (btcAligned) continuationSignals.push(signal('btc_aligned', 'BTC alinhado no macro', 8, { timeframe: 'BTC 1h/4h' }));
  if (flowAligned) continuationSignals.push(signal('flow_aligned', 'fluxo agressor a favor', 8));

  const conditions = {
    adverseChoch,
    adverseBos,
    alignedBos,
    rsiDivergence: rsiDivergence.detected,
    macdDivergence: macdDivergence.detected,
    adverseSweep: adverseSweeps.length > 0,
    favorableSweep: favorableSweeps.length > 0,
    volumeClimax,
    fundingExtreme,
    oiExplosiveAdverse,
    oiAligned,
    reversalCandle,
    microMomentumAdverse,
    microMomentumAligned,
    emaLoss,
    emaStackAligned,
    vwapLoss,
    vwapHold,
    adxWeakening,
    adxExpanding,
    volumeRising,
    breakoutConfirmed,
    validRetest,
    squeezeExpansion,
    flowAligned,
    flowAdverse,
    localTopBottom,
    lowVolNoise
  };

  const categoryScores = buildCategoryScores({
    type,
    currentPrice,
    structures: { s15, s1h },
    indicators: { i1m, i5, i15, i1h },
    btc: { aligned: btcAligned, adverse: btcAdverse },
    conditions,
    reversalSignals,
    continuationSignals
  });

  const tradeHealthScore = weightedHealthScore(categoryScores);
  const rawReversal = sumWeights(reversalSignals);
  const rawContinuation = sumWeights(continuationSignals);
  const reversalProbability = Math.round(clamp(rawReversal + (tradeHealthScore < 40 ? 8 : 0) - (rawContinuation > 55 ? 6 : 0)));
  const continuationProbability = Math.round(clamp(rawContinuation + (tradeHealthScore >= 70 ? 5 : 0) - (rawReversal > 55 ? 8 : 0)));
  const trendStrength = Math.round(clamp((categoryScores.estrutura + categoryScores.tendencia + categoryScores.momentum) / 3));
  const state = getHealthState(tradeHealthScore);
  const structuralConfirmations = reversalSignals.filter(s => s.structural).length;
  const continuationStructuralConfirmations = continuationSignals.filter(s => s.structural).length;

  const assessment = {
    available: true,
    currentPrice,
    tradeHealthScore,
    state,
    reversalProbability,
    continuationProbability,
    trendStrength,
    categoryScores,
    reversalSignals,
    continuationSignals,
    reversalConfirmations: reversalSignals.length,
    continuationConfirmations: continuationSignals.length,
    structuralConfirmations,
    continuationStructuralConfirmations,
    closedCandleOnly: true,
    lowVolNoise,
    rMultiple: getRMultiple(trade, currentPrice),
    protectionReason: '',
    summary: '',
    recommendedActions: [],
    timeframes: {
      execution: ['1m', '5m'],
      confirmation: ['15m', '1h'],
      macro: ['BTC 1h', 'BTC 4h']
    },
    structures: {
      confirmation15m: s15,
      confirmation1h: s1h,
      btc1h: btcS1h,
      btc4h: btcS4h
    },
    indicatorSnapshot: {
      rsi: i5.rsi,
      macdHistogram: i5.macd?.histogram,
      adx: i5.adx?.value,
      atr: i5.atr,
      atrPct: i5.atrPct,
      vwap: i5.vwap?.vwap,
      ema21: i5.ema21,
      ema50: i5.ema50,
      oiChangePct,
      fundingRate,
      flowDeltaRatio: marketData.aggressorFlow?.available ? flowDeltaRatio : null,
      proxyVolumeMomentum: proxyFlow
    }
  };

  assessment.tradeContext = trade.tradeContext || classifyTradeContext({
    trade,
    signal: type,
    reason: trade.reason,
    stages: {
      stage1: s15,
      stage1_4h: s1h,
      stage2: liquidity5m
    },
    smartMoneyData: {
      trend: s15.trend,
      phase: s15.phase,
      bosDetected: !!s15.bos || !!s1h.bos,
      chochDetected: !!s15.choch || !!s1h.choch,
      liquiditySweeps: liquidity5m?.sweeps || []
    }
  });
  assessment.summary = buildSummary(assessment);
  assessment.protectionReason = assessment.summary;
  assessment.recommendedActions = buildRecommendedActions(assessment);
  return assessment;
}

function getProtectiveStop(trade, assessment, multiplier) {
  const currentPrice = numberOr(assessment.currentPrice);
  const entry = numberOr(trade.entryPrice);
  const oldStop = numberOr(trade.stopLoss);
  const atr = Math.max(numberOr(assessment.indicatorSnapshot?.atr), currentPrice * 0.0015);
  if (!currentPrice || !entry || !oldStop || !atr) return null;

  let nextStop;
  if (trade.type === 'LONG') {
    nextStop = currentPrice - atr * multiplier;
    if (assessment.rMultiple >= 0.4) nextStop = Math.max(nextStop, entry * 1.0002);
    if (nextStop <= oldStop * 1.001) return null;
    if (nextStop >= currentPrice - atr * 0.2) return null;
  } else {
    nextStop = currentPrice + atr * multiplier;
    if (assessment.rMultiple >= 0.4) nextStop = Math.min(nextStop, entry * 0.9998);
    if (nextStop >= oldStop * 0.999) return null;
    if (nextStop <= currentPrice + atr * 0.2) return null;
  }

  return nextStop;
}

function buildExpandedTargets(trade, assessment) {
  const currentPrice = numberOr(assessment.currentPrice);
  const entry = numberOr(trade.entryPrice);
  const atr = Math.max(numberOr(assessment.indicatorSnapshot?.atr), currentPrice * 0.002);
  const risk = Math.max(getStableRiskDistance(trade), atr);
  const tp1 = numberOr(trade.takeProfit) || (trade.type === 'LONG' ? entry + risk * 2 : entry - risk * 2);

  if (trade.type === 'LONG') {
    const takeProfit2 = Math.max(numberOr(trade.takeProfit2), tp1 + atr * 1.5, currentPrice + risk * 0.8);
    const takeProfit3 = Math.max(numberOr(trade.takeProfit3), takeProfit2 + atr * 2.0, currentPrice + risk * 1.6);
    return { takeProfit2, takeProfit3 };
  }

  const takeProfit2 = Math.min(numberOr(trade.takeProfit2) || tp1, tp1 - atr * 1.5, currentPrice - risk * 0.8);
  const takeProfit3 = Math.min(numberOr(trade.takeProfit3) || takeProfit2, takeProfit2 - atr * 2.0, currentPrice - risk * 1.6);
  return { takeProfit2, takeProfit3 };
}

function getActionBlocker(trade, assessment, config, mode = 'reversal', options = {}) {
  if (!assessment.available) return 'ASSESSMENT_UNAVAILABLE';

  const isForced = options.isManual === true;

  if (!isForced) {
    if (!assessment.closedCandleOnly) return 'OPEN_CANDLE_BLOCK';
    if (assessment.lowVolNoise) return 'LOW_VOLATILITY_NOISE';
  }

  const now = Date.now();
  const ageMs = now - new Date(trade.timestamp || now).getTime();
  if (!isForced && ageMs < config.minAgeBeforeActionMs) return 'TRADE_TOO_NEW';

  const count = numberOr(trade.monitorActionCount);
  if (!isForced && count >= config.maxChangesPerTrade) return 'MAX_CHANGES_REACHED';

  const lastActionAt = trade.monitorLastActionAt ? new Date(trade.monitorLastActionAt).getTime() : 0;
  if (!isForced && lastActionAt && now - lastActionAt < config.minActionIntervalMs) return 'ACTION_COOLDOWN';

  if (mode === 'continuation') {
    if (!isForced && assessment.continuationConfirmations < config.minContinuationConfirmations) return 'INSUFFICIENT_CONTINUATION_CONFIRMATIONS';
    if (!isForced && assessment.continuationStructuralConfirmations < config.minStructuralConfirmations) return 'NO_STRUCTURAL_CONFIRMATION';
    return null;
  }

  if (!isForced && assessment.reversalConfirmations < config.minReversalConfirmations) return 'INSUFFICIENT_REVERSAL_CONFIRMATIONS';
  if (!isForced && assessment.structuralConfirmations < config.minStructuralConfirmations) return 'NO_STRUCTURAL_CONFIRMATION';
  return null;
}

export function planTradeManagementActions(trade, assessment, config = DEFAULT_CONFIG, options = {}) {
  const actions = [];
  const reversalBlocker = getActionBlocker(trade, assessment, config, 'reversal', options);
  const continuationBlocker = getActionBlocker(trade, assessment, config, 'continuation', options);
  const strongWinner = assessment.rMultiple >= 1.2;
  const continuationContext = isTrendContinuationContext(assessment.tradeContext || trade?.tradeContext);
  const hardReversalThreat = hasHardReversalThreat(assessment);
  const normalAdverseMove = shouldHoldNormalAdverseMove(trade, assessment, config);

  if (assessment.state === 'Reversao provavel' || assessment.reversalProbability >= config.reversalCloseProbability) {
    if (continuationContext && !hardReversalThreat) {
      if (!reversalBlocker && strongWinner) {
        const stopPrice = getProtectiveStop(trade, assessment, config.weakStopAtrMultiplier);
        if (stopPrice) actions.push({ type: 'MOVE_STOP', stopPrice, reason: assessment.summary });
      }
      return actions;
    }

    if (
      !normalAdverseMove &&
      !reversalBlocker &&
      assessment.reversalConfirmations >= config.minCloseConfirmations &&
      assessment.structuralConfirmations >= config.minStructuralConfirmations &&
      (!strongWinner || (
        assessment.reversalProbability >= config.protectedWinnerCloseProbability &&
        assessment.reversalConfirmations >= config.minCloseConfirmations + 1
      ))
    ) {
      actions.push({
        type: 'CLOSE_TRADE',
        reason: assessment.summary,
        blockReentry: true
      });
      return actions;
    }

    if (normalAdverseMove) {
      return actions;
    }

    if (!reversalBlocker) {
      if (!trade.partialApplied && !trade.monitor?.adaptivePartialApplied) {
        actions.push({
          type: 'REDUCE_POSITION',
          pct: config.partialReducePct,
          reason: assessment.summary
        });
      }
      const stopPrice = getProtectiveStop(trade, assessment, config.highRiskStopAtrMultiplier);
      if (stopPrice) {
        actions.push({
          type: 'MOVE_STOP',
          stopPrice,
          reason: assessment.summary
        });
      }
    }
    return actions;
  }

  if (assessment.state === 'Alto risco' || assessment.reversalProbability >= 70) {
    if (continuationContext && !hardReversalThreat) {
      return actions;
    }

    if (normalAdverseMove) {
      return actions;
    }

    if (!reversalBlocker) {
      const stopPrice = getProtectiveStop(trade, assessment, config.highRiskStopAtrMultiplier);
      if (stopPrice) actions.push({ type: 'MOVE_STOP', stopPrice, reason: assessment.summary });
      if (!trade.partialApplied && !trade.monitor?.adaptivePartialApplied && assessment.rMultiple >= 0.3) {
        actions.push({ type: 'REDUCE_POSITION', pct: config.partialReducePct, reason: assessment.summary });
      }
    }
    return actions;
  }

  if (assessment.state === 'Enfraquecendo') {
    if (shouldGiveContinuationRoom(trade, assessment)) {
      return actions;
    }
    if (normalAdverseMove) {
      return actions;
    }
    if (!reversalBlocker) {
      const stopPrice = getProtectiveStop(trade, assessment, config.weakStopAtrMultiplier);
      if (stopPrice) actions.push({ type: 'MOVE_STOP', stopPrice, reason: assessment.summary });
    }
    return actions;
  }

  if (assessment.state === 'Forte' && assessment.continuationProbability >= 70) {
    if (!continuationBlocker) {
      const addOnPlan = planPositionAddOn(trade, assessment, config);
      if (addOnPlan.ready) {
        actions.push({
          type: 'ADD_TO_POSITION',
          plan: addOnPlan,
          reason: addOnPlan.reason
        });
      } else {
        actions.push({
          type: 'EXPAND_TARGETS',
          targets: buildExpandedTargets(trade, assessment),
          reason: assessment.summary
        });
      }
    }
  }

  return actions;
}

class TradeMonitorEngine {
  constructor(config = DEFAULT_CONFIG) {
    this.physicalExitLocks = new Set();
    this.config = config;
    this.running = false;
    this.lastRunAt = null;
    this.lastResults = [];
  }

  async reconcilePositions() {
    if (isObservationOnly()) return observationOrderRefusal();
    try {
      const openTrades = await Trade.find({ ...activeExposureFilter(), mode: 'REAL', executionScope: { $ne: 'PERSONAL_REAL' }, exchangeAccountId: null }).sort({ timestamp: 1 });
      if (openTrades.length === 0) return;

      const modifySetting = await Settings.findOne({ key: 'modify_sl_tp_auto' });
      const modifySlTpAuto = modifySetting ? modifySetting.value !== false : true;

      for (const trade of openTrades) {
        if (trade.monitor?.physicalExit) {
          const exit = trade.monitor.physicalExit;
          if (exit.kind === 'CLOSE') {
            await this.closeTrade(trade, { currentPrice: exit.referencePrice || trade.entryPrice }, exit.reason, exit.blockReentry).catch(error => logger.error(`[RECONCILER] Saida pendente: ${error.message}`));
          } else {
            const client = binanceExecutor.getRealPositionClient(trade.exchange || 'binance');
            if (client) await this.withPhysicalExitLock(trade, () => this.executePhysicalReduction(trade, client, exit.requestedAmount, 'REDUCE')).catch(error => logger.error(`[RECONCILER] Parcial pendente: ${error.message}`));
          }
          continue;
        }
        if (!modifySlTpAuto) continue;
        if (trade.autoManage === false) continue;

        let positionLock = null;
        let positionGuard = null;
        try {
          const exchangeName = trade.exchange || 'binance';
          const client = binanceExecutor.getRealPositionClient(exchangeName);
          if (!client) continue;
          if (!trade._id || inferTradeMarketType(trade) !== 'futures') continue;
          const scope = executionScopeKey(trade);
          positionLock = await executionCoordinator.acquire(scope, `position:${trade._id}`);
          if (!positionLock) continue;
          positionGuard = { scope, tradeId: String(trade._id), mutationStarted: false, readOnly: false };
          const fresh = await Trade.findOne({ _id: trade._id });
          if (!fresh || fresh.mode !== 'REAL' || fresh.symbol !== trade.symbol || fresh.type !== trade.type ||
              fresh.status === 'CLOSED' || fresh.monitor?.physicalExit || fresh.exchangeAccountId ||
              fresh.executionScope === 'PERSONAL_REAL' || executionScopeKey(fresh) !== scope) continue;
          Object.assign(trade, { monitor: fresh.monitor, amount: fresh.amount, status: fresh.status,
            orderState: fresh.orderState, stopOrderId: fresh.stopOrderId, stopLoss: fresh.stopLoss, tpOrderIds: fresh.tpOrderIds,
            autoManage: fresh.autoManage, isManual: fresh.isManual, takeProfit: fresh.takeProfit,
            takeProfit2: fresh.takeProfit2, takeProfit3: fresh.takeProfit3 });
          if (trade.autoManage === false) continue;
          if (trade.isManual === true) {
            trade.autoManage = false;
            await trade.save();
            continue;
          }
          if (!validateStoredProtection(trade)) {
            const warnedAt = new Date(trade.monitor?.invalidProtectionWarnedAt || 0).getTime();
            if (!Number.isFinite(warnedAt) || Date.now() - warnedAt >= 15 * 60 * 1000) {
              trade.monitor = { ...(trade.monitor || {}), invalidProtectionWarnedAt: new Date() };
              await this.markProtectionUnknown(trade, 'INVALID_STORED_PROTECTION');
            }
            continue;
          }

          const symbol = trade.symbol;

          // 1. Fetch positions and open orders from the exchange
          const positions = await client.fetchPositions([symbol]).catch(err => {
            logger.warn(`[RECONCILER] Falha ao buscar posições para ${symbol} em ${exchangeName}: ${err.message}`);
            return null;
          });

          const snapshot = readPositionSnapshot(positions, symbol);
          if (!snapshot.reliable || snapshot.active.length > 1) {
            await this.markProtectionUnknown(trade, 'POSITION_STATE_UNVERIFIED');
            continue;
          }

          const protectionSnapshot = await binanceExecutor.fetchProtectionOrders(symbol, exchangeName, client);
          if (!protectionSnapshot.reliable) {
            logger.error(`[RECONCILER] Sincronizacao de TP/SL suspensa em ${symbol}: nao foi possivel confirmar as ordens condicionais abertas.`);
            await this.markProtectionUnknown(trade, 'PROTECTION_SNAPSHOT_UNVERIFIED');
            continue;
          }
          let openOrders = protectionSnapshot.orders;

          // 2. Identify the active position amount
          const pos = snapshot.position;
          const contracts = snapshot.amount;
          if (pos && (String(pos.side || '').toUpperCase() !== trade.type || pos.hedged === true ||
            String(pos.info?.positionSide || 'BOTH').toUpperCase() !== 'BOTH')) {
            await this.markProtectionUnknown(trade, 'POSITION_IDENTITY_MISMATCH');
            continue;
          }

          if (contracts === 0) {
            if (trade.monitor?.entryPending && trade.monitor?.entryReservation) {
              const entry = await lookupOrderByClientId(client, symbol, trade.clientOrderId).catch(() => null);
              if (!isTerminalOrder(entry) || entry.filled == null || !Number.isFinite(Number(entry.filled)) || Number(entry.filled) < 0) continue;
              if (Number(entry.filled) > 0) continue; // An entry fill does not prove a later exit.
              trade.status = Number(entry.filled) > 0 ? 'CLOSED' : 'ERROR';
              trade.orderState = Number(entry.filled) > 0 ? 'CLOSED_CONFIRMED' : 'EXECUTION_ERROR';
              trade.remainingAmount = 0;
              trade.pnlReliable = false;
              trade.realizedPnlSource = 'TERMINAL_ENTRY_FLAT_PNL_UNRESOLVED';
              trade.monitor.entryPending = false;
              trade.markModified('monitor');
              await trade.save();
              await executionCoordinator.release(trade.monitor.entryReservation).catch(() => null);
              continue;
            }
            if (trade.status === 'ERROR' && needsExposureRecovery(trade)) continue;
            if (trade.status === 'PENDING') {
              const intentAgeMs = Date.now() - new Date(trade.timestamp || 0).getTime();
              if (Number.isFinite(intentAgeMs) && intentAgeMs >= 5 * 60 * 1000) {
                trade.status = 'ERROR';
                trade.orderState = 'DESYNC_REQUIRES_ATTENTION';
                trade.closeReason = 'Intent de entrada requer reconciliacao; ordem e exposicao nao confirmadas.';
                trade.executionEvents = [
                  ...(trade.executionEvents || []),
                  { type: 'EXECUTION_INTENT_EXPIRED_NO_POSITION', at: new Date() }
                ].slice(-20);
                await trade.save();
                logger.error(`[RECONCILER] Intent pendente de ${symbol} expirou sem posicao confirmada. Marcado para revisao, sem repetir ordem.`);
              }
            }
            logger.info(`[RECONCILER] Posição para ${symbol} está zerada na exchange. Pulando sincronização física de ordens.`);
            continue;
          }

          const recoveredPendingPosition = needsExposureRecovery(trade);
          if (recoveredPendingPosition) {
            trade.amount = contracts;
            trade.remainingAmount = contracts;
            trade.actualEntryAmount = contracts;
            const recoveredEntry = Number(pos?.entryPrice ?? pos?.info?.entryPrice);
            if (Number.isFinite(recoveredEntry) && recoveredEntry > 0) trade.actualEntryPrice = recoveredEntry;
            trade.executionEvents = [
              ...(trade.executionEvents || []),
              { type: 'ENTRY_RECOVERED_FROM_EXCHANGE_POSITION', at: new Date(), actualAmount: contracts }
            ].slice(-20);
            await trade.save();
            logger.warn(`[RECONCILER] Posicao ${symbol} recuperada a partir de intent pendente. Protecao fisica sera validada agora.`);
          }

          // 3. Stop Loss Reconciliation
          const stopSide = trade.side === 'buy' ? 'sell' : 'buy';
          const readActiveStops = async orders => {
            const candidates = orders.filter(order => isActiveStopOrder(order, stopSide));
            const confirmed = await Promise.all(candidates.map(order =>
              binanceExecutor.fetchProtectionOrderById(symbol, order.id ?? order.info?.algoId ?? order.info?.orderId, exchangeName, client)));
            return confirmed.filter(row => row.reliable && isActiveStopOrder(row.order, stopSide)).map(row => row.order);
          };
          let activeStopOrders = await readActiveStops(openOrders);

          let slNeedsSync = false;
          if (activeStopOrders.length === 0) {
            await this.markProtectionUnknown(trade, 'STOP_UNVERIFIED');
            if (recoveredPendingPosition) {
              const recoveredStopOk = await binanceExecutor.ensureStopLoss(
                trade.symbol,
                trade.side,
                trade.stopLoss,
                contracts,
                null,
                 exchangeName,
                 trade,
                 positionGuard
              );
              if (recoveredStopOk) {
                const refreshedProtection = await binanceExecutor.fetchProtectionOrders(symbol, exchangeName, client);
                if (refreshedProtection.reliable) {
                  openOrders = refreshedProtection.orders;
                  activeStopOrders = await readActiveStops(openOrders);
                }
              }
              if (activeStopOrders.length === 0) {
                logger.error(`[RECONCILER] Posicao recuperada em ${symbol}, mas o Stop Loss nao foi confirmado. Revisao imediata obrigatoria.`);
              }
            }
          }

          if (activeStopOrders.length === 0) {
            const warnedAt = new Date(trade.monitor?.physicalProtectionWarnedAt || 0).getTime();
            if (!Number.isFinite(warnedAt) || Date.now() - warnedAt >= 15 * 60 * 1000) {
              logger.error(`[RECONCILER] Nenhum Stop Loss confirmado para ${symbol}. Recriacao automatica bloqueada: a ordem pode existir na exchange sem aparecer na consulta. Revise a protecao da posicao.`);
              trade.monitor = {
                ...(trade.monitor || {}),
                physicalProtectionReviewRequired: true,
                physicalProtectionWarnedAt: new Date(),
                physicalProtectionReason: 'Stop nao confirmado pela consulta; recriacao bloqueada para nao duplicar ordens.'
              };
              trade.markModified('monitor');
              await trade.save();
            }
            continue;
          } else {
            const firstStop = activeStopOrders[0];
            const stopPriceOnExchange = parseFloat(firstStop.triggerPrice || firstStop.stopPrice || firstStop.info?.triggerPrice || firstStop.info?.stopPrice || 0);
            const amountOnExchange = Number(firstStop.remaining ?? firstStop.amount ?? firstStop.info?.quantity ?? firstStop.info?.origQty ?? 0);
            const closesPosition = [true, 'true'].includes(firstStop.closePosition ?? firstStop.info?.closePosition);

            const priceDivergence = Math.abs(stopPriceOnExchange - trade.stopLoss) / trade.stopLoss > 0.001; // 0.1% tolerância
            const amountDivergence = !closesPosition && (!Number.isFinite(amountOnExchange) ||
              amountOnExchange < contracts - 1e-10 || (amountOnExchange - contracts) / contracts > 0.01);

            if (priceDivergence || amountDivergence || activeStopOrders.length > 1) {
              logger.info(`[RECONCILER] Divergência de Stop Loss detectada para ${symbol} na exchange. Esperado: preço=${trade.stopLoss}, lote=${contracts}. Encontrado: preço=${stopPriceOnExchange}, lote=${amountOnExchange}, totalOrdensStop=${activeStopOrders.length}. Re-sincronizando.`);
              slNeedsSync = true;
            }
          }

          if (slNeedsSync) {
            const oldStopPrice = activeStopOrders.length > 0
              ? parseFloat(activeStopOrders[0].triggerPrice || activeStopOrders[0].stopPrice || activeStopOrders[0].info?.triggerPrice || activeStopOrders[0].info?.stopPrice || 0)
              : null;
            // Confirmar o novo stop antes de remover qualquer protecao antiga.
            const slOk = await binanceExecutor.ensureStopLoss(trade.symbol, trade.side, trade.stopLoss, contracts, oldStopPrice || null, exchangeName, trade, positionGuard);
            if (!slOk) {
              await this.markProtectionUnknown(trade, 'STOP_REPLACEMENT_UNVERIFIED');
              continue;
            }
            if (slOk) {
              logger.info(`[RECONCILER] Stop Loss sincronizado com sucesso para ${symbol} @ ${trade.stopLoss} com lote ${contracts}.`);
            }
          }

          if (recoveredPendingPosition) {
            // Recovery requires the same price/quantity confirmation as a new entry.
            // Merely seeing a STOP-shaped row is not enough to release an ERROR trade.
            const recoveryProtected = await binanceExecutor.ensureStopLoss(trade.symbol, trade.side, trade.stopLoss, contracts, null, exchangeName, trade, positionGuard);
            if (!recoveryProtected) continue;
            if (trade.monitor?.entryPending && trade.monitor?.entryReservation) {
              const entry = await lookupOrderByClientId(client, symbol, trade.clientOrderId).catch(() => null);
              const filled = Number(entry?.filled);
              if (!isTerminalOrder(entry) || !(filled > 0) || Math.abs(filled - contracts) > Math.max(1e-10, contracts * 1e-8)) continue;
              if (!await executionCoordinator.isLaneAvailable(executionScopeKey(trade), `position:${trade._id}`)) continue;
              trade.orderId = entry.id;
              trade.monitor.entryPending = false;
              trade.markModified('monitor');
            }
            trade.status = 'OPEN';
            trade.orderState = 'PROTECTED_WITH_TP_PENDING';
            trade.closedAt = null;
            await trade.save();
            if (trade.monitor?.entryReservation) await executionCoordinator.release(trade.monitor.entryReservation).catch(() => null);
          }

          // 4. Take Profit Reconciliation
          const tpSide = trade.side === 'buy' ? 'sell' : 'buy';
          const isTakeProfitOrder = order => {
            if (order.side !== tpSide) return false;
            const type = String(order.type || order.info?.orderType || order.info?.type || '').toUpperCase();
            return type.includes('TAKE_PROFIT');
          };

          const activeTpOrders = openOrders.filter(isTakeProfitOrder);

          const strategy = trade.monitor?.strategy || { tp1_weight: 0.50, tp2_weight: 0.30, tp3_weight: 0.20 };
          const targets = [];
          if (trade.takeProfit > 0) targets.push({ price: trade.takeProfit, pct: strategy.tp1_weight, label: 'TP1' });
          if (trade.takeProfit2 > 0) targets.push({ price: trade.takeProfit2, pct: strategy.tp2_weight, label: 'TP2' });
          if (trade.takeProfit3 > 0) targets.push({ price: trade.takeProfit3, pct: strategy.tp3_weight, label: 'TP3' });

          const ticker = await client.fetchTicker(symbol).catch(() => null);
          const currentPrice = ticker ? ticker.last : null;

          let tpNeedsSync = false;
          let expectedTargets = [];
          let expectedPlacedTargets = [];
          if (currentPrice) {
            expectedTargets = targets.filter(target => {
              if (trade.type === 'LONG') {
                return target.price > currentPrice;
              } else {
                return target.price < currentPrice;
              }
            });

            const totalPct = expectedTargets.reduce((sum, t) => sum + t.pct, 0);

            expectedPlacedTargets = expectedTargets.map(target => {
              const pct = totalPct > 0 ? (target.pct / totalPct) : target.pct;
              const rawAmt = contracts * pct;
              const precisionAmt = parseFloat(client.amountToPrecision(symbol, rawAmt));
              return {
                price: target.price,
                amount: precisionAmt,
                label: target.label
              };
            }).filter(t => t.amount > 0);

            if (activeTpOrders.length !== expectedPlacedTargets.length) {
              tpNeedsSync = true;
            } else {
              for (const expected of expectedPlacedTargets) {
                const matchedOrder = activeTpOrders.find(o => {
                  const orderPrice = parseFloat(o.triggerPrice || o.price || o.stopPrice || o.info?.triggerPrice || o.info?.price || o.info?.stopPrice || 0);
                  const orderAmount = parseFloat(o.amount || o.info?.quantity || o.info?.origQty || 0);
                  
                  const priceMatch = Math.abs(orderPrice - expected.price) / expected.price < 0.001; // 0.1% tolerância
                  const amountMatch = Math.abs(orderAmount - expected.amount) / expected.amount < 0.01; // 1% tolerância
                  return priceMatch && amountMatch;
                });

                if (!matchedOrder) {
                  tpNeedsSync = true;
                  break;
                }
              }
            }
          }

          if (tpNeedsSync) {
            logger.info(`[RECONCILER] Divergencia de Take Profits em ${symbol}. Sincronizando e substituindo ordens fisicas...`);
            const replacementIds = await binanceExecutor.replaceTakeProfitOrders(trade.symbol, trade.side, contracts, expectedTargets, exchangeName, trade.tpOrderIds, positionGuard);
            if (Array.isArray(replacementIds) && replacementIds.length === expectedPlacedTargets.length) {
              trade.tpOrderIds = replacementIds;
              trade.orderState = 'PROTECTED';
              trade.monitor = {
                ...(trade.monitor || {}),
                tpReconciliationWarnedAt: null,
                physicalProtectionReviewRequired: false,
                physicalProtectionReason: 'TPs realinhados com sucesso pelo reconciliador.'
              };
              trade.markModified('monitor');
              await trade.save();
              logger.info(`[RECONCILER] TPs realinhados com sucesso para ${symbol}.`);
            } else {
              if (Array.isArray(replacementIds)) trade.tpOrderIds = replacementIds;
              trade.orderState = 'PROTECTED_WITH_TP_PENDING';
              await trade.save();
              logger.error(`[RECONCILER] Falha ao substituir TPs divergentes para ${symbol}.`);
            }
          }

        } catch (err) {
          logger.error(`[RECONCILER] Erro ao reconciliar trade ${trade.symbol}: ${err.message}`);
        } finally {
          if (positionLock && !positionGuard?.mutationStarted) await executionCoordinator.release(positionLock).catch(() => null);
        }
      }
    } catch (error) {
      logger.error(`[RECONCILER] Erro crítico no ciclo de reconciliação: ${error.message}`);
    }
  }

  async runCycle({ source = 'scheduler' } = {}) {
    if (isObservationOnly()) return observationOrderRefusal();
    if (this.running) {
      if (source === 'manual_api') {
        logger.info(`[TRADE-MONITOR] Varredura manual solicitada mas outra varredura está em execução. Aguardando finalização...`);
        let attempts = 0;
        while (this.running && attempts < 25) {
          await new Promise(resolve => setTimeout(resolve, 200));
          attempts++;
        }
        if (this.running) {
          logger.warn(`[TRADE-MONITOR] Varredura anterior não finalizou em 5s. Forçando execução da varredura manual.`);
          this.running = false;
        }
      } else {
        return { success: false, skipped: true, reason: 'ALREADY_RUNNING', results: this.lastResults };
      }
    }

    this.running = true;
    this.lastRunAt = new Date();

    try {
      const openTrades = await Trade.find({ status: 'OPEN' }).sort({ timestamp: 1 });
      const results = [];

      for (const trade of openTrades) {
        const result = await this.monitorTrade(trade, { source }).catch(error => ({
          success: false,
          symbol: trade.symbol,
          error: error.message
        }));
        results.push(result);
      }

      this.lastResults = results;
      return { success: true, count: results.length, results };
    } finally {
      this.running = false;
    }
  }

  // Novo método para processamento individualizado via fila (BullMQ)
  async processSingleTrade(trade) {
    return this.monitorTrade(trade, { source: 'queue_worker' });
  }

  async monitorTrade(trade, { source = 'manual' } = {}) {
    if (isObservationOnly()) return observationOrderRefusal();
    if (needsExposureRecovery(trade) || trade.monitor?.physicalExit || trade.monitor?.entryPending) {
      return { success: false, skipped: true, reason: 'EXPOSURE_RECONCILIATION_REQUIRED', plannedActions: [], executedActions: [] };
    }
    const exchangeName = trade.exchange || 'binance';
    const marketType = inferTradeMarketType(trade);
    const marketData = await this.fetchMarketData(trade.symbol, exchangeName, marketType);
    const previousScore = trade.monitor?.healthScore ?? null;
    const assessment = buildTradeMonitorAssessment({
      trade: trade.toObject ? trade.toObject() : trade,
      marketData,
      closedCandleData: false
    });

    await this.persistAssessment(trade, assessment, previousScore, [], source);

    if (trade.isManual === true && !validateStoredProtection(trade)) {
      const reason = 'Trade manual sem SL/TP valido no banco. Monitor nao executou acoes automaticas.';
      trade.monitor = {
        ...(trade.monitor || {}),
        manualProtectionInvalid: true,
        lastProtectionReason: reason
      };
      trade.markModified('monitor');
      await trade.save();
      logger.warn(`[TRADE-MONITOR] ${reason} Simbolo: ${trade.symbol}`);
      return {
        success: true,
        skipped: true,
        symbol: trade.symbol,
        tradeId: trade._id?.toString(),
        reason: 'MANUAL_TRADE_WITHOUT_VALID_PROTECTION',
        plannedActions: [],
        executedActions: []
      };
    }

    const plannedActions = planTradeManagementActions(trade, assessment, this.config, { isManual: source === 'manual_api' });
    const executedActions = await this.executeActions(trade, assessment, plannedActions);

    if (executedActions.length > 0) {
      await this.persistAssessment(trade, assessment, previousScore, executedActions, source);
    }

    return {
      success: true,
      symbol: trade.symbol,
      tradeId: trade._id?.toString(),
      score: assessment.tradeHealthScore,
      state: assessment.state,
      tradeContext: assessment.tradeContext || null,
      reversalProbability: assessment.reversalProbability,
      continuationProbability: assessment.continuationProbability,
      plannedActions: plannedActions.map(action => action.type),
      executedActions: executedActions.map(action => action.type)
    };
  }

  async fetchMarketData(symbol, exchangeName = 'binance', marketType = 'futures') {
    const normalizedMarketType = normalizeMarketType(marketType);
    const normalized = exchange.normalizeSymbol(symbol, normalizedMarketType);
    const btcSymbol = exchange.normalizeSymbol('BTC/USDT', normalizedMarketType);
    const safe = promise => promise.catch(error => {
      logger.warn(`[TRADE-MONITOR] Falha ao buscar dado de mercado (${symbol}) na exchange ${exchangeName}/${normalizedMarketType}: ${error.message}`);
      return null;
    });

    const [
      ticker,
      candles1m,
      candles5m,
      candles15m,
      candles1h,
      btc1h,
      btc4h,
      derivatives,
      aggressorFlow
    ] = await Promise.all([
      safe(exchange.fetchTicker(normalized, exchangeName, normalizedMarketType)),
      safe(exchange.fetchOHLCV(normalized, '1m', 140, exchangeName, normalizedMarketType)),
      safe(exchange.fetchOHLCV(normalized, '5m', 180, exchangeName, normalizedMarketType)),
      safe(exchange.fetchOHLCV(normalized, '15m', 180, exchangeName, normalizedMarketType)),
      safe(exchange.fetchOHLCV(normalized, '1h', 180, exchangeName, normalizedMarketType)),
      safe(exchange.fetchOHLCV(btcSymbol, '1h', 160, exchangeName, normalizedMarketType)),
      safe(exchange.fetchOHLCV(btcSymbol, '4h', 160, exchangeName, normalizedMarketType)),
      safe(exchange.fetchDerivatives(normalized, exchangeName, normalizedMarketType)),
      safe(exchange.fetchAggressorFlow(normalized, exchangeName, normalizedMarketType, 500))
    ]);

    return {
      marketType: normalizedMarketType,
      ticker,
      candles1m: candles1m || [],
      candles5m: candles5m || [],
      candles15m: candles15m || [],
      candles1h: candles1h || [],
      btc1h: btc1h || [],
      btc4h: btc4h || [],
      derivatives: derivatives || {},
      aggressorFlow: aggressorFlow || { available: false }
    };
  }

  async markProtectionUnknown(trade, reason) {
    if (trade.status === 'OPEN') trade.orderState = 'DESYNC_REQUIRES_ATTENTION';
    trade.monitor = { ...(trade.monitor || {}), physicalProtectionReviewRequired: true, physicalProtectionReason: reason };
    trade.markModified('monitor');
    await trade.save();
  }

  async persistAssessment(trade, assessment, previousScore, actions = [], source = 'scheduler') {
    return this.withPhysicalExitLock(trade, () => {
      if (trade.status !== 'OPEN' || trade.monitor?.physicalExit || trade.monitor?.entryPending) return false;
      return this.persistAssessmentUnderLock(trade, assessment, previousScore, actions, source);
    });
  }

  async persistAssessmentUnderLock(trade, assessment, previousScore, actions, source) {
    const monitor = trade.monitor || {};
    const actionLog = Array.isArray(monitor.actionLog) ? monitor.actionLog : [];
    const newActionEntries = actions.map(action => ({
      type: action.type,
      reason: action.reason,
      scoreBefore: previousScore,
      scoreAfter: assessment.tradeHealthScore,
      at: new Date()
    }));
    const hasFreshAssessment = assessment.available !== false;
    const nextHealthScore = hasFreshAssessment ? assessment.tradeHealthScore : (monitor.healthScore ?? null);
    const nextState = hasFreshAssessment ? assessment.state : (monitor.state || 'Dados insuficientes');
    const nextReversalProbability = hasFreshAssessment ? assessment.reversalProbability : (monitor.reversalProbability ?? 0);
    const nextContinuationProbability = hasFreshAssessment ? assessment.continuationProbability : (monitor.continuationProbability ?? 0);

    trade.monitor = {
      ...monitor,
      source,
      lastCheckedAt: new Date(),
      dataStale: !hasFreshAssessment,
      dataStaleReason: hasFreshAssessment ? null : assessment.summary,
      healthScore: nextHealthScore,
      previousHealthScore: previousScore,
      state: nextState,
      reversalProbability: nextReversalProbability,
      continuationProbability: nextContinuationProbability,
      trendStrength: hasFreshAssessment ? assessment.trendStrength : (monitor.trendStrength ?? 0),
      protectionReason: hasFreshAssessment ? assessment.protectionReason : monitor.protectionReason,
      summary: hasFreshAssessment ? assessment.summary : monitor.summary,
      tradeContext: hasFreshAssessment ? (assessment.tradeContext || null) : monitor.tradeContext,
      categoryScores: hasFreshAssessment ? assessment.categoryScores : monitor.categoryScores,
      reversalSignals: hasFreshAssessment ? assessment.reversalSignals.map(({ key, label, weight, structural, timeframe }) => ({ key, label, weight, structural, timeframe })) : monitor.reversalSignals,
      continuationSignals: hasFreshAssessment ? assessment.continuationSignals.map(({ key, label, weight, structural, timeframe }) => ({ key, label, weight, structural, timeframe })) : monitor.continuationSignals,
      recommendedActions: hasFreshAssessment ? assessment.recommendedActions : monitor.recommendedActions,
      timeframes: hasFreshAssessment ? assessment.timeframes : monitor.timeframes,
      currentPrice: assessment.currentPrice,
      rMultiple: hasFreshAssessment ? assessment.rMultiple : monitor.rMultiple,
      closedCandleOnly: hasFreshAssessment ? assessment.closedCandleOnly : monitor.closedCandleOnly,
      lowVolNoise: hasFreshAssessment ? assessment.lowVolNoise : monitor.lowVolNoise,
      indicatorSnapshot: hasFreshAssessment ? assessment.indicatorSnapshot : monitor.indicatorSnapshot,
      lastExecutedActions: actions.map(action => action.type),
      actionLog: [...newActionEntries, ...actionLog].slice(0, 25)
    };
    if (assessment.tradeContext && !trade.tradeContext) {
      trade.tradeContext = assessment.tradeContext;
    }
    trade.markModified('monitor');
    trade.markModified('tradeContext');
    await trade.save();

    if (actions.length > 0) {
      const ownerLabel = trade.isManual ? 'MANUAL' : 'NEXUS';
      const message = `[TRADE-MONITOR][${ownerLabel}] ${trade.symbol} ${assessment.state} | score ${previousScore ?? 'N/A'} -> ${assessment.tradeHealthScore} | ${assessment.summary}`;
      await this.recordLog(actions.some(a => a.type === 'CLOSE_TRADE') ? 'WARNING' : 'STATUS', message);
    }
  }

  async executeActions(trade, assessment, actions) {
    if (trade.autoManage === false) {
      logger.info(`[TRADE-MONITOR] Gestão automática desativada (autoManage === false) para ${trade.symbol}. Ignorando ${actions.length} ações planejadas.`);
      return [];
    }
    const executed = [];

    // Buscar trava global de modificação de SL/TP
    const modifySetting = await Settings.findOne({ key: 'modify_sl_tp_auto' });
    const modifySlTpAuto = modifySetting ? modifySetting.value !== false : true;
    const skipPhysical = !modifySlTpAuto;

    for (const action of actions) {
      if (trade.status === 'CLOSED' || trade.monitor?.physicalExit || needsExposureRecovery(trade)) break;
      try {
        let result = false;
        if (action.type === 'MOVE_STOP') result = await this.moveStop(trade, action.stopPrice, action.reason, skipPhysical);
        if (action.type === 'REDUCE_POSITION') result = await this.reducePosition(trade, action.pct, action.reason, skipPhysical);
        if (action.type === 'CLOSE_TRADE') result = await this.closeTrade(trade, assessment, action.reason, action.blockReentry, skipPhysical);
        if (action.type === 'EXPAND_TARGETS') result = await this.expandTargets(trade, action.targets, action.reason, skipPhysical);
        if (action.type === 'ADD_TO_POSITION') result = await positionAddOnEngine.executeAddOn(trade, assessment, action.plan, { skipPhysical });

        if (result) {
          trade.monitorActionCount = numberOr(trade.monitorActionCount) + 1;
          trade.monitorLastActionAt = new Date();
          executed.push(action);
          await trade.save();
        }
      } catch (error) {
        logger.error(`[TRADE-MONITOR] Falha ao executar ${action.type} em ${trade.symbol}: ${error.message}`);
        await this.recordLog('ERROR', `[TRADE-MONITOR] Falha ao executar ${action.type} em ${trade.symbol}: ${error.message}`);
      }
    }

    return executed;
  }

  async moveStop(trade, stopPrice, reason, skipPhysical = false) {
    if (isObservationOnly()) return false;
    return this.withPhysicalExitLock(trade, guard => this.moveStopUnderLock(trade, stopPrice, reason, skipPhysical, guard));
  }

  async moveStopUnderLock(trade, stopPrice, reason, skipPhysical, guard) {
    if (trade.status !== 'OPEN' || trade.monitor?.physicalExit || (trade.mode === 'REAL' && skipPhysical)) return false;
    if (!isFiniteNumber(stopPrice) || stopPrice <= 0) return false;
    const oldStop = numberOr(trade.stopLoss);
    const exchangeName = trade.exchange || 'binance';

    if (trade.mode === 'REAL' && !skipPhysical) {
      const ok = await binanceExecutor.ensureStopLoss(trade.symbol, trade.side, stopPrice, null, oldStop || null, exchangeName, trade, guard);
      if (!ok) return false;
    }

    trade.stopLoss = stopPrice;
    trade.monitor = {
      ...(trade.monitor || {}),
      lastProtectionReason: reason,
      dynamicStopLoss: stopPrice
    };
    trade.markModified('monitor');
    await trade.save();
    logger.info(`[TRADE-MONITOR] Stop ajustado em ${trade.symbol}: ${oldStop} -> ${stopPrice}. Motivo: ${reason}${skipPhysical ? ' (VIRTUAL)' : ''}`);
    return true;
  }

  async reducePosition(trade, pct, reason, skipPhysical = false) {
    if (isObservationOnly()) return false;
    return this.withPhysicalExitLock(trade, guard => this.reducePositionVerified(trade, pct, reason, skipPhysical, guard));
  }

  async reducePositionVerified(trade, pct, reason, skipPhysical = false, guard = null) {
    if (isObservationOnly()) return false;
    if (trade.status !== 'OPEN') return false;
    if (trade.monitor?.entryPending) return false;
    if (trade.mode === 'TEST') {
      trade.pnlReliable = false;
      trade.orderState = 'DESYNC_REQUIRES_ATTENTION';
      trade.monitor = { ...(trade.monitor || {}), simulatedExitUnreconciled: true };
      trade.markModified('monitor');
      await trade.save();
      return false;
    }
    if (trade.mode === 'REAL' && skipPhysical) return false;
    const reducePct = clamp(numberOr(pct), 0.05, 0.5);
    let openAmount = numberOr(trade.amount);
    const exchangeName = trade.exchange || 'binance';

    if (trade.mode === 'REAL' && !skipPhysical) {
      const client = binanceExecutor.getRealPositionClient(exchangeName);
      if (!client) return false;
      const position = await this.fetchPosition(client, trade.symbol, trade.type);
      if (!position.reliable) return false;
      openAmount = numberOr(position.amount);
      if (openAmount <= 0) return false;

      const amount = Number(client.amountToPrecision(trade.symbol, openAmount * reducePct));
      if (!amount || amount <= 0) return false;
      const reduction = await this.executePhysicalReduction(trade, client, amount, 'REDUCE', { reason });
      if (!reduction.confirmed || !(reduction.filled > 0)) return false;
      if (reduction.remainingAmount === 0) return false;

      // Usar pesos da estratégia stateless do trade
      const strategy = trade.monitor?.strategy || { tp1_weight: 0.50, tp2_weight: 0.30, tp3_weight: 0.20 };
      const replacementIds = await binanceExecutor.replaceTakeProfitOrders(trade.symbol, trade.side, trade.amount, [
        { price: trade.takeProfit, pct: strategy.tp1_weight, label: 'TP1 realinhado apos parcial defensiva' },
        { price: trade.takeProfit2, pct: strategy.tp2_weight, label: 'TP2 realinhado apos parcial defensiva' },
        { price: trade.takeProfit3, pct: strategy.tp3_weight, label: 'TP3 realinhado apos parcial defensiva' }
      ], exchangeName, trade.tpOrderIds, guard);
      if (Array.isArray(replacementIds)) {
        trade.tpOrderIds = replacementIds;
      } else {
        logger.error(`[TRADE-MONITOR] Parcial executada em ${trade.symbol}, mas realinhamento de TPs foi bloqueado por seguranca. Revisar protecoes abertas.`);
      }
    } else {
      const amount = openAmount * reducePct;
      trade.amount = Math.max(0, openAmount - amount);
      trade.remainingAmount = trade.amount;
      trade.pnlReliable = false;
      trade.monitor = { ...(trade.monitor || {}), unreconciledVirtualPartial: true };
    }

    trade.partialApplied = true;
    trade.monitor = {
      ...(trade.monitor || {}),
      adaptivePartialApplied: true,
      lastProtectionReason: reason,
      tpOrdersRealignedAt: (trade.mode === 'REAL' && !skipPhysical) ? new Date() : trade.monitor?.tpOrdersRealignedAt
    };
    trade.markModified('monitor');
    await trade.save();
    logger.warn(`[TRADE-MONITOR] Parcial defensiva em ${trade.symbol} (${(reducePct * 100).toFixed(0)}%). Motivo: ${reason}${skipPhysical ? ' (VIRTUAL)' : ''}`);
    return true;
  }

  async closeTrade(trade, assessment, reason, blockReentry = true, skipPhysical = false) {
    if (isObservationOnly()) return false;
    return this.withPhysicalExitLock(trade, () => this.closeTradeVerified(trade, assessment, reason, blockReentry, skipPhysical));
  }

  async closeTradeVerified(trade, assessment, reason, blockReentry = true, skipPhysical = false) {
    if (isObservationOnly()) return false;
    if (trade.status === 'CLOSED') return false;
    if (trade.mode !== 'REAL' && trade.mode !== 'TEST') return false;
    if (trade.monitor?.entryPending) return false;
    if (trade.mode === 'TEST') {
      trade.pnlReliable = false;
      trade.orderState = 'DESYNC_REQUIRES_ATTENTION';
      trade.monitor = { ...(trade.monitor || {}), simulatedExitUnreconciled: true };
      trade.markModified('monitor');
      await trade.save();
      return false;
    }
    if (trade.mode === 'REAL' && skipPhysical) return false;
    const currentPrice = numberOr(assessment.currentPrice, trade.entryPrice);
    let closeAmount = numberOr(trade.amount);
    let pnlResult = null;
    let protectionCleanupPending = [];
    const exchangeName = trade.exchange || 'binance';

    if (trade.mode === 'REAL' && !skipPhysical) {
      const client = binanceExecutor.getRealPositionClient(exchangeName);
      if (!client) return false;
      const pendingExit = trade.monitor?.physicalExit;
      const position = pendingExit ? { reliable: true, amount: pendingExit.beforeAmount } : await this.fetchPosition(client, trade.symbol, trade.type);
      if (!position.reliable) return false;
      closeAmount = position.amount;
      if (closeAmount <= 0) return false;
      const amount = pendingExit?.requestedAmount ?? Number(client.amountToPrecision(trade.symbol, closeAmount));
      if (!amount || amount <= 0) return false;
      const reduction = await this.executePhysicalReduction(trade, client, amount, 'CLOSE', { reason, blockReentry, referencePrice: currentPrice });
      if (!reduction.confirmed || reduction.remainingAmount !== 0 || !(reduction.filled > 0)) return false;
      protectionCleanupPending = await this.cancelRemainingOrders(client, trade, exchangeName);
      pnlResult = await binanceExecutor.resolveClosedTradePnl(trade.symbol, trade, {
        currentPrice,
        amount: closeAmount
      }, exchangeName);
    }

    const estimatedPnl = trade.type === 'LONG'
      ? (currentPrice - trade.entryPrice) * closeAmount
      : (trade.entryPrice - currentPrice) * closeAmount;
    const pnl = pnlResult?.source && pnlResult.source !== 'UNRESOLVED_ZERO'
      ? pnlResult.pnl
      : estimatedPnl;

    trade.status = 'CLOSED';
    trade.orderState = (trade.mode === 'REAL' && skipPhysical) ? 'CLOSED_VIRTUAL_BY_TRADE_MONITOR' : 'CLOSED_BY_TRADE_MONITOR';
    trade.pnl = pnl;
    trade.feesPaid = pnlResult?.fees || trade.feesPaid || 0;
    trade.realizedPnlSource = pnlResult?.source || (trade.mode === 'REAL' ? (skipPhysical ? 'VIRTUAL_MONITOR_ESTIMATE' : 'TRADE_MONITOR_ESTIMATE') : 'SIMULATION_UNRECONCILED_ESTIMATE');
    trade.pnlReliable = trade.mode === 'REAL' ? (skipPhysical ? false : Boolean(pnlResult?.reliable)) : false;
    trade.remainingAmount = 0;
    trade.lastSyncAt = new Date();
    trade.closedAt = new Date();
    trade.closeReason = reason;
    if (blockReentry) {
      trade.reentryBlockedUntil = new Date(Date.now() + this.config.reentryBlockMs);
    }
    trade.monitor = {
      ...(trade.monitor || {}),
      physicalExit: null,
      protectionCleanupPending,
      closeReason: reason,
      reentryBlockedUntil: trade.reentryBlockedUntil
    };
    trade.markModified('monitor');

    // Commit lifecycle before publishing outcomes. A save failure must not fabricate a close.
    await trade.save();

    if (trade.pnlReliable) recordTradeOutcome({
      symbol: trade.symbol,
      direction: trade.type,
      pnl,
      pnlUnit: String(trade.symbol || '').split('/')[1]?.split(':')[0] || null,
      pnlSource: trade.realizedPnlSource,
      pnlReliable: trade.pnlReliable === true,
      pnlBasis: 'UNVERIFIED_COSTS',
      measurementKind: trade.mode === 'REAL' && !skipPhysical ? 'EXECUTION_REPORTED' : 'SIMULATED_EXECUTION',
      outcome: pnl >= 0 ? 'TP' : 'SL',
      mfe: trade.type === 'LONG'
        ? ((trade.highestPrice || currentPrice) - trade.entryPrice) * closeAmount
        : (trade.entryPrice - (trade.lowestPrice || currentPrice)) * closeAmount,
      mae: trade.type === 'LONG'
        ? ((trade.lowestPrice || currentPrice) - trade.entryPrice) * closeAmount
        : (trade.entryPrice - (trade.highestPrice || currentPrice)) * closeAmount,
      timeToTargetMs: new Date() - new Date(trade.timestamp || Date.now()),
      marketType: trade.marketType,
      exchange: trade.exchange,
      executionTF: trade.executionTF,
      signalId: trade.journalSignalId,
      orderId: trade.orderId,
      clientOrderId: trade.clientOrderId,
      opportunityId: trade.opportunityId
    });
    if (pnl < 0 || /STOP|SL|LOSS/i.test(String(reason || ''))) {
      auditClosedTradeStopLoss(trade, {
        source: 'trade_monitor_close',
        exchangeName
      }).catch(error => logger.warn(`[STOP AUDIT] Falha na auditoria pos-stop de ${trade.symbol}: ${error.message}`));
    }

    const closeSourceLabel = trade.isManual ? 'MANUAL' : 'NEXUS';

    if (!trade.isManual && trade.pnlReliable) {
      await riskGuard.reportTradeResult(pnl, pnl >= 0, {
        userId: trade.userId || null,
        exchangeAccountId: trade.exchangeAccountId || null,
        executionScope: trade.executionScope || 'LEGACY_GLOBAL',
        marketType: trade.marketType || 'futures',
        mode: trade.mode || 'REAL',
        exchange: trade.exchange || 'binance'
      }).catch(error => {
        logger.warn(`[TRADE-MONITOR] RiskGuard nao recebeu fechamento de ${trade.symbol}: ${error.message}`);
      });
    } else {
      logger.info(`[TRADE-MONITOR] ${trade.symbol} encerrado sem resultado elegivel para o RiskGuard.`);
    }

    await telegramService.notifyTradeClose({
      symbol: trade.symbol,
      type: trade.type,
      pnl,
      pnlReliable: trade.pnlReliable,
      pnlSource: trade.realizedPnlSource,
      entryPrice: trade.entryPrice,
      closePrice: trade.monitor?.lastPhysicalExit?.average,
      mode: trade.mode
    }).catch(() => {});

    logger.warn(`[TRADE-MONITOR][${closeSourceLabel}] Trade fechado em ${trade.symbol}. Motivo: ${reason}${skipPhysical ? ' (VIRTUAL)' : ''}`);
    return true;
  }

  async expandTargets(trade, targets, reason, skipPhysical = false) {
    if (isObservationOnly()) return false;
    return this.withPhysicalExitLock(trade, guard => this.expandTargetsUnderLock(trade, targets, reason, skipPhysical, guard));
  }

  async expandTargetsUnderLock(trade, targets, reason, skipPhysical, guard) {
    if (trade.status !== 'OPEN' || trade.monitor?.physicalExit || (trade.mode === 'REAL' && skipPhysical)) return false;
    if (!targets?.takeProfit2 || !targets?.takeProfit3) return false;

    const previousTakeProfit2 = trade.takeProfit2;
    const previousTakeProfit3 = trade.takeProfit3;
    trade.takeProfit2 = targets.takeProfit2;
    trade.takeProfit3 = targets.takeProfit3;
    const exchangeName = trade.exchange || 'binance';

    if (trade.mode === 'REAL' && !skipPhysical) {
      const client = binanceExecutor.getRealPositionClient(exchangeName);
      if (!client) return false;
      const position = await this.fetchPosition(client, trade.symbol, trade.type);
      if (!position.reliable) return false;
      const openAmount = numberOr(position.amount, numberOr(trade.amount));
      if (openAmount <= 0) return false;
      const replacementIds = await binanceExecutor.replaceTakeProfitOrders(trade.symbol, trade.side, openAmount, [
        { price: trade.takeProfit, pct: 0.20, label: 'TP1 mantido apos expansao' },
        { price: trade.takeProfit2, pct: 0.15, label: 'TP2 expandido' },
        { price: trade.takeProfit3, pct: 0.15, label: 'TP3 expandido' }
      ], exchangeName, trade.tpOrderIds, guard);
      if (!Array.isArray(replacementIds)) {
        trade.takeProfit2 = previousTakeProfit2;
        trade.takeProfit3 = previousTakeProfit3;
        logger.error(`[TRADE-MONITOR] Expansao de alvos bloqueada em ${trade.symbol}: nao foi possivel substituir TPs com seguranca.`);
        return false;
      }
      trade.tpOrderIds = replacementIds;
      trade.remainingAmount = openAmount;
      trade.amount = openAmount;
    }
    trade.monitor = {
      ...(trade.monitor || {}),
      dynamicTargetsExpanded: true,
      lastContinuationReason: reason,
      tpOrdersRealignedAt: (trade.mode === 'REAL' && !skipPhysical) ? new Date() : trade.monitor?.tpOrdersRealignedAt
    };
    trade.markModified('monitor');
    await trade.save();
    logger.info(`[TRADE-MONITOR] TP2/TP3 expandidos em ${trade.symbol}. Motivo: ${reason}${skipPhysical ? ' (VIRTUAL)' : ''}`);
    return true;
  }

  async withPhysicalExitLock(trade, action) {
    if (isObservationOnly()) return false;
    const key = `${trade.mode}:${trade.exchange || 'binance'}:${trade._id || trade.symbol}`;
    if (this.physicalExitLocks.has(key)) return false;
    this.physicalExitLocks.add(key);
    let lock = null;
    let guard = null;
    try {
      if (trade.mode === 'REAL') {
        if (!trade._id || trade.executionScope === 'PERSONAL_REAL' || trade.exchangeAccountId || inferTradeMarketType(trade) !== 'futures') return false;
        lock = await executionCoordinator.acquire(executionScopeKey(trade), `position:${trade._id}`);
        if (!lock) {
          const pending = trade.monitor?.physicalExit;
          if (pending?.clientOrderId) await lookupOrderByClientId(binanceExecutor.getRealPositionClient(trade.exchange || 'binance'), trade.symbol, pending.clientOrderId, 'EXIT').catch(() => null);
          return false;
        }
        const fresh = await Trade.findOne({ _id: trade._id });
        if (!fresh || fresh.monitor?.entryPending || fresh.mode !== trade.mode || fresh.symbol !== trade.symbol || fresh.type !== trade.type ||
          String(fresh.exchange || 'binance') !== String(trade.exchange || 'binance') || fresh.exchangeAccountId || fresh.executionScope === 'PERSONAL_REAL') return false;
        if (executionScopeKey(fresh) !== executionScopeKey(trade) || inferTradeMarketType(fresh) !== 'futures') return false;
        for (const field of ['amount', 'remainingAmount', 'status', 'orderState', 'monitor', 'partialApplied', 'stopOrderId', 'tpOrderIds']) trade[field] = fresh[field];
        guard = { scope: executionScopeKey(trade), tradeId: String(trade._id), mutationStarted: false, readOnly: false };
      }
      return await action(guard);
    } finally {
      if (lock) {
        const saved = await Trade.findOne({ _id: trade._id }).catch(() => null);
        if (saved && !saved.monitor?.physicalExit && !guard?.mutationStarted) await executionCoordinator.release(lock).catch(() => null);
        else if (saved?.monitor?.physicalExit) await executionCoordinator.park(lock).catch(() => null);
      }
      this.physicalExitLocks.delete(key);
    }
  }

  async executePhysicalReduction(trade, client, requestedAmount, kind, details = {}) {
    if (isObservationOnly()) return { confirmed: false, error: 'OBSERVATION_ONLY' };
    if (trade.mode !== 'REAL' || trade.executionScope === 'PERSONAL_REAL' || trade.exchangeAccountId || inferTradeMarketType(trade) !== 'futures') return { confirmed: false };
    let exit = trade.monitor?.physicalExit;
    if (exit && exit.kind !== kind) return { confirmed: false };
    let order = null;
    if (!exit) {
      const snapshot = await this.fetchPosition(client, trade.symbol, trade.type);
      if (!snapshot.reliable || !(snapshot.amount > 0) || !(requestedAmount > 0) || requestedAmount > snapshot.amount) return { confirmed: false };
      const identity = [String(trade._id), kind, snapshot.amount, requestedAmount];
      exit = { kind, requestedAmount, beforeAmount: snapshot.amount, previousOrderState: trade.orderState, state: 'PENDING', at: new Date(), ...details };
      trade.orderState = 'CLOSING';
      trade.monitor = { ...(trade.monitor || {}), physicalExit: exit };
      trade.markModified('monitor');
      await trade.save();
      try {
        const side = trade.type === 'LONG' ? 'sell' : 'buy';
        const response = await executionCoordinator.submit({
          scope: executionScopeKey(trade), kind: 'EXIT', identity,
          request: { symbol: trade.symbol, side, amount: Number(requestedAmount), reduceOnly: true },
          beforeSend: async id => { exit.clientOrderId = id; trade.markModified('monitor'); await trade.save(); },
          send: async id => {
            const raw = await client.createMarketOrder(trade.symbol, side, requestedAmount, { reduceOnly: true, clientOrderId: id });
            return { success: Boolean(raw?.id), orderId: raw?.id, raw };
          },
          lookup: id => lookupOrderByClientId(client, trade.symbol, id, 'EXIT')
        });
        if (!response.success) throw new Error('EXIT_STATUS_UNKNOWN');
        order = response.raw;
        exit.orderId = order?.id || null;
        exit.state = 'SUBMITTED';
      } catch {
        exit.state = 'UNKNOWN';
        trade.markModified('monitor');
        await trade.save();
        return { confirmed: false };
      }
      trade.markModified('monitor');
      await trade.save();
    } else {
      // No blind retry, including after restart or an ambiguous timeout without an ID.
      if (exit.clientOrderId) order = await lookupOrderByClientId(client, trade.symbol, exit.clientOrderId, 'EXIT');
      else if (exit.orderId && client.fetchOrder) order = await client.fetchOrder(exit.orderId, trade.symbol);
      else return { confirmed: false };
    }
    const filled = confirmedExitFill(order, exit.requestedAmount);
    if (filled === null) return { confirmed: false };
    const after = await this.fetchPosition(client, trade.symbol, trade.type);
    if (!after.reliable || Math.abs((exit.beforeAmount - filled) - after.amount) > Math.max(1e-10, exit.beforeAmount * 1e-8)) {
      exit.state = 'POSITION_DELTA_UNVERIFIED';
      trade.markModified('monitor');
      await trade.save();
      return { confirmed: false };
    }
    trade.amount = after.amount;
    trade.remainingAmount = after.amount;
    trade.orderState = filled > 0 ? (after.amount > 0 ? 'PARTIALLY_CLOSED' : 'CLOSING') : (exit.previousOrderState || 'OPEN');
    const average = Number(order.average ?? order.info?.avgPrice);
    const receipt = { ...exit, orderId: order.id ?? exit.orderId, filled, remainingAmount: after.amount, state: 'CONFIRMED',
      average: Number.isFinite(average) && average > 0 ? average : null };
    trade.monitor = { ...(trade.monitor || {}), physicalExit: kind === 'CLOSE' && filled > 0 && after.amount === 0 ? receipt : null, lastPhysicalExit: receipt };
    if (kind === 'REDUCE' && filled > 0) {
      trade.partialApplied = true;
      trade.monitor.adaptivePartialApplied = true;
    }
    trade.markModified('monitor');
    await trade.save();
    return { confirmed: true, filled, remainingAmount: after.amount };
  }

  async fetchPosition(client, symbol, expectedDirection = null) {
    const positions = await client.fetchPositions([symbol]);
    const snapshot = readPositionSnapshot(positions, symbol);
    if (!snapshot.reliable || snapshot.active.length > 1) return { reliable: false, amount: null };
    const position = snapshot.position;
    if (position) {
      const direction = String(position.side || '').toUpperCase();
      const hedgeSide = String(position.info?.positionSide || 'BOTH').toUpperCase();
      if (position.hedged === true || hedgeSide !== 'BOTH' || (expectedDirection && direction !== expectedDirection)) return { reliable: false, amount: null };
    }
    return snapshot;
  }

  async cancelRemainingOrders(client, trade, exchangeName) {
    const ids = new Set([trade.stopOrderId, ...(trade.tpOrderIds || [])].filter(Boolean));
    const closingSide = trade.type === 'LONG' ? 'sell' : 'buy';
    const unresolved = [];
    for (const id of ids) {
      const { order, reliable } = await binanceExecutor.fetchProtectionOrderById(trade.symbol, id, exchangeName, client);
      if (!reliable) { unresolved.push(id); continue; }
      if (isTerminalOrder(order)) continue;
      const side = String(order.side ?? order.info?.side ?? '').toLowerCase();
      const reducing = [true, 'true'].includes(order.reduceOnly ?? order.info?.reduceOnly) ||
        [true, 'true'].includes(order.closePosition ?? order.info?.closePosition);
      if (side !== closingSide || !reducing ||
          !await binanceExecutor.cancelProtectionOrder(id, trade.symbol, exchangeName, client)) unresolved.push(id);
    }
    return unresolved;
  }

  async recordLog(type, message) {
    try {
      await BotLog.create({ type, message, timestamp: new Date() });
    } catch (error) {
      logger.warn(`[TRADE-MONITOR] Falha ao gravar BotLog: ${error.message}`);
    }
  }

  async getStatus() {
    const openTrades = await Trade.find(activeExposureFilter()).sort({ timestamp: -1 }).limit(25).lean();
    return {
      running: this.running,
      lastRunAt: this.lastRunAt,
      config: {
        minActionIntervalMs: this.config.minActionIntervalMs,
        maxChangesPerTrade: this.config.maxChangesPerTrade,
        minReversalConfirmations: this.config.minReversalConfirmations,
        minStructuralConfirmations: this.config.minStructuralConfirmations
      },
      trades: openTrades.map(trade => ({
        id: trade._id?.toString(),
        symbol: trade.symbol,
        type: trade.type,
        side: trade.side,
        mode: trade.mode,
        amount: trade.amount,
        remainingAmount: trade.remainingAmount ?? null,
        status: trade.status,
        orderState: trade.orderState,
        physicalProtectionReviewRequired: trade.monitor?.physicalProtectionReviewRequired === true,
        requestedAmount: trade.requestedAmount || trade.amount,
        partialApplied: trade.partialApplied || false,
        entryPrice: trade.entryPrice,
        stopLoss: trade.stopLoss,
        takeProfit: trade.takeProfit,
        takeProfit2: trade.takeProfit2,
        takeProfit3: trade.takeProfit3,
        timestamp: trade.timestamp,
        isManual: trade.isManual || false,
        autoManage: trade.autoManage !== false,
        monitorActionCount: trade.monitorActionCount || 0,
        monitorLastActionAt: trade.monitorLastActionAt,
        reentryBlockedUntil: trade.reentryBlockedUntil,
        monitor: trade.monitor || {}
      })),
      lastResults: this.lastResults
    };
  }
}

export const tradeMonitorEngine = new TradeMonitorEngine();
