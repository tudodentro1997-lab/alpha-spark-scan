/**
 * Momentum Loss & Exhaustion Detector
 * Retorna níveis de exaustão e absorção para contextualizar o Smart Money Engine.
 * Não define direção nem aprova trades.
 */
import { findSwings } from './smartMoney.js';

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

  // 1. RSI Divergence (Divergência Geométrica baseada em Pivôs Reais)
  // P0 FIX: Score GRADUAL baseado na amplitude da divergência (delta RSI + separação de pivôs)
  const rsi = indicators.rsi;
  let divergenceType = 'none';
  let divergenceStrength = 0; // 0-1.0 gradual
  if (Array.isArray(rsi) && rsi.length > 10) {
    const swings = findSwings(candles1h, 5);

    const calcDivergenceScore = (rsiDelta, pivotSeparation) => {
      // rsiDelta: diferença absoluta de RSI entre pivôs (quanto maior, mais forte)
      // pivotSeparation: candles entre os pivôs (muito perto = ruído, muito longe = stale)
      const amplitudeScore = Math.min(60, rsiDelta * 3); // 5pts RSI = 15, 20pts = 60
      const separationBonus = pivotSeparation >= 5 && pivotSeparation <= 40 ? 20 : pivotSeparation >= 3 ? 10 : 0;
      const minThreshold = rsiDelta >= 3 ? 20 : 0; // Floor de 20 se delta >= 3 pontos RSI
      return Math.min(1.0, Math.max(minThreshold, amplitudeScore + separationBonus) / 100);
    };
    
    // Divergência Bullish nos fundos reais
    if (swings.lows.length >= 2) {
      const lastLow = swings.lows[swings.lows.length - 1];
      const prevLow = swings.lows[swings.lows.length - 2];
      const rsiLastLow = rsi[lastLow.index];
      const rsiPrevLow = rsi[prevLow.index];
      
      if (lastLow.price < prevLow.price && rsiLastLow > rsiPrevLow && rsiLastLow !== null) {
        const rsiDelta = Math.abs(rsiLastLow - rsiPrevLow);
        const pivotSeparation = Math.abs(lastLow.index - prevLow.index);
        const score = calcDivergenceScore(rsiDelta, pivotSeparation);
        if (score > divergenceStrength) {
          divergenceStrength = score;
          divergenceType = 'bullish';
        }
      }
      
      const currLow = lastCandle.low;
      const rsiCurr = rsi[lastIdx];
      if (currLow < lastLow.price && rsiCurr > rsiLastLow && rsiCurr !== null) {
        const rsiDelta = Math.abs(rsiCurr - rsiLastLow);
        const pivotSeparation = Math.abs(lastIdx - lastLow.index);
        const score = calcDivergenceScore(rsiDelta, pivotSeparation);
        if (score > divergenceStrength) {
          divergenceStrength = score;
          divergenceType = 'bullish';
        }
      }
    }

    // Divergência Bearish nos topos reais
    if (swings.highs.length >= 2) {
      const lastHigh = swings.highs[swings.highs.length - 1];
      const prevHigh = swings.highs[swings.highs.length - 2];
      const rsiLastHigh = rsi[lastHigh.index];
      const rsiPrevHigh = rsi[prevHigh.index];
      
      if (lastHigh.price > prevHigh.price && rsiLastHigh < rsiPrevHigh && rsiLastHigh !== null) {
        const rsiDelta = Math.abs(rsiPrevHigh - rsiLastHigh);
        const pivotSeparation = Math.abs(lastHigh.index - prevHigh.index);
        const score = calcDivergenceScore(rsiDelta, pivotSeparation);
        if (score > divergenceStrength) {
          divergenceStrength = score;
          divergenceType = 'bearish';
        }
      }
      
      const currHigh = lastCandle.high;
      const rsiCurr = rsi[lastIdx];
      if (currHigh > lastHigh.price && rsiCurr < rsiLastHigh && rsiCurr !== null) {
        const rsiDelta = Math.abs(rsiLastHigh - rsiCurr);
        const pivotSeparation = Math.abs(lastIdx - lastHigh.index);
        const score = calcDivergenceScore(rsiDelta, pivotSeparation);
        if (score > divergenceStrength) {
          divergenceStrength = score;
          divergenceType = 'bearish';
        }
      }
    }
  }

  signals.exhaustion.rsiDivergence = divergenceStrength;

  // 2. Volume Climax (Esforço vs Resultado)
  const recentVols = candles1h.slice(-20).map(c => c.volume);
  const avgVol = recentVols.reduce((a, b) => a + b, 0) / recentVols.length;
  const volSpike = lastCandle.volume > avgVol * 2.5;
  const candleBody = Math.abs(lastCandle.close - lastCandle.open);
  const smallBody = candleBody < candleRange * 0.35;

  signals.exhaustion.volumeClimax = (volSpike && smallBody) ? 0.9 : 0.0;

  // 3. ATR Compression (Compressão preparatória)
  const atr = indicators.atr;
  if (Array.isArray(atr) && atr.length >= 20) {
    const atrs = atr.slice(-20).filter(v => v !== null);
    if (atrs.length > 0) {
      const avgAtr = atrs.reduce((a, b) => a + b, 0) / atrs.length;
      const currAtr = atr[atr.length - 1];
      signals.exhaustion.atrCompression = currAtr < avgAtr * 0.6 ? 0.75 : 0.0;
    }
  }

  // ── ABSORÇÃO ──────────────────────────────────────────

  // 4. Wicks de Absorção (Microestrutura)
  const candleMax = Math.max(lastCandle.open, lastCandle.close);
  const candleMin = Math.min(lastCandle.open, lastCandle.close);

  const upperWick = lastCandle.high - candleMax;
  const lowerWick = candleMin - lastCandle.low;

  const wick = Math.max(upperWick, lowerWick);

  signals.absorption.rejectionWick =
    wick >= candleRange * 0.6 ? 0.85 : wick >= candleRange * 0.45 ? 0.5 : 0.0;


  // ── RESULTADOS (Sem Score Decisivo) ───────────────────
  const exhaustionValues = Object.values(signals.exhaustion).filter(v => v > 0);
  const absorptionValues = Object.values(signals.absorption).filter(v => v > 0);

  const exhaustionLevel = exhaustionValues.length > 0
    ? exhaustionValues.reduce((a, b) => a + b, 0) / exhaustionValues.length
    : 0;

  const absorptionLevel = absorptionValues.length > 0
    ? absorptionValues.reduce((a, b) => a + b, 0) / absorptionValues.length
    : 0;

  // divergenceType já extraído geometricamente nos pivôs reais

  // ExhaustionScore normalizado (0 a 1) para o motor SMC
  const exhaustionScore = Math.min(1.0, Math.max(0.0, exhaustionLevel));

  return {
    exhaustionLevel: Number(exhaustionLevel.toFixed(4)),
    absorptionLevel: Number(absorptionLevel.toFixed(4)),
    signals,
    isWeakening: exhaustionLevel > 0.6 || absorptionLevel > 0.6,
    divergenceType,
    exhaustionScore
  };
}

