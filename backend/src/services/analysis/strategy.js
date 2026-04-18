/**
 * Professional Institutional Trade Strategy & Scoring Engine
 */

const fp = (price) => price >= 1 ? `$${price.toFixed(2)}` : `$${price.toFixed(6)}`;

/**
 * Main Scoring Engine (0-10)
 */
export function calculateInstitutionalScore(data) {
  const {
    klines,
    indicators, // { rsi, macd, stoch, adx, ema9, ema21, ema50, ema200, vwap, vp, atr }
    derivatives, // { fundingRate, openInterest, isAvailable }
    structure, // { supports, resistances, candleQuality, patterns }
    signalDirection, // "Long" | "Short" | "Aguardar"
    mode = "safe" // "safe" | "aggressive"
  } = data;

  const scores = {
    tendency: 0,
    momentum: 0,
    volume: 0,
    derivatives: 0,
    structure: 0
  };

  const weights = {
    tendency: 2,
    momentum: 2,
    volume: 2,
    derivatives: derivatives.isAvailable ? 2 : 0,
    structure: 2
  };

  const maxPossible = Object.values(weights).reduce((a, b) => a + b, 0);

  // 1. Tendency (Max 2)
  if (signalDirection === "Long") {
    if (indicators.ema9 > indicators.ema21 && indicators.ema21 > indicators.ema50) scores.tendency += 1;
    if (indicators.price > indicators.ema200) scores.tendency += 1;
  } else if (signalDirection === "Short") {
    if (indicators.ema9 < indicators.ema21 && indicators.ema21 < indicators.ema50) scores.tendency += 1;
    if (indicators.price < indicators.ema200) scores.tendency += 1;
  }

  // 2. Momentum (Max 2)
  if (signalDirection === "Long") {
    if (indicators.rsi > 50 && indicators.rsi < 70) scores.momentum += 1;
    if (indicators.macdHistogram > 0 && indicators.stochK > indicators.stochD) scores.momentum += 1;
  } else if (signalDirection === "Short") {
    if (indicators.rsi < 50 && indicators.rsi > 30) scores.momentum += 1;
    if (indicators.macdHistogram < 0 && indicators.stochK < indicators.stochD) scores.momentum += 1;
  }

  // 3. Volume (Max 2)
  const lastVol = klines[klines.length - 1].volume;
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  if (lastVol > avgVol) scores.volume += 1;
  if (signalDirection === "Long" && indicators.price > indicators.vp.poc) scores.volume += 1;
  if (signalDirection === "Short" && indicators.price < indicators.vp.poc) scores.volume += 1;

  // 4. Derivatives (Max 2) - Dynamic
  if (derivatives.isAvailable) {
    const fr = derivatives.fundingRate;
    if (signalDirection === "Long") {
      if (fr < 0.01) scores.derivatives += 1; // Sane funding
      if (fr < 0) scores.derivatives += 1;    // Squeeze potential
    } else if (signalDirection === "Short") {
      if (fr > -0.01) scores.derivatives += 1;
      if (fr > 0.01) scores.derivatives += 1;  // Long crowded
    }
  }

  // 5. Structure (Max 2)
  if (structure.candleQuality) scores.structure += 1;
  if (structure.patterns.length > 0) scores.structure += 0.5;
  if (signalDirection === "Long" && structure.distToSupport < structure.distToRes) scores.structure += 0.5;
  if (signalDirection === "Short" && structure.distToRes < structure.distToSupport) scores.structure += 0.5;

  const totalRaw = scores.tendency + scores.momentum + scores.volume + scores.derivatives + scores.structure;
  let finalScore = (totalRaw / maxPossible) * 10;

  // --- ELITE REFINEMENT ---
  
  // 1. Mandatory Confluence (Check BEFORE high score)
  const hasConfluence = scores.tendency >= 1 && scores.momentum >= 1 && scores.volume >= 1;
  if (!hasConfluence && finalScore > 7) finalScore = 6.5; // Cap score if no confluence

  // 2. Lateral Market Filter (Ignore signals in low volatility/compression)
  const isLateral = indicators.adx < 20 || Math.abs(indicators.ema9 - indicators.ema21) / indicators.price < 0.001;
  if (isLateral) finalScore = Math.min(finalScore, 4); // Crush score in lateral markets

  let classification = "Ignorar";
  if (finalScore >= 9) classification = "Premium";
  else if (finalScore >= 8.5) classification = "Operável";
  else if (finalScore >= 7) classification = "Aguardar";

  return {
    score: parseFloat(finalScore.toFixed(1)),
    classification,
    mode,
    breakdown: [
      { name: "Tendência", pts: scores.tendency, max: 2 },
      { name: "Momento", pts: scores.momentum, max: 2 },
      { name: "Volume", pts: scores.volume, max: 2 },
      { name: "Derivativos", pts: scores.derivatives, max: weights.derivatives },
      { name: "Estrutura", pts: scores.structure, max: 2 },
    ]
  };
}

