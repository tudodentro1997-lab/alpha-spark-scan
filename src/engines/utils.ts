export interface Kline {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isFinal: boolean;
}

export function calculateEMA(data: number[], period: number): number[] {
  if (data.length === 0) return [];
  const k = 2 / (period + 1);
  const emaData: number[] = [data[0]]; // Initial EMA is the first value
  for (let i = 1; i < data.length; i++) {
    emaData.push(data[i] * k + emaData[i - 1] * (1 - k));
  }
  return emaData;
}

export function calculateIncrementalEMA(currentPrice: number, previousEma: number, period: number): number {
  const k = 2 / (period + 1);
  return currentPrice * k + previousEma * (1 - k);
}

export function calculateRSI(data: number[], period: number = 14): number[] {
  if (data.length < period) return [];
  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= period; i++) {
    const diff = data[i] - data[i - 1];
    if (diff > 0) gains += diff;
    else losses -= diff;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;
  const rsData = [avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss)];

  for (let i = period + 1; i < data.length; i++) {
    const diff = data[i] - data[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    const rs = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    rsData.push(rs);
  }

  // Pre-fill undefined for matching indices
  const result = new Array(period).fill(0);
  return result.concat(rsData);
}

export function calculateIncrementalRSI(
  currentPrice: number,
  previousPrice: number,
  prevAvgGain: number,
  prevAvgLoss: number,
  period: number = 14
): { rsi: number; avgGain: number; avgLoss: number } {
  const diff = currentPrice - previousPrice;
  const gain = diff > 0 ? diff : 0;
  const loss = diff < 0 ? -diff : 0;

  const avgGain = (prevAvgGain * (period - 1) + gain) / period;
  const avgLoss = (prevAvgLoss * (period - 1) + loss) / period;

  const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  return { rsi, avgGain, avgLoss };
}

export function calculateMACD(data: number[], fastPeriod = 12, slowPeriod = 26, signalPeriod = 9) {
  const fastEma = calculateEMA(data, fastPeriod);
  const slowEma = calculateEMA(data, slowPeriod);
  
  const macdLine = [];
  for (let i = 0; i < data.length; i++) {
    macdLine.push(fastEma[i] - slowEma[i]);
  }

  const signalLine = calculateEMA(macdLine, signalPeriod);
  const histogram = [];
  for (let i = 0; i < data.length; i++) {
    histogram.push(macdLine[i] - signalLine[i]);
  }

  return { macdLine, signalLine, histogram };
}

export function calculateIncrementalMACD(
  currentPrice: number,
  prevFastEma: number,
  prevSlowEma: number,
  prevSignal: number,
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
) {
  const fastEma = calculateIncrementalEMA(currentPrice, prevFastEma, fastPeriod);
  const slowEma = calculateIncrementalEMA(currentPrice, prevSlowEma, slowPeriod);
  const macdLine = fastEma - slowEma;
  const signalLine = calculateIncrementalEMA(macdLine, prevSignal, signalPeriod);
  const histogram = macdLine - signalLine;

  return { fastEma, slowEma, macdLine, signalLine, histogram };
}

export function calculateATR(klines: Kline[], period: number = 14): number[] {
  if (klines.length < period) return [];
  const trData = [klines[0].high - klines[0].low];
  
  for (let i = 1; i < klines.length; i++) {
    const high = klines[i].high;
    const low = klines[i].low;
    const prevClose = klines[i - 1].close;
    
    const tr = Math.max(
      high - low,
      Math.abs(high - prevClose),
      Math.abs(low - prevClose)
    );
    trData.push(tr);
  }

  const atrData = calculateEMA(trData, period); // Commonly smoothed out using RMA, but EMA works too or SMA for first.
  return atrData;
}

export function calculateIncrementalATR(
  currentHigh: number,
  currentLow: number,
  previousClose: number,
  previousAtr: number,
  period: number = 14
): number {
  const tr = Math.max(
    currentHigh - currentLow,
    Math.abs(currentHigh - previousClose),
    Math.abs(currentLow - previousClose)
  );

  // Smoothing like RMA/EMA
  const k = 2 / (period + 1);
  return tr * k + previousAtr * (1 - k);
}

export function calculateBollingerBands(data: number[], period: number = 20, multiplier: number = 2) {
  if (data.length < period) return null;
  const lastN = data.slice(-period);
  const sma = lastN.reduce((a, b) => a + b, 0) / period;
  const variance = lastN.reduce((a, b) => a + Math.pow(b - sma, 2), 0) / period;
  const stdDev = Math.sqrt(variance);
  
  const upper = sma + (multiplier * stdDev);
  const lower = sma - (multiplier * stdDev);
  const currentPrice = data[data.length - 1];
  const isNearMiddle = Math.abs(currentPrice - sma) < (stdDev * 0.2);

  return { upper, lower, middle: sma, isNearMiddle };
}

