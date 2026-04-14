/**
 * Market Patterns, Manipulation Detection, Traps and Structural Analysis
 */

export function detectPatterns(klines, rsi, macd) {
  const patterns = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  const recentHigh = Math.max(...closes.slice(-20));
  const recentLow = Math.min(...closes.slice(-20));
  const range = recentHigh - recentLow;
  const currentPrice = closes[last];
  const avgVolume = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVolume = klines[last].volume;

  const fp = (price) => price >= 1 ? `$${price.toFixed(2)}` : `$${price.toFixed(6)}`;

  if (closes[last] > closes[last - 5] && range / currentPrice < 0.05 && macd.histogram > 0) {
    patterns.push({ 
      name: "Bandeira de Alta", 
      type: "continuation", 
      direction: "Long", 
      confidence: Math.min(85, 60 + Math.abs(macd.histogram / currentPrice) * 10000), 
      description: "Consolidação após impulso altista com momentum positivo no MACD." 
    });
  }

  const lows = klines.slice(-30).map(k => k.low);
  const minLow = Math.min(...lows);
  const lowCount = lows.filter(l => Math.abs(l - minLow) / minLow < 0.01).length;
  if (lowCount >= 2 && rsi < 45) {
    patterns.push({ 
      name: "Fundo Duplo", 
      type: "reversal", 
      direction: "Long", 
      confidence: Math.min(80, 55 + lowCount * 5), 
      description: `Dois toques próximos ao suporte de ${fp(minLow)} com RSI indicando possível reversão.` 
    });
  }

  if (closes[last] < closes[last - 10] && rsi > 55 && macd.histogram < 0) {
    patterns.push({ 
      name: "Possível OCO", 
      type: "reversal", 
      direction: "Short", 
      confidence: 50, 
      description: "Formação de topos descendentes com momentum negativo." 
    });
  }

  const highs20 = klines.slice(-20).map(k => k.high);
  const lows20 = klines.slice(-20).map(k => k.low);
  if ((Math.max(...highs20) - Math.min(...highs20)) / currentPrice < 0.03 && (Math.max(...lows20) - Math.min(...lows20)) / currentPrice < 0.03) {
    patterns.push({ 
      name: "Triângulo Simétrico", 
      type: "continuation", 
      direction: "Aguardar", 
      confidence: 60, 
      description: "Compressão de preço. Aguardar rompimento com volume." 
    });
  }

  if (recentVolume > avgVolume * 2 && Math.abs(closes[last] - closes[last - 1]) / closes[last - 1] > 0.02) {
    patterns.push({ 
      name: "Explosão de Volume", 
      type: "continuation", 
      direction: closes[last] > closes[last - 1] ? "Long" : "Short", 
      confidence: 75, 
      description: "Volume muito acima da média com candle de impulso forte." 
    });
  }

  if (patterns.length === 0) patterns.push({ name: "Sem padrão claro", type: "continuation", direction: "Aguardar", confidence: 30, description: "Nenhum padrão gráfico clássico identificado." });
  return patterns;
}

export function detectManipulationEngine(klines, currentSignal, supports, resistances) {
  let score = 0;
  let type = "Nenhuma";
  let justification = "Não foram detectados padrões claros de manipulação de mercado recentes.";
  let signal = currentSignal;

  if (klines.length < 20) {
    return { manipulationDetected: false, type: "Nenhuma", signal, probability: 0, justification, score: 0 };
  }

  const last = klines.length - 1;
  const candle = klines[last];
  const prevCandle = klines[last - 1];

  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const isLowVolume = candle.volume < avgVol * 0.7;
  const isHighVolume = candle.volume > avgVol * 1.5;

  const body = Math.abs(candle.close - candle.open) || 0.0001;
  const upperWick = candle.high - Math.max(candle.close, candle.open);
  const lowerWick = Math.min(candle.close, candle.open) - candle.low;

  const isStrongTopRejection = upperWick > body * 2;
  const isStrongBottomRejection = lowerWick > body * 2;

  const rangeHigh = resistances[0] || (candle.close * 1.05);
  const rangeLow = supports[0] || (candle.close * 0.95);

  const prevBrokeTop = prevCandle.high >= rangeHigh;
  const prevBrokeBottom = prevCandle.low <= rangeLow;
  const brokeTop = candle.high >= rangeHigh || prevBrokeTop;
  const brokeBottom = candle.low <= rangeLow || prevBrokeBottom;

  if (brokeTop && candle.close <= rangeHigh && isLowVolume) {
    score += 2;
    type = "Fake Breakout";
    justification = "Houve uma violação de resistência mas com volume muito baixo. Indica ausência de engajamento institucional (compra falsa).";
  } else if (brokeBottom && candle.close >= rangeLow && isLowVolume) {
    score += 2;
    type = "Fake Breakout";
    justification = "Rompeu o suporte local, mas sem pressão de volume. Proável venda a seco sem intenção direcional confirmada.";
  }

  const recentHigh = Math.max(...klines.slice(-10).map(k => k.high));
  const recentLow = Math.min(...klines.slice(-10).map(k => k.low));

  if (isStrongTopRejection && candle.high >= recentHigh * 0.998) {
    score += 2;
    type = "Liquidez Capturada";
    justification = "O pavio superior excedeu 2x o tamanho do corpo exatamento no topo recente. A Defesa vendedora engoliu a compra varrendo os stops (Stop Hunt).";
  } else if (isStrongBottomRejection && candle.low <= recentLow * 1.002) {
    score += 2;
    type = "Liquidez Capturada";
    justification = "Um imenso pavio inferior de rejeição surgiu após tocar fundo recente. Fortíssima caçada de liquidez (Stop Hunt de Longs).";
  }

  if (brokeTop && candle.close < rangeHigh && isStrongTopRejection) {
    score += 3;
    type = "Bull Trap";
    justification = "Rompimento do teto (resistência) seguido de violento recuo e pavio superior formaram uma Bull Trap clássica. Compradores estão encurralados no topo.";
    signal = "Short";
  }
  if (brokeBottom && candle.close > rangeLow && isStrongBottomRejection) {
    score += 3;
    type = "Bear Trap";
    justification = "Rompeu o piso (suporte), varreu stops e retraiu rápido (Candle forte ou pavio longo de defesa). Bear trap cristalina, o Smart Money recomprou mais barato.";
    signal = "Long";
  }

  if (isHighVolume && score > 0) {
    score += 2;
    justification += " Volume altíssimo no candle reforça completamente a presença de liquidez institucional e valida a manipulação.";
  }

  let probability = score >= 7 ? 85 : score >= 5 ? 65 : score > 0 ? 40 : 0;
  if (score === 0) signal = currentSignal;

  return {
    manipulationDetected: score >= 4,
    type,
    signal,
    probability,
    justification,
    score
  };
}

