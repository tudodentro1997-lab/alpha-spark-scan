import { type Kline } from "@/services/marketData";

/**
 * Calcula a Média Móvel Exponencial (EMA) para um período específico
 */
export function calculateEMA(prices: number[], period: number): number {
  if (prices.length < period) return prices[prices.length - 1] || 0;
  const k = 2 / (period + 1);
  let ema = prices[0];
  for (let i = 1; i < prices.length; i++) {
    ema = prices[i] * k + ema * (1 - k);
  }
  return ema;
}

/**
 * Calcula a curva completa do RSI (14) para um conjunto de candles
 */
export function calculateRSIArray(candles: Kline[], period = 14): number[] {
  const rsiValues: number[] = [];
  if (candles.length <= period) {
    return candles.map(() => 50);
  }

  let gains = 0;
  let losses = 0;

  // Primeiro cálculo
  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff > 0) {
      gains += diff;
    } else {
      losses -= diff;
    }
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;

  for (let i = 0; i < period; i++) {
    rsiValues.push(50);
  }

  const firstRs = avgLoss === 0 ? 100 : avgGain / avgLoss;
  rsiValues.push(100 - 100 / (1 + firstRs));

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;

    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    rsiValues.push(100 - 100 / (1 + rs));
  }

  return rsiValues;
}

/**
 * Calcula o ATR (Average True Range) dos últimos N candles
 */
export function calculateATR(candles: Kline[], period = 14): number {
  if (candles.length < 2) return 0;
  const ranges: number[] = [];
  const start = Math.max(1, candles.length - 100);
  
  for (let i = start; i < candles.length; i++) {
    const highLow = candles[i].high - candles[i].low;
    const highPrevClose = Math.abs(candles[i].high - candles[i - 1].close);
    const lowPrevClose = Math.abs(candles[i].low - candles[i - 1].close);
    ranges.push(Math.max(highLow, highPrevClose, lowPrevClose));
  }
  
  const recentRanges = ranges.slice(-period);
  return recentRanges.reduce((sum, r) => sum + r, 0) / Math.max(1, recentRanges.length);
}

/**
 * Calcula a razão de volume recente do último candle sobre a média de 20 candles
 */
export function calculateVolumeRatio(candles: Kline[]): number {
  if (candles.length < 21) return 1.0;
  const recent = candles.slice(-21, -1);
  const avg = recent.reduce((sum, c) => sum + c.volume, 0) / recent.length;
  return avg > 0 ? candles[candles.length - 1].volume / avg : 1.0;
}
