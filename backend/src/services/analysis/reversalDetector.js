/**
 * Reversal Detector Engine — Módulo Agressivo Sniper
 * Retorna scores de exaustão e absorção para identificar reversões de tendência.
 */

export function detectReversal(candles5m, candles15m, candles1h, candles4h, indicators) {
  // Verificação de dados mínimos
  if (!candles1h || candles1h.length < 20 || !indicators) {
    return { score: 0, activeCount: 0, direction: 'neutral' };
  }

  const signals = {
    exhaustion: {},
    absorption: {},
    score: 0,
    activeCount: 0
  };

  // ── EXAUSTÃO ──────────────────────────────────────────

  // 1. RSI Divergence: preço faz nova mínima, RSI não
  const rsi = indicators.rsi; // Espera array
  const closes = candles1h.map(c => c.close);
  const lastIdx = closes.length - 1;
  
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
      (currLow < prevLow && rsiCurrLow > rsiPrevLow)
        ? 100  // divergência bullish clássica
        : (currHigh > prevHigh && rsiCurrHigh < rsiPrevHigh)
        ? 100  // divergência bearish clássica
        : 0;
  }

  // 2. Volume climax: spike de volume mas candle fecha no meio/oposto
  const recentVols = candles1h.slice(-20).map(c => c.volume);
  const avgVol = recentVols.reduce((a, b) => a + b, 0) / recentVols.length;
  const lastCandle = candles1h[lastIdx];
  const volSpike = lastCandle.volume > avgVol * 2.5;
  const candleBody = Math.abs(lastCandle.close - lastCandle.open);
  const candleRange = lastCandle.high - lastCandle.low || 0.0001;
  const smallBody = candleBody < candleRange * 0.35; // corpo pequeno = indecisão

  signals.exhaustion.volumeClimax = volSpike && smallBody ? 90 : 0;

  // 3. MACD histogram decay: 3+ candles encolhendo na mesma direção
  const hist = indicators.macdHistogram; // Espera array
  if (Array.isArray(hist) && hist.length > 3) {
    const last3 = hist.slice(-3);
    const decaying =
      last3[0] > 0 && last3[1] > 0 && last3[2] > 0 &&
      last3[2] < last3[1] && last3[1] < last3[0]; // bullish mas perdendo força
    const decayingBear =
      last3[0] < 0 && last3[1] < 0 && last3[2] < 0 &&
      last3[2] > last3[1] && last3[1] > last3[0]; // bearish mas recuperando

    signals.exhaustion.momentumDecay = (decaying || decayingBear) ? 80 : 0;
  }

  // 4. ATR compression: ATR atual abaixo de 60% da média das últimas 20 barras
  const atr = indicators.atr; // Espera array
  if (Array.isArray(atr) && atr.length >= 20) {
    const atrs = atr.slice(-20).filter(v => v !== null);
    if (atrs.length > 0) {
      const avgAtr = atrs.reduce((a, b) => a + b, 0) / atrs.length;
      const currAtr = atr[atr.length - 1];
      signals.exhaustion.atrCompression = currAtr < avgAtr * 0.6 ? 75 : 0;
    }
  }

  // ── ABSORÇÃO ──────────────────────────────────────────

  // 5. OBV divergence: OBV subindo enquanto preço cai (ou vice-versa)
  const obv = indicators.obv; // Espera array (de values)
  if (Array.isArray(obv) && obv.length > 6) {
    const obvSlope = obv[obv.length - 1] - obv[obv.length - 6];
    const priceSlope = closes[lastIdx] - closes[lastIdx - 5];
    signals.absorption.obvDivergence =
      ((obvSlope > 0 && priceSlope < 0) || (obvSlope < 0 && priceSlope > 0))
        ? 90 : 0;
  }

  // 6. Wicks de absorção/rejeição: pavio >= 60% do range total
  const wick =
    lastCandle.close > lastCandle.open
      ? lastCandle.high - lastCandle.close // bullish: wick superior (rejeição alta)
      : lastCandle.close - lastCandle.low;  // bearish: wick inferior (rejeição baixa)
  signals.absorption.rejectionWick =
    wick >= candleRange * 0.6 ? 85 : wick >= candleRange * 0.45 ? 50 : 0;

  // 7. Stochastic RSI extremo
  const stochRsi = indicators.stochRsi; // Espera array
  if (Array.isArray(stochRsi) && stochRsi.length > 0) {
    const stoch = stochRsi[stochRsi.length - 1];
    if (stoch !== null) {
      signals.absorption.stochExtreme =
        stoch < 10 ? 95 : stoch < 20 ? 70 : stoch > 90 ? 95 : stoch > 80 ? 70 : 0;
    }
  }

  // 8. Bollinger Band squeeze
  const bb = indicators.bollingerBands; // Espera {upper, lower, middle} (arrays)
  if (bb && Array.isArray(bb.upper) && bb.upper.length >= 20) {
    const lastIdxBB = bb.upper.length - 1;
    const bbWidth = (bb.upper[lastIdxBB] - bb.lower[lastIdxBB]) / (bb.middle[lastIdxBB] || 1);
    
    const bbWidths = [];
    for (let i = 0; i < 20; i++) {
        const idx = lastIdxBB - i;
        const width = (bb.upper[idx] - bb.lower[idx]) / (bb.middle[idx] || 1);
        bbWidths.push(width);
    }
    const avgBbWidth = bbWidths.reduce((a, b) => a + b, 0) / bbWidths.length;
    signals.absorption.bbSqueeze = bbWidth < avgBbWidth * 0.7 ? 80 : 0;
  }

  // ── SCORE FINAL ───────────────────────────────────────

  const exhaustionValues = Object.values(signals.exhaustion).filter(v => typeof v === 'number');
  const absorptionValues = Object.values(signals.absorption).filter(v => typeof v === 'number');

  const activeExhaustion = exhaustionValues.filter(v => v > 0);
  const activeAbsorption = absorptionValues.filter(v => v > 0);

  const exhaustionScore =
    activeExhaustion.length >= 2
      ? activeExhaustion.reduce((a, b) => a + b, 0) / activeExhaustion.length
      : activeExhaustion.length === 1 ? activeExhaustion[0] * 0.5 : 0;

  const absorptionScore =
    activeAbsorption.length >= 2
      ? activeAbsorption.reduce((a, b) => a + b, 0) / activeAbsorption.length
      : activeAbsorption.length === 1 ? activeAbsorption[0] * 0.5 : 0;

  signals.score = Math.round(exhaustionScore * 0.5 + absorptionScore * 0.5);
  signals.activeCount = activeExhaustion.length + activeAbsorption.length;
  
  const priceSlopeFinal = closes[lastIdx] - closes[lastIdx - 5];
  signals.direction = priceSlopeFinal < 0 ? 'bullish_reversal' : 'bearish_reversal';

  return signals;
}
