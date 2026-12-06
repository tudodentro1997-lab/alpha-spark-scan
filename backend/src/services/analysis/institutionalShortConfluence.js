/**
 * ═══════════════════════════════════════════════════════
 *   INSTITUTIONAL SHORT CONFLUENCE (Nexus)
 *   Detecta:
 *   - OI Expansion (pressão vendedora)
 *   - Long Squeeze
 *   - Volume Expansion
 *   - Breakdown (perda de suporte)
 *   - RSI Caindo (momentum bearish)
 *   - Volume Momentum proxy
 * ═══════════════════════════════════════════════════════
 */

export function institutionalShortConfluence({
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
  // 📉 2. OI EXPANSION (PRESSÃO VENDA)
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
  // 💣 3. LONG SQUEEZE (V5 UPGRADE + FUNDING DELTA)
  // ─────────────────────────────
  const priceChange = ((last.close - last.open) / last.open) * 100;

  // Se o funding rate está extremamente positivo, os longs estão pagando (combustível para queda)
  const heavyLonging = fundingRate > 0.0001;

  const longSqueeze =
    (priceChange < -1.2 && volumeExpanding && oiExpansion) ||
    (heavyLonging && priceChange < -0.5 && volumeExpanding);

  // ─────────────────────────────
  // 🔻 4. BREAKDOWN (SUPORTE)
  // ─────────────────────────────
  const lows = candles.slice(-21, -1).map(c => c.low);
  const support = Math.min(...lows);

  const body = Math.abs(last.close - last.open);
  const avgBody = average(
    candles.slice(-20).map(c => Math.abs(c.close - c.open))
  );

  const breakdown =
    last.close < support &&
    body > avgBody;

  // ─────────────────────────────
  // ⚡ 5. RSI CAINDO (MOMENTUM)
  // ─────────────────────────────
  let rsiFalling = false;

  if (rsiArray && rsiArray.length > 5) {
    const rsiNow  = rsiArray[rsiArray.length - 1];
    const rsiPrev = rsiArray[rsiArray.length - 3];

    if (rsiPrev - rsiNow > 5) {
      rsiFalling = true;
    }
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

  const volumeMomentumBearish = volumeMomentum < volumeMomentumPrev;

  // ─────────────────────────────
  // 🎯 SCORE FINAL
  // ─────────────────────────────
  let score = 0;

  if (oiExpansion) score += 2;
  if (longSqueeze) score += 2;
  if (volumeExpanding) score += 1.5;
  if (breakdown) score += 2;
  // AUDIT FIX: RSI NÃO soma mais no score (anti-colinearidade — já contado no reversalDetector)
  if (volumeMomentumBearish && (volumeExpanding || breakdown || oiExpansion)) score += 0.5;

  // ─────────────────────────────
  // 🚫 FILTRO SIMÉTRICO (alinhado com institutionalConfluence.js)
  // Rejeita APENAS se não tiver absolutamente nenhum indicador positivo
  // ─────────────────────────────
  if (!volumeExpanding && !breakdown && !oiExpansion && !longSqueeze) {
    return null; // Realmente sem nenhum fluxo institucional
  }

  // ─────────────────────────────
  // 🚀 RESULTADO FINAL
  // ─────────────────────────────
  const confluences = [];
  if (oiExpansion) confluences.push('OI crescente (observado, sem direcao propria)');
  if (longSqueeze) confluences.push("Long Squeeze");
  if (volumeExpanding) confluences.push("Expansão de Volume");
  if (breakdown) confluences.push("Perda de Suporte");
  if (rsiFalling) confluences.push('RSI decrescente (diagnostico; sem pontos neste bloco)');
  if (volumeMomentumBearish) confluences.push('Proxy OHLCV bearish; nao CVD institucional');

  const isStrongSignal = score >= 7;
  const isModerateSignal = score >= 4;

  return {
    signal: isStrongSignal ? 'STRONG_SHORT' : isModerateSignal ? 'MODERATE_SHORT' : 'WEAK_SHORT',
    score,
    cvdBearish: false,
    volumeMomentumBearish,
    volumeMomentum,
    longSqueeze,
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
