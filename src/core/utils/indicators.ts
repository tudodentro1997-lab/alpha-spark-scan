// ============================================================
// MÓDULO 2 — INDICADORES TÉCNICOS
// src/core/utils/indicators.ts
// ============================================================
// Todos os indicadores usados na detecção de início de movimento.
// Cada função recebe arrays de números e retorna valores puros.
// ============================================================

import { Candle } from "../../domain/Asset"

// ---- EMA ----

export function EMA(values: number[], period: number): number[] {
  if (values.length < period) return []
  const k = 2 / (period + 1)
  const result: number[] = []
  let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period
  result.push(ema)
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k)
    result.push(ema)
  }
  return result
}

export function latestEMA(values: number[], period: number): number {
  const arr = EMA(values, period)
  return arr[arr.length - 1] ?? 0
}

// ---- RSI ----

export function RSI(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50

  let gains = 0
  let losses = 0

  // Primeiro cálculo: Média simples (SMA) para os primeiros 'period' ganhos/perdas
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1]
    if (diff > 0) gains += diff
    else losses -= diff
  }

  let avgGain = gains / period
  let avgLoss = losses / period

  // Wilder's Smoothing (RMA) para o restante dos dados
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1]
    const gain = diff > 0 ? diff : 0
    const loss = diff < 0 ? -diff : 0
    
    avgGain = (avgGain * (period - 1) + gain) / period
    avgLoss = (avgLoss * (period - 1) + loss) / period
  }

  if (avgLoss === 0) return 100
  const rs = avgGain / avgLoss
  return 100 - 100 / (1 + rs)
}

// ---- MACD ----

export interface MACDResult {
  macd: number
  signal: number
  histogram: number
  histogramPrev: number  // candle anterior — para detectar virada
}

export function MACD(
  closes: number[],
  fastPeriod = 12,
  slowPeriod = 26,
  signalPeriod = 9
): MACDResult {
  const fast = EMA(closes, fastPeriod)
  const slow = EMA(closes, slowPeriod)
  if (fast.length === 0 || slow.length === 0) {
    return { macd: 0, signal: 0, histogram: 0, histogramPrev: 0 }
  }

  // Alinhamento temporal correto:
  // EMA fast começa no índice (fastPeriod-1), slow no índice (slowPeriod-1).
  // Precisamos subtrair o fast do slow correspondente ao MESMO candle.
  const fastOffset = fastPeriod - 1
  const slowOffset = slowPeriod - 1
  const diffOffset = slowOffset - fastOffset

  const macdLine: number[] = []
  for (let i = 0; i < slow.length; i++) {
    // fast[i + diffOffset] e slow[i] agora referem-se ao mesmo candle original
    macdLine.push(fast[i + diffOffset] - slow[i])
  }

  const signalLine = EMA(macdLine, signalPeriod)
  const macd = macdLine[macdLine.length - 1] ?? 0
  const signal = signalLine[signalLine.length - 1] ?? 0
  const histogram = macd - signal
  const histogramPrev = (macdLine[macdLine.length - 2] ?? 0) - (signalLine[signalLine.length - 2] ?? 0)

  return { macd, signal, histogram, histogramPrev }
}

// ---- Bollinger Bands ----

export interface BBResult {
  upper: number
  middle: number
  lower: number
  bandwidth: number       // (upper - lower) / middle — quanto menor, mais comprimido
  bandwidthAvg20: number  // média dos últimos 20 bandwidths
  isSqueeze: boolean      // bandwidth atual < 50% da média recente
}

export function BollingerBands(closes: number[], period = 20, stdDev = 2): BBResult {
  if (closes.length < period) {
    return { upper: 0, middle: 0, lower: 0, bandwidth: 0, bandwidthAvg20: 0, isSqueeze: false }
  }

  // calcular bandwidth histórico para comparação
  const bandwidths: number[] = []
  for (let i = period; i <= closes.length; i++) {
    const slice = closes.slice(i - period, i)
    const mean = slice.reduce((a, b) => a + b, 0) / period
    const variance = slice.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / period
    const std = Math.sqrt(variance)
    const bw = (mean + stdDev * std - (mean - stdDev * std)) / mean
    bandwidths.push(bw)
  }

  const last = closes.slice(-period)
  const middle = last.reduce((a, b) => a + b, 0) / period
  const variance = last.reduce((sum, v) => sum + Math.pow(v - middle, 2), 0) / period
  const std = Math.sqrt(variance)
  const upper = middle + stdDev * std
  const lower = middle - stdDev * std
  const bandwidth = (upper - lower) / middle

  // Correção de viés: a média dos bandwidths passados NÃO deve incluir o atual
  const lookback = bandwidths.slice(-21, -1) 
  const bandwidthAvg20 = lookback.length > 0 
    ? lookback.reduce((a, b) => a + b, 0) / lookback.length
    : bandwidth

  const isSqueeze = bandwidth < bandwidthAvg20 * 0.5

  return { upper, middle, lower, bandwidth, bandwidthAvg20, isSqueeze }
}

// ---- Price Coiling ----
// Detecta se o preço está em consolidação progressiva (range estreitando)

export interface CoilingResult {
  isCoiling: boolean
  rangeNow: number       // range das últimas 5 velas (high-low médio)
  rangePrev: number      // range das 5 velas anteriores
  compressionRatio: number // rangeNow / rangePrev — < 0.7 indica coiling forte
}

