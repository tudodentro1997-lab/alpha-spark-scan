/**
 * Market Patterns, Manipulation Detection, Traps and Structural Analysis
 *
 * REGRAS GLOBAIS:
 * - Nenhum valor fixo como fallback (sem 75%, 5%, 0)
 * - Dados incompletos → retornar null
 * - Manipulação impacta score diretamente
 */

// ─────────────────────────────────────────────
// GUARDS de dados
// ─────────────────────────────────────────────
function assertKlines(klines, minLength = 30) {
  if (!klines || klines.length < minLength) return false;
  return klines.every(k =>
    typeof k.close === 'number' && isFinite(k.close) &&
    typeof k.open  === 'number' && isFinite(k.open)  &&
    typeof k.high  === 'number' && isFinite(k.high)  &&
    typeof k.low   === 'number' && isFinite(k.low)   &&
    typeof k.volume=== 'number' && isFinite(k.volume) && k.volume >= 0
  );
}

const fp = (price) => price >= 1 ? `$${price.toFixed(2)}` : `$${price.toFixed(6)}`;

// ─────────────────────────────────────────────
// PATTERN DETECTION
// ─────────────────────────────────────────────
export function detectPatterns(klines, rsi, macd) {
  if (!assertKlines(klines, 30)) return null;
  if (typeof rsi !== 'number' || !isFinite(rsi)) return null;
  if (!macd || typeof macd.histogram !== 'number' || !isFinite(macd.histogram)) return null;

  const patterns = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  const recentHigh = Math.max(...closes.slice(-20));
  const recentLow  = Math.min(...closes.slice(-20));
  const range = recentHigh - recentLow;
  const currentPrice = closes[last];

  if (currentPrice === 0) return null;

  const avgVolume   = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVolume = klines[last].volume;

  // Bandeira de Alta
  if (
    closes[last] > closes[last - 5] &&
    range / currentPrice < 0.05 &&
    macd.histogram > 0
  ) {
    // Confidence derivada de dados reais: força relativa do MACD normalizado
    const macdStrength = Math.abs(macd.histogram / currentPrice) * 10000;
    patterns.push({
      name: "Bandeira de Alta",
      type: "continuation",
      direction: "Long",
      confidence: Math.min(85, 60 + macdStrength),
      description: "Consolidação após impulso altista com momentum positivo no MACD."
    });
  }

  // Fundo Duplo
  const lows = klines.slice(-30).map(k => k.low);
  const minLow = Math.min(...lows);
  if (minLow === 0) return patterns.length > 0 ? patterns : null;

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

  // Possível OCO
  if (closes[last] < closes[last - 10] && rsi > 55 && macd.histogram < 0) {
    // Confidence derivada de: quão abaixo do topo e quão negativo o MACD
    const dropRatio = (closes[last - 10] - closes[last]) / closes[last - 10];
    const ocoCnf = Math.min(70, 40 + dropRatio * 300 + Math.abs(macd.histogram / currentPrice) * 5000);
    patterns.push({
      name: "Possível OCO",
      type: "reversal",
      direction: "Short",
      confidence: Math.round(ocoCnf),
      description: "Formação de topos descendentes com momentum negativo."
    });
  }

  // Triângulo Simétrico
  const highs20 = klines.slice(-20).map(k => k.high);
  const lows20  = klines.slice(-20).map(k => k.low);
  const highRange = (Math.max(...highs20) - Math.min(...highs20)) / currentPrice;
  const lowRange  = (Math.max(...lows20)  - Math.min(...lows20))  / currentPrice;
  if (highRange < 0.03 && lowRange < 0.03) {
    patterns.push({
      name: "Triângulo Simétrico",
      type: "continuation",
      direction: "Aguardar",
      confidence: Math.round(Math.min(75, 50 + (0.03 - highRange) * 1000)),
      description: "Compressão de preço. Aguardar rompimento com volume."
    });
  }

  // Explosão de Volume
  if (avgVolume > 0 && recentVolume > avgVolume * 2) {
    const priceDelta = Math.abs(closes[last] - closes[last - 1]) / closes[last - 1];
    if (priceDelta > 0.02) {
      const volRatio = recentVolume / avgVolume;
      patterns.push({
        name: "Explosão de Volume",
        type: "continuation",
        direction: closes[last] > closes[last - 1] ? "Long" : "Short",
        confidence: Math.round(Math.min(90, 60 + (volRatio - 2) * 10 + priceDelta * 200)),
        description: "Volume muito acima da média com candle de impulso forte."
      });
    }
  }

  return patterns.length > 0 ? patterns : null;
}

