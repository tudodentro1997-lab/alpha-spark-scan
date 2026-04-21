/**
 * Professional Institutional Trade Strategy & Scoring Engine
 *
 * REGRAS GLOBAIS:
 * - Score base = 0, máximo possível dinâmico (sem derivativos = 8, com = 10)
 * - Probability derivada de confluência real (EMA + RSI/MACD + Volume)
 * - Movement derivado de ATR real
 * - Manipulation impacta score diretamente
 * - Gatekeeper bloqueia sinais fracos antes de gerar output
 */

// ─────────────────────────────────────────────
// GUARDS
// ─────────────────────────────────────────────
function isValidNumber(v) {
  return typeof v === 'number' && isFinite(v);
}

// ─────────────────────────────────────────────
// PROBABILITY REAL — baseada em confluência técnica
// Retorna valor entre 0–100 ou null se dados insuficientes
// ─────────────────────────────────────────────
function calcRealProbability({ ema9, ema21, ema50, rsi, macdHistogram, signalDirection, volume, avgVolume }) {
  if (
    !isValidNumber(ema9) || !isValidNumber(ema21) || !isValidNumber(ema50) ||
    !isValidNumber(rsi)  || !isValidNumber(macdHistogram) ||
    !isValidNumber(volume) || !isValidNumber(avgVolume) || avgVolume === 0
  ) return null;

  // 1. Trend score (EMA alignment)
  let emaAlignment = false;
  if (signalDirection === "Long")  emaAlignment = ema9 > ema21 && ema21 > ema50;
  if (signalDirection === "Short") emaAlignment = ema9 < ema21 && ema21 < ema50;
  const trendScore = emaAlignment ? 1 : 0;

  // 2. Momentum score (RSI + MACD)
  let rsiSignal  = false;
  let macdSignal = false;
  if (signalDirection === "Long") {
    rsiSignal  = rsi > 50 && rsi < 70;
    macdSignal = macdHistogram > 0;
  } else if (signalDirection === "Short") {
    rsiSignal  = rsi < 50 && rsi > 30;
    macdSignal = macdHistogram < 0;
  }
  const momentumScore = (rsiSignal ? 0.5 : 0) + (macdSignal ? 0.5 : 0);

  // 3. Volume score
  const volumeSpike  = volume > avgVolume * 1.2;
  const volumeScore  = volumeSpike ? 1 : volume > avgVolume * 0.8 ? 0.5 : 0;

  // Weighted probability
  const probability = (trendScore * 0.4 + momentumScore * 0.3 + volumeScore * 0.3) * 100;
  return Math.round(probability);
}

// ─────────────────────────────────────────────
// MOVEMENT POTENTIAL — ATR-based (nunca valor fixo)
// ─────────────────────────────────────────────
function calcMovementPotential(atr, price) {
  if (!isValidNumber(atr) || atr <= 0) return null;
  if (!isValidNumber(price) || price <= 0) return null;
  return parseFloat(((atr * 2) / price * 100).toFixed(2));
}