export function detectCoiling(candles: Candle[], lookback = 5): CoilingResult {
  if (candles.length < lookback * 2) {
    return { isCoiling: false, rangeNow: 0, rangePrev: 0, compressionRatio: 1 }
  }

  const recentCandles = candles.slice(-lookback)
  const prevCandles = candles.slice(-(lookback * 2), -lookback)

  const avgRange = (cs: Candle[]) =>
    cs.reduce((sum, c) => sum + (c.high - c.low), 0) / cs.length

  const rangeNow = avgRange(recentCandles)
  const rangePrev = avgRange(prevCandles)

  const compressionRatio = rangePrev > 0 ? rangeNow / rangePrev : 1
  const isCoiling = compressionRatio < 0.7 && rangeNow > 0

  return { isCoiling, rangeNow, rangePrev, compressionRatio }
}

// ---- OBV (On Balance Volume) ----
// Detecta divergência: preço flat/caindo mas OBV subindo = smart money acumulando

export interface OBVResult {
  obv: number
  obvTrend: "UP" | "DOWN" | "FLAT"
  priceTrend: "UP" | "DOWN" | "FLAT"
  divergence: boolean  // OBV subindo enquanto preço está flat/baixando
}

export function OBV(candles: Candle[], lookback = 10): OBVResult {
  if (candles.length < lookback + 1) {
    return { obv: 0, obvTrend: "FLAT", priceTrend: "FLAT", divergence: false }
  }

  let obvValue = 0
  const obvHistory: number[] = [0]

  for (let i = 1; i < candles.length; i++) {
    if (candles[i].close > candles[i - 1].close) obvValue += candles[i].volume
    else if (candles[i].close < candles[i - 1].close) obvValue -= candles[i].volume
    obvHistory.push(obvValue)
  }

  const recent = obvHistory.slice(-lookback)
  const older = obvHistory.slice(-(lookback * 2), -lookback)

  const obvAvgRecent = recent.reduce((a, b) => a + b, 0) / recent.length
  const obvAvgOlder = older.reduce((a, b) => a + b, 0) / older.length

  const priceRecent = candles.slice(-lookback).reduce((sum, c) => sum + c.close, 0) / lookback
  const priceOlder = candles.slice(-(lookback * 2), -lookback).reduce((sum, c) => sum + c.close, 0) / lookback

  const obvChange = (obvAvgRecent - obvAvgOlder) / Math.abs(obvAvgOlder || 1)
  const priceChange = (priceRecent - priceOlder) / Math.abs(priceOlder || 1)

  const obvTrend = obvChange > 0.02 ? "UP" : obvChange < -0.02 ? "DOWN" : "FLAT"
  const priceTrend = priceChange > 0.005 ? "UP" : priceChange < -0.005 ? "DOWN" : "FLAT"

  // Divergência bullish: OBV subindo enquanto preço flat ou caindo
  const divergence = obvTrend === "UP" && (priceTrend === "FLAT" || priceTrend === "DOWN")

  return { obv: obvValue, obvTrend, priceTrend, divergence }
}

// ---- Volume Accumulation ----
// Detecta crescimento gradual de volume (diferente de spike isolado)

export interface VolumeAccResult {
  isAccumulating: boolean
  avgVolRecent: number    // média das últimas 6 velas
  avgVolBase: number      // média das 20 velas anteriores
  ratio: number           // avgVolRecent / avgVolBase
  isSpikeIsolated: boolean // spike isolado sem acumulação = armadilha
}

export function detectVolumeAccumulation(candles: Candle[]): VolumeAccResult {
  if (candles.length < 26) {
    return { isAccumulating: false, avgVolRecent: 0, avgVolBase: 0, ratio: 1, isSpikeIsolated: false }
  }

  const recent = candles.slice(-6)
  const base = candles.slice(-26, -6)

  const avg = (cs: Candle[]) => cs.reduce((sum, c) => sum + c.volume, 0) / cs.length

  const avgVolRecent = avg(recent)
  const avgVolBase = avg(base)
  const ratio = avgVolBase > 0 ? avgVolRecent / avgVolBase : 1

  // Spike isolado: último candle tem volume >> média dos últimos 6
  const lastVol = candles[candles.length - 1].volume
  const avgLast6 = avg(recent)
  const isSpikeIsolated = lastVol > avgLast6 * 3 && ratio < 1.3

  // Acumulação gradual: ratio entre 1.3 e 3.0 sem spike isolado
  const isAccumulating = ratio >= 1.3 && ratio <= 3.0 && !isSpikeIsolated

  return { isAccumulating, avgVolRecent, avgVolBase, ratio, isSpikeIsolated }
}

// ---- Trend Direction (EMA stack) ----
// Determina se o ativo está em uptrend, downtrend ou sideways

export function trendDirection(
  closes: number[],
  fastPeriod = 21,
  slowPeriod = 55
): "UP" | "DOWN" | "SIDEWAYS" {
  if (closes.length < slowPeriod) return "SIDEWAYS"
  const fast = latestEMA(closes, fastPeriod)
  const slow = latestEMA(closes, slowPeriod)
  const price = closes[closes.length - 1]
  if (fast > slow && price > fast) return "UP"
  if (fast < slow && price < fast) return "DOWN"
  return "SIDEWAYS"
}

// ---- Nível de resistência recente ----
// Pega o high mais alto das últimas N velas para detectar breakout

export function recentResistance(candles: Candle[], lookback = 20): number {
  return Math.max(...candles.slice(-lookback).map(c => c.high))
}
