/**
 * Technical Analysis Indicators
 */

export function calcEMA(data, period) {
  const ema = [];
  const k = 2 / (period + 1);
  ema[0] = data[0];
  for (let i = 1; i < data.length; i++) {
    ema[i] = data[i] * k + ema[i - 1] * (1 - k);
  }
  return ema;
}

export function calcRSI(closes, period = 14) {
  if (closes.length < period + 1) return 50;

  let gains = 0;
  let losses = 0;

  // SMA initial period
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff;
    else losses -= diff;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  // Wilder's Smoothing (RMA)
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return Number((100 - (100 / (1 + rs))).toFixed(2));
}

export function calcMACD(closes) {
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const macdLine = ema12.map((v, i) => v - ema26[i]);
  const signalLine = calcEMA(macdLine, 9);
  const last = macdLine.length - 1;
  return { macd: macdLine[last], signal: signalLine[last], histogram: macdLine[last] - signalLine[last] };
}

export function calcADX(klines, period = 14) {
  if (klines.length < period * 2) return 20;
  let atr = 0, pDM = 0, nDM = 0;
  for (let i = klines.length - period; i < klines.length; i++) {
    const high = klines[i].high, low = klines[i].low;
    const prevHigh = klines[i - 1].high, prevLow = klines[i - 1].low;
    const prevClose = klines[i - 1].close;
    atr += Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
    const upMove = high - prevHigh;
    const downMove = prevLow - low;
    if (upMove > downMove && upMove > 0) pDM += upMove;
    if (downMove > upMove && downMove > 0) nDM += downMove;
  }
  atr /= period;
  if (atr === 0) return 20;
  const pDI = (pDM / period / atr) * 100;
  const nDI = (nDM / period / atr) * 100;
  const sum = pDI + nDI;
  if (sum === 0) return 20;
  const adx = Math.abs(pDI - nDI) / sum * 100;
  
  let interpretation = "Lateral";
  if (adx > 40) interpretation = "Tendência forte";
  else if (adx > 20) interpretation = "Tendência";
  
  return { value: adx, interpretation };
}

export function calcATR(klines, period = 14) {
  if (klines.length < period + 1) return klines[klines.length - 1].close * 0.02;
  
  // Calcula o True Range (TR) para cada barra
  const tr = [];
  for (let i = 1; i < klines.length; i++) {
    const high = klines[i].high;
    const low = klines[i].low;
    const prevClose = klines[i - 1].close;
    
    tr.push(Math.max(
      high - low,
      Math.abs(high - prevClose),
      Math.abs(low - prevClose)
    ));
  }

  // Primeiro ATR é uma média simples (SMA) dos primeiros TRs
  let atr = tr.slice(0, period).reduce((a, b) => a + b, 0) / period;

  // RMA (Wilder's Smoothing) para o restante
  for (let i = period; i < tr.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
  }
  
  return Number(atr.toFixed(6));
}

export function calcBollingerBands(closes, period = 20) {
  const slice = closes.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / period;
  const std = Math.sqrt(variance);
  const upper = mean + 2 * std;
  const lower = mean - 2 * std;
  const current = closes[closes.length - 1];
  const bandwidth = ((upper - lower) / mean) * 100;
  let position = "Banda média";
  if (current > upper) position = "Acima da banda superior";
  else if (current > mean + std) position = "Banda média → superior";
  else if (current < lower) position = "Abaixo da banda inferior";
  else if (current < mean - std) position = "Banda média → inferior";
  return { upper, middle: mean, lower, position, bandwidth };
}

export function calcOBV(klines) {
  let obv = 0;
  const obvArr = [0];
  for (let i = 1; i < klines.length; i++) {
    if (klines[i].close > klines[i - 1].close) obv += klines[i].volume;
    else if (klines[i].close < klines[i - 1].close) obv -= klines[i].volume;
    obvArr.push(obv);
  }
  const recent = obvArr.slice(-10);
  const slope = (recent[recent.length - 1] - recent[0]) / recent.length;
  const trend = slope > 0 ? "Crescente" : slope < 0 ? "Decrescente" : "Estável";
  return { trend, values: obvArr };
}

export function calcVWAP(klines) {
  let cumVolPrice = 0, cumVol = 0;
  for (const k of klines.slice(-24)) {
    const typical = (k.high + k.low + k.close) / 3;
    cumVolPrice += typical * k.volume;
    cumVol += k.volume;
  }
  const vwap = cumVol > 0 ? cumVolPrice / cumVol : klines[klines.length - 1].close;
  const current = klines[klines.length - 1].close;
  const position = current > vwap ? "Preço acima do VWAP — força compradora" : "Preço abaixo do VWAP — pressão vendedora";
  return { value: vwap, position };
}