// ─────────────────────────────────────────────
// MAIN SCORING ENGINE (0–10)
// ─────────────────────────────────────────────
export function calculateInstitutionalScore(data) {
  const {
    klines,
    indicators,
    derivatives,
    structure,
    signalDirection,
    manipulation,   // resultado de detectManipulationEngine (pode ser null)
    reversal,       // resultado de detectReversal (pode ser null)
    multiTF,        // resultado de getMultiTFReversalConfluence (pode ser null)
    mode = "safe"
  } = data;

  // Validação de entrada — sem dados → null
  if (!klines || klines.length < 20) return null;
  if (!indicators || !structure) return null;
  if (
    !isValidNumber(indicators.rsi)          ||
    !isValidNumber(indicators.macdHistogram)||
    !isValidNumber(indicators.ema9)         ||
    !isValidNumber(indicators.ema21)        ||
    !isValidNumber(indicators.ema50)        ||
    !isValidNumber(indicators.price)        ||
    !isValidNumber(indicators.adx)
  ) return null;

  const scores = {
    tendency:    0,
    momentum:    0,
    volume:      0,
    derivatives: 0,
    structure:   0,
    obv:         0,   // ← novo
    bollinger:   0    // ← novo
  };

  const derivativesAvailable = derivatives && derivatives.isAvailable === true;
  const weights = {
    tendency:    2,
    momentum:    2,
    volume:      2,
    derivatives: derivativesAvailable ? 2 : 0,
    structure:   2,
    obv:         1,   // peso menor — confirmação
    bollinger:   1,
    reversal:    mode === "aggressive" ? 3 : 1,
    multiTF:     mode === "aggressive" ? 4 : 1
  };

  const maxPossible = Object.values(weights).reduce((a, b) => a + b, 0);

  // ── 1. TENDÊNCIA (Max 2)
  if (signalDirection === "Long") {
    if (indicators.ema9 > indicators.ema21 && indicators.ema21 > indicators.ema50) scores.tendency += 1;
    if (indicators.price > indicators.ema200) scores.tendency += 1;
  } else if (signalDirection === "Short") {
    if (indicators.ema9 < indicators.ema21 && indicators.ema21 < indicators.ema50) scores.tendency += 1;
    if (indicators.price < indicators.ema200) scores.tendency += 1;
  }

  // ── 2. MOMENTUM (Max 2)
  if (signalDirection === "Long") {
    if (indicators.rsi > 50 && indicators.rsi < 70) scores.momentum += 1;
    if (indicators.macdHistogram > 0 && isValidNumber(indicators.stochK) && isValidNumber(indicators.stochD) && indicators.stochK > indicators.stochD) scores.momentum += 1;
  } else if (signalDirection === "Short") {
    if (indicators.rsi < 50 && indicators.rsi > 30) scores.momentum += 1;
    if (indicators.macdHistogram < 0 && isValidNumber(indicators.stochK) && isValidNumber(indicators.stochD) && indicators.stochK < indicators.stochD) scores.momentum += 1;
  }

  // ── 3. VOLUME (Max 2)
  const lastVol = klines[klines.length - 1].volume;
  const avgVol  = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  if (avgVol > 0) {
    if (lastVol > avgVol) scores.volume += 1;
    if (indicators.vp) {
      if (signalDirection === "Long"  && indicators.price > indicators.vp.poc) scores.volume += 1;
      if (signalDirection === "Short" && indicators.price < indicators.vp.poc) scores.volume += 1;
    }
  }

  // ── 4. DERIVATIVOS (Max 2, dinâmico)
  if (derivativesAvailable && isValidNumber(derivatives.fundingRate)) {
    const fr = derivatives.fundingRate;
    if (signalDirection === "Long") {
      if (fr < 0.01) scores.derivatives += 1;
      if (fr < 0)    scores.derivatives += 1;
    } else if (signalDirection === "Short") {
      if (fr > -0.01) scores.derivatives += 1;
      if (fr > 0.01)  scores.derivatives += 1;
    }
  }

  // ── 5. ESTRUTURA (Max 2)
  if (structure.candleQuality) scores.structure += 1;
  if (structure.patterns && structure.patterns.length > 0) scores.structure += 0.5;
  if (signalDirection === "Long"  && isValidNumber(structure.distToSupport) && isValidNumber(structure.distToRes) && structure.distToSupport < structure.distToRes) scores.structure += 0.5;
  if (signalDirection === "Short" && isValidNumber(structure.distToRes)     && isValidNumber(structure.distToSupport) && structure.distToRes < structure.distToSupport) scores.structure += 0.5;

  // ── 6. OBV (Max 1)  ← NOVO
  if (indicators.obvTrend) {
    if (signalDirection === "Long"  && indicators.obvTrend === "Crescente")   scores.obv += 0.5;
    if (signalDirection === "Short" && indicators.obvTrend === "Decrescente") scores.obv += 0.5;
    // Confirmação adicional por divergência
    if (signalDirection === "Long"  && indicators.obvTrend === "Decrescente") scores.obv -= 0.5; // penalidade: OBV contradiz
    if (signalDirection === "Short" && indicators.obvTrend === "Crescente")   scores.obv -= 0.5;
    scores.obv = Math.max(0, scores.obv + 0.5); // base 0.5, vai de 0 a 1
  }

  // ── 7. BOLLINGER BANDS (Max 1)  ← NOVO
  if (indicators.bb && isValidNumber(indicators.price)) {
    const { upper, lower, middle, isNearMiddle } = indicators.bb;
    const volumeSpike = avgVol > 0 && lastVol > avgVol * 1.5;

    if (signalDirection === "Long") {
      if (indicators.price > upper && volumeSpike) {
        scores.bollinger += 0.7; // breakout forte para cima
      } else if (indicators.price < lower && indicators.macdHistogram > 0) {
        scores.bollinger += 0.5; // possível reversão de baixa
      }
    } else if (signalDirection === "Short") {
      if (indicators.price < lower && volumeSpike) {
        scores.bollinger += 0.7; // breakout forte para baixo
      } else if (indicators.price > upper && indicators.macdHistogram < 0) {
        scores.bollinger += 0.5; // possível reversão de alta
      }
    }

    // Indecisão perto da banda média penaliza
    if (isNearMiddle) {
      scores.bollinger -= 0.3;
    }

    scores.bollinger = Math.max(0, Math.min(weights.bollinger, scores.bollinger));
  }

  // ── 8. REVERSAL (Max 1 ou 3) ← NOVO
  if (reversal && reversal.score > 0) {
    const revDir = reversal.direction === 'bullish_reversal' ? 'Long' : 'Short';
    const alignWithSignal = revDir === signalDirection;
    
    if (alignWithSignal) {
      scores.reversal = (reversal.score / 100) * weights.reversal;
    } else if (reversal.score > 80 && mode === "aggressive") {
      // No modo agressivo, se a reversão for muito forte, ela pode "puxar" o score mesmo desalinhada
      // indicando que o fundo/topo está próximo
      scores.reversal = (reversal.score / 100) * (weights.reversal * 0.5);
    }
  }

  // ── 9. MULTI-TF CONFLUENCE (Max 1 ou 4) ← NOVO
  if (multiTF && multiTF.score > 0) {
    scores.multiTF = (multiTF.score / 100) * weights.multiTF;
  }

  // ── 10. SNIPER REVERSAL GATEKEEPER BYPASS ← NOVO
  let reversalScore = 0;
  let isPreReversal = false;
  if (reversal && multiTF && mode === "aggressive") {
    reversalScore = Math.round(
      reversal.score * 0.7 + 
      multiTF.score * 0.3
    );

    // Limite relaxado para 55 e 2 sinais (antes 65 e 3)
    if (reversalScore >= 55 && reversal.activeCount >= 2) {
      isPreReversal = true;
    }
  }

  // ── SCORE BRUTO
  const totalRaw = Object.values(scores).reduce((a, b) => a + b, 0);
  let finalScore = maxPossible > 0 ? (totalRaw / maxPossible) * 10 : 0;

  // ── MANIPULATION IMPACT  ← NOVO (conectado ao output)
  if (manipulation && manipulation.detected) {
    finalScore -= 2.0;
    if (manipulation.strength === "high") {
      finalScore -= 1.0;
    }
  }

  // ── FILTRO LATERAL
  const isLateral = indicators.adx < 20 ||
    Math.abs(indicators.ema9 - indicators.ema21) / indicators.price < 0.001;
  if (isLateral) finalScore = Math.min(finalScore, 4);

  // ── FINAL ADJUSTMENTS
  // No modo agressivo, permitimos que o score brilhe mais fácil
  if (mode === "aggressive") {
    finalScore += 1.0;
  }

  const hasConfluence = scores.tendency >= 0.5 || scores.reversal >= 1;
  if (!hasConfluence && finalScore > 6) finalScore = 5.5;

  finalScore = parseFloat(Math.max(0, finalScore).toFixed(1));

  // ── MOVEMENT POTENTIAL (ATR-based)
  const movement = calcMovementPotential(indicators.atr, indicators.price);
  if (movement !== null) {
    if (movement < 2) finalScore -= 0.5; // pouco espaço de trade
    if (movement > 6) finalScore += 0.5; // bom potencial
    finalScore = parseFloat(Math.max(0, finalScore).toFixed(1));
  }

  // ── PROBABILITY REAL
  const probability = calcRealProbability({
    ema9:          indicators.ema9,
    ema21:         indicators.ema21,
    ema50:         indicators.ema50,
    rsi:           indicators.rsi,
    macdHistogram: indicators.macdHistogram,
    signalDirection,
    volume:        lastVol,
    avgVolume:     avgVol
  });

  // ── GATEKEEPER — agora não bloqueia o retorno, apenas indica rejeição para o sinal principal
  // REVERSAL BYPASS: Se for um sinal de reversão forte no modo agressivo, permitimos passar
  const gatekeeperRejected = !isPreReversal && (probability === null || probability < 70 || finalScore < 8.0);
  
  if (probability === null) return null; // Ainda exige dados mínimos para a estrutura

  let classification = "Ignorar";
  if (finalScore >= 9)   classification = "ALPHA ELITE";
  else if (finalScore >= 8.5) classification = "INSTITUCIONAL";
  else if (finalScore >= 7.5) classification = "OPERAÇÃO VÁLIDA";
  else if (isPreReversal && reversalScore >= 75) classification = "SNIPER ELITE (REV)";
  else if (isPreReversal) classification = "SNIPER ATIVO (REV)";
  else if (finalScore >= 6.0) classification = "PRÉ-MOVIMENTO";
  else classification = "AGUARDANDO";

  return {
    score: finalScore,
    classification,
    mode,
    probability: isPreReversal ? Math.max(probability, reversalScore) : probability,
    movement,
    gatekeeperRejected,
    isPreReversal,
    reversalScore,
    reversalDirection: reversal?.direction || 'neutral',
    reversalReasons: [
      ...(reversal ? Object.entries(reversal.exhaustion).filter(([, v]) => v > 0).map(([k]) => k) : []),
      ...(multiTF ? multiTF.reasons : [])
    ],
    breakdown: [
      { name: "Tendência",   pts: scores.tendency,    max: 2 },
      { name: "Momento",     pts: scores.momentum,    max: 2 },
      { name: "Volume",      pts: scores.volume,      max: 2 },
      { name: "Derivativos", pts: scores.derivatives, max: weights.derivatives },
      { name: "Estrutura",   pts: scores.structure,   max: 2 },
      { name: "OBV",         pts: scores.obv,         max: 1 },
      { name: "Bollinger",   pts: scores.bollinger,   max: 1 },
      { name: "Reversão",    pts: scores.reversal || 0, max: weights.reversal },
      { name: "Multi-TF",    pts: scores.multiTF || 0,  max: weights.multiTF },
    ]
  };
}