// ─────────────────────────────────────────────
// MANIPULATION ENGINE
// ─────────────────────────────────────────────
export function detectManipulationEngine(klines, currentSignal, supports, resistances) {
  if (!assertKlines(klines, 20)) return null;
  if (!supports || !resistances) return null;
  if (typeof currentSignal !== 'string') return null;

  let score = 0;
  let type = "Nenhuma";
  let justification = "Não foram detectados padrões claros de manipulação de mercado recentes.";
  let signal = currentSignal;

  const last = klines.length - 1;
  const candle = klines[last];
  const prevCandle = klines[last - 1];

  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  if (avgVol === 0) return null; // volume completamente zerado → dados inválidos

  const isLowVolume  = candle.volume < avgVol * 0.7;
  const isHighVolume = candle.volume > avgVol * 1.5;

  const body       = Math.abs(candle.close - candle.open) || 0.0001;
  const upperWick  = candle.high - Math.max(candle.close, candle.open);
  const lowerWick  = Math.min(candle.close, candle.open) - candle.low;

  const isStrongTopRejection    = upperWick > body * 2;
  const isStrongBottomRejection = lowerWick > body * 2;

  // Suporte/Resistência: usar dados reais, nunca estimar
  const rangeHigh = resistances[0] ?? null;
  const rangeLow  = supports[0]    ?? null;

  if (rangeHigh === null || rangeLow === null) {
    // Sem S/R calculados: só avaliamos padrão de pavio
    if (isStrongTopRejection) {
      score += 1;
      type = "Rejeição de Topo";
      justification = "Pavio superior expressivo detectado sem nível de resistência confirmado.";
    } else if (isStrongBottomRejection) {
      score += 1;
      type = "Rejeição de Fundo";
      justification = "Pavio inferior expressivo detectado sem nível de suporte confirmado.";
    }
  } else {
    const prevBrokeTop    = prevCandle.high >= rangeHigh;
    const prevBrokeBottom = prevCandle.low  <= rangeLow;
    const brokeTop    = candle.high >= rangeHigh || prevBrokeTop;
    const brokeBottom = candle.low  <= rangeLow  || prevBrokeBottom;

    // Fake Breakout
    if (brokeTop && candle.close <= rangeHigh && isLowVolume) {
      score += 2;
      type = "Fake Breakout";
      justification = "Violação de resistência sem volume. Ausência de engajamento institucional (compra falsa).";
    } else if (brokeBottom && candle.close >= rangeLow && isLowVolume) {
      score += 2;
      type = "Fake Breakout";
      justification = "Rompeu suporte sem pressão de volume. Venda a seco sem intenção direcional confirmada.";
    }

    // Liquidez Capturada (Stop Hunt)
    const recentHigh = Math.max(...klines.slice(-10).map(k => k.high));
    const recentLow  = Math.min(...klines.slice(-10).map(k => k.low));

    if (isStrongTopRejection && candle.high >= recentHigh * 0.998) {
      score += 2;
      type = "Liquidez Capturada";
      justification = "Pavio superior ≥2× o corpo exatamente no topo recente. Stop Hunt de Shorts detectado.";
    } else if (isStrongBottomRejection && candle.low <= recentLow * 1.002) {
      score += 2;
      type = "Liquidez Capturada";
      justification = "Pavio inferior no fundo recente. Stop Hunt de Longs detectado.";
    }

    // Bull Trap
    if (brokeTop && candle.close < rangeHigh && isStrongTopRejection) {
      score += 3;
      type = "Bull Trap";
      justification = "Rompimento de resistência seguido de recuo violento. Bull Trap clássica — compradores encurralados.";
      signal = "Short";
    }

    // Bear Trap
    if (brokeBottom && candle.close > rangeLow && isStrongBottomRejection) {
      score += 3;
      type = "Bear Trap";
      justification = "Rompeu suporte, varreu stops e retraiu. Bear Trap confirmada — Smart Money recomprou.";
      signal = "Long";
    }
  }

  // Volume alto amplifica qualquer manipulação detectada
  if (isHighVolume && score > 0) {
    score += 2;
    justification += " Volume institucional altíssimo reforça a manipulação.";
  }

  // Sem score → sem manipulação → sinal não alterado
  if (score === 0) {
    signal = currentSignal;
    return {
      detected: false,
      type: "Nenhuma",
      strength: "none",
      signal,
      probability: 0,
      justification,
      score: 0
    };
  }

  // Strength derivada do score real
  const strength = score >= 7 ? "high" : score >= 4 ? "medium" : "low";
  const probability = score >= 7 ? 85 : score >= 5 ? 65 : 40;

  return {
    detected: score >= 4,
    type,
    strength,
    signal,
    probability,
    justification,
    score
  };
}

