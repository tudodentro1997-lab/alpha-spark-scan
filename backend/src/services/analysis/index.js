import * as indicators from './indicators.js';
import * as patterns from './patterns.js';
import * as strategy from './strategy.js';
import logger from '../../utils/logger.js';

export async function analyzeAsset(symbol, ticker24h, klines1h, klinesDaily, exchange = "binance", marketType = "spot") {
  const closes1h = klines1h.map(k => k.close);
  const currentPrice = ticker24h.lastPrice;

  // 1. Calculate Indicators
  const rsi = indicators.calcRSI(closes1h);
  const macd = indicators.calcMACD(closes1h);
  const adx = indicators.calcADX(klines1h);
  const bb = indicators.calcBollingerBands(closes1h);
  const obvResult = indicators.calcOBV(klines1h);
  const atr = indicators.calcATR(klines1h);
  const vwap = indicators.calcVWAP(klines1h);
  const gmma = indicators.calcGMMA(closes1h);
  const supertrend = indicators.calcSupertrend(klines1h);

  const ema14 = indicators.calcEMA(closes1h, 14);
  const ema50 = indicators.calcEMA(closes1h, 50);
  const emaShortAboveLong = ema14[ema14.length - 1] > ema50[ema50.length - 1];

  // 2. Identify Patterns & Structure
  const { supports, resistances } = patterns.findSupportsResistances(klines1h, currentPrice);
  const confluence = strategy.calcWeightedConfluence(
    klines1h, closes1h, rsi, macd, adx, atr, currentPrice, emaShortAboveLong, ema50, obvResult.trend, supports, resistances, vwap.value, ema14
  );

  const { signalDirection } = confluence;
  const detectedPatterns = patterns.detectPatterns(klines1h, rsi, macd);
  const traps = patterns.detectTraps(signalDirection, adx, rsi, obvResult.trend, klines1h, macd.histogram);
  const setup = { status: confluence.signalDirection !== 'Aguardar' ? 'Confirmado' : 'Aguardando' }; // Simple version for now

  // 3. Strategy & Decision
  const tradeStrategy = strategy.buildTradeStrategy(signalDirection, currentPrice, supports, resistances, atr, "Médio", klines1h);
  const manipulationDetection = patterns.detectManipulationEngine(klines1h, signalDirection, supports, resistances);
  const confidenceScore = strategy.calcConfidenceScore(signalDirection, adx, rsi, obvResult.trend, setup, traps, detectedPatterns, macd.histogram, currentPrice, vwap.value);
  
  const signalJustification = strategy.buildSignalJustification(
    signalDirection, confidenceScore, confluence.longConfluences, confluence.shortConfluences, confluence.confirmedIndicators, confluence.filteredReasons,
    atr, currentPrice, tradeStrategy.stopLoss, tradeStrategy.takeProfit, "Médio", 0, 1.0, confluence.isLateral, confluence.candleQuality
  );

  const chartAnalysis = strategy.generateChartAnalysis(rsi, macd, adx, bb.position, obvResult.trend, emaShortAboveLong, vwap.position, gmma.interpretation, supertrend.direction, signalDirection);

  const preMovimento = patterns.detectPreMovimento(klines1h, adx, bb, atr, obvResult.trend, rsi, currentPrice, emaShortAboveLong);
  const confirmedMovement = patterns.detectConfirmedMovement(klines1h, adx, obvResult.trend, currentPrice, supports, resistances, emaShortAboveLong);

  let scanClassification = "IGNORAR";
  if (confirmedMovement.ativo && confirmedMovement.score >= 60) scanClassification = "MOVIMENTO_CONFIRMADO";
  else if (preMovimento.ativo && preMovimento.score >= 50) scanClassification = "PRE_MOVIMENTO";

  const potentialMove = Math.max(2, (atr / currentPrice) * 100 * 2);

  return {
    marketType,
    symbol: symbol.split('/')[0],
    price: currentPrice,
    change24h: ticker24h.priceChangePercent,
    potentialMove: Math.round(potentialMove * 10) / 10,
    signal: signalDirection,
    confidenceScore,
    signalReason: signalJustification.headline,
    signalJustification,
    riskLevel: "Médio",
    volume24h: ticker24h.quoteVolume,
    sparklineData: closes1h.slice(-24),
    indicators: [
      { name: "VWAP", value: currentPrice > vwap.value ? "Acima" : "Abaixo", interpretation: vwap.position },
      { name: "ADX", value: adx.toFixed(0), interpretation: adx > 25 ? "Forte" : "Fraco" },
      { name: "RSI", value: rsi.toFixed(1), interpretation: rsi > 70 ? "Sobrecompra" : rsi < 30 ? "Sobrevenda" : "Neutro" }
    ],
    patterns: detectedPatterns,
    supports,
    resistances,
    chartAnalysis,
    takeProfit: tradeStrategy.takeProfit,
    stopLoss: tradeStrategy.stopLoss,
    manipulationDetection,
    preMovimento,
    confirmedMovement,
    scanClassification,
    exchangeSource: `${exchange.toUpperCase()} - ${marketType.toUpperCase()}`
  };
}

export function calcIndicatorsForScore(klines) {
  if (!klines || klines.length < 50) return null;
  const closes = klines.map(k => k.close);
  const ema14arr = indicators.calcEMA(closes, 14);
  const ema50arr = indicators.calcEMA(closes, 50);
  const last = closes.length - 1;
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  return {
    price:    closes[last],
    ema14:    ema14arr[last],
    ema50:    ema50arr[last],
    adx:      indicators.calcADX(klines),
    rsi:      indicators.calcRSI(closes),
    volume:   klines[last].volume,
    volumeMA: avgVol,
  };
}
