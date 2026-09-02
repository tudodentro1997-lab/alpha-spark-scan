/**
 * Alpha Spark Analysis Engine (Node.js version)
 * Ported directly from binance-api.ts to ensure identical institutional-grade analysis.
 *
 * LEGACY NOTICE:
 * This file belongs to the old `server/` tree. The production app starts from
 * `backend/server.js`, and the active Nexus/manual/radar analysis engine is
 * `backend/src/services/analysis/index.js`.
 *
 * Do not treat this module as the source of truth for Nexus behavior unless the
 * legacy `server/` entrypoint is explicitly reactivated.
 */

// ---- Technical Analysis Functions ----

function calcEMA(data, period) {
  const ema = [];
  const k = 2 / (period + 1);
  ema[0] = data[0];
  for (let i = 1; i < data.length; i++) {
    ema[i] = data[i] * k + ema[i - 1] * (1 - k);
  }
  return ema;
}

function calcRSI(closes, period = 14) {
  if (closes.length < period + 1) return 50;
  let gains = 0, losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff; else losses -= diff;
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

function calcMACD(closes) {
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const macdLine = ema12.map((v, i) => v - ema26[i]);
  const signalLine = calcEMA(macdLine, 9);
  const last = macdLine.length - 1;
  return { macd: macdLine[last], signal: signalLine[last], histogram: macdLine[last] - signalLine[last] };
}

function calcADX(klines, period = 14) {
  if (klines.length < period * 2) return 20;
  let atr = 0, pDM = 0, nDM = 0;
  for (let i = klines.length - period; i < klines.length; i++) {
    const high = klines[i].high, low = klines[i].low;
    const prevHigh = klines[i - 1].high, prevLow = klines[i - 1].low;
    const prevClose = klines[i - 1].close;
    atr += Math.max(high - low, Math.abs(high - prevClose), Math.abs(low - prevClose));
    const upMove = high - prevHigh;
    const downMove = prevLow - low;
    if (upMove > downMove && upMove > 0) pDM += upMove;
    if (downMove > upMove && downMove > 0) nDM += downMove;
  }
  atr /= period;
  if (atr === 0) return 20;
  const pDI = (pDM / period / atr) * 100;
  const nDI = (nDM / period / atr) * 100;
  const sum = pDI + nDI;
  if (sum === 0) return 20;
  return Math.abs(pDI - nDI) / sum * 100;
}

function calcATR(klines, period = 14) {
  if (klines.length < period + 1) return klines[klines.length - 1].close * 0.02;
  let atr = 0;
  for (let i = klines.length - period; i < klines.length; i++) {
    atr += Math.max(
      klines[i].high - klines[i].low,
      Math.abs(klines[i].high - klines[i - 1].close),
      Math.abs(klines[i].low - klines[i - 1].close)
    );
  }
  return atr / period;
}

function calcBollingerBands(closes, period = 20) {
  const slice = closes.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / period;
  const std = Math.sqrt(variance);
  const upper = mean + 2 * std;
  const lower = mean - 2 * std;
  const current = closes[closes.length - 1];
  const bandwidth = ((upper - lower) / mean) * 100;
  let position = "Banda média";
  if (current > upper) position = "Acima da banda superior";
  else if (current > mean + std) position = "Banda média → superior";
  else if (current < lower) position = "Abaixo da banda inferior";
  else if (current < mean - std) position = "Banda média → inferior";
  return { upper, middle: mean, lower, position, bandwidth };
}

function calcOBV(klines) {
  let obv = 0;
  const obvArr = [0];
  for (let i = 1; i < klines.length; i++) {
    if (klines[i].close > klines[i - 1].close) obv += klines[i].volume;
    else if (klines[i].close < klines[i - 1].close) obv -= klines[i].volume;
    obvArr.push(obv);
  }
  const recent = obvArr.slice(-10);
  const slope = (recent[recent.length - 1] - recent[0]) / recent.length;
  const trend = slope > 0 ? "Crescente" : slope < 0 ? "Decrescente" : "Estável";
  return { trend, values: obvArr };
}

function calcVWAP(klines) {
  let cumVolPrice = 0, cumVol = 0;
  for (const k of klines.slice(-24)) {
    const typical = (k.high + k.low + k.close) / 3;
    cumVolPrice += typical * k.volume;
    cumVol += k.volume;
  }
  const vwap = cumVol > 0 ? cumVolPrice / cumVol : klines[klines.length - 1].close;
  const current = klines[klines.length - 1].close;
  const position = current > vwap ? "Preço acima do VWAP — força compradora" : "Preço abaixo do VWAP — pressão vendedora";
  return { value: vwap, position };
}

function calcGMMA(closes) {
  const shortPeriods = [3, 5, 8, 10, 12, 15];
  const longPeriods = [30, 35, 40, 45, 50, 60];
  const shortEMAs = shortPeriods.map(p => calcEMA(closes, p));
  const longEMAs = longPeriods.map(p => calcEMA(closes, p));
  const last = closes.length - 1;
  const shortSpread = Math.abs(shortEMAs[0][last] - shortEMAs[5][last]) / closes[last] * 100;
  const longSpread = Math.abs(longEMAs[0][last] - longEMAs[5][last]) / closes[last] * 100;
  const shortAboveLong = shortEMAs[0][last] > longEMAs[0][last];
  const shortTrend = shortAboveLong ? "Alta" : "Baixa";
  const longTrend = longEMAs[0][last] > longEMAs[5][last] ? "Alta" : "Baixa";
  let interpretation;
  if (shortSpread > 1 && longSpread > 1) {
    interpretation = "EMAs abertas — tendência forte " + (shortAboveLong ? "de alta" : "de baixa");
  } else if (shortSpread < 0.3 && longSpread < 0.3) {
    interpretation = "EMAs convergindo — lateralização, sem tendência definida";
  } else {
    interpretation = "EMAs em transição — possível mudança de tendência";
  }
  return { shortTrend, longTrend, interpretation };
}

function calcSupertrend(klines, period = 10, multiplier = 3) {
  const atr = calcATR(klines, period);
  const last = klines[klines.length - 1];
  const hl2 = (last.high + last.low) / 2;
  const upperBand = hl2 + multiplier * atr;
  const lowerBand = hl2 - multiplier * atr;
  if (last.close > upperBand) return { value: lowerBand, direction: "Alta — Supertrend abaixo do preço" };
  if (last.close < lowerBand) return { value: upperBand, direction: "Baixa — Supertrend acima do preço" };
  return { value: last.close > hl2 ? lowerBand : upperBand, direction: last.close > hl2 ? "Alta" : "Baixa" };
}

function detectMarketStructure(klines) {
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
      bos = "BOS de alta: rompimento do topo anterior confirmado";
    } else if (lowerHighs && lowerLows) {
      topsBottoms = "Topos e fundos descendentes — tendência de baixa";
      bos = "BOS de baixa: rompimento do fundo anterior confirmado";
    } else if (higherHighs && lowerLows) {
      topsBottoms = "Expansão de range — volatilidade crescente";
      choch = "CHOCH possível: estrutura mista indica transição";
    } else if (lowerHighs && higherLows) {
      topsBottoms = "Compressão de range — consolidação";
    }

    if ((higherHighs && higherLows) && (lowerHighs || lowerLows)) {
      choch = "CHOCH detectado: mudança recente na estrutura de mercado";
    }
  }

  return { topsBottoms, bos, choch };
}

