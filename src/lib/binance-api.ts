import { normalizeAsset, NormalizedResult } from "./asset-normalization";
import { getAIWeights, evaluateActiveTrades, registerTrade, TradeType } from "./ai-learning";
import { fetchUniversalTicker, fetchUniversalKlines, ExchangeName } from "./exchange-api";
import { authFetch, getApiBaseUrl } from "./exchange-hub-api";
import type { SignalJustification } from "./crypto-data";
import { formatAssetPrice } from "./price-format";

const BINANCE_SPOT = "https://api.binance.com";
const BINANCE_FUTURES = "https://fapi.binance.com";

export type MarketType = "futures" | "spot";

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

// Reverse lookup: name -> symbol
const NAME_TO_SYMBOL: Record<string, string> = {};
for (const [sym, name] of Object.entries(SYMBOL_NAMES)) {
  NAME_TO_SYMBOL[name.toLowerCase()] = sym;
}

// Cache for futures symbols availability
let futuresSymbolsCache: Set<string> | null = null;
let futuresCacheTime = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

async function getFuturesSymbols(): Promise<Set<string>> {
  if (futuresSymbolsCache && Date.now() - futuresCacheTime < CACHE_TTL) {
    return futuresSymbolsCache;
  }
  try {
    const res = await fetch(`${getApiBaseUrl()}/market/exchange-info?market=futures`, { headers: { 'Bypass-Tunnel-Reminder': 'true' } });
    const json = await res.json();
    const data = json.data || { symbols: [] };
    futuresSymbolsCache = new Set(data.symbols.map((s: any) => s.symbol));
    futuresCacheTime = Date.now();
    return futuresSymbolsCache;
  } catch (err) {
    console.warn("Hub getFuturesSymbols failed:", err);
    return new Set();
  }
}