/**
 * Strategy Builder with TP1, TP2 and Invalidation
 */
export function buildTradeStrategy(signal, currentPrice, supports, resistances, atr, vp) {
  if (signal === "Aguardar") {
    return { entry: "Sem entrada", stopLoss: 0, tp1: 0, tp2: 0, invalidation: 0, rrr: 0 };
  }

  const atrFactor = 1.5;
  let stopLoss, tp1, tp2, invalidation;

  if (signal === "Long") {
    stopLoss = Math.min(supports[0] || currentPrice * 0.98, currentPrice - atr * atrFactor);
    invalidation = stopLoss * 0.995;
    const risk = currentPrice - stopLoss;
    tp1 = currentPrice + risk * 2;
    tp2 = currentPrice + risk * 3;
  } else {
    stopLoss = Math.max(resistances[0] || currentPrice * 1.02, currentPrice + atr * atrFactor);
    invalidation = stopLoss * 1.005;
    const risk = stopLoss - currentPrice;
    tp1 = currentPrice - risk * 2;
    tp2 = currentPrice - risk * 3;
  }

  const risk = Math.abs(currentPrice - stopLoss);
  const reward = Math.abs(tp1 - currentPrice);
  const rrr = risk > 0 ? reward / risk : 0;

  return {
    entry: currentPrice,
    stopLoss,
    tp1,
    tp2,
    invalidation,
    rrr: parseFloat(rrr.toFixed(2)),
    targets: [
      { label: "TP1 (1:2)", price: tp1 },
      { label: "TP2 (1:3)", price: tp2 }
    ]
  };
}

export function buildSignalJustification(signal, scoreData, macro, rrr) {
  const { score, classification } = scoreData;
  const threshold = 8.5;
  
  if (score < threshold) {
    return {
      headline: "AGUARDAR: Confluência insuficiente",
      reason: `Score ${score}/10 (${classification}). Necessário no mínimo ${threshold}/10 para operação institucional.`,
      action: "Stay Flat"
    };
  }

  if (rrr < 2) {
    return {
      headline: "IGNORAR: Risco/Retorno Desfavorável",
      reason: `RRR de 1:${rrr} abaixo do mínimo institucional de 1:2.`,
      action: "Ignore"
    };
  }

  const prefix = scoreData.mode === 'aggressive' ? "⚠️ AGRESSIVO: " : "";

  return {
    headline: `${prefix}${signal.toUpperCase()}: Oportunidade ${classification}`,
    reason: `Score ${score}/10 com macro ${macro.marketPhase}.${scoreData.mode === 'aggressive' ? ' [ATENÇÃO: ALTO RISCO/VOLATILIDADE]' : ' Alinhamento de TFs detectado.'}`,
    action: signal === "Long" ? "Buy" : "Sell"
  };
}