export function calculateOBV(klines: Kline[]) {
  if (klines.length < 2) return { value: 0, trend: 'Estável' as const };
  
  let obv = 0;
  const values = [0];
  
  for (let i = 1; i < klines.length; i++) {
    if (klines[i].close > klines[i-1].close) {
      obv += klines[i].volume;
    } else if (klines[i].close < klines[i-1].close) {
      obv -= klines[i].volume;
    }
    values.push(obv);
  }

  // Determine trend from last 10
  const last10 = values.slice(-10);
  const trendCount = last10[last10.length - 1] - last10[0];
  const trend = trendCount > 0 ? ('Crescente' as const) : trendCount < 0 ? ('Decrescente' as const) : ('Estável' as const);

  return { value: obv, trend };
}

export function calculateStochastic(klines: Kline[], period: number = 14, kSmooth: number = 3, dSmooth: number = 3) {
  if (klines.length < period) return null;

  const kValues: number[] = [];
  for (let i = period - 1; i < klines.length; i++) {
    const periodKlines = klines.slice(i - period + 1, i + 1);
    const low = Math.min(...periodKlines.map(k => k.low));
    const high = Math.max(...periodKlines.map(k => k.high));
    const close = klines[i].close;
    
    const kValue = high === low ? 0 : ((close - low) / (high - low)) * 100;
    kValues.push(kValue);
  }

  // Smooth K
  const smoothedK = [];
  for (let i = kSmooth - 1; i < kValues.length; i++) {
    const slice = kValues.slice(i - kSmooth + 1, i + 1);
    smoothedK.push(slice.reduce((a, b) => a + b, 0) / kSmooth);
  }

  // Smooth D
  const smoothedD = [];
  for (let i = dSmooth - 1; i < smoothedK.length; i++) {
    const slice = smoothedK.slice(i - dSmooth + 1, i + 1);
    smoothedD.push(slice.reduce((a, b) => a + b, 0) / dSmooth);
  }

  return {
    k: smoothedK[smoothedK.length - 1],
    d: smoothedD[smoothedD.length - 1]
  };
}

export function calculateVWAPArray(klines: Kline[]): number[] {
  if (klines.length === 0) return [];
  const vwapData: number[] = [];
  let cumulativeTypicalVolume = 0;
  let cumulativeVolume = 0;
  let currentDay = -1;

  for (let i = 0; i < klines.length; i++) {
    const k = klines[i];
    const date = new Date(k.time);
    const day = date.getUTCDate();
    
    // Reset VWAP at the start of a new UTC day
    if (day !== currentDay) {
      cumulativeTypicalVolume = 0;
      cumulativeVolume = 0;
      currentDay = day;
    }

    const typicalPrice = (k.high + k.low + k.close) / 3;
    cumulativeTypicalVolume += typicalPrice * k.volume;
    cumulativeVolume += k.volume;
    
    if (cumulativeVolume === 0) {
      vwapData.push(k.close);
    } else {
      vwapData.push(cumulativeTypicalVolume / cumulativeVolume);
    }
  }
  return vwapData;
}

export function calculateBollingerBandsArrays(data: number[], period: number = 20, multiplier: number = 2) {
  const upper: number[] = new Array(period - 1).fill(NaN);
  const lower: number[] = new Array(period - 1).fill(NaN);
  const basis: number[] = new Array(period - 1).fill(NaN);

  for (let i = period - 1; i < data.length; i++) {
    const slice = data.slice(i - period + 1, i + 1);
    const sma = slice.reduce((a, b) => a + b, 0) / period;
    const variance = slice.reduce((a, b) => a + Math.pow(b - sma, 2), 0) / period;
    const stdDev = Math.sqrt(variance);

    basis.push(sma);
    upper.push(sma + (multiplier * stdDev));
    lower.push(sma - (multiplier * stdDev));
  }

  return { upper, lower, basis };
}

export interface FVG {
  id: string;
  type: 'bullish' | 'bearish';
  time: number; // time of the first candle
  endTime?: number; // time when mitigated
  top: number;
  bottom: number;
  mitigated: boolean;
}

export function detectFVGs(klines: Kline[]): FVG[] {
  const fvgs: FVG[] = [];
  if (klines.length < 3) return fvgs;

  for (let i = 2; i < klines.length; i++) {
    const candle1 = klines[i - 2];
    // const candle2 = klines[i - 1]; // The displacement candle
    const candle3 = klines[i];

    // Bullish FVG: Low of candle 3 is higher than High of candle 1
    if (candle3.low > candle1.high) {
      fvgs.push({
        id: `fvg_${candle1.time}`,
        type: 'bullish',
        time: candle1.time,
        top: candle3.low,
        bottom: candle1.high,
        mitigated: false
      });
    }

    // Bearish FVG: High of candle 3 is lower than Low of candle 1
    if (candle3.high < candle1.low) {
      fvgs.push({
        id: `fvg_${candle1.time}`,
        type: 'bearish',
        time: candle1.time,
        top: candle1.low,
        bottom: candle3.high,
        mitigated: false
      });
    }
  }

  // Mitigation pass: check if future price action overlaps and closes the gap
  for (let i = 0; i < fvgs.length; i++) {
    const fvg = fvgs[i];
    const startIndex = klines.findIndex(k => k.time === fvg.time) + 3;
    for (let j = startIndex; j < klines.length; j++) {
      const k = klines[j];
      if (fvg.type === 'bullish' && k.low <= fvg.bottom) {
        fvg.mitigated = true;
        fvg.endTime = k.time;
        break;
      }
      if (fvg.type === 'bearish' && k.high >= fvg.top) {
        fvg.mitigated = true;
        fvg.endTime = k.time;
        break;
      }
    }
  }

  return fvgs;
}

