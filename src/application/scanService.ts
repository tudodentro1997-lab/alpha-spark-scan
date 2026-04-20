// ============================================================
// MÓDULO 8 — SCAN SERVICE (Pipeline)
// src/application/scanService.ts
// ============================================================
// Orquestra todo o pipeline para cada ativo:
// candles → features → precursor → trigger → risco → classificação
//
// Processa em batches para não sobrecarregar a API da Binance.
// ============================================================

import { fetchTopSymbols, fetchCandles, fetchFuturesData } from "../infrastructure/cex/binance"
import { extractFeatures } from "../core/features/extractFeatures"
import { computePrecursorScore, computeTriggerScore, computeConfluenceScore } from "../core/scoring/computeScores"
import { riskEngine } from "../core/risk/riskEngine"
import { classifyAsset, buildReasons } from "../core/classification/classifyAsset"
import { AssetWithCandles, ScanResult } from "../domain/Asset"

// ---- Configurações ----
const BATCH_SIZE = 5         // quantos símbolos processar em paralelo
const BATCH_DELAY_MS = 300   // pausa entre batches (respeitar rate limits)
const MIN_VOLUME_24H = 2_000_000  // filtro inicial: só pares com volume decente

async function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms))
}

// ---- Processa um único símbolo ----

async function processSymbol(symbol: string): Promise<ScanResult | null> {
  try {
    // Busca candles e dados de futuros em paralelo
    const [candles15m, candles1h, futures] = await Promise.all([
      fetchCandles(symbol, "15m", 50),
      fetchCandles(symbol, "1h", 50),
      fetchFuturesData(symbol).catch(() => null)
    ])

    // Valida que temos dados suficientes
    if (candles15m.length < 26 || candles1h.length < 26) return null

    const lastCandle = candles15m[candles15m.length - 1]
    const volume24h = candles15m.slice(-96).reduce((sum, c) => sum + c.volume * c.close, 0)

    if (volume24h < MIN_VOLUME_24H) return null

    const asset: AssetWithCandles = {
      symbol,
      price: lastCandle.close,
      volume24h,
      liquidity: volume24h * 0.1,  // aproximação: usar DEX data se disponível
      fdv: 0,
      chain: "binance",
      pairAddress: symbol,
      candles15m,
      candles1h
    }

    // Pipeline de scoring
    const features = extractFeatures(asset, futures)
    const precursor = computePrecursorScore(features)
    const trigger = computeTriggerScore(features)
    const risk = riskEngine(features, asset)
    const confluenceScore = computeConfluenceScore(precursor, trigger)
    const { label, shouldSend } = classifyAsset(confluenceScore, precursor, trigger, risk)
    const reasons = buildReasons(features, precursor, trigger, risk, futures)

    return {
      asset,
      futures: futures ?? undefined,
      precursor,
      trigger,
      risk,
      confluenceScore,
      label,
      shouldSend,
      reasons,
      timestamp: Date.now()
    }
  } catch (err) {
    console.error(`[scan] Erro em ${symbol}:`, err)
    return null
  }
}

// ---- Scan completo em batches ----

export async function runScan(): Promise<ScanResult[]> {
  console.log("[scan] Iniciando scan...")

  const symbols = await fetchTopSymbols(80)
  const results: ScanResult[] = []

  for (let i = 0; i < symbols.length; i += BATCH_SIZE) {
    const batch = symbols.slice(i, i + BATCH_SIZE)
    const batchResults = await Promise.all(batch.map(processSymbol))

    for (const result of batchResults) {
      if (result) results.push(result)
    }

    if (i + BATCH_SIZE < symbols.length) {
      await sleep(BATCH_DELAY_MS)
    }
  }

  // Ordena por confluence score decrescente
  const sorted = results
    .filter(r => r.shouldSend)
    .sort((a, b) => b.confluenceScore - a.confluenceScore)

  console.log(`[scan] Concluído. ${results.length} ativos processados, ${sorted.length} alertas.`)
  return sorted
}