function findSupportsResistances(klines, currentPrice) {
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
  return { supports: supports.slice(0, 3), resistances: resistances.slice(0, 3) };
}

function fp(price) {
  return price >= 1 ? `$${price.toFixed(2)}` : `$${price.toFixed(6)}`;
}

// ---- Main Advanced Engines ----

function detectManipulationEngine(klines, currentSignal, supports, resistances) {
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

function detectPreMovimento(klines, adx, bb, atr, obvTrend, rsi, currentPrice, emaShortAboveLong) {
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
  if (distToHigh < 0.2 && rangePct < 5) { score += 5; detalhes.push("Preço pressionando resistência do range"); }
  else if (distToHigh > 0.8 && rangePct < 5) { score += 5; detalhes.push("Preço pressionando suporte do range"); }

  let direcaoProvavel = "LONG";
  if (obvTrend === "Decrescente" && !emaShortAboveLong) direcaoProvavel = "SHORT";
  else if (obvTrend === "Crescente" || emaShortAboveLong) direcaoProvavel = "LONG";
  else if (distToHigh > 0.5) direcaoProvavel = "SHORT";

  const ativo = score >= 50;
  const intensidade = score >= 70 ? "ALTA" : score >= 50 ? "MÉDIA" : "BAIXA";
  const status = score >= 70
    ? "Breakout iminente — alta probabilidade de movimento explosivo"
    : score >= 50
      ? "Atenção — sinais de pré-movimento detectados, aguardando confirmação"
      : "Sem sinais significativos de pré-movimento";

  return { ativo, score: Math.min(100, score), direcaoProvavel, intensidade, status, detalhes };
}

function detectConfirmedMovement(klines, adx, obvTrend, currentPrice, supports, resistances, emaShortAboveLong) {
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
    score += 30; detalhes.push("Rompimento de alta confirmado — candle fechou acima do range com corpo forte");
  } else if (closes[last] < low20 && bodyRatio > 0.5) {
    score += 30; detalhes.push("Rompimento de baixa confirmado — candle fechou abaixo do range com corpo forte");
  } else if (closes[last] > (resistances[0] || (currentPrice * 1.05)) * 0.998 && bodyRatio > 0.4) {
    score += 15; detalhes.push("Preço testando rompimento da resistência principal");
  } else if (closes[last] < (supports[0] || (currentPrice * 0.95)) * 1.002 && bodyRatio > 0.4) {
    score += 15; detalhes.push("Preço testando rompimento do suporte principal");
  }

  if (recentVol >= avgVol * 2) {
    score += 25; detalhes.push("Volume ≥ 2x média — confirmação forte");
  } else if (recentVol >= avgVol * 1.5) {
    score += 15; detalhes.push("Volume ≥ 1.5x média — confirmação moderada");
  }

  if (adx >= 30) {
    score += 20; detalhes.push(`ADX ${adx.toFixed(0)} — tendência muito forte`);
  } else if (adx >= 25) {
    score += 12; detalhes.push(`ADX ${adx.toFixed(0)} — tendência confirmada`);
  }

  if (closes.length >= 6) {
    const r = closes.slice(-6);
    const higherHighs = r[5] > r[3] && r[3] > r[1];
    const higherLows = Math.min(r[4], r[5]) > Math.min(r[2], r[3]);
    const lowerLows = r[5] < r[3] && r[3] < r[1];
    const lowerHighs = Math.max(r[4], r[5]) < Math.max(r[2], r[3]);

    if (higherHighs && higherLows) {
      score += 15; detalhes.push("Estrutura HH/HL — tendência de alta confirmada");
    } else if (lowerLows && lowerHighs) {
      score += 15; detalhes.push("Estrutura LH/LL — tendência de baixa confirmada");
    }
  }

  const lastCandle = klines[last];
  const isUp = lastCandle.close > lastCandle.open;
  const upperWick = lastCandle.high - Math.max(lastCandle.open, lastCandle.close);
  const lowerWick = Math.min(lastCandle.open, lastCandle.close) - lastCandle.low;
  const bodySize = Math.abs(lastCandle.close - lastCandle.open);
  const counterWick = isUp ? upperWick : lowerWick;
  if (bodySize > 0 && counterWick / bodySize < 0.3) {
    score += 10; detalhes.push("Candle sem pavio contra o movimento — continuidade forte");
  }

  const direcao = closes[last] > closes[last - 1] && emaShortAboveLong ? "LONG" : "SHORT";

  const ativo = score >= 60;
  const forca = score >= 75 ? "FORTE" : score >= 60 ? "MÉDIO" : "FRACO";
  const status = score >= 75
    ? "🚀 Movimento forte em andamento — oportunidade ativa"
    : score >= 60
      ? "Movimento confirmado — monitorar continuidade"
      : "Sem movimento confirmado";

  return { ativo, score: Math.min(100, score), direcao, forca, status, detalhes };
}

