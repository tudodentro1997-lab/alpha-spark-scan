/**
 * Trade Strategy, Signal Justification and Decision Filtering
 */

const fp = (price) => price >= 1 ? `$${price.toFixed(2)}` : `$${price.toFixed(6)}`;

export function calcWeightedConfluence(
  klines, closes, rsi, macd, adx, atr, currentPrice, emaShortAboveLong, ema50, obvTrend, supports, resistances, vwapValue, ema14
) {
  const filteredReasons = [];
  const confirmedIndicators = [];

  const ema14Last = ema14[ema14.length - 1];
  const ema50Last = ema50[ema50.length - 1];
  const emaSpread = Math.abs(ema14Last - ema50Last) / currentPrice * 100;
  const isLateral = emaSpread < 0.5 && rsi >= 45 && rsi <= 55;

  if (isLateral) filteredReasons.push("Mercado em lateralização — EMAs convergindo e RSI neutro.");

  const isTrendUp = !isLateral && emaShortAboveLong && currentPrice > ema50Last && currentPrice > vwapValue;
  const isTrendDown = !isLateral && !emaShortAboveLong && currentPrice < ema50Last && currentPrice < vwapValue;
  
  if (isTrendUp) confirmedIndicators.push("Tendência de alta clara");
  if (isTrendDown) confirmedIndicators.push("Tendência de baixa clara");

  const avgVol10 = klines.slice(-10).reduce((s, k) => s + k.volume, 0) / 10;
  const lastVol = klines[klines.length - 1].volume;
  const isVolUp = obvTrend === "Crescente" && lastVol > avgVol10;
  const isVolDown = obvTrend === "Decrescente" && lastVol > avgVol10;
  
  if (isVolUp) confirmedIndicators.push("Volume crescente");
  if (isVolDown) confirmedIndicators.push("Volume decrescente");

  let longConfluences = 0;
  let shortConfluences = 0;
  if (isTrendUp) longConfluences++;
  if (isTrendDown) shortConfluences++;
  if (isVolUp) longConfluences++;
  if (isVolDown) shortConfluences++;
  if (macd.histogram > 0 && isTrendUp) longConfluences++;
  if (macd.histogram < 0 && isTrendDown) shortConfluences++;

  const lastCandle = klines[klines.length - 1];
  const body = Math.abs(lastCandle.close - lastCandle.open) || 0.0001;
  const candleRange = lastCandle.high - lastCandle.low || 0.0001;
  const bodyRatio = body / candleRange;
  const candleQuality = bodyRatio >= 0.6;

  let signalDirection = "Aguardar";
  let confluenceScore = 0;

  if (longConfluences >= 3) { signalDirection = "Long"; confluenceScore = 80; }
  else if (shortConfluences >= 3) { signalDirection = "Short"; confluenceScore = 80; }

  return { signalDirection, confluenceScore, longConfluences, shortConfluences, confirmedIndicators, filteredReasons, isTrendUp, isTrendDown, isVolUp, isVolDown, isLateral, candleQuality };
}

export function buildSignalJustification(signal, confluenceScore, longConfluences, shortConfluences, confirmedIndicators, filteredReasons, atr, currentPrice, stopLoss, takeProfit, riskLevel, conflictCount, penaltyFactor, isLateral, candleQuality) {
  const activeCount = signal === "Long" ? longConfluences : signal === "Short" ? shortConfluences : 0;
  const confidenceLevel = activeCount >= 4 ? "Alta" : activeCount === 3 ? "Média" : "Baixa";
  const atrPct = ((atr / currentPrice) * 100).toFixed(2);
  const riskDist = Math.abs(currentPrice - stopLoss);
  const reward = Math.abs(takeProfit - currentPrice);
  const rr = riskDist > 0 ? (reward / riskDist).toFixed(1) : "N/A";

  let headline = "";
  if (signal === "Long") {
    headline = `LONG: Confirmado por ${confirmedIndicators.join(", ")}. Probabilidade ${confluenceScore}%.`;
  } else if (signal === "Short") {
    headline = `SHORT: Confirmado por ${confirmedIndicators.join(", ")}. Probabilidade ${confluenceScore}%.`;
  } else {
    headline = "AGUARDAR: Sem confluência sistêmica suficiente.";
  }

  const riskNote = signal !== "Aguardar" 
    ? `✅ Confiança ${confidenceLevel}. Tamanho de posição recomendado: ${confidenceLevel === "Alta" ? "Normal" : "Reduzido"}.`
    : `🚫 Aguardar sinal. Motivo: ${filteredReasons.join(" | ")}`;

  const atrNote = `ATR: ${atrPct}%. Stop estrutural + ATR. R:R Estimado 1:${rr}.`;

  return { headline, probability: Math.round(confluenceScore * penaltyFactor), confidenceLevel, indicators: confirmedIndicators, riskNote, atrNote, filteredReasons };
}