async function getSpotSymbols(): Promise<Set<string>> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/market/exchange-info?market=spot`, { headers: { 'Bypass-Tunnel-Reminder': 'true' } });
    const json = await res.json();
    const data = json.data || { symbols: [] };
    return new Set(data.symbols.map((s: any) => s.symbol));
  } catch {
    return new Set();
  }
}

export async function resolveMarketType(symbol: string): Promise<MarketType> {
  const futuresSymbols = await getFuturesSymbols();
  if (futuresSymbols.has(symbol)) return "futures";
  return "spot";
}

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

function getBaseUrl(market: MarketType): string {
  return market === "futures" ? BINANCE_FUTURES : BINANCE_SPOT;
}

function getTickerPath(market: MarketType): string {
  return market === "futures" ? "/fapi/v1/ticker/24hr" : "/api/v3/ticker/24hr";
}

function getKlinesPath(market: MarketType): string {
  return market === "futures" ? "/fapi/v1/klines" : "/api/v3/klines";
}

export async function fetch24hTickers(symbols: string[], market: MarketType = "spot"): Promise<TickerData[]> {
  // Simplificação: Se o Hub não tiver uma rota de ticker múltiplo, usamos a rota de analyze para cada ou mantemos por enquanto.
  // Para performance agora, vamos usar a rota /market/overview que traz os maiores se for o caso, 
  // mas aqui o sistema quer símbolos específicos. 
  // Vamos usar o exchange-api universal se possível ou o Hub.
  // Para evitar CSP, usamos o Hub.
  try {
    const promises = symbols.map(async (s) => {
      const formatted = s.replace('/', '-').toUpperCase();
      const res = await authFetch(`${getApiBaseUrl()}/market/analyze?symbol=${formatted}&market=${market}`, { headers: { 'Bypass-Tunnel-Reminder': 'true' } });
      const json = await res.json();
      const d = json.data?.ticker;
      if (!d) return null;
      return {
        symbol: s,
        lastPrice: d.lastPrice,
        priceChangePercent: d.change24h,
        volume: d.volume,
        quoteVolume: d.volume, // Mock
        highPrice: d.high || d.lastPrice,
        lowPrice: d.low || d.lastPrice,
      };
    });
    const results = await Promise.all(promises);
    return results.filter(r => r !== null) as TickerData[];
  } catch (err) {
    console.error("Hub fetch24hTickers failed:", err);
    return [];
  }
}

export async function fetchKlines(
  symbol: string,
  interval: string = "1h",
  limit: number = 100,
  market: MarketType = "spot"
): Promise<KlineData[]> {
  const formatted = symbol.replace('/', '-').toUpperCase();
  const url = `${getApiBaseUrl()}/market/candles/${formatted}?timeframe=${interval}&limit=${limit}&market=${market}`;
  const res = await fetch(url, { headers: { 'Bypass-Tunnel-Reminder': 'true' } });
  if (!res.ok) throw new Error(`Hub klines error: ${res.status}`);
  const json = await res.json();
  const raw = json.data || [];
  
  return raw.map((k: any) => ({
    openTime: k.openTime,
    open: k.open,
    high: k.high,
    low: k.low,
    close: k.close,
    volume: k.volume,
    closeTime: k.openTime + 60000, // Approximate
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
  return 100 - 100 / (1 + avgGain / avgLoss);
}

function calcMACD(closes: number[]): { macd: number; signal: number; histogram: number } {
  const ema12 = calcEMA(closes, 12);
  const ema26 = calcEMA(closes, 26);
  const macdLine = ema12.map((v, i) => v - ema26[i]);
  const signalLine = calcEMA(macdLine, 9);
  const last = macdLine.length - 1;
  return { macd: macdLine[last], signal: signalLine[last], histogram: macdLine[last] - signalLine[last] };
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

function calcBollingerBands(closes: number[], period = 20): { upper: number; middle: number; lower: number; position: string; bandwidth: number } {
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

function calcOBV(klines: KlineData[]): { trend: string; values: number[] } {
  let obv = 0;
  const obvArr: number[] = [0];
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

function calcVWAP(klines: KlineData[]): { value: number; position: string } {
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

function calcGMMA(closes: number[]): { shortTrend: string; longTrend: string; interpretation: string } {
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
  let interpretation: string;
  if (shortSpread > 1 && longSpread > 1) {
    interpretation = "EMAs abertas — tendência forte " + (shortAboveLong ? "de alta" : "de baixa");
  } else if (shortSpread < 0.3 && longSpread < 0.3) {
    interpretation = "EMAs convergindo — lateralização, sem tendência definida";
  } else {
    interpretation = "EMAs em transição — possível mudança de tendência";
  }
  return { shortTrend, longTrend, interpretation };
}

function calcSupertrend(klines: KlineData[], period = 10, multiplier = 3): { value: number; direction: string } {
  const atr = calcATR(klines, period);
  const last = klines[klines.length - 1];
  const hl2 = (last.high + last.low) / 2;
  const upperBand = hl2 + multiplier * atr;
  const lowerBand = hl2 - multiplier * atr;
  if (last.close > upperBand) return { value: lowerBand, direction: "Alta — Supertrend abaixo do preço" };
  if (last.close < lowerBand) return { value: upperBand, direction: "Baixa — Supertrend acima do preço" };
  return { value: last.close > hl2 ? lowerBand : upperBand, direction: last.close > hl2 ? "Alta" : "Baixa" };
}

function detectMarketStructure(klines: KlineData[]): import("./crypto-data").MarketStructure {
  const highs: number[] = [];
  const lows: number[] = [];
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

function findSupportsResistances(klines: KlineData[], currentPrice: number) {
  const pivots: number[] = [];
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

import type { Signal, RiskLevel, Indicator, PatternDetected, CryptoAsset, MarketScenario, SetupIdentified, EntryConditions, TradeStrategy, TrapDetection, DecisionFilter, PreMovimento, ConfirmedMovement, ScanClassification } from "./crypto-data";

// Módulo de Detecção de Manipulação de Mercado (Fake Breakouts, Stop Hunts, Traps)
export function detectManipulationEngine(
  klines: KlineData[],
  currentSignal: Signal,
  supports: number[],
  resistances: number[]
): import("./crypto-data").ManipulationDetection {
  let score = 0;
  let type: "Fake Breakout" | "Bull Trap" | "Bear Trap" | "Liquidez Capturada" | "Nenhuma" = "Nenhuma";
  let justification = "Não foram detectados padrões claros de manipulação de mercado recentes.";
  let signal = currentSignal;

  if (klines.length < 20) {
    return { manipulationDetected: false, type: "Nenhuma", signal, probability: 0, justification, score: 0 };
  }

  const last = klines.length - 1;
  const candle = klines[last];
  const prevCandle = klines[last - 1];

  // Análise de Volume
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const isLowVolume = candle.volume < avgVol * 0.7;
  const isHighVolume = candle.volume > avgVol * 1.5;

  // Análise da Anatomia do Candle (Corpo vs Pavios)
  const body = Math.abs(candle.close - candle.open) || 0.0001;
  const upperWick = candle.high - Math.max(candle.close, candle.open);
  const lowerWick = Math.min(candle.close, candle.open) - candle.low;

  const isStrongTopRejection = upperWick > body * 2;
  const isStrongBottomRejection = lowerWick > body * 2;

  // Análise de Margens (S/R)
  const rangeHigh = resistances[0] || (candle.close * 1.05);
  const rangeLow = supports[0] || (candle.close * 0.95);

  const prevBrokeTop = prevCandle.high >= rangeHigh;
  const prevBrokeBottom = prevCandle.low <= rangeLow;
  const brokeTop = candle.high >= rangeHigh || prevBrokeTop;
  const brokeBottom = candle.low <= rangeLow || prevBrokeBottom;

  // 1. Fake Breakout Detection
  if (brokeTop && candle.close <= rangeHigh && isLowVolume) {
    score += 2;
    type = "Fake Breakout";
    justification = "Houve uma violação de resistência mas com volume muito baixo. Indica ausência de engajamento institucional (compra falsa).";
  } else if (brokeBottom && candle.close >= rangeLow && isLowVolume) {
    score += 2;
    type = "Fake Breakout";
    justification = "Rompeu o suporte local, mas sem pressão de volume. Proável venda a seco sem intenção direcional confirmada.";
  }

  // 2. Strong Rejection na Liquidez Extrema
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

  // 3. Traps Validation (Broke and returned heavily directly)
  if (brokeTop && candle.close < rangeHigh && isStrongTopRejection) {
    score += 3;
    type = "Bull Trap";
    justification = "Rompimento do teto (resistência) seguido de violento recuo e pavio superior formaram uma Bull Trap clássica. Compradores estão encurralados no topo.";
    signal = "Short"; // Invalida Long
  }
  if (brokeBottom && candle.close > rangeLow && isStrongBottomRejection) {
    score += 3;
    type = "Bear Trap";
    justification = "Rompeu o piso (suporte), varreu stops e retraiu rápido (Candle forte ou pavio longo de defesa). Bear trap cristalina, o Smart Money recomprou mais barato.";
    signal = "Long"; // Invalida Short
  }

  // Extra Weight for High Volume confirming the Trap defense.
  if (isHighVolume && score > 0) {
    score += 2;
    justification += " Volume altíssimo no candle reforça completamente a presença de liquidez institucional e valida a manipulação.";
  }

  let probability = score >= 7 ? 85 : score >= 5 ? 65 : score > 0 ? 40 : 0;
  if (score === 0) signal = currentSignal; // Maintain macro integrity

  return {
    manipulationDetected: score >= 4,
    type,
    signal,
    probability,
    justification,
    score
  };
}

function detectPreMovimento(
  klines: KlineData[], adx: number, bb: { bandwidth: number }, atr: number,
  obvTrend: string, rsi: number, currentPrice: number, emaShortAboveLong: boolean
): PreMovimento {
  let score = 0;
  const detalhes: string[] = [];

  // 1. Compressão (Bollinger + ATR + ADX)
  const atrPct = (atr / currentPrice) * 100;
  if (bb.bandwidth < 3) { score += 20; detalhes.push("Bandas de Bollinger comprimidas — volatilidade muito baixa"); }
  else if (bb.bandwidth < 5) { score += 10; detalhes.push("Bandas de Bollinger relativamente estreitas"); }

  if (atrPct < 1.5) { score += 15; detalhes.push("ATR em queda — mercado comprimido"); }
  else if (atrPct < 2.5) { score += 7; detalhes.push("ATR moderadamente baixo"); }

  if (adx < 20) { score += 15; detalhes.push("ADX < 20 — sem tendência, acumulação provável"); }

  // 2. Acumulação (lateralização + múltiplos toques)
  const closes = klines.map(k => k.close);
  const recent20 = closes.slice(-20);
  const high20 = Math.max(...recent20);
  const low20 = Math.min(...recent20);
  const rangePct = ((high20 - low20) / currentPrice) * 100;
  if (rangePct < 3) { score += 15; detalhes.push("Range estreito nos últimos 20 candles — acumulação"); }
  else if (rangePct < 5) { score += 8; detalhes.push("Range moderado — possível acumulação"); }

  // Múltiplos toques em suporte/resistência
  const lows20 = klines.slice(-20).map(k => k.low);
  const minLow = Math.min(...lows20);
  const touches = lows20.filter(l => Math.abs(l - minLow) / minLow < 0.005).length;
  if (touches >= 3) { score += 10; detalhes.push(`${touches} toques no suporte — pressão acumulada`); }

  // 3. Volume antecipado
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVol3 = klines.slice(-3).reduce((s, k) => s + k.volume, 0) / 3;
  if (recentVol3 > avgVol * 1.3 && rangePct < 5) { score += 12; detalhes.push("Volume crescente em zona de compressão"); }
  if (obvTrend === "Crescente") { score += 8; detalhes.push("OBV crescente — acumulação de volume"); }
  else if (obvTrend === "Decrescente") { score += 5; detalhes.push("OBV decrescente — distribuição de volume"); }

  // 4. ADX começando a subir
  // Approximate: compare current ADX to a "compressed" state
  if (adx >= 18 && adx <= 25) { score += 10; detalhes.push("ADX subindo após compressão — início de tendência"); }

  // 5. Pressão de preço (candles comprimidos perto de extremo)
  const distToHigh = (high20 - currentPrice) / (high20 - low20);
  if (distToHigh < 0.2 && rangePct < 5) { score += 5; detalhes.push("Preço pressionando resistência do range"); }
  else if (distToHigh > 0.8 && rangePct < 5) { score += 5; detalhes.push("Preço pressionando suporte do range"); }

  // Direção provável
  let direcaoProvavel: "LONG" | "SHORT" = "LONG";
  if (obvTrend === "Decrescente" && !emaShortAboveLong) direcaoProvavel = "SHORT";
  else if (obvTrend === "Crescente" || emaShortAboveLong) direcaoProvavel = "LONG";
  else if (distToHigh > 0.5) direcaoProvavel = "SHORT";

  // Classificação
  const ativo = score >= 50;
  const intensidade = score >= 70 ? "ALTA" : score >= 50 ? "MÉDIA" : "BAIXA";
  const status = score >= 70
    ? "Breakout iminente — alta probabilidade de movimento explosivo"
    : score >= 50
    ? "Atenção — sinais de pré-movimento detectados, aguardando confirmação"
    : "Sem sinais significativos de pré-movimento";

  return { ativo, score: Math.min(100, score), direcaoProvavel, intensidade, status, detalhes };
}

function detectConfirmedMovement(
  klines: KlineData[], adx: number, obvTrend: string,
  currentPrice: number, supports: number[], resistances: number[],
  emaShortAboveLong: boolean
): ConfirmedMovement {
  let score = 0;
  const detalhes: string[] = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVol = klines[last].volume;

  // 1. Rompimento (+30)
  const high20 = Math.max(...klines.slice(-20).map(k => k.high));
  const low20 = Math.min(...klines.slice(-20).map(k => k.low));
  const bodyRatio = Math.abs(klines[last].close - klines[last].open) / (klines[last].high - klines[last].low + 0.0001);

  if (closes[last] > high20 && bodyRatio > 0.5) {
    score += 30; detalhes.push("Rompimento de alta confirmado — candle fechou acima do range com corpo forte");
  } else if (closes[last] < low20 && bodyRatio > 0.5) {
    score += 30; detalhes.push("Rompimento de baixa confirmado — candle fechou abaixo do range com corpo forte");
  } else if (closes[last] > resistances[0] * 0.998 && bodyRatio > 0.4) {
    score += 15; detalhes.push("Preço testando rompimento da resistência principal");
  } else if (closes[last] < supports[0] * 1.002 && bodyRatio > 0.4) {
    score += 15; detalhes.push("Preço testando rompimento do suporte principal");
  }

  // 2. Volume (+25)
  if (recentVol >= avgVol * 2) {
    score += 25; detalhes.push("Volume ≥ 2x média — confirmação forte");
  } else if (recentVol >= avgVol * 1.5) {
    score += 15; detalhes.push("Volume ≥ 1.5x média — confirmação moderada");
  }

  // 3. ADX (+20)
  if (adx >= 30) {
    score += 20; detalhes.push(`ADX ${adx.toFixed(0)} — tendência muito forte`);
  } else if (adx >= 25) {
    score += 12; detalhes.push(`ADX ${adx.toFixed(0)} — tendência confirmada`);
  }

  // 4. Estrutura HH/HL ou LH/LL (+15)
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

  // 5. Continuidade — sem pavio contra (+10)
  const lastCandle = klines[last];
  const isUp = lastCandle.close > lastCandle.open;
  const upperWick = lastCandle.high - Math.max(lastCandle.open, lastCandle.close);
  const lowerWick = Math.min(lastCandle.open, lastCandle.close) - lastCandle.low;
  const bodySize = Math.abs(lastCandle.close - lastCandle.open);
  const counterWick = isUp ? upperWick : lowerWick;
  if (bodySize > 0 && counterWick / bodySize < 0.3) {
    score += 10; detalhes.push("Candle sem pavio contra o movimento — continuidade forte");
  }

  // Direção
  const direcao: "LONG" | "SHORT" = closes[last] > closes[last - 1] && emaShortAboveLong ? "LONG" : "SHORT";

  // Classificação
  const ativo = score >= 60;
  const forca = score >= 75 ? "FORTE" : score >= 60 ? "MÉDIO" : "FRACO";
  const status = score >= 75
    ? "🚀 Movimento forte em andamento — oportunidade ativa"
    : score >= 60
    ? "Movimento confirmado — monitorar continuidade"
    : "Sem movimento confirmado";

  return { ativo, score: Math.min(100, score), direcao, forca, status, detalhes };
}

function consolidateSignal(indicators: { signal: Signal }[]): Signal {
  let longScore = 0, shortScore = 0;
  for (const ind of indicators) {
    if (ind.signal === "Long") longScore++;
    else if (ind.signal === "Short") shortScore++;
  }
  const total = indicators.length;
  if (longScore / total >= 0.5) return "Long";
  if (shortScore / total >= 0.5) return "Short";
  return "Aguardar";
}

// ── Controle de comportamento inteligente: sinais consecutivos conflitantes ──
interface ConflictTracker {
  lastSignal: Signal;
  conflictCount: number;
  lastUpdated: number;
}
const conflictTracker: Record<string, ConflictTracker> = {};

function updateConflictTracker(symbol: string, newSignal: Signal): { penaltyFactor: number; conflictCount: number } {
  const now = Date.now();
  const tracker = conflictTracker[symbol];
  if (!tracker) {
    conflictTracker[symbol] = { lastSignal: newSignal, conflictCount: 0, lastUpdated: now };
    return { penaltyFactor: 1.0, conflictCount: 0 };
  }
  // Reset conflict if older than 4h
  if (now - tracker.lastUpdated > 4 * 60 * 60 * 1000) {
    conflictTracker[symbol] = { lastSignal: newSignal, conflictCount: 0, lastUpdated: now };
    return { penaltyFactor: 1.0, conflictCount: 0 };
  }
  const isConflict = tracker.lastSignal !== "Aguardar" && newSignal !== "Aguardar" && tracker.lastSignal !== newSignal;
  if (isConflict) {
    tracker.conflictCount = Math.min(tracker.conflictCount + 1, 3);
  } else if (newSignal === tracker.lastSignal) {
    tracker.conflictCount = Math.max(0, tracker.conflictCount - 1);
  }
  tracker.lastSignal = newSignal;
  tracker.lastUpdated = now;
  // Every conflicting signal reduces confidence by 15% (max 45% penalty)
  const penaltyFactor = Math.max(0.55, 1.0 - tracker.conflictCount * 0.15);
  return { penaltyFactor, conflictCount: tracker.conflictCount };
}

// ── Motor central de confluência com pesos ajustados ──
function calcWeightedConfluence(
  klines: KlineData[],
  closes: number[],
  rsi: number,
  macd: { macd: number; signal: number; histogram: number },
  adx: number,
  atr: number,
  currentPrice: number,
  emaShortAboveLong: boolean,
  ema50: number[],
  obvTrend: string,
  supports: number[],
  resistances: number[],
  vwapValue: number,
  ema14: number[]
): {
  signalDirection: "Long" | "Short" | "Aguardar";
  confluenceScore: number;
  longConfluences: number;
  shortConfluences: number;
  confirmedIndicators: string[];
  filteredReasons: string[];
  isTrendUp: boolean;
  isTrendDown: boolean;
  isVolUp: boolean;
  isVolDown: boolean;
  isMacdPos: boolean;
  isMacdNeg: boolean;
  recentRejBottom: boolean;
  recentRejTop: boolean;
  isLateral: boolean;
  candleQuality: boolean;
} {
  const filteredReasons: string[] = [];
  const confirmedIndicators: string[] = [];

  // ── 0. FILTRO DE LATERALIZAÇÃO (ESSENCIAL) ──
  // EMAs muito próximas = lateralização
  const ema14Last = ema14[ema14.length - 1];
  const ema50Last = ema50[ema50.length - 1];
  const emaSpread = Math.abs(ema14Last - ema50Last) / currentPrice * 100;
  const isLateral = emaSpread < 0.5 && rsi >= 45 && rsi <= 55;
  
  if (isLateral) {
    filteredReasons.push("Mercado em lateralização — EMAs convergindo e RSI neutro. Aguardar definição.");
  }

  // ── 1. Tendência (EMA + SMA + VWAP) — reforçado em rompimentos claros ──
  const isTrendUp = !isLateral && emaShortAboveLong && currentPrice > ema50Last && currentPrice > vwapValue;
  const isTrendDown = !isLateral && !emaShortAboveLong && currentPrice < ema50Last && currentPrice < vwapValue;
  if (isTrendUp) confirmedIndicators.push("Tendência de alta clara (EMA14>EMA50, preço acima VWAP)");
  if (isTrendDown) confirmedIndicators.push("Tendência de baixa clara (EMA14<EMA50, preço abaixo VWAP)");

  // ── 2. Volume crescente (OBV + volume recente vs média 10) — MAIS RÍGIDO ──
  const avgVol10 = klines.slice(-10).reduce((s, k) => s + k.volume, 0) / 10;
  const lastVol = klines[klines.length - 1].volume;
  const isVolUp = obvTrend === "Crescente" && lastVol > avgVol10;  // MUDANÇA: > média (não >= 0.9x)
  const isVolDown = obvTrend === "Decrescente" && lastVol > avgVol10;
  if (isVolUp) confirmedIndicators.push("Volume crescente (OBV+ e volume acima da média)");
  if (isVolDown) confirmedIndicators.push("Volume decrescente (OBV- e pressão vendedora)");

  // ── 3. MACD — somente cruzamentos consistentes com tendência ──
  const isMacdPos = macd.histogram > 0 && macd.macd > macd.signal;
  const isMacdNeg = macd.histogram < 0 && macd.macd < macd.signal;
  if (isMacdPos && isTrendUp) confirmedIndicators.push("MACD positivo com cruzamento consistente na alta");
  if (isMacdNeg && isTrendDown) confirmedIndicators.push("MACD negativo com cruzamento consistente na baixa");

  // ── 4. RSI — ignorar leituras extremas 80/20 sem volume confirmado ──
  const rsiExtremeWithoutVolume = (rsi > 80 || rsi < 20) && lastVol < avgVol10 * 1.5;
  if (rsiExtremeWithoutVolume) {
    filteredReasons.push(`RSI em extremo (${rsi.toFixed(1)}) sem confirmação de volume — sinal ignorado`);
  }

  // ── 5. Rejeição de suporte/resistência (confirmação de preço action) ──
  const recentRejBottom = klines.slice(-3).some(k =>
    k.low <= supports[0] * 1.02 &&
    (Math.min(k.open, k.close) - k.low) > Math.abs(k.open - k.close) * 1.5
  );
  const recentRejTop = klines.slice(-3).some(k =>
    k.high >= resistances[0] * 0.98 &&
    (k.high - Math.max(k.open, k.close)) > Math.abs(k.open - k.close) * 1.5
  );
  if (recentRejBottom) confirmedIndicators.push("Rejeição de suporte anterior confirmada");
  if (recentRejTop) confirmedIndicators.push("Rejeição de resistência anterior confirmada");

  // ── Contagem de confluências ──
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

  // ── 6. QUALIDADE DO CANDLE DE ENTRADA (NOVO) ──
  const lastCandle = klines[klines.length - 1];
  const body = Math.abs(lastCandle.close - lastCandle.open) || 0.0001;
  const candleRange = lastCandle.high - lastCandle.low || 0.0001;
  const bodyRatio = body / candleRange;
  const candleQuality = bodyRatio >= 0.6;  // Corpo forte (>= 60% do range)
  
  if (!candleQuality) {
    filteredReasons.push(`Candle de entrada fraco — corpo apenas ${(bodyRatio * 100).toFixed(0)}% do range. Aguardar confirmação.`);
  }

  // ── 7. FILTRO DE LATERALIZAÇÃO ──
  if (isLateral) {
    longConfluences = 0;
    shortConfluences = 0;
  }

  // ── 8. FILTRO DE QUALIDADE DO CANDLE ──
  if (!candleQuality && !isLateral) {
    if (longConfluences > 0) longConfluences--;
    if (shortConfluences > 0) shortConfluences--;
  }

  // ── Filtro de Falsos Rompimentos ──
  const prevCandle = klines[klines.length - 2];
  const upperWick = lastCandle.high - Math.max(lastCandle.close, lastCandle.open);
  const lowerWick = Math.min(lastCandle.close, lastCandle.open) - lastCandle.low;

  // Filtro 1: pavio > 2x corpo na direção oposta ao sinal
  if (upperWick > body * 2) {
    filteredReasons.push("Pavio superior > 2x o corpo — rejeição de alta, risco de reversão");
    if (longConfluences > 0) longConfluences = Math.max(0, longConfluences - 1);
  }
  if (lowerWick > body * 2) {
    filteredReasons.push("Pavio inferior > 2x o corpo — rejeição de baixa, risco de reversão");
    if (shortConfluences > 0) shortConfluences = Math.max(0, shortConfluences - 1);
  }

  // Filtro 2: volume abaixo da média dos últimos 10 candles
  if (lastVol < avgVol10 * 0.9) {
    filteredReasons.push("Volume abaixo da média dos últimos 10 candles — movimento sem força real");
    longConfluences = Math.max(0, longConfluences - 1);
    shortConfluences = Math.max(0, shortConfluences - 1);
  }

  // Filtro 3: rompimento não confirmado em candle seguinte (prev candle contradiz)
  const prevBodyPos = prevCandle.close > prevCandle.open;
  const currBodyPos = lastCandle.close > lastCandle.open;
  if (prevBodyPos !== currBodyPos && body < avgVol10 * 0.01) {
    filteredReasons.push("Rompimento não confirmado — candle seguinte contradiz direção");
  }

  // Filtro 4: RSI extremo sem volume
  if (rsiExtremeWithoutVolume) {
    longConfluences = 0;
    shortConfluences = 0;
  }

  // ── NOVA LÓGICA: Score EXIGENTE ──
  // 4 indicadores = sinal válido
  // 3 indicadores = apenas observar (não emite sinal)
  // <3 = ignorado
  let signalDirection: "Long" | "Short" | "Aguardar" = "Aguardar";
  let confluenceScore = 0;

  if (longConfluences >= 4) {
    signalDirection = "Long";
    confluenceScore = 90;  // 4 = alta confiança
  } else if (shortConfluences >= 4) {
    signalDirection = "Short";
    confluenceScore = 90;
  } else if (longConfluences === 3 || shortConfluences === 3) {
    // 3 indicadores = apenas observar, não gerar sinal
    filteredReasons.push(
      `Confluência parcial: ${longConfluences >= 3 ? `LONG ${longConfluences}` : ""}${shortConfluences >= 3 ? `SHORT ${shortConfluences}` : ""}/4 — aguardar 4º indicador para confirmação`
    );
  } else {
    if (longConfluences > 0 || shortConfluences > 0 || isLateral) {
      filteredReasons.push(
        `Confluência insuficiente: LONG ${longConfluences}/4, SHORT ${shortConfluences}/4 — mínimo de 4 exigido para sinal`
      );
    }
  }

  return { signalDirection, confluenceScore, longConfluences, shortConfluences, confirmedIndicators, filteredReasons, isTrendUp, isTrendDown, isVolUp, isVolDown, isMacdPos, isMacdNeg, recentRejBottom, recentRejTop, isLateral, candleQuality };
}

// ── Gerador de Justificativa Direta de Sinal ──
function buildSignalJustification(
  signal: Signal,
  confluenceScore: number,
  longConfluences: number,
  shortConfluences: number,
  confirmedIndicators: string[],
  filteredReasons: string[],
  atr: number,
  currentPrice: number,
  stopLoss: number,
  takeProfit: number,
  risklevel: string,
  conflictCount: number,
  penaltyFactor: number,
  isLateral: boolean,
  candleQuality: boolean
): SignalJustification {
  const activeCount = signal === "Long" ? longConfluences : signal === "Short" ? shortConfluences : 0;
  const confidenceLevel: SignalJustification["confidenceLevel"] =
    activeCount >= 4 ? "Alta" :
    activeCount === 3 ? "Média" :
    signal === "Aguardar" ? "Ignorado" : "Baixa";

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
      ? isLateral 
        ? `🟡 LATERALIZAÇÃO: mercado sem direção clara — ${filteredReasons[0]}`
        : `NEUTRO: sinal ignorado — ${filteredReasons[0]}`
      : "AGUARDAR: sem confluência sistêmica suficiente para operar.";
  }

  let riskNote = "";
  if (signal !== "Aguardar") {
    riskNote = confidenceLevel === "Alta"
      ? "✅ Alta confiança — 4 indicadores alinhados. Operar com tamanho normal."
      : confidenceLevel === "Média"
      ? "⚠️ Média confiança — 3 indicadores alinhados. Reduzir tamanho da posição."
      : "🚫 Baixa confiança — menos de 3 indicadores. Não operar.";

    if (conflictCount >= 2) {
      riskNote += ` ⚡ Atenção: ${conflictCount} sinais conflitantes recentes — agressividade reduzida em ${((1-penaltyFactor)*100).toFixed(0)}%.`;
    }
  } else {
    riskNote = `🚫 Sinal não emitido. ${filteredReasons.length > 0 ? filteredReasons.join(" | ") : "Condições insuficientes"}. Aguardar próxima vela.`;
  }

  const atrNote = `ATR atual: ${atrPct}% do preço (${atr > 0 ? atr.toFixed(currentPrice >= 1 ? 2 : 6) : "N/A"}). Stop baseado em estrutura + ${1.5}x ATR. R:R estimado = 1:${rr}.`;

  return {
    headline,
    probability: Math.round(confluenceScore * penaltyFactor),
    confidenceLevel,
    indicators: confirmedIndicators,
    riskNote,
    atrNote,
    filteredReasons: filteredReasons.length > 0 ? filteredReasons : undefined,
  };
}

function detectPatterns(klines: KlineData[], rsi: number, macd: { histogram: number }): PatternDetected[] {
  const patterns: PatternDetected[] = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  const recentHigh = Math.max(...closes.slice(-20));
  const recentLow = Math.min(...closes.slice(-20));
  const range = recentHigh - recentLow;
  const currentPrice = closes[last];
  const avgVolume = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVolume = klines[last].volume;
  const atr = calcATR(klines);
  const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  const swingLookback = 5;
  const swings: Array<{ price: number; index: number; type: "high" | "low" }> = [];
  let resolvedSpecificReversal = false;

  for (let i = swingLookback; i < klines.length - swingLookback; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = 1; j <= swingLookback; j++) {
      if (klines[i - j].high >= klines[i].high || klines[i + j].high > klines[i].high) isHigh = false;
      if (klines[i - j].low <= klines[i].low || klines[i + j].low < klines[i].low) isLow = false;
    }
    if (isHigh) swings.push({ price: klines[i].high, index: i, type: "high" });
    if (isLow) swings.push({ price: klines[i].low, index: i, type: "low" });
  }

  const swingHighs = swings.filter(s => s.type === "high");
  const swingLows = swings.filter(s => s.type === "low");
  const latestHighs = swingHighs.slice(-6);
  const latestLows = swingLows.slice(-8);
  const shoulderTolerance = clamp((atr / Math.max(currentPrice, 1e-9)) * 1.4, 0.012, 0.045);
  const doubleTolerance = clamp((atr / Math.max(currentPrice, 1e-9)) * 0.75, 0.0035, 0.012);
  const maxDoubleSeparation = Math.min(Math.max(swingLookback * 10, 24), Math.floor(klines.length * 0.55));
  const minShoulderSpacing = Math.max(swingLookback * 2, 8);

  if (latestHighs.length >= 3 && latestLows.length >= 2 && atr > 0) {
    const leftShoulder = latestHighs[latestHighs.length - 3];
    const head = latestHighs[latestHighs.length - 2];
    const rightShoulder = latestHighs[latestHighs.length - 1];
    const leftValley = latestLows.filter(l => l.index > leftShoulder.index && l.index < head.index).slice(-1)[0];
    const rightValley = latestLows.find(l => l.index > head.index && l.index < rightShoulder.index);
    const shoulderDiff = Math.abs(leftShoulder.price - rightShoulder.price) / Math.max(leftShoulder.price, 1e-9);
    const headProminence = head.price - Math.max(leftShoulder.price, rightShoulder.price);
    const leftSpan = head.index - leftShoulder.index;
    const rightSpan = rightShoulder.index - head.index;
    const temporalBalance = Math.min(leftSpan, rightSpan) / Math.max(leftSpan, rightSpan, 1e-9);
    const validOrder = Boolean(leftValley && rightValley && leftShoulder.index < leftValley.index && leftValley.index < head.index && head.index < rightValley.index && rightValley.index < rightShoulder.index);
    const neckline = leftValley && rightValley ? Math.min(leftValley.price, rightValley.price) : null;
    const confirmed = neckline !== null && currentPrice < neckline;

    if (
      leftValley && rightValley &&
      validOrder &&
      head.price > leftShoulder.price &&
      head.price > rightShoulder.price &&
      shoulderDiff <= shoulderTolerance &&
      leftSpan >= minShoulderSpacing &&
      rightSpan >= minShoulderSpacing &&
      temporalBalance >= 0.55 &&
      headProminence >= Math.max(atr * 0.55, head.price * 0.0035) &&
      leftShoulder.price - leftValley.price >= atr * 0.55 &&
      rightShoulder.price - rightValley.price >= atr * 0.55
    ) {
      resolvedSpecificReversal = true;
      patterns.push({
        name: "Head & Shoulders (OCO)",
        type: "reversal",
        direction: "Short",
        confidence: confirmed ? 86 : 64,
        description: confirmed
          ? `OCO confirmado: cabeca acima dos ombros e fechamento abaixo da neckline em ${fp(neckline ?? currentPrice)}.`
          : `OCO em formacao: cabeca clara, ombros simetricos e neckline em ${fp(neckline ?? currentPrice)} aguardando fechamento.`
      });
    }
  }

  const inverseLows = swingLows.slice(-6);
  const inverseHighs = swingHighs.slice(-8);
  if (inverseLows.length >= 3 && inverseHighs.length >= 2 && atr > 0) {
    const leftShoulder = inverseLows[inverseLows.length - 3];
    const head = inverseLows[inverseLows.length - 2];
    const rightShoulder = inverseLows[inverseLows.length - 1];
    const leftPeak = inverseHighs.filter(h => h.index > leftShoulder.index && h.index < head.index).slice(-1)[0];
    const rightPeak = inverseHighs.find(h => h.index > head.index && h.index < rightShoulder.index);
    const shoulderDiff = Math.abs(leftShoulder.price - rightShoulder.price) / Math.max(leftShoulder.price, 1e-9);
    const headProminence = Math.min(leftShoulder.price, rightShoulder.price) - head.price;
    const leftSpan = head.index - leftShoulder.index;
    const rightSpan = rightShoulder.index - head.index;
    const temporalBalance = Math.min(leftSpan, rightSpan) / Math.max(leftSpan, rightSpan, 1e-9);
    const validOrder = Boolean(leftPeak && rightPeak && leftShoulder.index < leftPeak.index && leftPeak.index < head.index && head.index < rightPeak.index && rightPeak.index < rightShoulder.index);
    const neckline = leftPeak && rightPeak ? Math.max(leftPeak.price, rightPeak.price) : null;
    const confirmed = neckline !== null && currentPrice > neckline;

    if (
      leftPeak && rightPeak &&
      validOrder &&
      head.price < leftShoulder.price &&
      head.price < rightShoulder.price &&
      shoulderDiff <= shoulderTolerance &&
      leftSpan >= minShoulderSpacing &&
      rightSpan >= minShoulderSpacing &&
      temporalBalance >= 0.55 &&
      headProminence >= Math.max(atr * 0.55, head.price * 0.0035) &&
      leftPeak.price - leftShoulder.price >= atr * 0.55 &&
      rightPeak.price - rightShoulder.price >= atr * 0.55
    ) {
      resolvedSpecificReversal = true;
      patterns.push({
        name: "Inverse Head & Shoulders (OCOI)",
        type: "reversal",
        direction: "Long",
        confidence: confirmed ? 86 : 64,
        description: confirmed
          ? `OCOI confirmado: cabeca abaixo dos ombros e fechamento acima da neckline em ${fp(neckline ?? currentPrice)}.`
          : `OCOI em formacao: cabeca clara, ombros simetricos e neckline em ${fp(neckline ?? currentPrice)} aguardando fechamento.`
      });
    }
  }

  if (!resolvedSpecificReversal && swingHighs.length >= 2 && atr > 0) {
    const p1 = swingHighs[swingHighs.length - 2];
    const p2 = swingHighs[swingHighs.length - 1];
    const diff = Math.abs(p1.price - p2.price) / Math.max(p1.price, 1e-9);
    const between = klines.slice(p1.index, p2.index + 1);
    const neckline = Math.min(...between.map(k => k.low));
    const avgTop = (p1.price + p2.price) / 2;
    const necklineDepth = avgTop - neckline;
    const p1Depth = p1.price - neckline;
    const p2Depth = p2.price - neckline;
    const depthBalance = Math.min(p1Depth, p2Depth) / Math.max(p1Depth, p2Depth, 1e-9);
    const noHiddenHead = Math.max(...between.map(k => k.high)) <= avgTop + atr * 0.35;
    const meaningfulNeckline = necklineDepth / atr >= 0.8 && necklineDepth / Math.max(avgTop, 1e-9) >= Math.max(0.004, doubleTolerance * 0.45);

    if (p2.index - p1.index >= swingLookback * 2 && p2.index - p1.index <= maxDoubleSeparation && diff <= doubleTolerance && noHiddenHead && meaningfulNeckline && depthBalance >= 0.82) {
      patterns.push({
        name: "Double Top",
        type: "reversal",
        direction: "Short",
        confidence: currentPrice < neckline ? 82 : 58,
        description: `Topo duplo com dois topos proximos, neckline em ${fp(neckline)} e profundidade ${(necklineDepth / atr).toFixed(2)} ATR.`
      });
    }
  }

  if (!resolvedSpecificReversal && swingLows.length >= 2 && atr > 0) {
    const p1 = swingLows[swingLows.length - 2];
    const p2 = swingLows[swingLows.length - 1];
    const diff = Math.abs(p1.price - p2.price) / Math.max(p1.price, 1e-9);
    const between = klines.slice(p1.index, p2.index + 1);
    const neckline = Math.max(...between.map(k => k.high));
    const avgBottom = (p1.price + p2.price) / 2;
    const necklineDepth = neckline - avgBottom;
    const p1Depth = neckline - p1.price;
    const p2Depth = neckline - p2.price;
    const depthBalance = Math.min(p1Depth, p2Depth) / Math.max(p1Depth, p2Depth, 1e-9);
    const noHiddenHead = Math.min(...between.map(k => k.low)) >= avgBottom - atr * 0.35;
    const meaningfulNeckline = necklineDepth / atr >= 0.8 && necklineDepth / Math.max(avgBottom, 1e-9) >= Math.max(0.004, doubleTolerance * 0.45);

    if (p2.index - p1.index >= swingLookback * 2 && p2.index - p1.index <= maxDoubleSeparation && diff <= doubleTolerance && noHiddenHead && meaningfulNeckline && depthBalance >= 0.82 && rsi < 48) {
      patterns.push({
        name: "Double Bottom",
        type: "reversal",
        direction: "Long",
        confidence: currentPrice > neckline ? 82 : 58,
        description: `Fundo duplo com dois fundos proximos, neckline em ${fp(neckline)} e profundidade ${(necklineDepth / atr).toFixed(2)} ATR.`
      });
    }
  }

  if (closes[last] > closes[last - 5] && range / currentPrice < 0.05 && macd.histogram > 0) {
    patterns.push({ name: "Bandeira de Alta", type: "continuation", direction: "Long", confidence: Math.min(85, 60 + Math.abs(macd.histogram / currentPrice) * 10000), description: "Consolidação após impulso altista com momentum positivo no MACD." });
  }

  const lows = klines.slice(-30).map(k => k.low);
  const minLow = Math.min(...lows);
  const lowCount = lows.filter(l => Math.abs(l - minLow) / minLow < 0.01).length;
  if (!resolvedSpecificReversal && !patterns.some(p => p.name === "Double Bottom") && lowCount >= 3 && rsi < 35) {
    patterns.push({ name: "Suporte testado", type: "reversal", direction: "Long", confidence: Math.min(72, 50 + lowCount * 4), description: `Múltiplos testes próximos ao suporte de ${fp(minLow)}, mas sem geometria suficiente para classificar como fundo duplo.` });
  }

  const highs20 = klines.slice(-20).map(k => k.high);
  const lows20 = klines.slice(-20).map(k => k.low);
  if ((Math.max(...highs20) - Math.min(...highs20)) / currentPrice < 0.03 && (Math.max(...lows20) - Math.min(...lows20)) / currentPrice < 0.03) {
    patterns.push({ name: "Triângulo Simétrico", type: "continuation", direction: "Aguardar", confidence: 60, description: "Compressão de preço. Aguardar rompimento com volume." });
  }

  if (recentVolume > avgVolume * 2 && Math.abs(closes[last] - closes[last - 1]) / closes[last - 1] > 0.02) {
    patterns.push({ name: "Explosão de Volume", type: "continuation", direction: closes[last] > closes[last - 1] ? "Long" : "Short", confidence: 75, description: "Volume muito acima da média com candle de impulso forte." });
  }

  if (patterns.length === 0) {
    patterns.push({ name: "Sem padrão claro", type: "continuation", direction: "Aguardar", confidence: 30, description: "Nenhum padrão gráfico clássico identificado." });
  }
  return patterns;
}

function fp(price: number): string {
  return formatAssetPrice(price, { currency: true });
}

function identifySetup(
  signal: Signal, adx: number, rsi: number, obvTrend: string, 
  bbPosition: string, atr: number, currentPrice: number, 
  patterns: PatternDetected[], klines: KlineData[]
): SetupIdentified {
  const avgVolume = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const recentVol = klines[klines.length - 1].volume;
  const volStrong = recentVol > avgVolume * 1.5;

  if (patterns.some(p => p.name === "Explosão de Volume") && adx > 25) {
    return { name: "Rompimento confirmado", status: "Confirmado", description: "Rompimento com volume forte e ADX confirmando tendência." };
  }
  if (signal !== "Aguardar" && adx > 20 && rsi > 40 && rsi < 60 && obvTrend === "Crescente") {
    return { name: "Pullback na tendência", status: volStrong ? "Confirmado" : "Aguardando", description: "Retração dentro da tendência principal com possível retomada." };
  }
  if ((rsi < 30 || rsi > 70) && patterns.some(p => p.type === "reversal")) {
    return { name: "Reversão", status: "Aguardando", description: "RSI em extremo com padrão de reversão. Necessita confirmação de volume." };
  }
  if (patterns.some(p => p.name.includes("Triângulo")) && !volStrong) {
    return { name: "Fake breakout possível", status: "Fraco", description: "Consolidação sem volume. Risco de falso rompimento." };
  }
  return { name: "Sem setup claro", status: "Fraco", description: "Indicadores não convergem para um setup operacional confiável." };
}

function detectTraps(
  signal: Signal, adx: number, rsi: number, obvTrend: string, 
  klines: KlineData[], macdHist: number
): TrapDetection[] {
  const traps: TrapDetection[] = [];
  const closes = klines.map(k => k.close);
  const last = closes.length - 1;
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;

  if (klines[last].volume < avgVol * 0.5 && Math.abs(closes[last] - closes[last - 1]) / closes[last - 1] > 0.015) {
    traps.push({ detected: true, type: "Falso rompimento", description: "Movimento de preço significativo com volume muito abaixo da média — possível armadilha." });
  }

  if ((signal === "Long" && macdHist < 0) || (signal === "Short" && macdHist > 0)) {
    traps.push({ detected: true, type: "Divergência", description: "Sinal e MACD em direções opostas — divergência que pode invalidar o movimento." });
  }

  if (rsi > 75 && signal === "Long") {
    traps.push({ detected: true, type: "Sobrecompra extrema", description: "RSI em zona de sobrecompra extrema — alto risco de correção abrupta." });
  }
  if (rsi < 25 && signal === "Short") {
    traps.push({ detected: true, type: "Sobrevenda extrema", description: "RSI em zona de sobrevenda extrema — possível bounce de alívio." });
  }

  if (adx < 15 && obvTrend === "Estável") {
    traps.push({ detected: true, type: "Região perigosa", description: "Mercado sem tendência e sem volume — condições desfavoráveis para operar." });
  }

  return traps;
}

function buildDecisionFilter(
  signal: Signal, adx: number, rsi: number, obvTrend: string,
  setup: SetupIdentified, traps: TrapDetection[]
): DecisionFilter {
  const reasons: string[] = [];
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

function buildEntryConditions(signal: Signal, setup: SetupIdentified, supports: number[], resistances: number[]): EntryConditions {
  if (signal === "Long") {
    return {
      whenToEnter: setup.status === "Confirmado"
        ? `Entrar após confirmação do rompimento acima de ${fp(resistances[0])} com volume forte e fechamento de candle acima do nível.`
        : `Aguardar pullback no suporte de ${fp(supports[0])} com candle de rejeição (pavio inferior longo) e volume crescente antes de entrar.`,
      whenNotToEnter: "Evitar entrada em lateralização, sem volume ou com RSI em sobrecompra (>70). Não entrar contra a tendência principal.",
    };
  }
  if (signal === "Short") {
    return {
      whenToEnter: setup.status === "Confirmado"
        ? `Entrar após confirmação do rompimento abaixo de ${fp(supports[0])} com volume forte e fechamento de candle abaixo do nível.`
        : `Aguardar rejeição na resistência de ${fp(resistances[0])} com candle de rejeição (pavio superior longo) e volume crescente.`,
      whenNotToEnter: "Evitar entrada em lateralização, sem volume ou com RSI em sobrevenda (<30). Não entrar contra a tendência semanal.",
    };
  }
  return {
    whenToEnter: "Aguardar definição clara de tendência. Não operar em mercado lateral sem setup confirmado.",
    whenNotToEnter: "Evitar qualquer entrada até que haja rompimento direcional com volume e confirmação de pelo menos 2 indicadores.",
  };
}

function buildTradeStrategy(
  signal: Signal, currentPrice: number, supports: number[], resistances: number[], 
  atr: number, riskLevel: RiskLevel, klines: KlineData[] = []
): TradeStrategy {
  const atrMultiplier = 1.8;  // Mais elástico para evitar stop hunts
  const minAtrStop = atr * 2.0;  // Mínimo 2x ATR de distância
  const liquidityBuffer = 1.005;  // 0.5% fora de zonas de liquidez

  // Função auxiliar para evitar zonas de liquidez óbvias
  function getSafeStopPrice(baseStop: number, direction: "long" | "short"): number {
    if (klines.length < 20) return baseStop;
    
    const recentHighs = klines.slice(-20).map(k => k.high);
    const recentLows = klines.slice(-20).map(k => k.low);
    const maxHigh = Math.max(...recentHighs);
    const minLow = Math.min(...recentLows);
    
    if (direction === "long") {
      // Para LONG: garantir stop abaixo de zonas de liquidez
      const safeZone = minLow * liquidityBuffer;
      if (baseStop > safeZone) return safeZone;
    } else {
      // Para SHORT: garantir stop acima de zonas de liquidez  
      const safeZone = maxHigh / liquidityBuffer;
      if (baseStop < safeZone) return safeZone;
    }
    return baseStop;
  }

  if (signal === "Long") {
    // Stop = último fundo relevante OU ATR-based, o que for mais distante (seguro)
    let structureStop = supports[0] || currentPrice * 0.97;
    structureStop = getSafeStopPrice(structureStop, "long");
    
    const atrStop = currentPrice - atr * atrMultiplier;
    let sl = Math.min(structureStop, atrStop);
    if (currentPrice - sl < minAtrStop) sl = currentPrice - minAtrStop;
    // VALIDAÇÃO CRÍTICA: Stop NUNCA acima da entrada em LONG
    if (sl >= currentPrice) sl = currentPrice - minAtrStop;

    const risco = currentPrice - sl;
    // Take Profits baseados em estrutura + risco/retorno mínimo 1:2
    const tp1 = currentPrice + risco * 1.0; // 1:1 parcial
    const tp2Target = resistances[0] || currentPrice + risco * 2;
    const tp2 = Math.max(tp2Target, currentPrice + risco * 2); // mínimo 1:2
    const tp3Target = resistances[1] || currentPrice + risco * 3;
    const tp3 = Math.max(tp3Target, currentPrice + risco * 3); // mínimo 1:3

    // VALIDAÇÃO: todos os TPs devem ser acima da entrada
    const rr = (tp2 - currentPrice) / risco;

    // Validação final: se R:R < 2, NÃO gerar sinal
    if (rr < 2) {
      return {
        entry: `⚠️ Entrada em ${fp(currentPrice)} invalidada — risco/retorno insuficiente (1:${rr.toFixed(1)})`,
        stopLoss: sl, stopLossReason: `Stop em ${fp(sl)} — abaixo do suporte + ATR`,
        takeProfit: tp2, takeProfitReason: `Alvo insuficiente para R:R mínimo de 1:2`,
        riskLevel: "Alto", riskReward: `1:${rr.toFixed(1)}`,
      };
    }

    return {
      entry: `Entrada em ${fp(currentPrice)} | TP1: ${fp(tp1)} (1:1) | TP2: ${fp(tp2)} (1:2) | TP3: ${fp(tp3)} (1:3)`,
      stopLoss: sl,
      stopLossReason: `Abaixo do último fundo relevante (${fp(structureStop)}) ajustado por ${atrMultiplier}x ATR (${fp(atr)}). Mín. ${fp(minAtrStop)} de distância.`,
      takeProfit: tp2,
      takeProfitReason: `TP2 na próxima resistência em ${fp(tp2)} com R:R ≥ 1:2. TP1 parcial em ${fp(tp1)}, TP3 estendido em ${fp(tp3)}.`,
      riskLevel,
      riskReward: `1:${rr.toFixed(1)}`,
    };
  }

  if (signal === "Short") {
    // Stop = último topo relevante OU ATR-based
    let structureStop = resistances[0] || currentPrice * 1.03;
    structureStop = getSafeStopPrice(structureStop, "short");
    
    const atrStop = currentPrice + atr * atrMultiplier;
    let sl = Math.max(structureStop, atrStop);
    if (sl - currentPrice < minAtrStop) sl = currentPrice + minAtrStop;
    // VALIDAÇÃO CRÍTICA: Stop NUNCA abaixo da entrada em SHORT
    if (sl <= currentPrice) sl = currentPrice + minAtrStop;

    const risco = sl - currentPrice;
    const tp1 = currentPrice - risco * 1.0;
    const tp2Target = supports[0] || currentPrice - risco * 2;
    const tp2 = Math.min(tp2Target, currentPrice - risco * 2);
    const tp3Target = supports[1] || currentPrice - risco * 3;
    const tp3 = Math.min(tp3Target, currentPrice - risco * 3);

    const rr = (currentPrice - tp2) / risco;

    if (rr < 2) {
      return {
        entry: `⚠️ Entrada em ${fp(currentPrice)} invalidada — risco/retorno insuficiente (1:${rr.toFixed(1)})`,
        stopLoss: sl, stopLossReason: `Stop em ${fp(sl)} — acima da resistência + ATR`,
        takeProfit: tp2, takeProfitReason: `Alvo insuficiente para R:R mínimo de 1:2`,
        riskLevel: "Alto", riskReward: `1:${rr.toFixed(1)}`,
      };
    }

    return {
      entry: `Entrada em ${fp(currentPrice)} | TP1: ${fp(tp1)} (1:1) | TP2: ${fp(tp2)} (1:2) | TP3: ${fp(tp3)} (1:3)`,
      stopLoss: sl,
      stopLossReason: `Acima do último topo relevante (${fp(structureStop)}) ajustado por ${atrMultiplier}x ATR (${fp(atr)}). Mín. ${fp(minAtrStop)} de distância.`,
      takeProfit: tp2,
      takeProfitReason: `TP2 no próximo suporte em ${fp(tp2)} com R:R ≥ 1:2. TP1 parcial em ${fp(tp1)}, TP3 estendido em ${fp(tp3)}.`,
      riskLevel,
      riskReward: `1:${rr.toFixed(1)}`,
    };
  }

  return {
    entry: "Sem entrada recomendada — aguardar definição de tendência",
    stopLoss: supports[0] || currentPrice * 0.97,
    stopLossReason: "Referência: suporte mais próximo (sem operação ativa)",
    takeProfit: resistances[0] || currentPrice * 1.03,
    takeProfitReason: "Referência: resistência mais próxima (sem operação ativa)",
    riskLevel: "Alto",
    riskReward: "N/A",
  };
}

function generateChartAnalysis(
  rsi: number, macd: { macd: number; signal: number; histogram: number },
  adx: number, bbPosition: string, obvTrend: string, emaShortAboveLong: boolean,
  vwapPosition: string, gmmaInterpretation: string, supertrendDir: string, signal: Signal
): string {
  const parts: string[] = [];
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

function calcConfidenceScore(
  signal: Signal, adx: number, rsi: number, obvTrend: string,
  setup: SetupIdentified, traps: TrapDetection[], patterns: PatternDetected[], macdHist: number, currentPrice: number, vwap: number
): number {
  if (signal === "Aguardar") return Math.min(40, 20 + adx);
  
  // Adaptive Brain Weights
  const weights = getAIWeights();
  
  // Base inicial é mais conservadora
  let score = 30; 

  // Ponderador da Tendência (ADX + Tendência Real)
  if (adx > 25) score += (4 * weights.tendencia);
  if (adx > 35) score += (2 * weights.tendencia);
  
  // Ponderador de Volume (OBV)
  if ((obvTrend === "Crescente" && signal === "Long") || (obvTrend === "Decrescente" && signal === "Short")) {
    score += (3 * weights.volume);
  }

  // Ponderador de MACD
  if ((macdHist > 0 && signal === "Long") || (macdHist < 0 && signal === "Short")) {
    score += (3 * weights.macd);
  }

  // Ponderador de RSI
  const isRsiGoodLong = rsi > 40 && rsi < 70;
  const isRsiGoodShort = rsi > 30 && rsi < 60;
  if ((signal === "Long" && isRsiGoodLong) || (signal === "Short" && isRsiGoodShort)) {
    score += (3 * weights.rsi);
  } else if (rsi > 70 || rsi < 30) {
    score -= 10; // Penaliza extremos opostos agressivamente
  }

  // Ponderador de VWAP
  if ((signal === "Long" && currentPrice > vwap) || (signal === "Short" && currentPrice < vwap)) {
    score += (3 * weights.vwap);
  }

  // Regras estáticas inalteráveis
  if (setup.status === "Confirmado") score += 15;
  else if (setup.status === "Aguardando") score += 5;
  if (patterns.some(p => p.confidence > 70)) score += 7;
  score -= traps.length * 8;
  
  return Math.max(10, Math.min(95, Math.round(score)));
}

export async function analyzeAsset(
  normalizedAsset: NormalizedResult, 
  forceMarket?: MarketType
): Promise<import("./crypto-data").CryptoAsset> {
  const symbol = normalizedAsset.targetTicker;
  const marketType = forceMarket || normalizedAsset.targetMarket || await resolveMarketType(symbol);
  const exchange = (normalizedAsset.primaryExchange || "binance") as ExchangeName;
  
  console.log(`[analyzeAsset] Starting: ${symbol} on ${exchange} (${marketType})`);
  
  let ticker24h: any = null;
  let klines1h: any = null;
  let klinesDaily: any = null;
  
  // Fetch com retries
  const fetchWithRetry = async (fn: () => Promise<any>, label: string): Promise<any> => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const result = await fn();
        if (result) return result;
      } catch (e: any) {
        console.log(`[analyzeAsset] ${label} attempt ${attempt} failed: ${e.message}`);
        if (attempt < 3) await new Promise(r => setTimeout(r, 1000 * attempt));
      }
    }
    return null;
  };
  
  try {
    ticker24h = await fetchWithRetry(
      () => fetchUniversalTicker(exchange, symbol, marketType),
      "Ticker"
    );
    klines1h = await fetchWithRetry(
      () => fetchUniversalKlines(exchange, symbol, "1h", 100, marketType),
      "Klines 1h"
    );
    klinesDaily = await fetchWithRetry(
      () => fetchUniversalKlines(exchange, symbol, "1d", 50, marketType),
      "Klines 1d"
    ).catch(() => null); // Daily não é crítico
  } catch (e: any) {
    console.error(`[analyzeAsset] Fetch error: ${e.message}`);
  }

  if (!ticker24h) throw new Error(`Ticker not found for ${symbol} on ${exchange}`);
  if (!klines1h || klines1h.length < 20) throw new Error(`Klines insufficient for ${symbol}`);

  console.log(`[analyzeAsset] Data loaded: ${symbol} price=${ticker24h.lastPrice}, klines=${klines1h.length}`);

  // NORMALIZATION LAYER QUALITY FILTER - Relaxado para pesquisa manual
  // Apenas rejeita volume extremely baixo (abaixo de 500k)
  if (ticker24h.quoteVolume < 500_000) {
    console.log(`[analyzeAsset] ${symbol} volume too low: ${ticker24h.quoteVolume}`);
    throw new Error(`Asset ${symbol} REJECTED: Low volume ($${ticker24h.quoteVolume.toLocaleString()})`);
  }

  const closes1h = klines1h.map(k => k.close);
  const closesDaily = klinesDaily ? klinesDaily.map(k => k.close) : closes1h;
  const currentPrice = ticker24h.lastPrice;

  // Processa cérebro IA - Avaliador Automático
  try {
     evaluateActiveTrades(symbol, klines1h);
  } catch (err) {
     console.error("Erro na avaliação passiva da IA", err);
  }

  // Core indicators
  const rsi = calcRSI(closes1h);
  const rsiDaily = calcRSI(closesDaily);
  const macd = calcMACD(closes1h);
  const macdDaily = calcMACD(closesDaily);
  const adx = calcADX(klines1h);
  const bb = calcBollingerBands(closes1h);
  const obvResult = calcOBV(klines1h);
  const atr = calcATR(klines1h);

  // Advanced indicators
  const vwap = calcVWAP(klines1h);
  const gmma = calcGMMA(closes1h);
  const supertrend = calcSupertrend(klines1h);

  const ema14 = calcEMA(closes1h, 14);
  const ema50 = calcEMA(closes1h, 50);
  const emaShortAboveLong = ema14[ema14.length - 1] > ema50[ema50.length - 1];

  const ema14Signal: Signal = emaShortAboveLong ? "Long" : "Short";
  const rsiSignal: Signal = rsi > 70 ? "Short" : rsi < 30 ? "Long" : rsi > 55 ? "Long" : rsi < 45 ? "Short" : "Aguardar";
  const macdSignalVal: Signal = macd.histogram > 0 ? "Long" : macd.histogram < 0 ? "Short" : "Aguardar";
  const adxSignal: Signal = adx > 25 ? (emaShortAboveLong ? "Long" : "Short") : "Aguardar";
  const bbSignal: Signal = bb.position.includes("superior") ? "Long" : bb.position.includes("inferior") ? "Short" : "Aguardar";
  const obvSignal: Signal = obvResult.trend === "Crescente" ? "Long" : obvResult.trend === "Decrescente" ? "Short" : "Aguardar";
  const vwapSignal: Signal = currentPrice > vwap.value ? "Long" : "Short";
  const supertrendSignal: Signal = supertrend.direction.includes("Alta") ? "Long" : "Short";

  const indicators: Indicator[] = [
    { name: "VWAP", value: fp(vwap.value), signal: vwapSignal, description: "Volume Weighted Average Price — média ponderada pelo volume.", interpretation: vwap.position },
    { name: "GMMA", value: gmma.interpretation, signal: gmma.shortTrend === "Alta" ? "Long" : "Short", description: "Guppy Multiple Moving Average — múltiplas EMAs para tendência.", interpretation: gmma.interpretation },
    { name: "ADX", value: adx.toFixed(0), signal: adxSignal, description: "ADX mede a força da tendência. >25 = forte, <20 = fraco.", interpretation: adx > 25 ? "Tendência forte confirmada" : "Mercado sem força direcional" },
    { name: "RSI (14)", value: rsi.toFixed(1), signal: rsiSignal, description: "RSI mede momentum. >70 = sobrecompra, <30 = sobrevenda.", interpretation: rsi > 70 ? "Sobrecompra — possível correção" : rsi < 30 ? "Sobrevenda — possível recuperação" : rsi > 55 ? "Momentum altista moderado" : rsi < 45 ? "Momentum baixista moderado" : "Lateral — indecisão" },
    { name: "MACD", value: macd.histogram > 0 ? "Histograma positivo" : "Histograma negativo", signal: macdSignalVal, description: "MACD mede convergência/divergência de médias.", interpretation: macd.histogram > 0 ? "Cruzamento positivo — início ou continuação de alta" : "Cruzamento negativo — início ou continuação de queda" },
    { name: "OBV", value: obvResult.trend, signal: obvSignal, description: "On-Balance Volume analisa fluxo de volume acumulado.", interpretation: obvResult.trend === "Crescente" ? "Entrada de volume — pressão compradora" : obvResult.trend === "Decrescente" ? "Saída de volume — pressão vendedora" : "Volume estável" },
    { name: "ATR", value: fp(atr), signal: "Aguardar", description: "Average True Range mede a volatilidade média.", interpretation: (atr / currentPrice * 100) > 3 ? "ATR alto — movimento forte esperado" : "ATR baixo — mercado mais calmo" },
    { name: "Supertrend", value: supertrend.direction, signal: supertrendSignal, description: "Indicador de tendência baseado em ATR.", interpretation: supertrend.direction },
    { name: "EMA 14/50", value: emaShortAboveLong ? "Cruzamento altista" : "Cruzamento baixista", signal: ema14Signal, description: "Cruzamento de EMAs indica mudança de momentum.", interpretation: emaShortAboveLong ? "EMAs alinhadas para alta" : "EMAs alinhadas para baixa" },
    { name: "Bollinger Bands", value: bb.position, signal: bbSignal, description: "Bandas de Bollinger mostram volatilidade e extremos.", interpretation: bb.bandwidth > 5 ? "Bandas expandidas — alta volatilidade" : "Bandas comprimidas — possível explosão" },
  ];

  // ── MOTOR AVANÇADO DE CONFLUÊNCIA COM PESOS AJUSTADOS E FILTROS DE FALSO ROMPIMENTO ──
  const { supports, resistances } = findSupportsResistances(klines1h, currentPrice);

  const confluenceResult = calcWeightedConfluence(
    klines1h, closes1h, rsi, macd, adx, atr,
    currentPrice, emaShortAboveLong, ema50, obvResult.trend,
    supports, resistances, vwap.value, ema14
  );

  const {
    signalDirection, confluenceScore,
    longConfluences, shortConfluences,
    confirmedIndicators, filteredReasons,
    isTrendUp, isTrendDown, isVolUp, isVolDown,
    isMacdPos, isMacdNeg, recentRejBottom, recentRejTop,
    isLateral, candleQuality
  } = confluenceResult;

  const avgVolLast10 = klines1h.slice(-10).reduce((s, k) => s + k.volume, 0) / 10;
  const lastCandle = klines1h[klines1h.length - 1];

  // ── Comportamento Inteligente: sinais consecutivos conflitantes ──
  const { penaltyFactor, conflictCount } = updateConflictTracker(symbol, signalDirection);

  let signal: Signal = signalDirection;


  const patterns = detectPatterns(klines1h, rsi, macd);

  const potentialMove = Math.max(2, (atr / currentPrice) * 100 * 2);
  const riskLevel: RiskLevel = adx > 30 && Math.abs(rsi - 50) < 20 ? "Baixo" : adx < 20 ? "Alto" : "Médio";

  // Market scenario
  const trend = signal === "Long" ? "Alta" : signal === "Short" ? "Baixa" : "Lateral";
  const avgVol = klines1h.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  const volRatio = klines1h[klines1h.length - 1].volume / avgVol;
  let situation: "Rompimento" | "Correção" | "Consolidação" = "Consolidação";
  if (volRatio > 1.5 && adx > 25) situation = "Rompimento";
  else if (adx > 20 && ((signal === "Long" && rsi < 45) || (signal === "Short" && rsi > 55))) situation = "Correção";

  const marketScenario: MarketScenario = {
    trend: trend as "Alta" | "Baixa" | "Lateral",
    situation,
    description: `Tendência ${trend.toLowerCase()} com mercado em ${situation.toLowerCase()}. ADX ${adx.toFixed(0)} ${adx > 25 ? "confirmando força" : "sem força definida"}.`,
  };

  const marketStructure = detectMarketStructure(klines1h);
  const setup = identifySetup(signal, adx, rsi, obvResult.trend, bb.position, atr, currentPrice, patterns, klines1h);
  const entryConditions = buildEntryConditions(signal, setup, supports, resistances);
  const traps = detectTraps(signal, adx, rsi, obvResult.trend, klines1h, macd.histogram);
  const decisionFilter = buildDecisionFilter(signal, adx, rsi, obvResult.trend, setup, traps);
  const tradeStrategy = buildTradeStrategy(signal, currentPrice, supports, resistances, atr, riskLevel, klines1h);
  const manipulationDetection = detectManipulationEngine(klines1h, signal, supports, resistances);

  // Overriding Macro Signal se houver Manipulação Pesada Detectada
  if (manipulationDetection.manipulationDetected && manipulationDetection.score >= 5) {
      signal = manipulationDetection.signal;
  }
  
  const confidenceScore = calcConfidenceScore(signal, adx, rsi, obvResult.trend, setup, traps, patterns, macd.histogram, currentPrice, vwap.value);

  const reasons: string[] = [];
  if (signal === "Long") {
     reasons.push(`LONG: tendência de alta${isTrendUp ? " clara" : ""}, volume ${isVolUp ? "crescente" : "estável"}, MACD positivo${recentRejBottom ? " e suporte rejeitado" : ""}.`);
  } else if (signal === "Short") {
     reasons.push(`SHORT: tendência de baixa${isTrendDown ? " clara" : ""}, volume ${isVolDown ? "crescente" : "estável"}, MACD negativo${recentRejTop ? " e resistência rejeitada" : ""}.`);
  }
  
  const adjustedConfluenceScore = Math.round(confluenceScore * penaltyFactor);
  if (adjustedConfluenceScore > 0) reasons.push(`Score Conservador: ${adjustedConfluenceScore}%. Operando com alta confluência.`);
  else reasons.push("AGUARDAR: Movimento sem confluência sistêmica ou invalidado por filtros de proteção.");
  
  const signalReason = reasons.length > 0 ? reasons.join(" ") : "Sinais mistos entre indicadores.";

  // Justificativa direta com nota de risco (implementação do item 6)
  const signalJustification = buildSignalJustification(
    signal, adjustedConfluenceScore, longConfluences, shortConfluences,
    confirmedIndicators, filteredReasons,
    atr, currentPrice,
    tradeStrategy.stopLoss, tradeStrategy.takeProfit,
    riskLevel, conflictCount, penaltyFactor, isLateral, candleQuality
  );

  const chartAnalysis = generateChartAnalysis(rsi, macd, adx, bb.position, obvResult.trend, emaShortAboveLong, vwap.position, gmma.interpretation, supertrend.direction, signal);

  // Entry/exit derived from trade strategy (ATR + structure based)
  const risco = signal === "Long"
    ? currentPrice - tradeStrategy.stopLoss
    : signal === "Short"
    ? tradeStrategy.stopLoss - currentPrice
    : atr;
  const entryExit = {
    entryPrice: currentPrice,
    takeProfit1: signal === "Long" ? currentPrice + risco * 1.0 : signal === "Short" ? currentPrice - risco * 1.0 : resistances[0] || currentPrice * 1.02,
    takeProfit2: tradeStrategy.takeProfit,
    takeProfit3: signal === "Long" ? currentPrice + risco * 3 : signal === "Short" ? currentPrice - risco * 3 : resistances[1] || currentPrice * 1.06,
    stopLoss: tradeStrategy.stopLoss,
  };

  const finalConclusion = decisionFilter.action === "Entrar"
    ? `✅ Melhor ação agora: ENTRAR ${signal}. ${signalReason} Setup ${setup.name} confirmado com score de confiança ${confidenceScore}/100.`
    : decisionFilter.action === "Esperar"
    ? `⏳ Melhor ação agora: ESPERAR. ${decisionFilter.reasons.join(". ")}. Aguarde confirmação antes de operar.`
    : `🚫 Melhor ação agora: EVITAR. ${decisionFilter.reasons.join(". ")}. Condições desfavoráveis para operação.`;

  const stepByStep = [
    `1. Verificar direção: ${signal === "Long" ? "🟢 LONG (compra)" : signal === "Short" ? "🔴 SHORT (venda)" : "🟡 AGUARDAR"}`,
    `2. Confirmar tendência: ${marketScenario.trend} com ADX ${adx.toFixed(0)}`,
    `3. Analisar volume: OBV ${obvResult.trend}, Volume ${volRatio > 1.5 ? "acima" : "abaixo"} da média`,
    `4. Identificar setup: ${setup.name} (${setup.status})`,
    `5. Esperar condição: ${entryConditions.whenToEnter}`,
    `6. Executar com stop em ${fp(tradeStrategy.stopLoss)} e alvo em ${fp(tradeStrategy.takeProfit)}`,
  ];

  const preMovimento = detectPreMovimento(klines1h, adx, bb, atr, obvResult.trend, rsi, currentPrice, emaShortAboveLong);
  const confirmedMovement = detectConfirmedMovement(klines1h, adx, obvResult.trend, currentPrice, supports, resistances, emaShortAboveLong);

  let scanClassification: import("./crypto-data").ScanClassification = "IGNORAR";
  if (confirmedMovement.ativo && confirmedMovement.score >= 60) {
    scanClassification = "MOVIMENTO_CONFIRMADO";
  } else if (preMovimento.ativo && preMovimento.score >= 50) {
    scanClassification = "PRE_MOVIMENTO";
  }

  // Acionamento do Cérebro Adaptativo / Registro (Apenas se ação é Entrada explícita e possui Setup forte)
  if (decisionFilter.action === "Entrar" && (signal === "Long" || signal === "Short") && confidenceScore > 65) {
      registerTrade({
          moeda: symbol,
          tipo: signal as TradeType,
          entrada: entryExit.entryPrice,
          stop: entryExit.stopLoss,
          take: entryExit.takeProfit2, // Mirando no objetivo conservador para treino
          rsi: rsi,
          macd: macd.histogram > 0 ? "positivo" : macd.histogram < 0 ? "negativo" : "neutro",
          volume: volRatio > 1.5 ? "alto" : volRatio > 0.8 ? "médio" : "baixo",
          tendencia: trend.toLowerCase() as "alta" | "baixa" | "lateral",
          vwapPosition: currentPrice > vwap.value ? "acima" : "abaixo",
          score: confidenceScore
      });
  }

  return {
    marketType,
    symbol: getDisplaySymbol(symbol),
    name: getDisplayName(symbol),
    price: currentPrice,
    change24h: ticker24h.priceChangePercent,
    potentialMove: Math.round(potentialMove * 10) / 10,
    signal,
    confidenceScore,
    signalReason,
    signalJustification,
    riskLevel,
    volume24h: ticker24h.quoteVolume,
    marketCap: 0,
    sparklineData: closes1h.slice(-24),
    indicators,
    patterns,
    supports,
    resistances,
    rsi,
    macdSignal: macd.histogram > 0 ? "Altista" : "Baixista",
    adx,
    bollingerPosition: bb.position,
    obv: obvResult.trend,
    timeframeConsensus: { weekly: signal, daily: signal, h4: signal, h1: signal },
    chartAnalysis,
    entryPrice: entryExit.entryPrice,
    takeProfit1: entryExit.takeProfit1,
    takeProfit2: entryExit.takeProfit2,
    takeProfit3: entryExit.takeProfit3,
    stopLoss: entryExit.stopLoss,
    marketScenario,
    marketStructure,
    setup,
    entryConditions,
    tradeStrategy,
    traps,
    decisionFilter,
    manipulationDetection,
    preMovimento,
    confirmedMovement,
    scanClassification,
    finalConclusion,
    stepByStep,
    normalizationNote: normalizedAsset.normalizationNote,
    exchangeSource: `${exchange.toUpperCase()} - ${marketType === "futures" ? "Futuros" : "Spot"}`
  };
}

export async function scanMarket(): Promise<CryptoAsset[]> {
  const results: CryptoAsset[] = [];
  const batchSize = 5;
  for (let i = 0; i < SCAN_SYMBOLS.length; i += batchSize) {
    const batch = SCAN_SYMBOLS.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map(sym => {
        const normalized = normalizeAsset(sym);
        const market = normalized.targetMarket || "spot";
        return analyzeAsset(normalized, market).catch(err => { console.warn(`Failed to analyze ${sym}:`, err.message); return null; });
      })
    );
    results.push(...batchResults.filter((r): r is CryptoAsset => r !== null));
  }

  // FILTROS RIGOROSOS: apenas ativos com movimento real
  const approved = results.filter(r => {
    // Eliminar se volume abaixo da média (sem dados de referência direta, usar potentialMove)
    if (r.potentialMove < 2) return false;
    // Eliminar lateralização extrema sem pré-movimento
    if (r.adx < 20 && !r.preMovimento.ativo && !r.confirmedMovement.ativo) return false;
    // Classificação deve ser válida
    return r.scanClassification !== "IGNORAR";
  });

  // PRIORIDADE: Movimento confirmado (maior score) → Pré-movimento (maior score)
  return approved.sort((a, b) => {
    const classOrder = { "MOVIMENTO_CONFIRMADO": 0, "PRE_MOVIMENTO": 1, "IGNORAR": 2 };
    const classA = classOrder[a.scanClassification];
    const classB = classOrder[b.scanClassification];
    if (classA !== classB) return classA - classB;
    // Dentro da mesma classe, ordenar por score
    const scoreA = a.scanClassification === "MOVIMENTO_CONFIRMADO" ? a.confirmedMovement.score : a.preMovimento.score;
    const scoreB = b.scanClassification === "MOVIMENTO_CONFIRMADO" ? b.confirmedMovement.score : b.preMovimento.score;
    return scoreB - scoreA;
  });
}

export async function searchAndAnalyze(query: string): Promise<CryptoAsset | null> {
  const normalized = normalizeAsset(query);
  const symbol = normalized.targetTicker;
  
  // Log para debug
  console.log(`[Search] Query: "${query}" -> Symbol: ${symbol}, Market: ${normalized.targetMarket}, Fallback: ${normalized.isFallback}`);
  
  // Tentar em ambos os mercados
  const markets: MarketType[] = ["futures", "spot"];
  
  for (const market of markets) {
    try {
      const result = await analyzeAsset(normalized, market);
      if (result) {
        console.log(`[Search] ✓ Found ${symbol} in ${market}`);
        return result;
      }
    } catch (e: any) {
      console.log(`[Search] ✗ ${symbol} in ${market}: ${e.message}`);
      continue;
    }
  }
  
  // Fuzzy search em símbolos conhecidos
  const cleanQuery = query.trim().toUpperCase().replace("USDT", "");
  console.log(`[Search] Fuzzy search for: ${cleanQuery}`);
  
  const alternatives = SCAN_SYMBOLS.filter(s =>
    s.replace("USDT", "").toLowerCase().includes(cleanQuery.toLowerCase())
  );
  console.log(`[Search] Alternatives found: ${alternatives.join(", ")}`);
  
  for (const sym of alternatives) {
    try {
      const altNorm = normalizeAsset(sym);
      console.log(`[Search] Trying fuzzy match: ${sym}`);
      const detectedMarket = await resolveMarketType(sym);
      const result = await analyzeAsset(altNorm, detectedMarket);
      if (result) return result;
    } catch (e: any) {
      console.log(`[Search] Fuzzy failed ${sym}: ${e.message}`);
      continue;
    }
  }
  
  console.log(`[Search] Final: No results for "${query}"`);
  return null;
}