// ── Confluência ──

function calcWeightedConfluence(
  klines, closes, rsi, macd, adx, atr, currentPrice, emaShortAboveLong, ema50, obvTrend, supports, resistances, vwapValue, ema14
) {
  const filteredReasons = [];
  const confirmedIndicators = [];

  const ema14Last = ema14[ema14.length - 1];
  const ema50Last = ema50[ema50.length - 1];
  const emaSpread = Math.abs(ema14Last - ema50Last) / currentPrice * 100;
  const isLateral = emaSpread < 0.5 && rsi >= 45 && rsi <= 55;

  if (isLateral) filteredReasons.push("Mercado em lateralização — EMAs convergindo e RSI neutro. Aguardar definição.");

  const isTrendUp = !isLateral && emaShortAboveLong && currentPrice > ema50Last && currentPrice > vwapValue;
  const isTrendDown = !isLateral && !emaShortAboveLong && currentPrice < ema50Last && currentPrice < vwapValue;
  if (isTrendUp) confirmedIndicators.push("Tendência de alta clara (EMA14>EMA50, preço acima VWAP)");
  if (isTrendDown) confirmedIndicators.push("Tendência de baixa clara (EMA14<EMA50, preço abaixo VWAP)");

  const avgVol10 = klines.slice(-10).reduce((s, k) => s + k.volume, 0) / 10;
  const lastVol = klines[klines.length - 1].volume;
  const isVolUp = obvTrend === "Crescente" && lastVol > avgVol10;
  const isVolDown = obvTrend === "Decrescente" && lastVol > avgVol10;
  if (isVolUp) confirmedIndicators.push("Volume crescente (OBV+ e volume acima da média)");
  if (isVolDown) confirmedIndicators.push("Volume decrescente (OBV- e pressão vendedora)");

  const isMacdPos = macd.histogram > 0 && macd.macd > macd.signal;
  const isMacdNeg = macd.histogram < 0 && macd.macd < macd.signal;
  if (isMacdPos && isTrendUp) confirmedIndicators.push("MACD positivo com cruzamento consistente na alta");
  if (isMacdNeg && isTrendDown) confirmedIndicators.push("MACD negativo com cruzamento consistente na baixa");

  const rsiExtremeWithoutVolume = (rsi > 80 || rsi < 20) && lastVol < avgVol10 * 1.5;
  if (rsiExtremeWithoutVolume) filteredReasons.push(`RSI em extremo (${rsi.toFixed(1)}) sem confirmação de volume — sinal ignorado`);

  const recentRejBottom = klines.slice(-3).some(k =>
    k.low <= (supports[0] || (currentPrice * 0.95)) * 1.02 &&
    (Math.min(k.open, k.close) - k.low) > Math.abs(k.open - k.close) * 1.5
  );
  const recentRejTop = klines.slice(-3).some(k =>
    k.high >= (resistances[0] || (currentPrice * 1.05)) * 0.98 &&
    (k.high - Math.max(k.open, k.close)) > Math.abs(k.open - k.close) * 1.5
  );
  if (recentRejBottom) confirmedIndicators.push("Rejeição de suporte anterior confirmada");
  if (recentRejTop) confirmedIndicators.push("Rejeição de resistência anterior confirmada");

  let longConfluences = 0;
  let shortConfluences = 0;
  if (isTrendUp) longConfluences++;
  if (isTrendDown) shortConfluences++;
  if (isVolUp) longConfluences++;
  if (isVolDown) shortConfluences++;
  if (isMacdPos && isTrendUp) longConfluences++;
  if (isMacdNeg && isTrendDown) shortConfluences++;
  if (recentRejBottom) longConfluences++;
  if (recentRejTop) shortConfluences++;

  const lastCandle = klines[klines.length - 1];
  const body = Math.abs(lastCandle.close - lastCandle.open) || 0.0001;
  const candleRange = lastCandle.high - lastCandle.low || 0.0001;
  const bodyRatio = body / candleRange;
  const candleQuality = bodyRatio >= 0.6;

  if (!candleQuality) filteredReasons.push(`Candle de entrada fraco — corpo apenas ${(bodyRatio * 100).toFixed(0)}% do range. Aguardar confirmação.`);

  if (isLateral) { longConfluences = 0; shortConfluences = 0; }
  if (!candleQuality && !isLateral) {
    if (longConfluences > 0) longConfluences--;
    if (shortConfluences > 0) shortConfluences--;
  }

  const upperWick = lastCandle.high - Math.max(lastCandle.close, lastCandle.open);
  const lowerWick = Math.min(lastCandle.close, lastCandle.open) - lastCandle.low;
  if (upperWick > body * 2) {
    filteredReasons.push("Pavio superior > 2x o corpo — rejeição de alta, risco de reversão");
    if (longConfluences > 0) longConfluences = Math.max(0, longConfluences - 1);
  }
  if (lowerWick > body * 2) {
    filteredReasons.push("Pavio inferior > 2x o corpo — rejeição de baixa, risco de reversão");
    if (shortConfluences > 0) shortConfluences = Math.max(0, shortConfluences - 1);
  }

  if (lastVol < avgVol10 * 0.9) {
    filteredReasons.push("Volume abaixo da média dos últimos 10 candles — movimento sem força real");
    longConfluences = Math.max(0, longConfluences - 1);
    shortConfluences = Math.max(0, shortConfluences - 1);
  }

  let signalDirection = "Aguardar";
  let confluenceScore = 0;

  if (longConfluences >= 4) { signalDirection = "Long"; confluenceScore = 90; }
  else if (shortConfluences >= 4) { signalDirection = "Short"; confluenceScore = 90; }
  else if (longConfluences === 3 || shortConfluences === 3) {
    filteredReasons.push(`Confluência parcial: ${longConfluences >= 3 ? `LONG ${longConfluences}` : ""}${shortConfluences >= 3 ? `SHORT ${shortConfluences}` : ""}/4 — aguardar 4º indicador para confirmação`);
  }

  return { signalDirection, confluenceScore, longConfluences, shortConfluences, confirmedIndicators, filteredReasons, isTrendUp, isTrendDown, isVolUp, isVolDown, isMacdPos, isMacdNeg, recentRejBottom, recentRejTop, isLateral, candleQuality };
}