// ─────────────────────────────────────────────
// STRATEGY BUILDER
// ─────────────────────────────────────────────
export function buildTradeStrategy(signal, currentPrice, supports, resistances, atr, vp) {
  if (!isValidNumber(currentPrice) || currentPrice <= 0) return null;
  if (!isValidNumber(atr) || atr <= 0) return null;

  if (signal === "Aguardar") {
    return { entry: "Sem entrada", stopLoss: null, tp1: null, tp2: null, invalidation: null, rrr: null };
  }

  const atrFactor = 1.5;

  let stopLoss, tp1, tp2, invalidation;

  if (signal === "Long") {
    const nearSupport = supports && supports[0] ? supports[0] : null;
    stopLoss    = nearSupport
      ? Math.min(nearSupport, currentPrice - atr * atrFactor)
      : currentPrice - atr * atrFactor;
    invalidation = stopLoss * 0.995;
    const risk  = currentPrice - stopLoss;
    if (risk <= 0) return null; // stop acima do preço → inválido
    tp1 = currentPrice + risk * 2;
    tp2 = currentPrice + risk * 3;
  } else {
    const nearRes = resistances && resistances[0] ? resistances[0] : null;
    stopLoss    = nearRes
      ? Math.max(nearRes, currentPrice + atr * atrFactor)
      : currentPrice + atr * atrFactor;
    invalidation = stopLoss * 1.005;
    const risk  = stopLoss - currentPrice;
    if (risk <= 0) return null;
    tp1 = currentPrice - risk * 2;
    tp2 = currentPrice - risk * 3;
  }

  const risk   = Math.abs(currentPrice - stopLoss);
  const reward = Math.abs(tp1 - currentPrice);
  const rrr    = risk > 0 ? parseFloat((reward / risk).toFixed(2)) : null;

  return {
    entry:      currentPrice,
    stopLoss,
    tp1,
    tp2,
    invalidation,
    rrr,
    targets: [
      { label: "TP1 (1:2)", price: tp1 },
      { label: "TP2 (1:3)", price: tp2 }
    ]
  };
}