// ─────────────────────────────────────────────
// TRAP DETECTION
// ─────────────────────────────────────────────
export function detectTraps(signal, adx, rsi, obvTrend, klines, macdHist) {
  if (!assertKlines(klines, 20)) return null;
  if (typeof signal !== 'string') return null;
  if (typeof rsi !== 'number' || !isFinite(rsi)) return null;
  if (typeof macdHist !== 'number' || !isFinite(macdHist)) return null;
  if (typeof adx !== 'number' || !isFinite(adx)) return null;

  const traps = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;

  if (avgVol === 0) return null;

  const priceDelta = Math.abs(closes[last] - closes[last - 1]) / closes[last - 1];

  if (klines[last].volume < avgVol * 0.5 && priceDelta > 0.015) {
    traps.push({ detected: true, type: "Falso rompimento", description: "Movimento de preço significativo com volume muito abaixo da média." });
  }

  if (macdHist !== null && ((signal === "Long" && macdHist < 0) || (signal === "Short" && macdHist > 0))) {
    traps.push({ detected: true, type: "Divergência MACD", description: "Sinal e MACD em direções opostas — divergência invalidante." });
  }

  if (rsi > 75 && signal === "Long")  traps.push({ detected: true, type: "Sobrecompra extrema",  description: "RSI em zona de sobrecompra extrema — alto risco de correção." });
  if (rsi < 25 && signal === "Short") traps.push({ detected: true, type: "Sobrevenda extrema",   description: "RSI em zona de sobrevenda extrema — possível bounce." });
  if (adx < 15 && obvTrend === "Estável") traps.push({ detected: true, type: "Região perigosa", description: "ADX baixo + OBV estável — desfavorável para operação." });

  return traps; // pode retornar array vazio (sem traps) — isso é dado válido
}

// ─────────────────────────────────────────────
// PRÉ-MOVIMENTO
// ─────────────────────────────────────────────
export function detectPreMovimento(klines, adx, bb, atr, obvTrend, rsi, currentPrice, emaShortAboveLong) {
  if (!assertKlines(klines, 20)) return null;
  if (typeof adx !== 'number' || !isFinite(adx)) return null;
  if (!bb || typeof bb.bandwidth !== 'number') return null;
  if (typeof atr !== 'number' || !isFinite(atr) || atr <= 0) return null;
  if (typeof currentPrice !== 'number' || currentPrice <= 0) return null;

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
  const low20  = Math.min(...recent20);
  const rangePct = ((high20 - low20) / currentPrice) * 100;

  if (rangePct < 3)  { score += 15; detalhes.push("Range estreito — acumulação"); }
  else if (rangePct < 5) { score += 8; detalhes.push("Range moderado — possível acumulação"); }

  const lows20  = klines.slice(-20).map(k => k.low);
  const minLow  = Math.min(...lows20);
  if (minLow > 0) {
    const touches = lows20.filter(l => Math.abs(l - minLow) / minLow < 0.005).length;
    if (touches >= 3) { score += 10; detalhes.push(`${touches} toques no suporte — pressão acumulada`); }
  }

  const avgVol   = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVol3 = klines.slice(-3).reduce((s, k) => s + k.volume, 0) / 3;
  if (avgVol > 0 && recentVol3 > avgVol * 1.3 && rangePct < 5) {
    score += 12; detalhes.push("Volume crescente em zona de compressão");
  }

  if (obvTrend === "Crescente")    { score += 8; detalhes.push("OBV crescente — acumulação de volume"); }
  else if (obvTrend === "Decrescente") { score += 5; detalhes.push("OBV decrescente — distribuição de volume"); }

  if (adx >= 18 && adx <= 25) { score += 10; detalhes.push("ADX subindo após compressão — início de tendência"); }

  const distToHigh = high20 !== low20 ? (high20 - currentPrice) / (high20 - low20) : 0.5;
  let direcaoProvavel = "LONG";
  if (obvTrend === "Decrescente" && !emaShortAboveLong) direcaoProvavel = "SHORT";
  else if (obvTrend === "Crescente" || emaShortAboveLong) direcaoProvavel = "LONG";
  else if (distToHigh > 0.5) direcaoProvavel = "SHORT";

  const ativo      = score >= 50;
  const intensidade = score >= 70 ? "ALTA" : score >= 50 ? "MÉDIA" : "BAIXA";
  const status      = score >= 70 ? "Breakout iminente" : score >= 50 ? "Atenção" : "Sem sinais";

  return { ativo, score: Math.min(100, score), direcaoProvavel, intensidade, status, detalhes };
}