export function calcGMMA(closes) {
  const shortPeriods = [3, 5, 8, 10, 12, 15];
  const longPeriods = [30, 35, 40, 45, 50, 60];
  const shortEMAs = shortPeriods.map(p => calcEMA(closes, p));
  const longEMAs = longPeriods.map(p => calcEMA(closes, p));
  const last = closes.length - 1;
  const shortSpread = Math.abs(shortEMAs[0][last] - shortEMAs[5][last]) / closes[last] * 100;
  const longSpread = Math.abs(longEMAs[0][last] - longEMAs[5][last]) / closes[last] * 100;
  const shortAboveLong = shortEMAs[0][last] > longEMAs[0][last];
  const shortTrend = shortAboveLong ? "Alta" : "Baixa";
  const longTrend = longEMAs[0][last] > longEMAs[5][last] ? "Alta" : "Baixa";
  let interpretation;
  if (shortSpread > 1 && longSpread > 1) {
    interpretation = "EMAs abertas — tendência forte " + (shortAboveLong ? "de alta" : "de baixa");
  } else if (shortSpread < 0.3 && longSpread < 0.3) {
    interpretation = "EMAs convergindo — lateralização, sem tendência definida";
  } else {
    interpretation = "EMAs em transição — possível mudança de tendência";
  }
  return { shortTrend, longTrend, interpretation };
}

export function calcSupertrend(klines, period = 10, multiplier = 3) {
  const atr = calcATR(klines, period);
  const last = klines[klines.length - 1];
  const hl2 = (last.high + last.low) / 2;
  const upperBand = hl2 + multiplier * atr;
  const lowerBand = hl2 - multiplier * atr;
  if (last.close > upperBand) return { value: lowerBand, direction: "Alta — Supertrend abaixo do preço" };
  if (last.close < lowerBand) return { value: upperBand, direction: "Baixa — Supertrend acima do preço" };
  return { value: last.close > hl2 ? lowerBand : upperBand, direction: last.close > hl2 ? "Alta" : "Baixa" };
}

export function calcStochastic(klines, periodK = 14, periodD = 3) {
  if (klines.length < periodK + periodD) return { k: 50, d: 50 };
  
  const resultsK = [];
  for (let i = klines.length - periodD; i < klines.length; i++) {
    const slice = klines.slice(i - periodK + 1, i + 1);
    const low = Math.min(...slice.map(k => k.low));
    const high = Math.max(...slice.map(k => k.high));
    const currentClose = klines[i].close;
    const k = high === low ? 50 : ((currentClose - low) / (high - low)) * 100;
    resultsK.push(k);
  }
  
  const lastK = resultsK[resultsK.length - 1];
  const lastD = resultsK.reduce((a, b) => a + b, 0) / resultsK.length;
  
  return { k: lastK, d: lastD };
}

/**
 * ⚠️ Approximation based on OHLCV — not true volume profile
 */
export function calcVolumeProfileLite(klines, bins = 20) {
  if (!klines || klines.length === 0) return null;
  
  const prices = klines.flatMap(k => [k.high, k.low, k.close]);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min;
  const binSize = range / bins;
  
  const profile = Array(bins).fill(0).map((_, i) => ({
    price: min + (i * binSize),
    volume: 0
  }));
  
  for (const k of klines) {
    const kRange = k.high - k.low || 1e-10;
    const volPerUnit = k.volume / kRange;
    
    for (let i = 0; i < bins; i++) {
      const bMin = profile[i].price;
      const bMax = bMin + binSize;
      
      // Calculate overlap between candle range and bin range
      const overlap = Math.max(0, Math.min(k.high, bMax) - Math.max(k.low, bMin));
      profile[i].volume += overlap * volPerUnit;
    }
  }
  
  // Find POC
  let pocIndex = 0;
  let maxVol = 0;
  for (let i = 0; i < bins; i++) {
    if (profile[i].volume > maxVol) {
      maxVol = profile[i].volume;
      pocIndex = i;
    }
  }
  
  const totalVol = profile.reduce((s, b) => s + b.volume, 0);
  const valueAreaLimit = totalVol * 0.7;
  let currentVol = profile[pocIndex].volume;
  let up = pocIndex;
  let down = pocIndex;
  
  while (currentVol < valueAreaLimit && (up < bins - 1 || down > 0)) {
    const vUp = up < bins - 1 ? profile[up + 1].volume : 0;
    const vDown = down > 0 ? profile[down - 1].volume : 0;
    
    if (vUp >= vDown && up < bins - 1) {
      up++;
      currentVol += vUp;
    } else if (down > 0) {
      down--;
      currentVol += vDown;
    } else {
      break;
    }
  }
  
  return {
    poc: profile[pocIndex].price,
    vah: profile[up].price + binSize,
    val: profile[down].price,
    profile
  };
}