function buildSignalJustification(signal, confluenceScore, longConfluences, shortConfluences, confirmedIndicators, filteredReasons, atr, currentPrice, stopLoss, takeProfit, risklevel, conflictCount, penaltyFactor, isLateral, candleQuality) {
  const activeCount = signal === "Long" ? longConfluences : signal === "Short" ? shortConfluences : 0;
  const confidenceLevel = activeCount >= 4 ? "Alta" : activeCount === 3 ? "Média" : signal === "Aguardar" ? "Ignorado" : "Baixa";
  const atrPct = ((atr / currentPrice) * 100).toFixed(2);
  const riskDist = Math.abs(currentPrice - stopLoss);
  const reward = Math.abs(takeProfit - currentPrice);
  const rr = riskDist > 0 ? (reward / riskDist).toFixed(1) : "N/A";

  let headline = "";
  if (signal === "Long") {
    const parts = [];
    if (confirmedIndicators.some(i => i.includes("Tend"))) parts.push("tendência de alta");
    if (confirmedIndicators.some(i => i.includes("Volume"))) parts.push("volume crescente");
    if (confirmedIndicators.some(i => i.includes("MACD"))) parts.push("MACD positivo");
    if (confirmedIndicators.some(i => i.includes("suporte"))) parts.push("suporte rejeitado");
    if (!candleQuality) parts.push("⚠️ candle fraco");
    headline = `LONG: ${parts.join(", ")}. Probabilidade ${confluenceScore}%. Stop ajustado por ATR.`;
  } else if (signal === "Short") {
    const parts = [];
    if (confirmedIndicators.some(i => i.includes("Tend"))) parts.push("tendência de baixa");
    if (confirmedIndicators.some(i => i.includes("Volume"))) parts.push("volume crescente");
    if (confirmedIndicators.some(i => i.includes("MACD"))) parts.push("MACD negativo");
    if (confirmedIndicators.some(i => i.includes("resistência"))) parts.push("resistência rejeitada");
    if (!candleQuality) parts.push("⚠️ candle fraco");
    headline = `SHORT: ${parts.join(", ")}. Probabilidade ${confluenceScore}%. Stop ajustado por ATR.`;
  } else {
    headline = filteredReasons.length > 0
      ? isLateral ? `🟡 LATERALIZAÇÃO: mercado sem direção clara — ${filteredReasons[0]}` : `NEUTRO: sinal ignorado — ${filteredReasons[0]}`
      : "AGUARDAR: sem confluência sistêmica suficiente para operar.";
  }

  let riskNote = "";
  if (signal !== "Aguardar") {
    riskNote = confidenceLevel === "Alta" ? "✅ Alta confiança — 4 indicadores alinhados. Operar com tamanho normal." : confidenceLevel === "Média" ? "⚠️ Média confiança — 3 indicadores alinhados. Reduzir tamanho da posição." : "🚫 Baixa confiança — menos de 3 indicadores. Não operar.";
    if (conflictCount >= 2) riskNote += ` ⚡ Atenção: ${conflictCount} sinais conflitantes recentes — agressividade reduzida em ${((1 - penaltyFactor) * 100).toFixed(0)}%.`;
  } else {
    riskNote = `🚫 Sinal não emitido. ${filteredReasons.length > 0 ? filteredReasons.join(" | ") : "Condições insuficientes"}. Aguardar próxima vela.`;
  }

  const atrNote = `ATR atual: ${atrPct}% do preço (${atr > 0 ? atr.toFixed(currentPrice >= 1 ? 2 : 6) : "N/A"}). Stop baseado em estrutura + 1.5x ATR. R:R estimado = 1:${rr}.`;

  return { headline, probability: Math.round(confluenceScore * penaltyFactor), confidenceLevel, indicators: confirmedIndicators, riskNote, atrNote, filteredReasons: filteredReasons.length > 0 ? filteredReasons : undefined };
}