// ─────────────────────────────────────────────
// JUSTIFICATION BUILDER
// ─────────────────────────────────────────────
export function buildSignalJustification(signal, scoreData, macro, rrr) {
  if (!scoreData) return null;

  const { score, classification, probability } = scoreData;
  const threshold = 8.0;

  if (score < threshold) {
    return {
      headline: "AGUARDAR: Confluência insuficiente",
      reason:   `Score ${score}/10 (${classification}). Necessário ≥${threshold}/10 para operação.`,
      action:   "Stay Flat",
      probability
    };
  }

  if (rrr !== null && rrr < 2) {
    return {
      headline: "IGNORAR: Risco/Retorno Desfavorável",
      reason:   `RRR 1:${rrr} abaixo do mínimo institucional de 1:2.`,
      action:   "Ignore",
      probability
    };
  }

  const prefix = scoreData.mode === "aggressive" ? "⚠️ AGRESSIVO: " : "";
  const macroPhase = macro && macro.marketPhase ? macro.marketPhase : "indefinida";

  return {
    headline:         `${prefix}${signal.toUpperCase()}: Oportunidade ${classification}`,
    reason:           `Score ${score}/10 | Probabilidade ${probability}% | Fase macro: ${macroPhase}.${scoreData.mode === "aggressive" ? " [ALTO RISCO]" : ""}`,
    action:           signal === "Long" ? "Buy" : "Sell",
    probability,
    confidenceLevel:  score >= 9 ? "Alta" : "Média"
  };
}
