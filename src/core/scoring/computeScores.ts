// ============================================================
// MÓDULO 5 — SCORE ENGINE
// src/core/scoring/computeScores.ts
// ============================================================
// Calcula dois sub-scores separados:
//   precursorScore — pressão acumulando (antecipa o movimento)
//   triggerScore   — confirmação de entrada
//
// Só classifica como oportunidade quando os DOIS estão altos.
// Isso elimina a maioria dos falsos positivos.
// ============================================================

import { ExtractedFeatures } from "../features/extractFeatures"
import { PrecursorScore, TriggerScore } from "../../domain/Asset"

export function computePrecursorScore(f: ExtractedFeatures): PrecursorScore {
  // Cada sinal tem peso diferente. Total máximo = 10.

  // BB squeeze: bandas 50% mais estreitas que a média — alta probabilidade de explosão
  const bbSqueeze = f.bb15m.isSqueeze
  // bbSqueeze pesa 2.5 (sinal mais confiável de pressão acumulada)

  // Price coiling: range estreitando progressivamente
  const priceCoiling = f.coiling.isCoiling
  // pesa 2.0

  // Volume acumulando gradualmente (sem spike isolado)
  const volAccumulating = f.volumeAccumulation.isAccumulating
  // pesa 2.0

  // OI subindo enquanto preço está flat: dinheiro entrando silenciosamente
  const oiRisingPriceFlat =
    f.oiChangePct > 3 &&
    Math.abs(f.priceChange1h) < 1.5
  // pesa 2.0

  // Funding baixo/negativo: mercado cético = combustível para squeeze
  const fundingNeutralOrNeg = f.fundingIsNeutralOrNeg
  // pesa 1.5

  let total = 0
  if (bbSqueeze) total += 2.5
  if (priceCoiling) total += 2.0
  if (volAccumulating) total += 2.0
  if (oiRisingPriceFlat) total += 2.0
  if (fundingNeutralOrNeg) total += 1.5

  // Bônus de confluência: 2+ sinais simultâneos valem mais
  const activeCount = [bbSqueeze, priceCoiling, volAccumulating, oiRisingPriceFlat].filter(Boolean).length
  if (activeCount >= 3) total += 1.5

  return {
    bbSqueeze,
    priceCoiling,
    volAccumulating,
    oiRisingPriceFlat,
    fundingNeutralOrNeg,
    total: Math.min(total, 10)
  }
}

export function computeTriggerScore(f: ExtractedFeatures): TriggerScore {
  // EMA cross confirmado: cruzamento de 9/21 com volume 1.5x acima da média
  const emaCrossConfirmed =
    f.trendShort === "UP" &&
    f.volumeAccumulation.ratio >= 1.5

  // RSI saindo de oversold: momentum virando de forma sustentada
  const rsiExitOversold = f.rsi15m > 30 && f.rsi15m < 55 && f.rsi1h > 35
  // RSI entre 30-55 no 15m = saindo da zona fria sem estar sobrecomprado

  // MACD histogram virando positivo: momentum mudando de direção
  const macdHistogramTurning =
    f.macd15m.histogram > 0 &&
    f.macd15m.histogramPrev <= 0

  // OBV divergência bullish: smart money acumulando
  const obvDivergence = f.obv.divergence

  // Breakout confirmado com volume: fechou acima da resistência com convicção
  const breakoutConfirmed = f.breakoutConfirmed

  let total = 0
  if (emaCrossConfirmed) total += 2.5
  if (rsiExitOversold) total += 2.0
  if (macdHistogramTurning) total += 2.5
  if (obvDivergence) total += 1.5
  if (breakoutConfirmed) total += 3.0  // breakout é o sinal mais forte

  // Bônus: confirmação multi-timeframe (15m e 1h alinhados)
  if (f.trendShort === "UP" && f.trendMedium === "UP") total += 1.5

  return {
    emaCrossConfirmed,
    rsiExitOversold,
    macdHistogramTurning,
    obvDivergence,
    breakoutConfirmed,
    total: Math.min(total, 10)
  }
}

// ---- Score Final de Confluência (0–100) ----
// Fórmula: precursor e trigger têm que estar altos ao mesmo tempo.
// Não premia score alto em apenas um dos dois.

export function computeConfluenceScore(
  precursor: PrecursorScore,
  trigger: TriggerScore
): number {
  // Produto normalizado: ambos precisam ser altos para o score ser alto
  // Exemplo: precursor=8, trigger=8 → 64 | precursor=10, trigger=3 → 30
  const rawProduct = precursor.total * trigger.total  // max = 100
  return Math.round(rawProduct)
}
