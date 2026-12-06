/**
 * ═══════════════════════════════════════════════════════
 *   INSTITUTIONAL CONFLUENCE MODULE (Nexus)
 *   Detecta:
 *   - OI Expansion
 *   - Short Squeeze
 *   - Volume Expansion
 *   - Breakout (Neckline)
 *   - RSI Expansion
 *   - Volume Momentum proxy
 * ═══════════════════════════════════════════════════════
 */

export function institutionalConfluence({
  candles,
  oiData,
  rsiArray,
  volumeArray,
  fundingRate = 0
}) {
  if (!candles || candles.length < 50) return null;

  const last = candles[candles.length - 1];

  // ─────────────────────────────
  // 📊 1. VOLUME EXPANSION
  // ─────────────────────────────
  const avgVolume = average(volumeArray.slice(-20));
  const volumeExpanding = last.volume > avgVolume * 1.3;
  const volumeSpike     = last.volume > avgVolume * 2;

  // ─────────────────────────────
  // 📈 2. OI EXPANSION
  // ─────────────────────────────
  let oiExpansion = false;
  let oiDelta = 0;

  if (oiData && oiData.length > 5) {
    const currentOI = oiData[oiData.length - 1];
    const prevOI    = oiData[oiData.length - 5];
    oiDelta = currentOI - prevOI;

    if (oiDelta > 0) oiExpansion = true;
  }

  // ─────────────────────────────
  // 💥 3. SHORT SQUEEZE DETECTION (V5 UPGRADE + FUNDING DELTA)
  // ─────────────────────────────
  const priceChange = ((last.close - last.open) / last.open) * 100;
  
  // Se o funding rate está extremamente negativo, os shorts estão pagando os longs (combustível)
  const heavyShorting = fundingRate < -0.0001; 

  const shortSqueeze =
    (priceChange > 1.2 && volumeExpanding && oiExpansion) ||
    (heavyShorting && priceChange > 0.5 && volumeExpanding);

  // ─────────────────────────────
  // 🔓 4. BREAKOUT (NECKLINE)
  // ─────────────────────────────
  const highs = candles.slice(-21, -1).map(c => c.high);
  const resistance = Math.max(...highs);

  const body = Math.abs(last.close - last.open);
  const avgBody = average(
    candles.slice(-20).map(c => Math.abs(c.close - c.open))
  );

  const breakout =
    last.close > resistance &&
    body > avgBody;

  // AUDIT FIX: RSI expansion removido do score para eliminar colinearidade.
  // RSI divergência já é contada no reversalDetector → decisionEngine momentum family.
  // Manter apenas como informação diagnóstica, sem impacto no score.
  let rsiExpanding = false;
  if (rsiArray && rsiArray.length > 5) {
    const rsiNow  = rsiArray[rsiArray.length - 1];
    const rsiPrev = rsiArray[rsiArray.length - 3];
    if (rsiNow - rsiPrev > 5) rsiExpanding = true;
  }

  // ─────────────────────────────
  // 6. Volume Momentum proxy
  // ─────────────────────────────
  let volumeMomentum = 0;
  let volumeMomentumPrev = 0;

  for (let i = candles.length - 20; i < candles.length; i++) {
    if (i < 0) continue;
    const c = candles[i];
    const delta = c.close > c.open ? c.volume : -c.volume;

    if (i === candles.length - 2) volumeMomentumPrev = volumeMomentum;
    volumeMomentum += delta;
  }

  const volumeMomentumBullish = volumeMomentum > volumeMomentumPrev;

  let score = 0;
  if (oiExpansion) score += 2;
  if (shortSqueeze) score += 2;
  if (volumeExpanding) score += 1.5;
  if (breakout) score += 2;
  // RSI NÃO soma mais no score (anti-colinearidade)
  if (volumeMomentumBullish && (volumeExpanding || breakout || oiExpansion)) score += 0.5;

  // ✅ FIX: Remover filtros anti-fake excessivos que descartavam sinais válidos
  // Em vez de retornar null, classifica pela força do sinal
  const isStrongSignal = score >= 7;
  const isModerateSignal = score >= 4;

  // Apenas descartar se não tiver absolutamente nenhum indicador positivo
  if (!volumeExpanding && !breakout && !oiExpansion && !shortSqueeze) {
    return null; // Realmente sem nenhum fluxo institucional
  }

  // ─────────────────────────────
  // 🚀 RESULTADO FINAL
  // ─────────────────────────────
  const confluences = [];
  if (oiExpansion) confluences.push('OI crescente (observado, sem direcao propria)');
  if (shortSqueeze) confluences.push("Short Squeeze");
  if (volumeExpanding) confluences.push("Expansão de Volume");
  if (breakout) confluences.push("Rompimento Chave");
  if (rsiExpanding) confluences.push('RSI crescente (diagnostico; sem pontos neste bloco)');
  if (volumeMomentumBullish) confluences.push('Proxy OHLCV bullish; nao CVD institucional');

  return {
    signal: isStrongSignal ? 'STRONG_LONG' : isModerateSignal ? 'MODERATE_LONG' : 'WEAK_LONG',
    score,
    cvdBullish: false,
    volumeMomentumBullish,
    volumeMomentum,
    shortSqueeze,
    absorptionBullish: volumeSpike && volumeMomentumBullish,
    confluences,
    debug: {
      oiDelta,
      priceChange,
      volume: last.volume
    }
  };
}

// ─────────────────────────────
// 🧩 HELPERS
// ─────────────────────────────
function average(arr) {
  if (!arr || arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}
