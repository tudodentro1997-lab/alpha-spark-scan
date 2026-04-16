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
