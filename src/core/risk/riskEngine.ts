// ============================================================
// MÓDULO 6 — RISK ENGINE
// src/core/risk/riskEngine.ts
// ============================================================
// Filtra os falsos positivos mais comuns antes de emitir alerta.
// Um sinal com risk HIGH nunca é enviado, independente do score.
// ============================================================

import { ExtractedFeatures } from "../features/extractFeatures"
import { AssetWithCandles, RiskFlags } from "../../domain/Asset"

export function riskEngine(
  f: ExtractedFeatures,
  asset: AssetWithCandles
): RiskFlags {
  let riskScore = 0

  // ---- 1. Liquidez insuficiente ----
  // Pares com < $100k de liquidez são facilmente manipulados
  const lowLiquidity = asset.liquidity < 100_000
  if (lowLiquidity) riskScore += 3

  // ---- 2. Spike de volume isolado sem acumulação prévia ----
  // Volume explodindo do nada sem build-up = muito provavelmente manipulação
  const isolatedVolumeSpike = f.volumeAccumulation.isSpikeIsolated
  if (isolatedVolumeSpike) riskScore += 3

  // ---- 3. Tendência de 1h ainda bearish ----
  // Entrar contra a tendência do timeframe maior é de alto risco
  const inDowntrend = f.trendMedium === "DOWN"
  if (inDowntrend) riskScore += 2

  // ---- 4. RSI sobrecomprado ----
  // RSI acima de 75 no 15m = entrar tarde demais no move
  const rsiOverbought = f.rsi15m > 75
  if (rsiOverbought) riskScore += 2

  // ---- 5. Preço subiu > 8% na última hora sem pausa ----
  // Move rápido demais sem correção = alta chance de venda na notícia
  const priceExtended = f.priceChange1h > 8
  if (priceExtended) riskScore += 2

  // ---- 6. Funding muito alto ----
  // Funding > 0.1% significa euforia — shorts sendo espremidos ativamente
  // Pode continuar subindo, mas risco/retorno já é desfavorável
  const fundingHigh = f.fundingRate > 0.001
  if (fundingHigh) riskScore += 1

  const level: RiskFlags["level"] =
    riskScore >= 4 ? "HIGH" :
    riskScore >= 2 ? "MEDIUM" : "LOW"

  return {
    lowLiquidity,
    isolatedVolumeSpike,
    inDowntrend,
    level,
    score: riskScore
  }
}