export function buildTradeStrategy(signal, currentPrice, supports, resistances, atr, riskLevel, klines = []) {
  const atrMultiplier = 1.8;
  const minAtrStop = atr * 2.0;

  if (signal === "Long") {
    const sl = Math.min(supports[0] || currentPrice * 0.97, currentPrice - atr * atrMultiplier);
    const stopLoss = (currentPrice - sl < minAtrStop) ? currentPrice - minAtrStop : sl;
    const risco = currentPrice - stopLoss;
    const tp2 = resistances[0] || currentPrice + risco * 2;
    const rr = (tp2 - currentPrice) / risco;
    
    return { entry: `Entrada em ${fp(currentPrice)}`, stopLoss, stopLossReason: "Abaixo do suporte + ATR", takeProfit: tp2, takeProfitReason: "Próxima resistência c/ R:R 1:2", riskLevel, riskReward: `1:${rr.toFixed(1)}` };
  }

  if (signal === "Short") {
    const sl = Math.max(resistances[0] || currentPrice * 1.03, currentPrice + atr * atrMultiplier);
    const stopLoss = (sl - currentPrice < minAtrStop) ? currentPrice + minAtrStop : sl;
    const risco = stopLoss - currentPrice;
    const tp2 = supports[0] || currentPrice - risco * 2;
    const rr = (currentPrice - tp2) / risco;
    
    return { entry: `Entrada em ${fp(currentPrice)}`, stopLoss, stopLossReason: "Acima da resistência + ATR", takeProfit: tp2, takeProfitReason: "Próximo suporte c/ R:R 1:2", riskLevel, riskReward: `1:${rr.toFixed(1)}` };
  }

  return { entry: "Sem entrada recomendada", stopLoss: 0, takeProfit: 0, riskLevel: "Neytral", riskReward: "N/A" };
}

export function buildEntryConditions(signal, setup, supports, resistances) {
  if (signal === "Long") return { whenToEnter: `Rompimento acima de ${fp(resistances[0])}`, whenNotToEnter: "Sobrecompra ou falta de volume" };
  if (signal === "Short") return { whenToEnter: `Rompimento abaixo de ${fp(supports[0])}`, whenNotToEnter: "Sobrevenda ou falta de volume" };
  return { whenToEnter: "Aguardar rompimento", whenNotToEnter: "Mercado lateral" };
}

export function buildDecisionFilter(signal, adx, rsi, obvTrend, setup, traps) {
  const reasons = [];
  if (signal !== "Aguardar" && adx > 25 && setup.status === "Confirmado" && traps.length === 0) {
    reasons.push("Confluência alta confirmada");
    return { action: "Entrar", reasons };
  }
  return { action: "Esperar", reasons: ["Aguardando condições ideais"] };
}

export function calcConfidenceScore(signal, adx, rsi, obvTrend, setup, traps, patterns, macdHist, currentPrice, vwap) {
  let score = 50;
  if (adx > 25) score += 10;
  if (setup.status === "Confirmado") score += 10;
  score -= traps.length * 5;
  return Math.max(10, Math.min(95, score));
}

export function generateChartAnalysis(rsi, macd, adx, bbPosition, obvTrend, emaShortAboveLong, vwapPosition, gmmaInterpretation, supertrendDir, signal) {
  return `Análise de gráfico para sinal ${signal}. VWAP indica ${vwapPosition}. GMMA: ${gmmaInterpretation}. Supertrend: ${supertrendDir}. RSI: ${rsi.toFixed(1)}.`;
}
