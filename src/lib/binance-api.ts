const BINANCE_BASE = "https://api.binance.com";

// Top coins to scan
export const SCAN_SYMBOLS = [
  "BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT",
  "ADAUSDT", "AVAXUSDT", "DOTUSDT", "MATICUSDT", "LINKUSDT",
  "UNIUSDT", "LTCUSDT", "ATOMUSDT", "NEARUSDT", "APTUSDT",
  "ARBUSDT", "OPUSDT", "SUIUSDT", "DOGEUSDT", "SHIBUSDT",
];

const SYMBOL_NAMES: Record<string, string> = {
  BTCUSDT: "Bitcoin", ETHUSDT: "Ethereum", BNBUSDT: "BNB", SOLUSDT: "Solana",
  XRPUSDT: "Ripple", ADAUSDT: "Cardano", AVAXUSDT: "Avalanche", DOTUSDT: "Polkadot",
  MATICUSDT: "Polygon", LINKUSDT: "Chainlink", UNIUSDT: "Uniswap", LTCUSDT: "Litecoin",
  ATOMUSDT: "Cosmos", NEARUSDT: "NEAR Protocol", APTUSDT: "Aptos",
  ARBUSDT: "Arbitrum", OPUSDT: "Optimism", SUIUSDT: "Sui", DOGEUSDT: "Dogecoin",
  SHIBUSDT: "Shiba Inu",
};

export interface KlineData {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
}

export interface TickerData {
  symbol: string;
  lastPrice: number;
  priceChangePercent: number;
  volume: number;
  quoteVolume: number;
  highPrice: number;
  lowPrice: number;
}

export function getDisplaySymbol(symbol: string): string {
  return symbol.replace("USDT", "");
}

export function getDisplayName(symbol: string): string {
  return SYMBOL_NAMES[symbol] || getDisplaySymbol(symbol);
}