// ─────────────────────────────────────────────
// MOVIMENTO CONFIRMADO
// ─────────────────────────────────────────────
export function detectConfirmedMovement(klines, adx, obvTrend, currentPrice, supports, resistances, emaShortAboveLong) {
  if (!assertKlines(klines, 20)) return null;
  if (typeof adx !== 'number' || !isFinite(adx)) return null;
  if (typeof currentPrice !== 'number' || currentPrice <= 0) return null;

  let score = 0;
  const detalhes = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  const avgVol    = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVol = klines[last].volume;

  const high20 = Math.max(...klines.slice(-20).map(k => k.high));
  const low20  = Math.min(...klines.slice(-20).map(k => k.low));
  const candleRange = klines[last].high - klines[last].low;
  const bodyRatio = candleRange > 0
    ? Math.abs(klines[last].close - klines[last].open) / candleRange
    : 0;

  if (closes[last] > high20 && bodyRatio > 0.5) {
    score += 30; detalhes.push("Rompimento de alta confirmado");
  } else if (closes[last] < low20 && bodyRatio > 0.5) {
    score += 30; detalhes.push("Rompimento de baixa confirmado");
  }

  if (avgVol > 0 && recentVol >= avgVol * 1.5) {
    score += 15; detalhes.push("Volume confirmando movimento");
  }

  if (adx >= 25) { score += 12; detalhes.push("Tendência confirmada por ADX"); }

  const direcao = closes[last] > closes[last - 1] && emaShortAboveLong ? "LONG" : "SHORT";
  const ativo = score >= 60;

  return { ativo, score: Math.min(100, score), direcao, status: ativo ? "Movimento confirmado" : "Sem movimento", detalhes };
}

// ─────────────────────────────────────────────
// ESTRUTURA DE MERCADO
// ─────────────────────────────────────────────
export function detectMarketStructure(klines) {
  if (!assertKlines(klines, 10)) return null;

  const highs = [];
  const lows  = [];
  for (let i = 2; i < klines.length - 2; i++) {
    if (
      klines[i].high > klines[i-1].high && klines[i].high > klines[i-2].high &&
      klines[i].high > klines[i+1].high && klines[i].high > klines[i+2].high
    ) highs.push(klines[i].high);

    if (
      klines[i].low < klines[i-1].low && klines[i].low < klines[i-2].low &&
      klines[i].low < klines[i+1].low && klines[i].low < klines[i+2].low
    ) lows.push(klines[i].low);
  }

  let topsBottoms = "Indefinido";
  let bos   = "Sem quebra de estrutura recente";
  let choch = "Sem mudança de caráter identificada";

  const hLen = highs.length;
  const lLen = lows.length;

  if (hLen >= 2 && lLen >= 2) {
    const higherHighs = highs[hLen-1] > highs[hLen-2];
    const higherLows  = lows[lLen-1]  > lows[lLen-2];
    const lowerHighs  = highs[hLen-1] < highs[hLen-2];
    const lowerLows   = lows[lLen-1]  < lows[lLen-2];

    if (higherHighs && higherLows)  { topsBottoms = "Topos e fundos ascendentes — tendência de alta"; bos = "BOS de alta confirmado"; }
    else if (lowerHighs && lowerLows) { topsBottoms = "Topos e fundos descendentes — tendência de baixa"; bos = "BOS de baixa confirmado"; }
    else if (higherLows && lowerHighs) { topsBottoms = "Convergência — triângulo simétrico possível"; }
    else if (lowerLows && higherHighs) { topsBottoms = "Expansão de range — mercado volátil"; }

    // CHoCH: última variação inverte estrutura
    if (hLen >= 3 && lLen >= 3) {
      const prevBull = highs[hLen-2] > highs[hLen-3] && lows[lLen-2] > lows[lLen-3];
      const prevBear = highs[hLen-2] < highs[hLen-3] && lows[lLen-2] < lows[lLen-3];
      if (prevBull && lowerHighs && lowerLows) choch = "CHoCH de Baixa — estrutura de alta quebrada";
      if (prevBear && higherHighs && higherLows) choch = "CHoCH de Alta — estrutura de baixa quebrada";
    }
  }

  return { topsBottoms, bos, choch };
}

// ─────────────────────────────────────────────
// SUPORTES E RESISTÊNCIAS
// ─────────────────────────────────────────────
export function findSupportsResistances(klines, currentPrice) {
  if (!assertKlines(klines, 10)) return null;
  if (typeof currentPrice !== 'number' || currentPrice <= 0) return null;

  const pivots = [];
  for (let i = 2; i < klines.length - 2; i++) {
    const h = klines[i].high, l = klines[i].low;
    if (h > klines[i-1].high && h > klines[i-2].high && h > klines[i+1].high && h > klines[i+2].high) pivots.push(h);
    if (l < klines[i-1].low  && l < klines[i-2].low  && l < klines[i+1].low  && l < klines[i+2].low)  pivots.push(l);
  }

  const supports    = pivots.filter(p => p < currentPrice).sort((a,b) => b-a).slice(0,3);
  const resistances = pivots.filter(p => p > currentPrice).sort((a,b) => a-b).slice(0,3);

  // ❌ SEM FALLBACK — se não há pivôs, retorna listas vazias
  // O chamador decide se aborta ou não
  return { supports, resistances };
}