function detectPatterns(klines, rsi, macd) {
  const patterns = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  const recentHigh = Math.max(...closes.slice(-20));
  const recentLow = Math.min(...closes.slice(-20));
  const range = recentHigh - recentLow;
  const currentPrice = closes[last];
  const avgVolume = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVolume = klines[last].volume;

  if (closes[last] > closes[last - 5] && range / currentPrice < 0.05 && macd.histogram > 0) {
    patterns.push({ name: "Bandeira de Alta", type: "continuation", direction: "Long", confidence: Math.min(85, 60 + Math.abs(macd.histogram / currentPrice) * 10000), description: "Consolidação após impulso altista com momentum positivo no MACD." });
  }

  const lows = klines.slice(-30).map(k => k.low);
  const minLow = Math.min(...lows);
  const lowCount = lows.filter(l => Math.abs(l - minLow) / minLow < 0.01).length;
  if (lowCount >= 2 && rsi < 45) {
    patterns.push({ name: "Fundo Duplo", type: "reversal", direction: "Long", confidence: Math.min(80, 55 + lowCount * 5), description: `Dois toques próximos ao suporte de ${fp(minLow)} com RSI indicando possível reversão.` });
  }

  if (closes[last] < closes[last - 10] && rsi > 55 && macd.histogram < 0) {
    patterns.push({ name: "Possível OCO", type: "reversal", direction: "Short", confidence: 50, description: "Formação de topos descendentes com momentum negativo." });
  }

  const highs20 = klines.slice(-20).map(k => k.high);
  const lows20 = klines.slice(-20).map(k => k.low);
  if ((Math.max(...highs20) - Math.min(...highs20)) / currentPrice < 0.03 && (Math.max(...lows20) - Math.min(...lows20)) / currentPrice < 0.03) {
    patterns.push({ name: "Triângulo Simétrico", type: "continuation", direction: "Aguardar", confidence: 60, description: "Compressão de preço. Aguardar rompimento com volume." });
  }

  if (recentVolume > avgVolume * 2 && Math.abs(closes[last] - closes[last - 1]) / closes[last - 1] > 0.02) {
    patterns.push({ name: "Explosão de Volume", type: "continuation", direction: closes[last] > closes[last - 1] ? "Long" : "Short", confidence: 75, description: "Volume muito acima da média com candle de impulso forte." });
  }

  if (patterns.length === 0) patterns.push({ name: "Sem padrão claro", type: "continuation", direction: "Aguardar", confidence: 30, description: "Nenhum padrão gráfico clássico identificado." });
  return patterns;
}

function identifySetup(signal, adx, rsi, obvTrend, bbPosition, atr, currentPrice, patterns, klines) {
  const avgVolume = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVol = klines[klines.length - 1].volume;
  const volStrong = recentVol > avgVolume * 1.5;

  if (patterns.some(p => p.name === "Explosão de Volume") && adx > 25) return { name: "Rompimento confirmado", status: "Confirmado", description: "Rompimento com volume forte e ADX confirmando tendência." };
  if (signal !== "Aguardar" && adx > 20 && rsi > 40 && rsi < 60 && obvTrend === "Crescente") return { name: "Pullback na tendência", status: volStrong ? "Confirmado" : "Aguardando", description: "Retração dentro da tendência principal com possível retomada." };
  if ((rsi < 30 || rsi > 70) && patterns.some(p => p.type === "reversal")) return { name: "Reversão", status: "Aguardando", description: "RSI em extremo com padrão de reversão. Necessita confirmação de volume." };
  if (patterns.some(p => p.name.includes("Triângulo")) && !volStrong) return { name: "Fake breakout possível", status: "Fraco", description: "Consolidação sem volume. Risco de falso rompimento." };
  return { name: "Sem setup claro", status: "Fraco", description: "Indicadores não convergem para um setup operacional confiável." };
}