export function detectTraps(signal, adx, rsi, obvTrend, klines, macdHist) {
  const traps = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;

  if (klines[last].volume < avgVol * 0.5 && Math.abs(closes[last] - closes[last - 1]) / closes[last - 1] > 0.015) {
    traps.push({ detected: true, type: "Falso rompimento", description: "Movimento de preço significativo com volume muito abaixo da média — possível armadilha." });
  }
  if ((signal === "Long" && macdHist < 0) || (signal === "Short" && macdHist > 0)) {
    traps.push({ detected: true, type: "Divergência", description: "Sinal e MACD em direções opostas — divergência que pode invalidar o movimento." });
  }
  if (rsi > 75 && signal === "Long") traps.push({ detected: true, type: "Sobrecompra extrema", description: "RSI em zona de sobrecompra extrema — alto risco de correção abrupta." });
  if (rsi < 25 && signal === "Short") traps.push({ detected: true, type: "Sobrevenda extrema", description: "RSI em zona de sobrevenda extrema — possível bounce de alívio." });
  if (adx < 15 && obvTrend === "Estável") traps.push({ detected: true, type: "Região perigosa", description: "Mercado sem tendência e sem volume — condições desfavoráveis para operar." });
  return traps;
}

export function detectPreMovimento(klines, adx, bb, atr, obvTrend, rsi, currentPrice, emaShortAboveLong) {
  let score = 0;
  const detalhes = [];

  const atrPct = (atr / currentPrice) * 100;
  if (bb.bandwidth < 3) { score += 20; detalhes.push("Bandas de Bollinger comprimidas — volatilidade muito baixa"); }
  else if (bb.bandwidth < 5) { score += 10; detalhes.push("Bandas de Bollinger relativamente estreitas"); }

  if (atrPct < 1.5) { score += 15; detalhes.push("ATR em queda — mercado comprimido"); }
  else if (atrPct < 2.5) { score += 7; detalhes.push("ATR moderadamente baixo"); }

  if (adx < 20) { score += 15; detalhes.push("ADX < 20 — sem tendência, acumulação provável"); }

  const closes = klines.map(k => k.close);
  const recent20 = closes.slice(-20);
  const high20 = Math.max(...recent20);
  const low20 = Math.min(...recent20);
  const rangePct = ((high20 - low20) / currentPrice) * 100;
  if (rangePct < 3) { score += 15; detalhes.push("Range estreito nos últimos 20 candles — acumulação"); }
  else if (rangePct < 5) { score += 8; detalhes.push("Range moderado — possível acumulação"); }

  const lows20 = klines.slice(-20).map(k => k.low);
  const minLow = Math.min(...lows20);
  const touches = lows20.filter(l => Math.abs(l - minLow) / minLow < 0.005).length;
  if (touches >= 3) { score += 10; detalhes.push(`${touches} toques no suporte — pressão acumulada`); }

  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVol3 = klines.slice(-3).reduce((s, k) => s + k.volume, 0) / 3;
  if (recentVol3 > avgVol * 1.3 && rangePct < 5) { score += 12; detalhes.push("Volume crescente em zona de compressão"); }
  if (obvTrend === "Crescente") { score += 8; detalhes.push("OBV crescente — acumulação de volume"); }
  else if (obvTrend === "Decrescente") { score += 5; detalhes.push("OBV decrescente — distribuição de volume"); }

  if (adx >= 18 && adx <= 25) { score += 10; detalhes.push("ADX subindo após compressão — início de tendência"); }

  const distToHigh = (high20 - currentPrice) / (high20 - low20);
  let direcaoProvavel = "LONG";
  if (obvTrend === "Decrescente" && !emaShortAboveLong) direcaoProvavel = "SHORT";
  else if (obvTrend === "Crescente" || emaShortAboveLong) direcaoProvavel = "LONG";
  else if (distToHigh > 0.5) direcaoProvavel = "SHORT";

  const ativo = score >= 50;
  const intensidade = score >= 70 ? "ALTA" : score >= 50 ? "MÉDIA" : "BAIXA";
  const status = score >= 70 ? "Breakout iminente" : score >= 50 ? "Atenção" : "Sem sinais";

  return { ativo, score: Math.min(100, score), direcaoProvavel, intensidade, status, detalhes };
}

