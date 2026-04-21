/**
 * Technical Analysis Indicators
 *
 * REGRAS GLOBAIS:
 * - Dados insuficientes → retornar null (nunca valor fixo)
 * - Todos os inputs validados antes de qualquer cálculo
 * - Sem fallback 50 para RSI, sem fallback 20 para ADX, sem fallback 0.02 para ATR
 */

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
  if (!assertCloses(data, period)) return null;

  const k   = 2 / (period + 1);
  const ema = [data[0]];
  for (let i = 1; i < data.length; i++) {
    ema[i] = data[i] * k + ema[i - 1] * (1 - k);
  }
  return ema;
}

// ─────────────────────────────────────────────
// RSI  — retorna array completo ou último valor
// ─────────────────────────────────────────────
export function calcRSI(closes, period = 14, returnArray = false) {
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
// STOCHASTIC RSI
// ─────────────────────────────────────────────
export function calcStochRSI(closes, period = 14, smoothK = 3, smoothD = 3) {
  const rsi = calcRSI(closes, period, true);
  if (!rsi) return null;

  const stochRsi = [];
  for (let i = 0; i < rsi.length; i++) {
    if (i < period + period) {
      stochRsi.push(null);
      continue;
    }
    const slice = rsi.slice(i - period + 1, i + 1).filter(v => v !== null);
    if (slice.length < period) {
      stochRsi.push(null);
      continue;
    }
    const minRsi = Math.min(...slice);
    const maxRsi = Math.max(...slice);
    const val = maxRsi === minRsi ? 50 : ((rsi[i] - minRsi) / (maxRsi - minRsi)) * 100;
    stochRsi.push(val);
  }

  // Smoothing K e D
  const k = calcEMA(stochRsi.filter(v => v !== null), smoothK);
  // Re-alinhar K com o tamanho original se necessário, ou retornar o que temos
  return k; // Simplificado para retornar o K atual (StochRSI costuma usar K)
}

// ─────────────────────────────────────────────
// MACD — retorna objeto com arrays ou último valor
// ─────────────────────────────────────────────
export function calcMACD(closes, returnArrays = false) {
  if (!assertCloses(closes, 35)) return null;

  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  if (!ema12 || !ema26) return null;

  // Alinhar arrays (ema12 e ema26 já têm o mesmo tamanho que closes)
  const macdLine = ema12.map((v, i) => v - ema26[i]);
  const signalLine = calcEMA(macdLine, 9);
  
  const histogram = macdLine.map((v, i) => v - (signalLine[i] || 0));

  if (returnArrays) {
    return { macd: macdLine, signal: signalLine, histogram };
  }

  const last = macdLine.length - 1;
  return {
    macd: macdLine[last],
    signal: signalLine[last],
    histogram: histogram[last]
  };
}

// ─────────────────────────────────────────────
// ADX — null se dados insuficientes
// ─────────────────────────────────────────────
export function calcADX(klines, period = 14) {
  // Precisamos de pelo menos period*2 velas para o ADX ser estável
  if (!assertKlines(klines, period * 2)) return null;

  let atrSum = 0, pDM = 0, nDM = 0;
  for (let i = klines.length - period; i < klines.length; i++) {
    const pClose   = klines[i-1].close;

    atrSum += Math.max(
      klines[i].high - klines[i].low,
      Math.abs(klines[i].high - pClose),
      Math.abs(klines[i].low  - pClose)
    );

    const prevHigh = klines[i-1].high;
    const prevLow  = klines[i-1].low;
    const upMove   = klines[i].high - prevHigh;
    const downMove = prevLow - klines[i].low;
    if (upMove   > downMove && upMove   > 0) pDM += upMove;
    if (downMove > upMove   && downMove > 0) nDM += downMove;
  }

  const atrAvg = atrSum / period;
  if (atrAvg === 0) return null; // ATR zero → dados inválidos

  const pDI  = (pDM / period / atrAvg) * 100;
  const nDI  = (nDM / period / atrAvg) * 100;
  const sum  = pDI + nDI;
  if (sum === 0) return null;

  const adxVal = Math.abs(pDI - nDI) / sum * 100;

  const interpretation =
    adxVal > 40 ? "Tendência forte" :
    adxVal > 20 ? "Tendência" :
                  "Lateral";

  return { value: adxVal, interpretation };
}

// ─────────────────────────────────────────────
// ATR — retorna array completo ou último valor
// ─────────────────────────────────────────────
export function calcATR(klines, period = 14, returnArray = false) {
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
// VWAP
// ─────────────────────────────────────────────
export function calcVWAP(klines) {
  if (!assertKlines(klines, 2)) return null;

  let cumVolPrice = 0;
  let cumVol      = 0;

  for (const k of klines.slice(-24)) {
    const typical = (k.high + k.low + k.close) / 3;
    cumVolPrice  += typical * k.volume;
    cumVol       += k.volume;
  }

  if (cumVol === 0) return null; // volume total zero → dados inválidos

  const vwap    = cumVolPrice / cumVol;
  const current = klines[klines.length - 1].close;
  const position = current > vwap
    ? "Preço acima do VWAP — força compradora"
    : "Preço abaixo do VWAP — pressão vendedora";

  return { value: vwap, position };
}

// ─────────────────────────────────────────────
// GMMA
// ─────────────────────────────────────────────
export function calcGMMA(closes) {
  if (!assertCloses(closes, 60)) return null; // precisa de pelo menos 60 para as EMAs longas

  const shortPeriods = [3, 5, 8, 10, 12, 15];
  const longPeriods  = [30, 35, 40, 45, 50, 60];

  const shortEMAs = shortPeriods.map(p => calcEMA(closes, p));
  const longEMAs  = longPeriods.map(p => calcEMA(closes, p));

  if (shortEMAs.some(e => !e) || longEMAs.some(e => !e)) return null;

  const last = closes.length - 1;
  const shortSpread   = Math.abs(shortEMAs[0][last] - shortEMAs[5][last]) / closes[last] * 100;
  const longSpread    = Math.abs(longEMAs[0][last]  - longEMAs[5][last])  / closes[last] * 100;
  const shortAboveLong = shortEMAs[0][last] > longEMAs[0][last];
  const shortTrend    = shortAboveLong ? "Alta" : "Baixa";
  const longTrend     = longEMAs[0][last] > longEMAs[5][last] ? "Alta" : "Baixa";

  let interpretation;
  if (shortSpread > 1 && longSpread > 1) {
    interpretation = "EMAs abertas — tendência forte " + (shortAboveLong ? "de alta" : "de baixa");
  } else if (shortSpread < 0.3 && longSpread < 0.3) {
    interpretation = "EMAs convergindo — lateralização";
  } else {
    interpretation = "EMAs em transição — possível mudança de tendência";
  }

  return { shortTrend, longTrend, shortAboveLong, interpretation };
}

// ─────────────────────────────────────────────
// SUPERTREND
// ─────────────────────────────────────────────
export function calcSupertrend(klines, period = 10, multiplier = 3) {
  if (!assertKlines(klines, period + 1)) return null;

  const atr = calcATR(klines, period);
  if (atr === null) return null;

  const last  = klines[klines.length - 1];
  const hl2   = (last.high + last.low) / 2;
  const upperBand = hl2 + multiplier * atr;
  const lowerBand = hl2 - multiplier * atr;

  if (last.close > upperBand) return { value: lowerBand, direction: "Alta — Supertrend abaixo do preço" };
  if (last.close < lowerBand) return { value: upperBand, direction: "Baixa — Supertrend acima do preço" };
  return { value: last.close > hl2 ? lowerBand : upperBand, direction: last.close > hl2 ? "Alta" : "Baixa" };
}

// ─────────────────────────────────────────────
// STOCHASTIC
// ─────────────────────────────────────────────
export function calcStochastic(klines, periodK = 14, periodD = 3) {
  if (!assertKlines(klines, periodK + periodD)) return null;

  const resultsK = [];
  for (let i = klines.length - periodD; i < klines.length; i++) {
    const slice        = klines.slice(i - periodK + 1, i + 1);
    const low          = Math.min(...slice.map(k => k.low));
    const high         = Math.max(...slice.map(k => k.high));
    const currentClose = klines[i].close;
    const k            = high === low ? 50 : ((currentClose - low) / (high - low)) * 100;
    resultsK.push(k);
  }

  const lastK = resultsK[resultsK.length - 1];
  const lastD = resultsK.reduce((a, b) => a + b, 0) / resultsK.length;

  return { k: lastK, d: lastD };
}

// ─────────────────────────────────────────────
// VOLUME PROFILE LITE
// ─────────────────────────────────────────────
export function calcVolumeProfileLite(klines, bins = 20) {
  if (!assertKlines(klines, 5)) return null;

  const prices = klines.flatMap(k => [k.high, k.low, k.close]);
  const min    = Math.min(...prices);
  const max    = Math.max(...prices);
  const range  = max - min;

  if (range === 0) return null; // todos os preços iguais → inútil

  const binSize = range / bins;
  const profile = Array(bins).fill(0).map((_, i) => ({
    price: min + i * binSize,
    volume: 0
  }));

  for (const k of klines) {
    const kRange    = k.high - k.low || 1e-10;
    const volPerUnit = k.volume / kRange;

    for (let i = 0; i < bins; i++) {
      const bMin    = profile[i].price;
      const bMax    = bMin + binSize;
      const overlap = Math.max(0, Math.min(k.high, bMax) - Math.max(k.low, bMin));
      profile[i].volume += overlap * volPerUnit;
    }
  }

  // POC
  let pocIndex = 0;
  let maxVol   = 0;
  for (let i = 0; i < bins; i++) {
    if (profile[i].volume > maxVol) { maxVol = profile[i].volume; pocIndex = i; }
  }

  const totalVol       = profile.reduce((s, b) => s + b.volume, 0);
  if (totalVol === 0) return null;

  const valueAreaLimit = totalVol * 0.7;
  let currentVol = profile[pocIndex].volume;
  let up   = pocIndex;
  let down = pocIndex;

  while (currentVol < valueAreaLimit && (up < bins - 1 || down > 0)) {
    const vUp   = up   < bins - 1 ? profile[up   + 1].volume : 0;
    const vDown = down > 0        ? profile[down - 1].volume : 0;

    if (vUp >= vDown && up < bins - 1) { up++;   currentVol += vUp; }
    else if (down > 0)                 { down--;  currentVol += vDown; }
    else break;
  }

  return {
    poc: profile[pocIndex].price,
    vah: profile[up].price + binSize,
    val: profile[down].price,
    profile
  };
}