export async function fetch24hTickers(symbols: string[]): Promise<TickerData[]> {
  const url = `${BINANCE_BASE}/api/v3/ticker/24hr`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance API error: ${res.status}`);
  const data = await res.json();
  const symbolSet = new Set(symbols);
  return data
    .filter((t: any) => symbolSet.has(t.symbol))
    .map((t: any) => ({
      symbol: t.symbol,
      lastPrice: parseFloat(t.lastPrice),
      priceChangePercent: parseFloat(t.priceChangePercent),
      volume: parseFloat(t.volume),
      quoteVolume: parseFloat(t.quoteVolume),
      highPrice: parseFloat(t.highPrice),
      lowPrice: parseFloat(t.lowPrice),
    }));
}

export async function fetchKlines(
  symbol: string,
  interval: string = "1h",
  limit: number = 100
): Promise<KlineData[]> {
  const url = `${BINANCE_BASE}/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance klines error: ${res.status}`);
  const data = await res.json();
  return data.map((k: any[]) => ({
    openTime: k[0],
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
    closeTime: k[6],
  }));
}

// ---- Technical Analysis Functions ----

function calcEMA(data: number[], period: number): number[] {
  const ema: number[] = [];
  const k = 2 / (period + 1);
  ema[0] = data[0];
  for (let i = 1; i < data.length; i++) {
    ema[i] = data[i] * k + ema[i - 1] * (1 - k);
  }
  return ema;
}

function calcRSI(closes: number[], period = 14): number {
  if (closes.length < period + 1) return 50;
  let gains = 0, losses = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff; else losses -= diff;
  }
  const avgGain = gains / period;
  const avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function calcMACD(closes: number[]): { macd: number; signal: number; histogram: number } {
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const macdLine = ema12.map((v, i) => v - ema26[i]);
  const signalLine = calcEMA(macdLine, 9);
  const last = macdLine.length - 1;
  return {
    macd: macdLine[last],
    signal: signalLine[last],
    histogram: macdLine[last] - signalLine[last],
  };
}

function calcADX(klines: KlineData[], period = 14): number {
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

function calcBollingerBands(closes: number[], period = 20): { upper: number; middle: number; lower: number; position: string } {
  const slice = closes.slice(-period);
  const mean = slice.reduce((a, b) => a + b, 0) / period;
  const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / period;
  const std = Math.sqrt(variance);
  const upper = mean + 2 * std;
  const lower = mean - 2 * std;
  const current = closes[closes.length - 1];
  let position = "Banda média";
  if (current > upper) position = "Acima da banda superior";
  else if (current > mean + std) position = "Banda média → superior";
  else if (current < lower) position = "Abaixo da banda inferior";
  else if (current < mean - std) position = "Banda média → inferior";
  return { upper, middle: mean, lower, position };
}

function calcOBV(klines: KlineData[]): string {
  let obv = 0;
  const obvArr: number[] = [0];
  for (let i = 1; i < klines.length; i++) {
    if (klines[i].close > klines[i - 1].close) obv += klines[i].volume;
    else if (klines[i].close < klines[i - 1].close) obv -= klines[i].volume;
    obvArr.push(obv);
  }
  const recent = obvArr.slice(-10);
  const slope = (recent[recent.length - 1] - recent[0]) / recent.length;
  if (slope > 0) return "Crescente";
  if (slope < 0) return "Decrescente";
  return "Estável";
}

function findSupportsResistances(klines: KlineData[], currentPrice: number) {
  const pivots: number[] = [];
  for (let i = 2; i < klines.length - 2; i++) {
    const h = klines[i].high;
    const l = klines[i].low;
    if (h > klines[i - 1].high && h > klines[i - 2].high && h > klines[i + 1].high && h > klines[i + 2].high) {
      pivots.push(h);
    }
    if (l < klines[i - 1].low && l < klines[i - 2].low && l < klines[i + 1].low && l < klines[i + 2].low) {
      pivots.push(l);
    }
  }
  const supports = pivots.filter(p => p < currentPrice).sort((a, b) => b - a).slice(0, 3);
  const resistances = pivots.filter(p => p > currentPrice).sort((a, b) => a - b).slice(0, 3);
  // Fallback if none found
  if (supports.length === 0) supports.push(currentPrice * 0.97, currentPrice * 0.94, currentPrice * 0.91);
  if (resistances.length === 0) resistances.push(currentPrice * 1.03, currentPrice * 1.06, currentPrice * 1.09);
  return { supports: supports.slice(0, 3), resistances: resistances.slice(0, 3) };
}

import type { Signal, RiskLevel, Indicator, PatternDetected, CryptoAsset } from "./crypto-data";

function consolidateSignal(indicators: { signal: Signal }[]): Signal {
  let longScore = 0, shortScore = 0, waitScore = 0;
  for (const ind of indicators) {
    if (ind.signal === "Long") longScore++;
    else if (ind.signal === "Short") shortScore++;
    else waitScore++;
  }
  const total = indicators.length;
  if (longScore / total >= 0.5) return "Long";
  if (shortScore / total >= 0.5) return "Short";
  return "Aguardar";
}

function detectPatterns(klines: KlineData[], rsi: number, macd: { histogram: number }): PatternDetected[] {
  const patterns: PatternDetected[] = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  
  // Simple pattern detection
  const recentHigh = Math.max(...closes.slice(-20));
  const recentLow = Math.min(...closes.slice(-20));
  const range = recentHigh - recentLow;
  const currentPrice = closes[last];
  
  // Bullish flag check
  if (closes[last] > closes[last - 5] && range / currentPrice < 0.05 && macd.histogram > 0) {
    patterns.push({
      name: "Bandeira de Alta",
      type: "continuation",
      direction: "Long",
      confidence: Math.min(85, 60 + Math.abs(macd.histogram / currentPrice) * 10000),
      description: "Consolidação após impulso altista com volume decrescente. Momentum positivo no MACD.",
    });
  }
  
  // Double bottom
  const lows = klines.slice(-30).map(k => k.low);
  const minLow = Math.min(...lows);
  const lowCount = lows.filter(l => Math.abs(l - minLow) / minLow < 0.01).length;
  if (lowCount >= 2 && rsi < 45) {
    patterns.push({
      name: "Fundo Duplo",
      type: "reversal",
      direction: "Long",
      confidence: Math.min(80, 55 + lowCount * 5),
      description: `Dois toques próximos ao suporte de ${formatPriceShort(minLow)} com RSI indicando possível reversão.`,
    });
  }
  
  // Head and shoulders (bearish)
  if (closes[last] < closes[last - 10] && rsi > 55 && macd.histogram < 0) {
    patterns.push({
      name: "Possível OCO",
      type: "reversal",
      direction: "Short",
      confidence: 50,
      description: "Formação de topos descendentes com momentum negativo. Necessita confirmação de volume.",
    });
  }
  
  // Triangle
  const highs20 = klines.slice(-20).map(k => k.high);
  const lows20 = klines.slice(-20).map(k => k.low);
  const highRange = Math.max(...highs20) - Math.min(...highs20);
  const lowRange = Math.max(...lows20) - Math.min(...lows20);
  if (highRange / currentPrice < 0.03 && lowRange / currentPrice < 0.03) {
    patterns.push({
      name: "Triângulo Simétrico",
      type: "continuation",
      direction: "Aguardar",
      confidence: 60,
      description: "Compressão de preço. Aguardar rompimento direcional com confirmação de volume.",
    });
  }
  
  if (patterns.length === 0) {
    patterns.push({
      name: "Sem padrão claro",
      type: "continuation",
      direction: "Aguardar",
      confidence: 30,
      description: "Nenhum padrão gráfico clássico identificado no período analisado.",
    });
  }
  
  return patterns;
}

function formatPriceShort(price: number): string {
  if (price >= 1) return `$${price.toFixed(2)}`;
  return `$${price.toFixed(6)}`;
}

function generateChartAnalysis(
  rsi: number,
  macd: { macd: number; signal: number; histogram: number },
  adx: number,
  bbPosition: string,
  obv: string,
  emaShortAboveLong: boolean,
  change24h: number,
  signal: Signal
): string {
  const parts: string[] = [];
  
  if (signal === "Long") {
    parts.push("📈 O gráfico mostra uma tendência de alta em desenvolvimento.");
  } else if (signal === "Short") {
    parts.push("📉 O gráfico indica pressão vendedora predominante.");
  } else {
    parts.push("⏸️ O gráfico mostra indefinição direcional no momento.");
  }
  
  if (emaShortAboveLong) {
    parts.push("As médias móveis de curto prazo estão acima das de longo prazo, confirmando tendência altista.");
  } else {
    parts.push("As médias móveis de curto prazo estão abaixo das de longo prazo, indicando pressão de venda.");
  }
  
  if (rsi > 70) parts.push(`RSI em ${rsi.toFixed(1)} está em zona de sobrecompra — possível correção.`);
  else if (rsi < 30) parts.push(`RSI em ${rsi.toFixed(1)} está em zona de sobrevenda — possível recuperação.`);
  else if (rsi > 55) parts.push(`RSI em ${rsi.toFixed(1)} indica momentum moderadamente altista.`);
  else if (rsi < 45) parts.push(`RSI em ${rsi.toFixed(1)} indica momentum moderadamente baixista.`);
  else parts.push(`RSI em ${rsi.toFixed(1)} está neutro.`);
  
  if (macd.histogram > 0) parts.push("MACD com histograma positivo reforça o viés de alta.");
  else parts.push("MACD com histograma negativo reforça o viés de baixa.");
  
  if (adx > 25) parts.push(`ADX em ${adx.toFixed(0)} confirma tendência com força.`);
  else parts.push(`ADX em ${adx.toFixed(0)} indica ausência de tendência forte.`);
  
  if (obv === "Crescente") parts.push("OBV crescente confirma que o volume sustenta o movimento.");
  else if (obv === "Decrescente") parts.push("OBV decrescente sugere que o volume não sustenta o preço atual.");
  
  return parts.join(" ");
}

function calcEntryExitPoints(
  currentPrice: number,
  signal: Signal,
  supports: number[],
  resistances: number[],
  atr: number
): { entryPrice: number; takeProfit1: number; takeProfit2: number; takeProfit3: number; stopLoss: number } {
  if (signal === "Long") {
    const entry = currentPrice - atr * 0.3;
    return {
      entryPrice: entry,
      takeProfit1: currentPrice + atr * 1.5,
      takeProfit2: resistances[0] || currentPrice * 1.03,
      takeProfit3: resistances[1] || currentPrice * 1.06,
      stopLoss: Math.max(supports[0] || currentPrice * 0.97, currentPrice - atr * 2),
    };
  } else if (signal === "Short") {
    const entry = currentPrice + atr * 0.3;
    return {
      entryPrice: entry,
      takeProfit1: currentPrice - atr * 1.5,
      takeProfit2: supports[0] || currentPrice * 0.97,
      takeProfit3: supports[1] || currentPrice * 0.94,
      stopLoss: Math.min(resistances[0] || currentPrice * 1.03, currentPrice + atr * 2),
    };
  }
  // Aguardar
  return {
    entryPrice: currentPrice,
    takeProfit1: resistances[0] || currentPrice * 1.02,
    takeProfit2: resistances[1] || currentPrice * 1.04,
    takeProfit3: resistances[2] || currentPrice * 1.06,
    stopLoss: supports[0] || currentPrice * 0.98,
  };
}

function calcATR(klines: KlineData[], period = 14): number {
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

export async function analyzeAsset(symbol: string): Promise<CryptoAsset> {
  // Fetch data from multiple timeframes
  const [ticker24h, klines1h, klinesDaily] = await Promise.all([
    fetch24hTickers([symbol]).then(t => t[0]),
    fetchKlines(symbol, "1h", 100),
    fetchKlines(symbol, "1d", 50),
  ]);

  if (!ticker24h) throw new Error(`Ticker not found for ${symbol}`);
  
  const closes1h = klines1h.map(k => k.close);
  const closesDaily = klinesDaily.map(k => k.close);
  const currentPrice = ticker24h.lastPrice;
  
  // Calculate indicators
  const rsi = calcRSI(closes1h);
  const rsiDaily = calcRSI(closesDaily);
  const macd = calcMACD(closes1h);
  const macdDaily = calcMACD(closesDaily);
  const adx = calcADX(klines1h);
  const adxDaily = calcADX(klinesDaily);
  const bb = calcBollingerBands(closes1h);
  const obv = calcOBV(klines1h);
  const atr = calcATR(klines1h);
  
  const ema14 = calcEMA(closes1h, 14);
  const ema50 = calcEMA(closes1h, 50);
  const emaShortAboveLong = ema14[ema14.length - 1] > ema50[ema50.length - 1];
  
  // Build indicators
  const ema14Signal: Signal = emaShortAboveLong ? "Long" : "Short";
  const rsiSignal: Signal = rsi > 70 ? "Short" : rsi < 30 ? "Long" : rsi > 55 ? "Long" : rsi < 45 ? "Short" : "Aguardar";
  const macdSignalVal: Signal = macd.histogram > 0 ? "Long" : macd.histogram < 0 ? "Short" : "Aguardar";
  const adxSignal: Signal = adx > 25 ? (emaShortAboveLong ? "Long" : "Short") : "Aguardar";
  const bbSignal: Signal = bb.position.includes("superior") ? "Long" : bb.position.includes("inferior") ? "Short" : "Aguardar";
  const obvSignal: Signal = obv === "Crescente" ? "Long" : obv === "Decrescente" ? "Short" : "Aguardar";

  const indicators: Indicator[] = [
    { name: "EMA 14/50", value: emaShortAboveLong ? "Cruzamento altista" : "Cruzamento baixista", signal: ema14Signal, description: "Compara a EMA de 14 períodos com a de 50. Cruzamento altista indica momentum de alta." },
    { name: "RSI (14)", value: rsi.toFixed(1), signal: rsiSignal, description: "RSI mede o momentum. Acima de 70 = sobrecompra, abaixo de 30 = sobrevenda." },
    { name: "MACD", value: macd.histogram > 0 ? "Histograma positivo" : "Histograma negativo", signal: macdSignalVal, description: "MACD mede convergência/divergência de médias móveis. Histograma positivo = momentum altista." },
    { name: "ADX", value: adx.toFixed(0), signal: adxSignal, description: "ADX mede a força da tendência. Acima de 25 = tendência forte." },
    { name: "Bollinger Bands", value: bb.position, signal: bbSignal, description: "Bandas de Bollinger mostram volatilidade. Preço perto da banda superior/inferior indica possível reversão." },
    { name: "OBV", value: obv, signal: obvSignal, description: "OBV analisa o volume acumulado para confirmar tendência." },
  ];
  
  // Timeframe consensus
  const h1Signal = consolidateSignal(indicators);
  // Simplified h4/daily/weekly using daily klines
  const dailyIndicators = [
    { signal: rsiDaily > 55 ? "Long" as Signal : rsiDaily < 45 ? "Short" as Signal : "Aguardar" as Signal },
    { signal: macdDaily.histogram > 0 ? "Long" as Signal : "Short" as Signal },
    { signal: calcADX(klinesDaily) > 25 ? (closesDaily[closesDaily.length - 1] > closesDaily[closesDaily.length - 10] ? "Long" as Signal : "Short" as Signal) : "Aguardar" as Signal },
  ];
  const dailySignal = consolidateSignal(dailyIndicators);
  // Approximate weekly from longer daily trend
  const weeklyTrend = closesDaily[closesDaily.length - 1] > closesDaily[Math.max(0, closesDaily.length - 7)] ? "Long" as Signal : "Short" as Signal;
  
  // Weighted consensus
  const signalScores = { Long: 0, Short: 0, Aguardar: 0 };
  signalScores[weeklyTrend] += 50;
  signalScores[dailySignal] += 30;
  signalScores[h1Signal] += 15;
  signalScores[h1Signal] += 5;
  
  let signal: Signal = "Aguardar";
  if (signalScores.Long >= 50) signal = "Long";
  else if (signalScores.Short >= 50) signal = "Short";
  
  // Supports & Resistances
  const { supports, resistances } = findSupportsResistances(klines1h, currentPrice);
  
  // Patterns
  const patterns = detectPatterns(klines1h, rsi, macd);
  
  // Potential move based on ATR
  const potentialMove = Math.max(2, (atr / currentPrice) * 100 * 2);
  
  // Risk level
  const riskLevel: RiskLevel = adx > 30 && Math.abs(rsi - 50) < 20 ? "Baixo" : adx < 20 ? "Alto" : "Médio";
  
  // Signal reason
  const reasons: string[] = [];
  if (emaShortAboveLong && signal === "Long") reasons.push("EMAs alinhadas em tendência altista");
  if (!emaShortAboveLong && signal === "Short") reasons.push("EMAs cruzando para baixo");
  if (macd.histogram > 0 && signal === "Long") reasons.push("MACD com momentum positivo");
  if (macd.histogram < 0 && signal === "Short") reasons.push("MACD com momentum negativo");
  if (obv === "Crescente") reasons.push("volume crescente confirma movimento");
  if (obv === "Decrescente") reasons.push("volume decrescente");
  if (patterns.length > 0 && patterns[0].name !== "Sem padrão claro") reasons.push(`padrão ${patterns[0].name} detectado`);
  const signalReason = reasons.length > 0 ? reasons.join(". ") + "." : "Sinais mistos entre indicadores.";
  
  // Chart analysis
  const chartAnalysis = generateChartAnalysis(rsi, macd, adx, bb.position, obv, emaShortAboveLong, ticker24h.priceChangePercent, signal);
  
  // Entry/exit points
  const entryExit = calcEntryExitPoints(currentPrice, signal, supports, resistances, atr);
  
  // Sparkline from 1h closes (last 24)
  const sparklineData = closes1h.slice(-24);
  
  return {
    symbol: getDisplaySymbol(symbol),
    name: getDisplayName(symbol),
    price: currentPrice,
    change24h: ticker24h.priceChangePercent,
    potentialMove: Math.round(potentialMove * 10) / 10,
    signal,
    signalReason,
    riskLevel,
    volume24h: ticker24h.quoteVolume,
    marketCap: 0, // Not available from Binance ticker
    sparklineData,
    indicators,
    patterns,
    supports,
    resistances,
    rsi,
    macdSignal: macd.histogram > 0 ? "Altista" : "Baixista",
    adx,
    bollingerPosition: bb.position,
    obv,
    timeframeConsensus: {
      weekly: weeklyTrend,
      daily: dailySignal,
      h4: h1Signal, // approximate
      h1: h1Signal,
    },
    chartAnalysis,
    entryPrice: entryExit.entryPrice,
    takeProfit1: entryExit.takeProfit1,
    takeProfit2: entryExit.takeProfit2,
    takeProfit3: entryExit.takeProfit3,
    stopLoss: entryExit.stopLoss,
  };
}

export async function scanMarket(): Promise<CryptoAsset[]> {
  const results: CryptoAsset[] = [];
  // Process in batches to avoid rate limits
  const batchSize = 5;
  for (let i = 0; i < SCAN_SYMBOLS.length; i += batchSize) {
    const batch = SCAN_SYMBOLS.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(sym => analyzeAsset(sym).catch(err => {
        console.warn(`Failed to analyze ${sym}:`, err);
        return null;
      }))
    );
    results.push(...batchResults.filter((r): r is CryptoAsset => r !== null));
  }
  // Filter for >= 2% potential move
  return results.filter(r => r.potentialMove >= 2).sort((a, b) => b.potentialMove - a.potentialMove);
}

export async function searchAndAnalyze(query: string): Promise<CryptoAsset | null> {
  const symbol = query.trim().toUpperCase().replace("USDT", "") + "USDT";
  try {
    return await analyzeAsset(symbol);
  } catch {
    // Try alternative symbols
    const alternatives = SCAN_SYMBOLS.filter(s => 
      s.toLowerCase().includes(query.toLowerCase()) ||
      (SYMBOL_NAMES[s] || "").toLowerCase().includes(query.toLowerCase())
    );
    if (alternatives.length > 0) {
      return await analyzeAsset(alternatives[0]);
    }
    return null;
  }
}
