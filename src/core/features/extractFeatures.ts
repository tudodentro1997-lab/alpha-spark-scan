// ============================================================
// MÓDULO 4 — EXTRACT FEATURES
// src/core/features/extractFeatures.ts
// ============================================================
// Processa os candles e dados de futuros para extrair todas
// as features usadas no scoring. É aqui que a "memória
// temporal" acontece — cada feature olha para o histórico.
// ============================================================

import { AssetWithCandles, FuturesData } from "../../domain/Asset"
import {
  RSI,
  MACD,
  BollingerBands,
  detectCoiling,
  OBV,
  detectVolumeAccumulation,
  trendDirection,
  recentResistance
} from "../utils/indicators"

export interface ExtractedFeatures {
  // ---- Preço ----
  price: number
  priceChange1h: number         // % mudança nas últimas 4 velas de 15m
  trendShort: "UP" | "DOWN" | "SIDEWAYS"  // baseado em EMA 15m
  trendMedium: "UP" | "DOWN" | "SIDEWAYS" // baseado em EMA 1h

  // ---- Volume ----
  volume24h: number
  volumeAccumulation: ReturnType<typeof detectVolumeAccumulation>

  // ---- Indicadores ----
  rsi15m: number
  rsi1h: number
  macd15m: ReturnType<typeof MACD>
  bb15m: ReturnType<typeof BollingerBands>
  coiling: ReturnType<typeof detectCoiling>
  obv: ReturnType<typeof OBV>

  // ---- Futuros ----
  oiChangePct: number           // % mudança no OI nas últimas 4h
  fundingRate: number
  fundingIsNeutralOrNeg: boolean
  longShortRatio: number

  // ---- Resistência ----
  resistance20: number          // high mais alto das últimas 20 velas
  isNearBreakout: boolean       // preço a < 1% da resistência
  breakoutConfirmed: boolean    // fechou acima da resistência com volume
}

export function extractFeatures(
  asset: AssetWithCandles,
  futures: FuturesData | null
): ExtractedFeatures {
  // IMPORTANTE: Para evitar repainting e lookahead bias, 
  // usamos apenas candles FECHADOS (ignorando o último em formação).
  const c15 = asset.candles15m.slice(0, -1)
  const c1h = asset.candles1h.slice(0, -1)

  const closes15 = c15.map(c => c.close)
  const closes1h = c1h.map(c => c.close)

  // ---- Preço ----
  const price = c15[c15.length - 1]?.close ?? asset.price
  const priceChange1h = closes15.length >= 4
    ? ((closes15[closes15.length - 1] - closes15[closes15.length - 4]) / closes15[closes15.length - 4]) * 100
    : 0

  const trendShort = trendDirection(closes15, 9, 21)
  const trendMedium = trendDirection(closes1h, 9, 21)

  // ---- Volume ----
  const volumeAccumulation = detectVolumeAccumulation(c15)

  // ---- Indicadores ----
  const rsi15m = RSI(closes15, 14)
  const rsi1h = RSI(closes1h, 14)
  const macd15m = MACD(closes15)
  const bb15m = BollingerBands(closes15, 20, 2)
  const coiling = detectCoiling(c15, 5)
  const obv = OBV(c15, 10)

  // ---- Futuros ----
  let oiChangePct = 0
  let fundingRate = 0
  let fundingIsNeutralOrNeg = true
  let longShortRatio = 1

  if (futures) {
    const { openInterest, openInterestPrev4h } = futures
    oiChangePct = openInterestPrev4h > 0
      ? ((openInterest - openInterestPrev4h) / openInterestPrev4h) * 100
      : 0
    fundingRate = futures.fundingRate
    // funding neutro: entre -0.01% e +0.03% — mercado não está eufórico
    fundingIsNeutralOrNeg = fundingRate <= 0.0003
    longShortRatio = futures.longShortRatio
  }

  // ---- Breakout ----
  // ignora o candle atual na resistência para não pegar ela como o próprio candle
  const resistanceWithout = recentResistance(c15.slice(0, -1), 20)
  const isNearBreakout = resistanceWithout > 0 && price >= resistanceWithout * 0.99
  const lastCandle = c15[c15.length - 1]
  const breakoutConfirmed =
    lastCandle?.close > resistanceWithout &&
    lastCandle?.volume > volumeAccumulation.avgVolBase * 1.5

  return {
    price,
    priceChange1h,
    trendShort,
    trendMedium,
    volume24h: asset.volume24h,
    volumeAccumulation,
    rsi15m,
    rsi1h,
    macd15m,
    bb15m,
    coiling,
    obv,
    oiChangePct,
    fundingRate,
    fundingIsNeutralOrNeg,
    longShortRatio,
    resistance20: resistanceWithout,
    isNearBreakout,
    breakoutConfirmed
  }
}
