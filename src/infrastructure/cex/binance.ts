// ============================================================
// MÓDULO 3 — INFRA BINANCE (Candles + Futures Data)
// src/infrastructure/cex/binance.ts
// ============================================================
// Busca candles históricos do spot e dados de futuros (OI,
// funding rate) necessários para a detecção de pressão acumulada.
// ============================================================

import axios from "axios"
import type { BinanceCandleRow, BinanceTickerPayload } from '../../lib/exchange-payload-types'
import { Candle, FuturesData } from "../../domain/Asset"

const SPOT_BASE = "https://api.binance.com"
const FUTURES_BASE = "https://fapi.binance.com"

// ---- Candles ----

export async function fetchCandles(
  symbol: string,
  interval: "15m" | "1h" | "4h",
  limit = 50
): Promise<Candle[]> {
  try {
    const res = await axios.get<BinanceCandleRow[]>(`${SPOT_BASE}/api/v3/klines`, {
      params: { symbol, interval, limit }
    })
    return res.data.map((k): Candle => ({
      openTime: k[0],
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
      volume: parseFloat(k[5]),
      closeTime: k[6]
    }))
  } catch {
    return []
  }
}

// ---- Top símbolos por volume (USDT) ----

export async function fetchTopSymbols(limit = 60): Promise<string[]> {
  const res = await axios.get<BinanceTickerPayload[]>(`${SPOT_BASE}/api/v3/ticker/24hr`)
  return res.data
    .filter((t) => t.symbol.endsWith("USDT") && parseFloat(t.quoteVolume) > 1_000_000)
    .sort((a, b) => parseFloat(b.quoteVolume) - parseFloat(a.quoteVolume))
    .slice(0, limit)
    .map((t) => t.symbol)
}

// ---- Open Interest ----

export async function fetchOpenInterest(symbol: string): Promise<{
  current: number
  prev4h: number
} | null> {
  try {
    // OI atual
    const currentRes = await axios.get(`${FUTURES_BASE}/fapi/v1/openInterest`, {
      params: { symbol }
    })

    // Histórico de OI (últimas 5 entradas de 1h para pegar ~4h atrás)
    const histRes = await axios.get(`${FUTURES_BASE}/futures/data/openInterestHist`, {
      params: { symbol, period: "1h", limit: 5 }
    })
    const prev4h = histRes.data.length >= 4
      ? parseFloat(histRes.data[0]?.sumOpenInterestValue ?? 0)
      : 0

    const currentUSD = parseFloat(currentRes.data.openInterestValue ?? 0) ||
      parseFloat(histRes.data[histRes.data.length - 1]?.sumOpenInterestValue ?? 0)

    return { current: currentUSD, prev4h }
  } catch {
    return null
  }
}

// ---- Funding Rate ----

export async function fetchFundingRate(symbol: string): Promise<number | null> {
  try {
    const res = await axios.get(`${FUTURES_BASE}/fapi/v1/premiumIndex`, {
      params: { symbol }
    })
    return parseFloat(res.data.lastFundingRate)
  } catch {
    return null
  }
}

// ---- Long/Short Ratio ----

export async function fetchLongShortRatio(symbol: string): Promise<number | null> {
  try {
    const res = await axios.get(`${FUTURES_BASE}/futures/data/globalLongShortAccountRatio`, {
      params: { symbol, period: "1h", limit: 1 }
    })
    return parseFloat(res.data[0]?.longShortRatio ?? 1)
  } catch {
    return null
  }
}

// ---- Agregador: busca todos os dados de futuros em paralelo ----

export async function fetchFuturesData(symbol: string): Promise<FuturesData | null> {
  const [oi, funding, lsRatio] = await Promise.all([
    fetchOpenInterest(symbol),
    fetchFundingRate(symbol),
    fetchLongShortRatio(symbol)
  ])

  if (!oi && funding === null) return null

  return {
    symbol,
    openInterest: oi?.current ?? 0,
    openInterestPrev4h: oi?.prev4h ?? 0,
    fundingRate: funding ?? 0,
    longShortRatio: lsRatio ?? 1
  }
}