export function detectConfirmedMovement(klines, adx, obvTrend, currentPrice, supports, resistances, emaShortAboveLong) {
  let score = 0;
  const detalhes = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVol = klines[last].volume;

  const high20 = Math.max(...klines.slice(-20).map(k => k.high));
  const low20 = Math.min(...klines.slice(-20).map(k => k.low));
  const bodyRatio = Math.abs(klines[last].close - klines[last].open) / (klines[last].high - klines[last].low + 0.0001);

  if (closes[last] > high20 && bodyRatio > 0.5) {
    score += 30; detalhes.push("Rompimento de alta confirmado");
  } else if (closes[last] < low20 && bodyRatio > 0.5) {
    score += 30; detalhes.push("Rompimento de baixa confirmado");
  }

  if (recentVol >= avgVol * 1.5) {
    score += 15; detalhes.push("Volume confirmando movimento");
  }

  if (adx >= 25) {
    score += 12; detalhes.push("Tendência confirmada por ADX");
  }

  const direcao = closes[last] > closes[last - 1] && emaShortAboveLong ? "LONG" : "SHORT";
  const ativo = score >= 60;

  return { ativo, score: Math.min(100, score), direcao, status: ativo ? "Movimento confirmado" : "Sem movimento", detalhes };
}

export function detectMarketStructure(klines) {
  const highs = [];
  const lows = [];
  for (let i = 2; i < klines.length - 2; i++) {
    if (klines[i].high > klines[i - 1].high && klines[i].high > klines[i - 2].high &&
      klines[i].high > klines[i + 1].high && klines[i].high > klines[i + 2].high) {
      highs.push(klines[i].high);
    }
    if (klines[i].low < klines[i - 1].low && klines[i].low < klines[i - 2].low &&
      klines[i].low < klines[i + 1].low && klines[i].low < klines[i + 2].low) {
      lows.push(klines[i].low);
    }
  }
  const hLen = highs.length;
  const lLen = lows.length;
  let topsBottoms = "Indefinido";
  let bos = "Sem quebra de estrutura recente";
  let choch = "Sem mudança de caráter identificada";

  if (hLen >= 2 && lLen >= 2) {
    const higherHighs = highs[hLen - 1] > highs[hLen - 2];
    const higherLows = lows[lLen - 1] > lows[lLen - 2];
    const lowerHighs = highs[hLen - 1] < highs[hLen - 2];
    const lowerLows = lows[lLen - 1] < lows[lLen - 2];

    if (higherHighs && higherLows) {
      topsBottoms = "Topos e fundos ascendentes — tendência de alta";
      bos = "BOS de alta confirmado";
    } else if (lowerHighs && lowerLows) {
      topsBottoms = "Topos e fundos descendentes — tendência de baixa";
      bos = "BOS de baixa confirmado";
    }
  }
  return { topsBottoms, bos, choch };
}

export function findSupportsResistances(klines, currentPrice) {
  const pivots = [];
  for (let i = 2; i < klines.length - 2; i++) {
    const h = klines[i].high, l = klines[i].low;
    if (h > klines[i - 1].high && h > klines[i - 2].high && h > klines[i + 1].high && h > klines[i + 2].high) pivots.push(h);
    if (l < klines[i - 1].low && l < klines[i - 2].low && l < klines[i + 1].low && l < klines[i + 2].low) pivots.push(l);
  }
  let supports = pivots.filter(p => p < currentPrice).sort((a, b) => b - a).slice(0, 3);
  let resistances = pivots.filter(p => p > currentPrice).sort((a, b) => a - b).slice(0, 3);
  if (supports.length === 0) supports = [currentPrice * 0.97, currentPrice * 0.94, currentPrice * 0.91];
  if (resistances.length === 0) resistances = [currentPrice * 1.03, currentPrice * 1.06, currentPrice * 1.09];
  return { supports, resistances };
}