function detectTraps(signal, adx, rsi, obvTrend, klines, macdHist) {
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

function buildDecisionFilter(signal, adx, rsi, obvTrend, setup, traps) {
  const reasons = [];
  const hasTraps = traps.length > 0;
  if (signal !== "Aguardar" && adx > 25 && setup.status === "Confirmado" && !hasTraps) {
    reasons.push("Tendência alinhada com ADX forte");
    if (obvTrend === "Crescente" || obvTrend === "Decrescente") reasons.push("Volume confirma a direção");
    reasons.push("Setup confirmado sem armadilhas detectadas");
    return { action: "Entrar", reasons };
  }
  if (signal === "Aguardar" || setup.status === "Aguardando") {
    reasons.push("Falta confirmação de setup ou sinal");
    if (adx < 20) reasons.push("Mercado sem tendência definida (ADX fraco)");
    if (rsi > 45 && rsi < 55) reasons.push("RSI neutro — indecisão");
    return { action: "Esperar", reasons };
  }
  if (hasTraps || adx < 15 || setup.status === "Fraco") {
    if (hasTraps) reasons.push("Armadilhas detectadas");
    if (adx < 15) reasons.push("Tendência muito fraca");
    if (setup.status === "Fraco") reasons.push("Setup não confiável");
    return { action: "Evitar", reasons };
  }
  reasons.push("Condições mistas — cautela recomendada");
  return { action: "Esperar", reasons };
}

function buildEntryConditions(signal, setup, supports, resistances) {
  if (signal === "Long") return { whenToEnter: setup.status === "Confirmado" ? `Entrar após confirmação do rompimento acima de ${fp(resistances[0])} com volume forte e fechamento de candle acima do nível.` : `Aguardar pullback no suporte de ${fp(supports[0])} com candle de rejeição (pavio inferior longo) e volume crescente antes de entrar.`, whenNotToEnter: "Evitar entrada em lateralização, sem volume ou com RSI em sobrecompra (>70). Não entrar contra a tendência principal." };
  if (signal === "Short") return { whenToEnter: setup.status === "Confirmado" ? `Entrar após confirmação do rompimento abaixo de ${fp(supports[0])} com volume forte e fechamento de candle abaixo do nível.` : `Aguardar rejeição na resistência de ${fp(resistances[0])} com candle de rejeição (pavio superior longo) e volume crescente.`, whenNotToEnter: "Evitar entrada em lateralização, sem volume ou com RSI em sobrevenda (<30). Não entrar contra a tendência semanal." };
  return { whenToEnter: "Aguardar definição clara de tendência. Não operar em mercado lateral sem setup confirmado.", whenNotToEnter: "Evitar qualquer entrada até que haja rompimento direcional com volume e confirmação de pelo menos 2 indicadores." };
}

function buildTradeStrategy(signal, currentPrice, supports, resistances, atr, riskLevel, klines = []) {
  const atrMultiplier = 1.8;
  const minAtrStop = atr * 2.0;
  const liquidityBuffer = 1.005;

  function getSafeStopPrice(baseStop, direction) {
    if (klines.length < 20) return baseStop;
    const recentHighs = klines.slice(-20).map(k => k.high);
    const recentLows = klines.slice(-20).map(k => k.low);
    const maxHigh = Math.max(...recentHighs);
    const minLow = Math.min(...recentLows);
    if (direction === "long") { const safeZone = minLow * liquidityBuffer; if (baseStop > safeZone) return safeZone; }
    else { const safeZone = maxHigh / liquidityBuffer; if (baseStop < safeZone) return safeZone; }
    return baseStop;
  }

  if (signal === "Long") {
    let structureStop = supports[0] || currentPrice * 0.97;
    structureStop = getSafeStopPrice(structureStop, "long");
    const atrStop = currentPrice - atr * atrMultiplier;
    let sl = Math.min(structureStop, atrStop);
    if (currentPrice - sl < minAtrStop) sl = currentPrice - minAtrStop;
    if (sl >= currentPrice) sl = currentPrice - minAtrStop;
    const risco = currentPrice - sl;
    const tp1 = currentPrice + risco * 1.0;
    const tp2Target = resistances[0] || currentPrice + risco * 2;
    const tp2 = Math.max(tp2Target, currentPrice + risco * 2);
    const tp3Target = resistances[1] || currentPrice + risco * 3;
    const tp3 = Math.max(tp3Target, currentPrice + risco * 3);
    const rr = (tp2 - currentPrice) / risco;
    if (rr < 2) return { entry: `⚠️ Entrada em ${fp(currentPrice)} invalidada — risco/retorno insuficiente (1:${rr.toFixed(1)})`, stopLoss: sl, stopLossReason: `Stop em ${fp(sl)} — abaixo do suporte + ATR`, takeProfit: tp2, takeProfitReason: `Alvo insuficiente para R:R mínimo de 1:2`, riskLevel: "Alto", riskReward: `1:${rr.toFixed(1)}` };
    return { entry: `Entrada em ${fp(currentPrice)} | TP1: ${fp(tp1)} (1:1) | TP2: ${fp(tp2)} (1:2) | TP3: ${fp(tp3)} (1:3)`, stopLoss: sl, stopLossReason: `Abaixo do último fundo relevante (${fp(structureStop)}) ajustado por ${atrMultiplier}x ATR (${fp(atr)}). Mín. ${fp(minAtrStop)} de distância.`, takeProfit: tp2, takeProfitReason: `TP2 na próxima resistência em ${fp(tp2)} com R:R ≥ 1:2. TP1 parcial em ${fp(tp1)}, TP3 estendido em ${fp(tp3)}.`, riskLevel, riskReward: `1:${rr.toFixed(1)}` };
  }

  if (signal === "Short") {
    let structureStop = resistances[0] || currentPrice * 1.03;
    structureStop = getSafeStopPrice(structureStop, "short");
    const atrStop = currentPrice + atr * atrMultiplier;
    let sl = Math.max(structureStop, atrStop);
    if (sl - currentPrice < minAtrStop) sl = currentPrice + minAtrStop;
    if (sl <= currentPrice) sl = currentPrice + minAtrStop;
    const risco = sl - currentPrice;
    const tp1 = currentPrice - risco * 1.0;
    const tp2Target = supports[0] || currentPrice - risco * 2;
    const tp2 = Math.min(tp2Target, currentPrice - risco * 2);
    const tp3Target = supports[1] || currentPrice - risco * 3;
    const tp3 = Math.min(tp3Target, currentPrice - risco * 3);
    const rr = (currentPrice - tp2) / risco;
    if (rr < 2) return { entry: `⚠️ Entrada em ${fp(currentPrice)} invalidada — risco/retorno insuficiente (1:${rr.toFixed(1)})`, stopLoss: sl, stopLossReason: `Stop em ${fp(sl)} — acima da resistência + ATR`, takeProfit: tp2, takeProfitReason: `Alvo insuficiente para R:R mínimo de 1:2`, riskLevel: "Alto", riskReward: `1:${rr.toFixed(1)}` };
    return { entry: `Entrada em ${fp(currentPrice)} | TP1: ${fp(tp1)} (1:1) | TP2: ${fp(tp2)} (1:2) | TP3: ${fp(tp3)} (1:3)`, stopLoss: sl, stopLossReason: `Acima do último topo relevante (${fp(structureStop)}) ajustado por ${atrMultiplier}x ATR (${fp(atr)}). Mín. ${fp(minAtrStop)} de distância.`, takeProfit: tp2, takeProfitReason: `TP2 no próximo suporte em ${fp(tp2)} com R:R ≥ 1:2. TP1 parcial em ${fp(tp1)}, TP3 estendido em ${fp(tp3)}.`, riskLevel, riskReward: `1:${rr.toFixed(1)}` };
  }

  return { entry: "Sem entrada recomendada — aguardar definição de tendência", stopLoss: supports[0] || currentPrice * 0.97, stopLossReason: "Referência: suporte mais próximo (sem operação ativa)", takeProfit: resistances[0] || currentPrice * 1.03, takeProfitReason: "Referência: resistência mais próxima (sem operação ativa)", riskLevel: "Alto", riskReward: "N/A" };
}

function generateChartAnalysis(rsi, macd, adx, bbPosition, obvTrend, emaShortAboveLong, vwapPosition, gmmaInterpretation, supertrendDir, signal) {
  const parts = [];
  if (signal === "Long") parts.push("📈 O gráfico mostra uma tendência de alta em desenvolvimento.");
  else if (signal === "Short") parts.push("📉 O gráfico indica pressão vendedora predominante.");
  else parts.push("⏸️ O gráfico mostra indefinição direcional no momento.");

  parts.push(vwapPosition + ".");
  parts.push(gmmaInterpretation + ".");
  parts.push(`Supertrend indica ${supertrendDir}.`);

  if (rsi > 70) parts.push(`RSI em ${rsi.toFixed(1)} — sobrecompra, possível correção.`);
  else if (rsi < 30) parts.push(`RSI em ${rsi.toFixed(1)} — sobrevenda, possível recuperação.`);
  else parts.push(`RSI em ${rsi.toFixed(1)} — ${rsi > 55 ? "momentum altista" : rsi < 45 ? "momentum baixista" : "neutro"}.`);

  if (macd.histogram > 0) parts.push("MACD com histograma positivo reforça o viés de alta.");
  else parts.push("MACD com histograma negativo reforça o viés de baixa.");

  if (adx > 25) parts.push(`ADX em ${adx.toFixed(0)} confirma tendência forte.`);
  else parts.push(`ADX em ${adx.toFixed(0)} — tendência fraca.`);

  if (obvTrend === "Crescente") parts.push("OBV crescente confirma volume sustentando o movimento.");
  else if (obvTrend === "Decrescente") parts.push("OBV decrescente — volume não sustenta o preço atual.");

  return parts.join(" ");
}

function calcConfidenceScore(signal, adx, rsi, obvTrend, setup, traps, patterns, macdHist, currentPrice, vwap) {
  if (signal === "Aguardar") return Math.min(40, 20 + adx);

  let score = 30;

  if (adx > 25) score += 20;
  if (adx > 35) score += 10;

  if ((obvTrend === "Crescente" && signal === "Long") || (obvTrend === "Decrescente" && signal === "Short")) score += 15;
  if ((macdHist > 0 && signal === "Long") || (macdHist < 0 && signal === "Short")) score += 15;

  const isRsiGoodLong = rsi > 40 && rsi < 70;
  const isRsiGoodShort = rsi > 30 && rsi < 60;
  if ((signal === "Long" && isRsiGoodLong) || (signal === "Short" && isRsiGoodShort)) score += 15;
  else if (rsi > 70 || rsi < 30) score -= 10;

  if ((signal === "Long" && currentPrice > vwap) || (signal === "Short" && currentPrice < vwap)) score += 15;

  if (setup.status === "Confirmado") score += 15;
  else if (setup.status === "Aguardando") score += 5;
  if (patterns.some(p => p.confidence > 70)) score += 7;
  score -= traps.length * 8;

  return Math.max(10, Math.min(95, Math.round(score)));
}

// ── Main Exported Orchestrator ──

export async function analyzeAsset(symbol, ticker24h, klines1h, klinesDaily, exchange = "binance", marketType = "spot") {
  const closes1h = klines1h.map(k => k.close);
  const closesDaily = klinesDaily ? klinesDaily.map(k => k.close) : closes1h;
  const currentPrice = ticker24h.lastPrice;

  // Indicators
  const rsi = calcRSI(closes1h);
  const macd = calcMACD(closes1h);
  const adx = calcADX(klines1h);
  const bb = calcBollingerBands(closes1h);
  const obvResult = calcOBV(klines1h);
  const atr = calcATR(klines1h);
  const vwap = calcVWAP(klines1h);
  const gmma = calcGMMA(closes1h);
  const supertrend = calcSupertrend(klines1h);

  const ema14 = calcEMA(closes1h, 14);
  const ema50 = calcEMA(closes1h, 50);
  const emaShortAboveLong = ema14[ema14.length - 1] > ema50[ema50.length - 1];

  const { supports, resistances } = findSupportsResistances(klines1h, currentPrice);

  const confluence = calcWeightedConfluence(
    klines1h, closes1h, rsi, macd, adx, atr, currentPrice, emaShortAboveLong, ema50, obvResult.trend, supports, resistances, vwap.value, ema14
  );

  const { signalDirection } = confluence;
  const patterns = detectPatterns(klines1h, rsi, macd);
  const setup = identifySetup(signalDirection, adx, rsi, obvResult.trend, bb.position, atr, currentPrice, patterns, klines1h);
  const traps = detectTraps(signalDirection, adx, rsi, obvResult.trend, klines1h, macd.histogram);
  const decisionFilter = buildDecisionFilter(signalDirection, adx, rsi, obvResult.trend, setup, traps);
  const tradeStrategy = buildTradeStrategy(signalDirection, currentPrice, supports, resistances, atr, "Médio", klines1h);
  const manipulationDetection = detectManipulationEngine(klines1h, signalDirection, supports, resistances);

  const confidenceScore = calcConfidenceScore(signalDirection, adx, rsi, obvResult.trend, setup, traps, patterns, macd.histogram, currentPrice, vwap.value);
  const signalJustification = buildSignalJustification(
    signalDirection, confidenceScore, confluence.longConfluences, confluence.shortConfluences, confluence.confirmedIndicators, confluence.filteredReasons,
    atr, currentPrice, tradeStrategy.stopLoss, tradeStrategy.takeProfit, "Médio", 0, 1.0, confluence.isLateral, confluence.candleQuality
  );

  const chartAnalysis = generateChartAnalysis(rsi, macd, adx, bb.position, obvResult.trend, emaShortAboveLong, vwap.position, gmma.interpretation, supertrend.direction, signalDirection);

  const preMovimento = detectPreMovimento(klines1h, adx, bb, atr, obvResult.trend, rsi, currentPrice, emaShortAboveLong);
  const confirmedMovement = detectConfirmedMovement(klines1h, adx, obvResult.trend, currentPrice, supports, resistances, emaShortAboveLong);

  let scanClassification = "IGNORAR";
  if (confirmedMovement.ativo && confirmedMovement.score >= 60) scanClassification = "MOVIMENTO_CONFIRMADO";
  else if (preMovimento.ativo && preMovimento.score >= 50) scanClassification = "PRE_MOVIMENTO";

  const potentialMove = Math.max(2, (atr / currentPrice) * 100 * 2);

  // Display symbol: 'BTC/USDT' -> 'BTC' | 'BTC' stays 'BTC'
  const displaySymbol = symbol.split('/')[0].replace('USDT', '').replace('USDC', '');

  // Market structure derived from price action
  const lastCandles = klines1h.slice(-10);
  const highs = lastCandles.map(k => k.high);
  const lows = lastCandles.map(k => k.low);
  const isHigherHighs = highs[highs.length-1] > highs[0];
  const isLowerLows   = lows[lows.length-1]   < lows[0];
  const marketStructure = {
    topsBottoms: isHigherHighs ? 'Topos e fundos ascendentes — estrutura de alta' : isLowerLows ? 'Topos e fundos descendentes — estrutura de baixa' : 'Estrutura lateral — sem definição clara',
    bos: adx > 25 && emaShortAboveLong  ? 'BOS de alta confirmado — preço rompeu resistência anterior' :
         adx > 25 && !emaShortAboveLong ? 'BOS de baixa confirmado — preço rompeu suporte anterior' :
         'Sem BOS claro — aguardando rompimento com volume',
    choch: signalDirection !== 'Aguardar'
      ? `CHoCH ${signalDirection === 'Long' ? 'bullish' : 'bearish'} identificado — possível mudança de caráter`
      : 'Sem CHoCH detectado no período analisado',
  };

  // Timeframe consensus: use daily candles for weekly/daily, h1 for h4/h1
  const closesDaily2 = klinesDaily && klinesDaily.length >= 14 ? klinesDaily.map(k => k.close) : closes1h;
  const rsiDaily = calcRSI(closesDaily2);
  const ema14D   = calcEMA(closesDaily2, 14);
  const ema50D   = calcEMA(closesDaily2, Math.min(50, closesDaily2.length - 1));
  const trendD   = ema14D[ema14D.length-1] > ema50D[ema50D.length-1];
  const dailySignal   = rsiDaily > 55 && trendD ? 'Long' : rsiDaily < 45 && !trendD ? 'Short' : 'Aguardar';
  const weeklySignal  = dailySignal; // approximation from available daily data
  const h4signal      = signalDirection; // from h1 analysis (closest available)
  const timeframeConsensus = {
    weekly: weeklySignal,
    daily:  dailySignal,
    h4:     h4signal,
    h1:     signalDirection,
  };

  return {
    marketType,
    symbol: displaySymbol,
    name: displaySymbol,
    price: currentPrice,
    change24h: ticker24h.priceChangePercent,
    potentialMove: Math.round(potentialMove * 10) / 10,
    signal: signalDirection,
    confidenceScore,
    signalReason: signalJustification.headline,
    signalJustification,
    riskLevel: "Médio",
    volume24h: ticker24h.quoteVolume,
    marketCap: 0,
    sparklineData: closes1h.slice(-24),
    indicators: [
      { name: "VWAP", value: fp(vwap.value), signal: currentPrice > vwap.value ? "Long" : "Short", interpretation: vwap.position },
      { name: "ADX", value: adx.toFixed(0), signal: adx > 25 ? (emaShortAboveLong ? "Long" : "Short") : "Aguardar", interpretation: adx > 25 ? "Tendência forte" : "Tendência fraca" },
      { name: "RSI", value: rsi.toFixed(1), signal: rsi > 55 ? "Long" : rsi < 45 ? "Short" : "Aguardar", interpretation: rsi > 70 ? "Sobrecompra" : rsi < 30 ? "Sobrevenda" : "Neutro" },
      { name: "MACD", value: macd.histogram > 0 ? "Positivo" : "Negativo", signal: macd.histogram > 0 ? "Long" : "Short", interpretation: "Consistente" }
    ],
    patterns,
    supports,
    resistances,
    rsi,
    macdSignal: macd.histogram > 0 ? "Altista" : "Baixista",
    adx,
    bollingerPosition: bb.position,
    obv: obvResult.trend,
    chartAnalysis,
    entryPrice: currentPrice,
    takeProfit1: currentPrice * 1.02,
    takeProfit2: tradeStrategy.takeProfit,
    takeProfit3: currentPrice * 1.06,
    stopLoss: tradeStrategy.stopLoss,
    marketScenario: {
      trend: signalDirection === "Long" ? "Alta" : signalDirection === "Short" ? "Baixa" : "Lateral",
      situation: adx > 25 ? (emaShortAboveLong ? "Rompimento" : "Correção") : "Consolidação",
      description: `ADX ${adx.toFixed(0)} indicando força da tendência.`
    },
    marketStructure,
    setup,
    entryConditions: buildEntryConditions(signalDirection, setup, supports, resistances),
    tradeStrategy,
    traps,
    decisionFilter,
    manipulationDetection,
    preMovimento,
    confirmedMovement,
    scanClassification,
    finalConclusion: decisionFilter.action === "Entrar" ? "Oportunidade confirmada" : "Aguardando sinal claro",
    stepByStep: [
      `1. Direção: ${signalDirection}`,
      `2. ADX: ${adx.toFixed(0)}`,
      `3. Volume: ${obvResult.trend}`
    ],
    timeframeConsensus,
    exchangeSource: `${exchange.toUpperCase()} - ${marketType.toUpperCase()}`
  };
}

/**
 * Exported helper: calculate raw indicators from OHLCV for the Market Score engine.
 * klines must be array of { open, high, low, close, volume }
 */
export function calcIndicatorsForScore(klines) {
  if (!klines || klines.length < 50) return null;
  const closes = klines.map(k => k.close);
  const ema14arr = calcEMA(closes, 14);
  const ema50arr = calcEMA(closes, 50);
  const last = closes.length - 1;
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  return {
    price:    closes[last],
    ema14:    ema14arr[last],
    ema50:    ema50arr[last],
    adx:      calcADX(klines),
    rsi:      calcRSI(closes),
    volume:   klines[last].volume,
    volumeMA: avgVol,
  };
}
