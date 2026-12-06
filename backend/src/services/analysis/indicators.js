/**
 * Technical Analysis Indicators
 *
 * REGRAS GLOBAIS:
 * - Dados insuficientes → retornar null (nunca valor fixo)
 * - Todos os inputs validados antes de qualquer cálculo
 * - Sem fallback 50 para RSI, sem fallback 20 para ADX, sem fallback 0.02 para ATR
 */

import { nativeIndicator } from './indicatorContext.js';
import { CANDLE_TIMEFRAME_MS } from './candleIntegrity.js';

// ─────────────────────────────────────────────
// GUARD helpers
// ─────────────────────────────────────────────
function isValidNumber(v) {
  return typeof v === 'number' && isFinite(v);
}

function assertCloses(closes, min = 2) {
  return Array.isArray(closes) && closes.length >= min && closes.every(isValidNumber);
}

function assertKlines(klines, min = 2) {
  return Array.isArray(klines) && klines.length >= min && klines.every(k =>
    isValidNumber(k.open)   &&
    isValidNumber(k.high)   &&
    isValidNumber(k.low)    &&
    isValidNumber(k.close)  &&
    isValidNumber(k.volume) && k.volume >= 0
  );
}

// ─────────────────────────────────────────────
// EMA
// ─────────────────────────────────────────────
export function calcEMA(data, period) {
  const native = nativeIndicator('ema', data, period);
  if (native !== undefined) return native.value;
  if (!assertCloses(data, period)) return null;

  const k = 2 / (period + 1);
  const ema = Array(data.length).fill(null);
  let current = data.slice(0, period).reduce((a, b) => a + b, 0) / period;
  ema[period - 1] = current;

  for (let i = period; i < data.length; i++) {
    current = data[i] * k + current * (1 - k);
    ema[i] = current;
  }
  return ema;
}

export function calcSMA(data, period) {
  const native = nativeIndicator('sma', data, period);
  if (native !== undefined) return native.value;
  if (!Number.isInteger(period) || period <= 0) return null;
  if (!assertCloses(data, period)) return null;

  const sma = Array(data.length).fill(null);
  let rollingSum = 0;
  for (let i = 0; i < data.length; i += 1) {
    rollingSum += data[i];
    if (i >= period) rollingSum -= data[i - period];
    if (i >= period - 1) sma[i] = rollingSum / period;
  }
  return sma;
}

// ─────────────────────────────────────────────
// RSI  — retorna array completo ou último valor
// ─────────────────────────────────────────────
export function calcRSI(closes, period = 14, returnArray = false) {
  const native = nativeIndicator('rsi', closes, period, returnArray);
  if (native !== undefined) return native.value;
  if (!assertCloses(closes, period + 1)) return null;

  const rsiValues = [];
  let gains = 0;
  let losses = 0;

  // Primeiro cálculo (SMA)
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff;
    else losses -= diff;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  const getRSIValue = (g, l) => (l === 0 ? 100 : 100 - 100 / (1 + g / l));
  
  // Padding inicial com nulls
  for (let i = 0; i < period; i++) rsiValues.push(null);
  rsiValues.push(getRSIValue(avgGain, avgLoss));

  // Wilder's Smoothing (RMA)
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    rsiValues.push(getRSIValue(avgGain, avgLoss));
  }

  return returnArray ? rsiValues : rsiValues[rsiValues.length - 1];
}


