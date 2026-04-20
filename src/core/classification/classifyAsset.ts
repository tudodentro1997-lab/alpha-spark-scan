// ============================================================
// MÓDULO 7 — CLASSIFICAÇÃO
// src/core/classification/classifyAsset.ts
// ============================================================
// Converte os scores numéricos em label de ação e gera uma
// lista de razões legíveis para o alerta do Telegram.
// ============================================================

import { PrecursorScore, TriggerScore, RiskFlags, ScanResult, FuturesData } from "../../domain/Asset"
import { ExtractedFeatures } from "../features/extractFeatures"

export function classifyAsset(
  confluenceScore: number,
  precursor: PrecursorScore,
  trigger: TriggerScore,
  risk: RiskFlags
): { label: ScanResult["label"]; shouldSend: boolean } {

  // Bloqueio imediato: risco alto anula qualquer score
  if (risk.level === "HIGH") {
    return { label: "NEUTRO", shouldSend: false }
  }

  // ELITE: confluência alta, ambos sub-scores fortes, risco baixo
  if (
    confluenceScore >= 60 &&
    precursor.total >= 6 &&
    trigger.total >= 7 &&
    risk.level === "LOW"
  ) {
    return { label: "ELITE", shouldSend: true }
  }

  // PRE_MOVIMENTO: pressão acumulada + pelo menos 1 gatilho confirmado
  if (
    confluenceScore >= 40 &&
    precursor.total >= 5 &&
    trigger.total >= 5
  ) {
    return { label: "PRE_MOVIMENTO", shouldSend: true }
  }

  // WATCHING: tem precursores mas falta confirmação — monitorar
  if (precursor.total >= 6 && trigger.total < 5) {
    return { label: "WATCHING", shouldSend: false }
  }

  return { label: "NEUTRO", shouldSend: false }
}

// ---- Gerador de razões legíveis ----
// Produz a lista de bullets que vai para o alerta do Telegram

export function buildReasons(
  f: ExtractedFeatures,
  precursor: PrecursorScore,
  trigger: TriggerScore,
  risk: RiskFlags,
  futures: FuturesData | null
): string[] {
  const reasons: string[] = []

  // Precursores
  if (precursor.bbSqueeze)
    reasons.push("🔵 Bollinger Band squeeze — volatilidade comprimida")
  if (precursor.priceCoiling)
    reasons.push(`🔵 Price coiling — range comprimiu ${Math.round((1 - f.coiling.compressionRatio) * 100)}%`)
  if (precursor.volAccumulating)
    reasons.push(`🔵 Volume acumulando — ${f.volumeAccumulation.ratio.toFixed(1)}x acima da base`)
  if (precursor.oiRisingPriceFlat)
    reasons.push(`🔵 OI +${f.oiChangePct.toFixed(1)}% com preço flat — pressão silenciosa`)
  if (precursor.fundingNeutralOrNeg)
    reasons.push(`🔵 Funding ${(f.fundingRate * 100).toFixed(4)}% — mercado cético (combustível)`)

  // Gatilhos
  if (trigger.emaCrossConfirmed)
    reasons.push("🟢 EMA cross confirmado com volume 1.5x+")
  if (trigger.rsiExitOversold)
    reasons.push(`🟢 RSI ${f.rsi15m.toFixed(0)} saindo de oversold`)
  if (trigger.macdHistogramTurning)
    reasons.push("🟢 MACD histogram virou positivo — momentum mudando")
  if (trigger.obvDivergence)
    reasons.push("🟢 OBV divergência bullish — smart money acumulando")
  if (trigger.breakoutConfirmed)
    reasons.push(`🟢 Breakout de resistência $${f.resistance20.toFixed(4)} confirmado com volume`)

  // Multi-timeframe
  if (f.trendShort === "UP" && f.trendMedium === "UP")
    reasons.push("🟢 Tendência alinhada: 15m e 1h ambos bullish")

  // Riscos
  if (risk.inDowntrend)
    reasons.push("🟡 Atenção: tendência de 1h ainda bearish")
  if (risk.level === "MEDIUM")
    reasons.push("🟡 Risco médio — position size reduzido recomendado")

  return reasons
}