export interface VolumeProfileBin {
  priceStart: number;
  priceEnd: number;
  totalVolume: number;
  upVolume: number;
  downVolume: number;
}

export interface VolumeProfileResult {
  bins: VolumeProfileBin[];
  poc: number;
  vah: number;
  val: number;
  startTime: number;
  endTime: number;
  totalVolume: number;
}

export function calculateVolumeProfile(klines: Kline[], binsCount = 100, valueAreaPct = 70): VolumeProfileResult | null {
  if (klines.length === 0) return null;
  const low = Math.min(...klines.map(k => k.low));
  const high = Math.max(...klines.map(k => k.high));
  if (high === low) return null; // Edge case
  
  const binSize = (high - low) / binsCount;

  const bins: VolumeProfileBin[] = Array.from({ length: binsCount }).map((_, i) => ({
    priceStart: low + i * binSize,
    priceEnd: low + (i + 1) * binSize,
    totalVolume: 0,
    upVolume: 0,
    downVolume: 0,
  }));

  let totalVolume = 0;

  for (let i = 0; i < klines.length; i++) {
    const k = klines[i];
    const typicalPrice = (k.high + k.low + k.close) / 3;
    const isUp = k.close >= k.open;
    let binIndex = Math.floor((typicalPrice - low) / binSize);
    if (binIndex >= binsCount) binIndex = binsCount - 1;
    if (binIndex < 0) binIndex = 0;

    bins[binIndex].totalVolume += k.volume;
    if (isUp) bins[binIndex].upVolume += k.volume;
    else bins[binIndex].downVolume += k.volume;
    totalVolume += k.volume;
  }

  let maxVol = -1;
  let pocIndex = -1;
  for (let i = 0; i < bins.length; i++) {
    if (bins[i].totalVolume > maxVol) {
      maxVol = bins[i].totalVolume;
      pocIndex = i;
    }
  }

  if (pocIndex === -1) return null;
  const pocPrice = bins[pocIndex].priceStart + binSize / 2;

  let vaVolume = bins[pocIndex].totalVolume;
  const targetVaVolume = totalVolume * (valueAreaPct / 100);
  let upIndex = pocIndex + 1;
  let downIndex = pocIndex - 1;

  while (vaVolume < targetVaVolume && (upIndex < binsCount || downIndex >= 0)) {
    const upVol = upIndex < binsCount ? bins[upIndex].totalVolume : -1;
    const downVol = downIndex >= 0 ? bins[downIndex].totalVolume : -1;

    if (upVol >= downVol && upVol !== -1) {
      vaVolume += upVol;
      upIndex++;
    } else if (downVol > upVol && downVol !== -1) {
      vaVolume += downVol;
      downIndex--;
    } else {
      break;
    }
  }

  const vah = (upIndex > pocIndex ? upIndex - 1 : pocIndex) * binSize + low + binSize;
  const val = (downIndex < pocIndex ? downIndex + 1 : pocIndex) * binSize + low;

  return {
    bins: bins.filter(b => b.totalVolume > 0),
    poc: pocPrice,
    vah,
    val,
    startTime: klines[0].time,
    endTime: klines[klines.length - 1].time,
    totalVolume
  };
}

export function calculateSessionVolumeProfiles(klines: Kline[], binsCount = 100, valueAreaPct = 70): VolumeProfileResult[] {
  const sessions: VolumeProfileResult[] = [];
  let currentSessionKlines: Kline[] = [];
  let currentDay = -1;

  for (let i = 0; i < klines.length; i++) {
    const k = klines[i];
    const day = new Date(k.time).getUTCDate();
    
    if (day !== currentDay) {
      if (currentSessionKlines.length > 0) {
        const profile = calculateVolumeProfile(currentSessionKlines, binsCount, valueAreaPct);
        if (profile) sessions.push(profile);
      }
      currentSessionKlines = [];
      currentDay = day;
    }
    currentSessionKlines.push(k);
  }

  if (currentSessionKlines.length > 0) {
    const profile = calculateVolumeProfile(currentSessionKlines, binsCount, valueAreaPct);
    if (profile) sessions.push(profile);
  }

  return sessions;
}