// ─────────────────────────────────────────────
// MACD — retorna objeto com arrays ou último valor
// ─────────────────────────────────────────────
export function calcMACD(closes, returnArrays = false) {
  const native = nativeIndicator('macd', closes, 14, returnArrays);
  if (native !== undefined) return native.value;
  if (!assertCloses(closes, 35)) return null;

  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  if (!ema12 || !ema26) return null;

  // Alinhar arrays (ema12 e ema26 já têm o mesmo tamanho que closes)
  const macdLine = closes.map((_, i) =>
    isValidNumber(ema12[i]) && isValidNumber(ema26[i]) ? ema12[i] - ema26[i] : null
  );

  const macdValues = [];
  const macdIndexes = [];
  macdLine.forEach((value, index) => {
    if (isValidNumber(value)) {
      macdValues.push(value);
      macdIndexes.push(index);
    }
  });

  const compactSignal = calcEMA(macdValues, 9);
  const signalLine = Array(closes.length).fill(null);
  if (compactSignal) {
    compactSignal.forEach((value, i) => {
      signalLine[macdIndexes[i]] = value;
    });
  }

  const histogram = macdLine.map((value, i) =>
    isValidNumber(value) && isValidNumber(signalLine[i]) ? value - signalLine[i] : null
  );

  if (returnArrays) {
    return { macd: macdLine, signal: signalLine, histogram };
  }

  const last = histogram.map((value, i) => (isValidNumber(value) ? i : -1)).filter(i => i >= 0).at(-1);
  if (last == null) return null;
  return {
    macd: macdLine[last],
    signal: signalLine[last],
    histogram: histogram[last]
  };
}

// ─────────────────────────────────────────────
// ADX — null se dados insuficientes
// ─────────────────────────────────────────────
export function calcADX(klines, period = 14, { returnSeries = false } = {}) {
  const native = nativeIndicator('adx', klines, period, false, { returnSeries });
  if (native !== undefined) return native.value;
  if (!Number.isInteger(period) || period < 2 || !assertKlines(klines, period * 2)) return null;

  // 1. True Range, +DM, -DM
  const tr = [], pDMs = [], nDMs = [];
  for (let i = 1; i < klines.length; i++) {
    const h = klines[i].high, l = klines[i].low, pc = klines[i-1].close;
    tr.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
    const upMove = h - klines[i-1].high;
    const downMove = klines[i-1].low - l;
    pDMs.push(upMove > downMove && upMove > 0 ? upMove : 0);
    nDMs.push(downMove > upMove && downMove > 0 ? downMove : 0);
  }

  // 2. Wilder's Smoothing (RMA) para ATR14, +DM14, -DM14
  // Seed p-1 transitions, then consume every subsequent transition once.
  // The first p DX observations end at candle index 2*p-1 (27 for ADX14).
  let atr14 = tr.slice(0, period - 1).reduce((a, b) => a + b, 0);
  let pDM14 = pDMs.slice(0, period - 1).reduce((a, b) => a + b, 0);
  let nDM14 = nDMs.slice(0, period - 1).reduce((a, b) => a + b, 0);

  const dxValues = [];
  const intermediate = [];
  for (let i = period - 1; i < tr.length; i++) {
      atr14 = atr14 - (atr14 / period) + tr[i];
      pDM14 = pDM14 - (pDM14 / period) + pDMs[i];
      nDM14 = nDM14 - (nDM14 / period) + nDMs[i];
    const pDI = atr14 > 0 ? (pDM14 / atr14) * 100 : 0;
    const nDI = atr14 > 0 ? (nDM14 / atr14) * 100 : 0;
    const diSum = pDI + nDI;
    const dx = diSum > 0 ? (Math.abs(pDI - nDI) / diSum) * 100 : 0;
    dxValues.push(dx);
    if (returnSeries) intermediate.push({ index: i + 1, tr: tr[i], smoothedTR: atr14, plusDI: pDI, minusDI: nDI, dx });
  }

  // 3. ADX = Wilder's Smoothing (RMA) do DX
  if (dxValues.length < period) return null;
  let adx = dxValues.slice(0, period).reduce((a, b) => a + b, 0) / period;
  const adxValues = [adx];
  for (let i = period; i < dxValues.length; i++) {
    adx = ((adx * (period - 1)) + dxValues[i]) / period;
    adxValues.push(adx);
  }

  const prevAdx = adxValues.length >= 2 ? adxValues[adxValues.length - 2] : adx;
  const interpretation = adx > 40 ? "Tendência forte" : adx > 20 ? "Tendência" : "Lateral";
  return { value: adx, prevValue: prevAdx, interpretation,
    ...(returnSeries ? { firstValidIndex: period * 2 - 1, intermediate, series: Array(period * 2 - 1).fill(null).concat(adxValues) } : {}) };
}

