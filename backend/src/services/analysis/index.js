import * as indicators from './indicators.js';
import * as patterns from './patterns.js';
import * as strategy from './strategy.js';
import { macroService } from './macroService.js';
import logger from '../../utils/logger.js';

/**
 * Professional Institutional Analysis Engine
 * Hierarchy: 1D+4H (Trend) -> 1H+15M (Signal) -> 5M (Entry)
 */
export async function analyzeAsset(symbol, data, exchange = "binance", marketType = "spot") {
  const { 
    ticker, 
    klines5m, klines15m, klines1h, klines4h, klines1d, 
    derivatives 
  } = data;

  const currentPrice = ticker.lastPrice || (klines1h[klines1h.length - 1].close);
  const macro = await macroService.getMacroData();

  // 1. Trend Analysis (1D + 4H)
  const closes1d = klines1d.map(k => k.close);
  const ema50_1d = indicators.calcEMA(closes1d, 50).pop();
  const ema200_1d = indicators.calcEMA(closes1d, 200).pop();
  const trend1d = currentPrice > ema50_1d && ema50_1d > ema200_1d ? "BULL" : currentPrice < ema50_1d && ema50_1d < ema200_1d ? "BEAR" : "LATERAL";

  const closes4h = klines4h.map(k => k.close);
  const ema50_4h = indicators.calcEMA(closes4h, 50).pop();
  const trend4h = currentPrice > ema50_4h ? "BULL" : "BEAR";

  // 2. Signal Generation (1H + 15M)
  const closes1h = klines1h.map(k => k.close);
  const rsi1h = indicators.calcRSI(closes1h);
  const macd1h = indicators.calcMACD(closes1h);
  const stoch1h = indicators.calcStochastic(klines1h);
  const adx1h = indicators.calcADX(klines1h);
  const vp = indicators.calcVolumeProfileLite(klines1h);
  const atr = indicators.calcATR(klines1h);

  const ema9_1h = indicators.calcEMA(closes1h, 9).pop();
  const ema21_1h = indicators.calcEMA(closes1h, 21).pop();
  const ema50_1h = indicators.calcEMA(closes1h, 50).pop();
  const ema200_1h = indicators.calcEMA(closes1h, 200).pop();

  let signalDirection = "Aguardar";
  if (trend1d === "BULL" && trend4h === "BULL" && rsi1h > 50 && macd1h.histogram > 0) signalDirection = "Long";
  if (trend1d === "BEAR" && trend4h === "BEAR" && rsi1h < 50 && macd1h.histogram < 0) signalDirection = "Short";

  // 3. Entry Validation (5M)
  const closes5m = klines5m.map(k => k.close);
  const rsi5m = indicators.calcRSI(closes5m);
  if (signalDirection === "Long" && rsi5m > 70) signalDirection = "Aguardar"; // Overbought on entry TF
  if (signalDirection === "Short" && rsi5m < 30) signalDirection = "Aguardar"; // Oversold on entry TF

  // 4. Structure & Patterns
  const { supports, resistances } = patterns.findSupportsResistances(klines1h, currentPrice);
  const detectedPatterns = patterns.detectPatterns(klines1h, rsi1h, macd1h);
  const lastCandle = klines1h[klines1h.length - 1];
  const body = Math.abs(lastCandle.close - lastCandle.open) || 1e-6;
  const candleRange = lastCandle.high - lastCandle.low || 1e-6;
  const candleQuality = (body / candleRange) >= 0.6;

  // 5. Scoring
  const scoreData = strategy.calculateInstitutionalScore({
    klines: klines1h,
    indicators: {
      price: currentPrice,
      rsi: rsi1h,
      macdHistogram: macd1h.histogram,
      stochK: stoch1h.k,
      stochD: stoch1h.d,
      adx: adx1h.value,
      ema9: ema9_1h,
      ema21: ema21_1h,
      ema50: ema50_1h,
      ema200: ema200_1h,
      vp
    },
    derivatives: {
      isAvailable: derivatives && derivatives.fundingRate !== "indisponível",
      fundingRate: derivatives ? derivatives.fundingRate : 0,
      openInterest: derivatives ? derivatives.openInterest : 0
    },
    structure: {
      supports,
      resistances,
      candleQuality,
      patterns: detectedPatterns,
      distToSupport: Math.abs(currentPrice - (supports[0] || 0)),
      distToRes: Math.abs((resistances[0] || Infinity) - currentPrice)
    },
    signalDirection
  });

  // 6. Strategy & Management
  const trade = strategy.buildTradeStrategy(signalDirection, currentPrice, supports, resistances, atr, vp);
  const justification = strategy.buildSignalJustification(signalDirection, scoreData, macro, trade.rrr);

  // 7. Standardized Output
  return {
    identification: {
      symbol: symbol.split('/')[0],
      price: currentPrice,
      trend: `${trend1d} (1D) / ${trend4h} (4H)`,
      tfAlignment: signalDirection !== "Aguardar" ? "ALINHADO" : "DESALINHADO"
    },
    macro: {
      fearGreed: macro.fearGreed,
      marketPhase: macro.marketPhase,
      btcDominance: macro.btcDominance,
      sp500: macro.sp500Change,
      dxy: macro.dxyChange
    },
    indicators: {
      rsi: rsi1h.toFixed(1),
      macd: macd1h.histogram.toFixed(2),
      adx: `${adx1h.value.toFixed(0)} (${adx1h.interpretation})`,
      emaStack: ema9_1h > ema21_1h && ema21_1h > ema50_1h ? "Bullish Stack" : "Bearish Stack",
      poc: vp.poc,
      funding: derivatives?.fundingRate ?? "indisponível",
      oi: derivatives?.openInterest ?? "indisponível"
    },
    signal: {
      direction: signalDirection === "Aguardar" ? "Aguardar" : (signalDirection === "Long" ? "COMPRA" : "VENDA"),
      score: scoreData.score,
      classification: scoreData.classification,
      justification: justification.headline,
      action: justification.action
    },
    management: {
      entry: trade.entry,
      stopLoss: trade.stopLoss,
      tp1: trade.tp1,
      tp2: trade.tp2,
      invalidation: trade.invalidation,
      rrr: `1:${trade.rrr}`
    },
    patterns: detectedPatterns,
    scoreBreakdown: scoreData.breakdown,
    timestamp: Date.now(),
    exchangeSource: `${exchange.toUpperCase()} - ${marketType.toUpperCase()}`
  };
}

/**
 * Simplified calculation for scanning multiple assets
 */
export function calcIndicatorsForScore(klines) {
  if (!klines || klines.length < 50) return null;
  const closes = klines.map(k => k.close);
  return {
    price: closes[closes.length - 1],
    rsi: indicators.calcRSI(closes),
    adx: indicators.calcADX(klines).value,
    volume: klines[klines.length - 1].volume
  };
}
