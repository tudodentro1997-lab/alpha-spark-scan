/**
 * Momentum Loss & Exhaustion Detector
 * Retorna níveis de exaustão e absorção para contextualizar o Smart Money Engine.
 * Não define direção nem aprova trades.
 */

export function detectReversal(candles5m, candles15m, candles1h, candles4h, indicators) {
  // Verificação de dados mínimos
  if (!candles1h || candles1h.length < 20 || !indicators) {
    return { exhaustionLevel: 0, absorptionLevel: 0, isWeakening: false, signals: {} };
  }

  const signals = {
    exhaustion: {},
    absorption: {}
  };

  const closes = candles1h.map(c => c.close);
  const lastIdx = closes.length - 1;
  const lastCandle = candles1h[lastIdx];
  const candleRange = lastCandle.high - lastCandle.low || 0.0001;

  // ── EXAUSTÃO ──────────────────────────────────────────

  // 1. RSI Divergence (Divergência Real)
  const rsi = indicators.rsi;
  if (Array.isArray(rsi) && rsi.length > 10) {
    const prevLow = Math.min(...closes.slice(-10, -3));
    const currLow = closes[lastIdx];
    const rsiPrevLow = Math.min(...rsi.slice(-10, -3).filter(v => v !== null));
    const rsiCurrLow = rsi[lastIdx];

    const prevHigh = Math.max(...closes.slice(-10, -3));
    const currHigh = closes[lastIdx];
    const rsiPrevHigh = Math.max(...rsi.slice(-10, -3).filter(v => v !== null));
    const rsiCurrHigh = rsi[lastIdx];

    signals.exhaustion.rsiDivergence =
      (currLow < prevLow && rsiCurrLow > rsiPrevLow) ? 100 // Bullish div
      : (currHigh > prevHigh && rsiCurrHigh < rsiPrevHigh) ? 100 // Bearish div
      : 0;
  }

  // 2. Volume Climax (Esforço vs Resultado)
  const recentVols = candles1h.slice(-20).map(c => c.volume);
  const avgVol = recentVols.reduce((a, b) => a + b, 0) / recentVols.length;
  const volSpike = lastCandle.volume > avgVol * 2.5;
  const candleBody = Math.abs(lastCandle.close - lastCandle.open);
  const smallBody = candleBody < candleRange * 0.35;

  signals.exhaustion.volumeClimax = (volSpike && smallBody) ? 90 : 0;

  // 3. ATR Compression (Compressão preparatória)
  const atr = indicators.atr;
  if (Array.isArray(atr) && atr.length >= 20) {
    const atrs = atr.slice(-20).filter(v => v !== null);
    if (atrs.length > 0) {
      const avgAtr = atrs.reduce((a, b) => a + b, 0) / atrs.length;
      const currAtr = atr[atr.length - 1];
      signals.exhaustion.atrCompression = currAtr < avgAtr * 0.6 ? 75 : 0;
    }
  }

  // ── ABSORÇÃO ──────────────────────────────────────────

  // 4. Wicks de Absorção (Microestrutura)
  const wick =
    lastCandle.close > lastCandle.open
      ? lastCandle.high - lastCandle.close // Rejeição de alta
      : lastCandle.close - lastCandle.low;  // Rejeição de baixa

  signals.absorption.rejectionWick =
    wick >= candleRange * 0.6 ? 85 : wick >= candleRange * 0.45 ? 50 : 0;


  // ── RESULTADOS (Sem Score Decisivo) ───────────────────
  const exhaustionValues = Object.values(signals.exhaustion).filter(v => v > 0);
  const absorptionValues = Object.values(signals.absorption).filter(v => v > 0);

  const exhaustionLevel = exhaustionValues.length > 0
    ? exhaustionValues.reduce((a, b) => a + b, 0) / exhaustionValues.length
    : 0;

  const absorptionLevel = absorptionValues.length > 0
    ? absorptionValues.reduce((a, b) => a + b, 0) / absorptionValues.length
    : 0;

  // Extrair o divergenceType real para o motor de score
  let divergenceType = 'none';
  if (signals.exhaustion.rsiDivergence === 100) {
    // Bullish divergence occurs at lows, Bearish at highs.
    // O código anterior colocou 100 para ambos, vamos checar a estrutura
    const prevLow = Math.min(...closes.slice(-10, -3));
    const currLow = closes[lastIdx];
    if (currLow < prevLow) {
      divergenceType = 'bullish';
    } else {
      divergenceType = 'bearish';
    }
  }

  // ExhaustionScore normalizado (0 a 1) para o motor SMC
  const exhaustionScore = Math.min(1, Math.max(0, exhaustionLevel / 100));

  return {
    exhaustionLevel: Math.round(exhaustionLevel),
    absorptionLevel: Math.round(absorptionLevel),
    signals,
    isWeakening: exhaustionLevel > 60 || absorptionLevel > 60,
    divergenceType,
    exhaustionScore
  };
}