// ─────────────────────────────────────────────
// ATR — retorna array completo ou último valor
// ─────────────────────────────────────────────
export function calcATR(klines, period = 14, returnArray = false) {
  const native = nativeIndicator('atr', klines, period, returnArray);
  if (native !== undefined) return native.value;
  if (!assertKlines(klines, period + 1)) return null;

  const tr = [0]; // padding inicial
  for (let i = 1; i < klines.length; i++) {
    const prevClose = klines[i - 1].close;
    tr.push(Math.max(
      klines[i].high - klines[i].low,
      Math.abs(klines[i].high - prevClose),
      Math.abs(klines[i].low - prevClose)
    ));
  }

  const atrValues = [];
  for (let i = 0; i < period; i++) atrValues.push(null);

  // SMA inicial
  let currentAtr = tr.slice(1, period + 1).reduce((a, b) => a + b, 0) / period;
  atrValues.push(currentAtr);

  // Wilder's Smoothing (RMA)
  for (let i = period + 1; i < tr.length; i++) {
    currentAtr = (currentAtr * (period - 1) + tr[i]) / period;
    atrValues.push(currentAtr);
  }

  return returnArray ? atrValues : atrValues[atrValues.length - 1];
}

// ─────────────────────────────────────────────
// BOLLINGER BANDS — retorna arrays ou último valor
// ─────────────────────────────────────────────
export function calcBollingerBands(closes, period = 20, returnArrays = false) {
  const native = nativeIndicator('bb', closes, period, returnArrays);
  if (native !== undefined) return native.value;
  if (!assertCloses(closes, period)) return null;

  const uppers = [];
  const middles = [];
  const lowers = [];

  for (let i = 0; i < closes.length; i++) {
    if (i < period - 1) {
      uppers.push(null);
      middles.push(null);
      lowers.push(null);
      continue;
    }
    const slice = closes.slice(i - period + 1, i + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / period;
    const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / period;
    const std = Math.sqrt(variance);
    uppers.push(mean + 2 * std);
    middles.push(mean);
    lowers.push(mean - 2 * std);
  }

  if (returnArrays) {
    return { upper: uppers, middle: middles, lower: lowers };
  }

  const last = closes.length - 1;
  const current = closes[last];
  const mean = middles[last];
  const upper = uppers[last];
  const lower = lowers[last];
  const bandwidth = mean > 0 ? ((upper - lower) / mean) * 100 : null;

  const nearMiddleThreshold = mean * 0.001;
  const isNearMiddle = Math.abs(current - mean) <= nearMiddleThreshold;

  const std = (upper - mean) / 2;

  let position = "Banda média";
  if (current > upper) position = "Acima da banda superior";
  else if (current > mean + std) position = "Banda média → superior";
  else if (current < lower) position = "Abaixo da banda inferior";
  else if (current < mean - std) position = "Banda média → inferior";
  else if (isNearMiddle) position = "Próximo à banda média — indecisão";

  return { upper, middle: mean, lower, position, bandwidth, isNearMiddle };
}

// ─────────────────────────────────────────────
// OBV
// ─────────────────────────────────────────────
export function calcOBV(klines) {
  const native = nativeIndicator('obv', klines);
  if (native !== undefined) return native.value;
  if (!assertKlines(klines, 10)) return null;

  let obv = 0;
  const obvArr = [0];
  for (let i = 1; i < klines.length; i++) {
    if      (klines[i].close > klines[i-1].close) obv += klines[i].volume;
    else if (klines[i].close < klines[i-1].close) obv -= klines[i].volume;
    obvArr.push(obv);
  }

  const recent = obvArr.slice(-10);
  const slope  = (recent[recent.length - 1] - recent[0]) / recent.length;

  // Threshold relativo: slope significativo se > 0.5% do volume médio por bar
  const avgVolume = klines.slice(-10).reduce((s, k) => s + k.volume, 0) / 10;
  const relativeSlope = avgVolume > 0 ? Math.abs(slope) / avgVolume : 0;

  const trend =
    slope > 0 && relativeSlope > 0.005 ? "Crescente" :
    slope < 0 && relativeSlope > 0.005 ? "Decrescente" :
                                          "Estável";

  return { trend, slope, values: obvArr };
}

// ─────────────────────────────────────────────
// CVD (Cumulative Volume Delta)
// ─────────────────────────────────────────────
/**
 * Calcula o CVD real baseado em lista de trades.
 */
export function calcCVD(trades) {
  if (!Array.isArray(trades) || trades.length === 0) return 0;

  let cvd = 0;
  for (const t of trades) {
    if (t.side === 'buy') cvd += parseFloat(t.amount || t.qty || 0);
    else cvd -= parseFloat(t.amount || t.qty || 0);
  }
  return cvd;
}

/**
 * Volume Profile & Point of Control (POC)
 * Identifica onde o "Smart Money" deixou mais ordens executadas.
 */
export function calculateVolumeProfile(klines, binsCount = 50) {
  if (!klines || klines.length === 0) return null;

  const highs = klines.map(k => k.high);
  const lows = klines.map(k => k.low);
  const maxPrice = Math.max(...highs);
  const minPrice = Math.min(...lows);
  const range = maxPrice - minPrice;
  const binSize = range / binsCount;

  const bins = Array(binsCount).fill(0).map((_, i) => ({
    low: minPrice + (i * binSize),
    high: minPrice + ((i + 1) * binSize),
    volume: 0
  }));

  klines.forEach(k => {
    const avgPrice = (k.high + k.low + k.close) / 3;
    const binIndex = Math.min(Math.floor((avgPrice - minPrice) / binSize), binsCount - 1);
    if (binIndex >= 0) {
      bins[binIndex].volume += k.volume;
    }
  });

  // Encontrar o POC (Point of Control)
  let pocBin = bins[0];
  bins.forEach(bin => {
    if (bin.volume > pocBin.volume) pocBin = bin;
  });

  const pocPrice = (pocBin.low + pocBin.high) / 2;

  // Calcular Value Area (70% do volume total)
  const totalVolume = bins.reduce((sum, b) => sum + b.volume, 0);
  const sortedBins = [...bins].sort((a, b) => b.volume - a.volume);
  
  let accumulatedVolume = 0;
  const valueAreaBins = [];
  for (const bin of sortedBins) {
    accumulatedVolume += bin.volume;
    valueAreaBins.push(bin);
    if (accumulatedVolume >= totalVolume * 0.7) break;
  }

  const vaHigh = Math.max(...valueAreaBins.map(b => b.high));
  const vaLow = Math.min(...valueAreaBins.map(b => b.low));

  return {
    poc: pocPrice,
    valueAreaHigh: vaHigh,
    valueAreaLow: vaLow,
    bins: bins.map(b => ({ price: (b.low + b.high) / 2, volume: b.volume }))
  };
}

/**
 * Volume Momentum (antes chamado de "CVD")
 * 
 * NOTA TÉCNICA: Este NÃO é um CVD real.
 * CVD real requer dados Tick-by-Tick (AggTrades WebSocket da Binance).
 * Este cálculo estima a PRESSÃO direcional de volume baseado na cor das
 * velas — é um proxy de Momentum útil, mas não lê agressão real nível L2.
 */
export function calcVolumeMomentum(klines) {
  if (!Array.isArray(klines) || klines.length === 0) return 0;
  
  let momentum = 0;
  for (const k of klines) {
    const body = k.close - k.open;
    const range = (k.high - k.low) || 0.0001;
    // Ponderação pela proporção do corpo em relação ao range total:
    // Velas com pavio longo têm peso menor (absorção, não agressão pura)
    const bodyRatio = Math.abs(body) / range;
    if (body > 0) {
      momentum += k.volume * bodyRatio;
    } else if (body < 0) {
      momentum -= k.volume * bodyRatio;
    }
  }
  return momentum;
}

/** @deprecated Use calcVolumeMomentum — mantido para compatibilidade de imports */
export const calcCVDFromKlines = calcVolumeMomentum;

// ─────────────────────────────────────────────
// VWAP — Volume Weighted Average Price
// (O indicador institucional por excelência)
// ─────────────────────────────────────────────

/**
 * Calcula a VWAP para um conjunto de klines.
 * Fórmula: VWAP = Σ(Typical Price × Volume) / Σ(Volume)
 * Typical Price = (High + Low + Close) / 3
 *
 * @param {Array} klines — Array de velas OHLCV
 * @returns {{ vwap: number, upperBand1: number, lowerBand1: number, upperBand2: number, lowerBand2: number } | null}
 */
export function calcVWAP(klines, { timeframe = null } = {}) {
  if (!assertKlines(klines, 1)) return null;

  // Reset diário: usar apenas candles do dia atual (UTC)
  const getCandleTime = (k) => k?.time ?? k?.openTime ?? k?.timestamp;
  const lastTime = getCandleTime(klines[klines.length - 1]);
  let todayKlines = klines;
  let anchorStart = null;
  let anchorType = 'INPUT_WINDOW_UNTIMED';
  let sessionComplete = null;
  let windowStart = null;

  if (lastTime != null && Number.isFinite(new Date(lastTime).getTime())) {
    const dayStart = new Date(lastTime);
    dayStart.setUTCHours(0, 0, 0, 0);
    const dayStartMs = dayStart.getTime();
    todayKlines = klines.filter(k => getCandleTime(k) != null && new Date(getCandleTime(k)).getTime() >= dayStartMs);
    anchorStart = dayStartMs;
    const times = todayKlines.map(k => new Date(getCandleTime(k)).getTime());
    windowStart = Number.isFinite(times[0]) ? times[0] : null;
    const duration = CANDLE_TIMEFRAME_MS[timeframe];
    const ordered = times.every((time, index) => Number.isFinite(time) && (index === 0 || time > times[index - 1]));
    const continuous = duration && ordered && times.every((time, index) => index === 0 || time - times[index - 1] === duration);
    sessionComplete = windowStart !== dayStartMs ? false : duration ? Boolean(continuous) : null;
    anchorType = sessionComplete === true ? 'UTC_SESSION' : sessionComplete === false ? 'UTC_PARTIAL_WINDOW' : 'UTC_WINDOW_UNVERIFIED';
  }

  let cumulativePV = 0;
  let cumulativeVolume = 0;
  const typicalPrices = [];

  for (const k of todayKlines) {
    const tp = (k.high + k.low + k.close) / 3;
    cumulativePV += tp * k.volume;
    cumulativeVolume += k.volume;
    typicalPrices.push(tp);
  }

  if (cumulativeVolume === 0) return null;

  const vwap = cumulativePV / cumulativeVolume;

  // Calcular desvio padrão para as bandas (±1σ e ±2σ)
  const variance = typicalPrices.reduce((acc, tp) => acc + Math.pow(tp - vwap, 2), 0) / typicalPrices.length;
  const stdDev = Math.sqrt(variance);

  return {
    vwap,
    anchorType,
    anchorStart,
    windowStart,
    sessionComplete,
    completenessScope: 'FROM_ANCHOR_TO_LAST_INPUT_CANDLE',
    sampleCount: todayKlines.length,
    upperBand1: vwap + stdDev,
    lowerBand1: vwap - stdDev,
    upperBand2: vwap + stdDev * 2,
    lowerBand2: vwap - stdDev * 2,
  };
}

/**
 * Analisa a posição do preço em relação à VWAP e retorna um bias e bônus de score.
 * Usado pelo motor de análise para dar bônus a trades alinhados com o preço médio ponderado.
 *
 * @param {number} currentPrice
 * @param {{ vwap: number, upperBand1: number, lowerBand1: number, upperBand2: number, lowerBand2: number }} vwapData
 * @returns {{ bias: 'bullish'|'bearish'|'neutral', scoreBonus: number, description: string }}
 */
export function analyzeVWAPPosition(currentPrice, vwapData) {
  if (!vwapData || !isValidNumber(currentPrice)) {
    return { bias: 'neutral', scoreBonus: 0, description: 'VWAP indisponível' };
  }

  const { vwap, upperBand1, lowerBand1, upperBand2, lowerBand2 } = vwapData;
  const distPercent = ((currentPrice - vwap) / vwap) * 100;

  // Preço ABAIXO da VWAP — território barato/vendedor dominante
  if (currentPrice < lowerBand2) {
    return { bias: 'bearish', scoreBonus: -2, description: `Preço ${distPercent.toFixed(2)}% abaixo da VWAP (Zona de Venda Extrema)` };
  }
  if (currentPrice < lowerBand1) {
    return { bias: 'bearish', scoreBonus: -1, description: `Preço ${distPercent.toFixed(2)}% abaixo da VWAP (Fraqueza)` };
  }

  // Preço ACIMA da VWAP — território caro/comprador dominante
  if (currentPrice > upperBand2) {
    return { bias: 'bullish', scoreBonus: -1, description: `Preço ${distPercent.toFixed(2)}% acima da VWAP (Sobrecomprado — risco de reversão)` };
  }
  if (currentPrice > upperBand1) {
    return { bias: 'bullish', scoreBonus: 1, description: `Preço ${distPercent.toFixed(2)}% acima da VWAP (Força)` };
  }

  // Preço PRÓXIMO da VWAP — zona de reteste institucional (melhor entrada)
  const isRetestingFromAbove = currentPrice >= vwap && currentPrice <= upperBand1;
  const isRetestingFromBelow = currentPrice < vwap && currentPrice >= lowerBand1;

  if (isRetestingFromAbove) {
    return { bias: 'bullish', scoreBonus: 2, description: `Reteste da VWAP por CIMA — zona institucional de suporte (${distPercent.toFixed(2)}%)` };
  }
  if (isRetestingFromBelow) {
    return { bias: 'bearish', scoreBonus: 2, description: `Reteste da VWAP por BAIXO — zona institucional de resistência (${distPercent.toFixed(2)}%)` };
  }

  return { bias: 'neutral', scoreBonus: 0, description: `Preço dentro da VWAP (${distPercent.toFixed(2)}%)` };
}

// ─────────────────────────────────────────────
// Stochastic RSI — Suavizado clássico de Wilder
// ─────────────────────────────────────────────
export function calcStochasticRSI(closes, period = 14, kSmooth = 3, dSmooth = 3, returnArrays = false) {
  const native = nativeIndicator('stochRsi', closes, period, returnArrays, { kSmooth, dSmooth });
  if (native !== undefined) return native.value;
  if (!assertCloses(closes, period * 2)) return null;

  const rsiValues = calcRSI(closes, period, true);
  if (!Array.isArray(rsiValues) || rsiValues.length < period) return null;

  const stochRsiValues = Array(closes.length).fill(null);
  for (let i = period - 1; i < rsiValues.length; i++) {
    const window = rsiValues.slice(i - period + 1, i + 1).filter(v => v !== null);
    if (window.length < period) continue;

    const minRsi = Math.min(...window);
    const maxRsi = Math.max(...window);
    const rsiVal = rsiValues[i];

    if (maxRsi - minRsi === 0) {
      stochRsiValues[i] = 100;
    } else {
      stochRsiValues[i] = ((rsiVal - minRsi) / (maxRsi - minRsi)) * 100;
    }
  }

  const stochK = Array(closes.length).fill(null);
  for (let i = 0; i < stochRsiValues.length; i++) {
    if (i < period - 1 + kSmooth - 1) continue;
    const window = stochRsiValues.slice(i - kSmooth + 1, i + 1).filter(v => v !== null);
    if (window.length === kSmooth) {
      stochK[i] = window.reduce((a, b) => a + b, 0) / kSmooth;
    }
  }

  const stochD = Array(closes.length).fill(null);
  for (let i = 0; i < stochK.length; i++) {
    if (i < period - 1 + kSmooth - 1 + dSmooth - 1) continue;
    const window = stochK.slice(i - dSmooth + 1, i + 1).filter(v => v !== null);
    if (window.length === dSmooth) {
      stochD[i] = window.reduce((a, b) => a + b, 0) / dSmooth;
    }
  }

  if (returnArrays) {
    return { k: stochK, d: stochD };
  }

  const lastK = stochK.filter(v => v !== null).pop();
  const lastD = stochD.filter(v => v !== null).pop();

  return {
    k: lastK !== undefined ? lastK : null,
    d: lastD !== undefined ? lastD : null
  };
}
