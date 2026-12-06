/**
 * Advanced Market Analysis Engine
 * Liquidity analysis, sweep detection, and trade scoring
 */

import { KlineData, fetchKlines, type MarketType } from "./binance-api";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface LiquidityAnalysis {
  longRatio: number;       // 0-100
  shortRatio: number;      // 0-100
  dominantSide: "LONG" | "SHORT" | "BALANCED";
  liquidityZone: "ABOVE" | "BELOW" | "NEUTRAL";
  interpretation: string;
  probableDirection: "UP" | "DOWN" | "LATERAL";
}

export interface SweepDetection {
  detected: boolean;
  type: "SWEEP_SHORT" | "SWEEP_LONG" | "NONE";
  confidence: number;        // 0-100
  description: string;
  details: string[];
}

export interface TradeScore {
  total: number;             // 0-100
  label: "BULLISH" | "BEARISH" | "NEUTRAL";
  breakdown: {
    trend: number;           // 0-20
    rsi: number;             // 0-15
    volume: number;          // 0-15
    liquidity: number;       // 0-20
    fundingRate: number;     // 0-15
    sweep: number;           // 0-15
  };
}

export interface MarketInterpretation {
  scenario: string;
  direction: string;
  risk: string;
  action: string;
  actionType: "LONG" | "SHORT" | "WAIT" | "AVOID";
}

export interface FullMarketAnalysis {
  symbol: string;
  timestamp: number;
  liquidity: LiquidityAnalysis;
  sweep: SweepDetection;
  tradeScore: TradeScore;
  interpretation: MarketInterpretation;
  fundingRate: number | null;
  openInterest: number | null;
  longShortRatio: number | null;
}

// ─── Binance Derivatives Data ─────────────────────────────────────────────────

const BINANCE_FUTURES = "https://fapi.binance.com";

async function fetchSafe<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchFundingRate(symbol: string): Promise<number | null> {
  const data = await fetchSafe<Array<{ fundingRate: string }>>(`${BINANCE_FUTURES}/fapi/v1/fundingRate?symbol=${symbol}&limit=1`);
  if (!data || !data[0]) return null;
  return parseFloat(data[0].fundingRate) * 100;
}

export async function fetchOpenInterest(symbol: string): Promise<number | null> {
  const data = await fetchSafe<{ openInterest: string }>(`${BINANCE_FUTURES}/fapi/v1/openInterest?symbol=${symbol}`);
  if (!data) return null;
  return parseFloat(data.openInterest);
}

export async function fetchLongShortRatio(symbol: string): Promise<number | null> {
  const data = await fetchSafe<Array<{ longShortRatio: string }>>(`${BINANCE_FUTURES}/futures/data/globalLongShortAccountRatio?symbol=${symbol}&period=5m&limit=1`);
  if (!data || !data[0]) return null;
  return parseFloat(data[0].longShortRatio);
}

// ─── Liquidity Analysis ───────────────────────────────────────────────────────

export function analyzeLiquidity(longShortRatio: number | null, klines: KlineData[]): LiquidityAnalysis {
  const ratio = longShortRatio ?? 1;
  const longPct = (ratio / (1 + ratio)) * 100;
  const shortPct = 100 - longPct;

  let dominantSide: LiquidityAnalysis["dominantSide"] = "BALANCED";
  let liquidityZone: LiquidityAnalysis["liquidityZone"] = "NEUTRAL";
  let probableDirection: LiquidityAnalysis["probableDirection"] = "LATERAL";
  let interpretation = "";

  if (longPct > 55) {
    dominantSide = "LONG";
    liquidityZone = "BELOW";
    probableDirection = "DOWN";
    interpretation = `Alta concentração de longs (${longPct.toFixed(1)}%). Liquidez acumulada abaixo do preço — possível movimento de queda para captura de stops.`;
  } else if (shortPct > 55) {
    dominantSide = "SHORT";
    liquidityZone = "ABOVE";
    probableDirection = "UP";
    interpretation = `Alta concentração de shorts (${shortPct.toFixed(1)}%). Liquidez acumulada acima do preço — possível short squeeze.`;
  } else {
    dominantSide = "BALANCED";
    liquidityZone = "NEUTRAL";
    probableDirection = "LATERAL";
    interpretation = `Mercado equilibrado (L:${longPct.toFixed(1)}% / S:${shortPct.toFixed(1)}%). Sem dominância clara — esperar definição.`;
  }

  return { longRatio: longPct, shortRatio: shortPct, dominantSide, liquidityZone, interpretation, probableDirection };
}

// ─── Sweep Detection ──────────────────────────────────────────────────────────

export function detectSweep(klines: KlineData[]): SweepDetection {
  if (klines.length < 20) {
    return { detected: false, type: "NONE", confidence: 0, description: "Dados insuficientes", details: [] };
  }

  const last = klines[klines.length - 1];
  const prev = klines[klines.length - 2];
  const details: string[] = [];
  let score = 0;

  // Recent highs/lows
  const recentSlice = klines.slice(-20);
  const recentHigh = Math.max(...recentSlice.map(k => k.high));
  const recentLow = Math.min(...recentSlice.map(k => k.low));

  // Avg volume
  const avgVol = recentSlice.reduce((s, k) => s + k.volume, 0) / recentSlice.length;
  const isHighVolume = last.volume > avgVol * 1.5;

  // Candle anatomy
  const body = Math.abs(last.close - last.open) || 0.0001;
  const upperWick = last.high - Math.max(last.close, last.open);
  const lowerWick = Math.min(last.close, last.open) - last.low;
  const hasLongUpperWick = upperWick > body * 2;
  const hasLongLowerWick = lowerWick > body * 2;

  // Check sweep of shorts (broke resistance then rejected)
  const brokeResistance = last.high >= recentHigh * 0.998 || prev.high >= recentHigh * 0.998;
  const rejectedTop = brokeResistance && last.close < recentHigh && hasLongUpperWick;

  if (rejectedTop) {
    score += 30;
    details.push("Rompimento de resistência com rejeição");
    if (isHighVolume) { score += 20; details.push("Volume alto no rompimento"); }
    if (hasLongUpperWick) { score += 15; details.push("Pavio superior longo (rejeição)"); }
    if (last.close < last.open) { score += 15; details.push("Candle de reversão bearish"); }

    return {
      detected: score >= 40,
      type: "SWEEP_SHORT",
      confidence: Math.min(score, 100),
      description: "Sweep de shorts detectado — rompeu resistência e rejeitou. Possível queda.",
      details,
    };
  }

  // Check sweep of longs (broke support then rejected)
  const brokeSupport = last.low <= recentLow * 1.002 || prev.low <= recentLow * 1.002;
  const rejectedBottom = brokeSupport && last.close > recentLow && hasLongLowerWick;

  if (rejectedBottom) {
    score += 30;
    details.push("Rompimento de suporte com rejeição");
    if (isHighVolume) { score += 20; details.push("Volume alto no rompimento"); }
    if (hasLongLowerWick) { score += 15; details.push("Pavio inferior longo (rejeição)"); }
    if (last.close > last.open) { score += 15; details.push("Candle de reversão bullish"); }

    return {
      detected: score >= 40,
      type: "SWEEP_LONG",
      confidence: Math.min(score, 100),
      description: "Sweep de longs detectado — rompeu suporte e rejeitou. Possível alta.",
      details,
    };
  }

  return { detected: false, type: "NONE", confidence: 0, description: "Nenhum sweep detectado no momento.", details: [] };
}

// ─── Trade Score ──────────────────────────────────────────────────────────────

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

export function calculateTradeScore(
  klines: KlineData[],
  liquidity: LiquidityAnalysis,
  fundingRate: number | null,
  sweep: SweepDetection
): TradeScore {
  const closes = klines.map(k => k.close);
  const breakdown = { trend: 0, rsi: 0, volume: 0, liquidity: 0, fundingRate: 0, sweep: 0 };

  // 1. Trend (EMA crossover) — max 20
  const ema20 = calcEMA(closes, 20);
  const ema50 = calcEMA(closes, 50);
  const lastIdx = closes.length - 1;
  if (lastIdx > 0) {
    const emaShort = ema20[lastIdx];
    const emaLong = ema50[lastIdx];
    const price = closes[lastIdx];
    if (price > emaShort && emaShort > emaLong) breakdown.trend = 18;
    else if (price > emaShort) breakdown.trend = 12;
    else if (price < emaShort && emaShort < emaLong) breakdown.trend = 2;
    else breakdown.trend = 8;
  }

  // 2. RSI — max 15
  const rsi = calcRSI(closes);
  if (rsi > 60 && rsi < 75) breakdown.rsi = 13;
  else if (rsi > 50 && rsi <= 60) breakdown.rsi = 10;
  else if (rsi >= 40 && rsi <= 50) breakdown.rsi = 7;
  else if (rsi < 30) breakdown.rsi = 12; // oversold = bullish opportunity
  else if (rsi > 80) breakdown.rsi = 3;  // overbought
  else breakdown.rsi = 5;

  // 3. Volume — max 15
  const recentVol = klines.slice(-5).reduce((s, k) => s + k.volume, 0) / 5;
  const avgVol = klines.slice(-20).reduce((s, k) => s + k.volume, 0) / 20;
  if (recentVol > avgVol * 1.5) breakdown.volume = 14;
  else if (recentVol > avgVol) breakdown.volume = 10;
  else breakdown.volume = 5;

  // 4. Liquidity — max 20
  if (liquidity.dominantSide === "SHORT") breakdown.liquidity = 17; // short squeeze potential = bullish
  else if (liquidity.dominantSide === "BALANCED") breakdown.liquidity = 10;
  else breakdown.liquidity = 5; // long dominant = bearish bias

  // 5. Funding rate — max 15
  const fr = fundingRate ?? 0;
  if (fr > 0.05) breakdown.fundingRate = 4;   // high positive = too many longs
  else if (fr < -0.05) breakdown.fundingRate = 14; // negative = shorts paying, bullish
  else breakdown.fundingRate = 8;

  // 6. Sweep — max 15
  if (sweep.detected && sweep.type === "SWEEP_LONG") breakdown.sweep = 14; // bullish sweep
  else if (sweep.detected && sweep.type === "SWEEP_SHORT") breakdown.sweep = 3; // bearish sweep
  else breakdown.sweep = 7;

  const total = Object.values(breakdown).reduce((a, b) => a + b, 0);

  let label: TradeScore["label"] = "NEUTRAL";
  if (total >= 60) label = "BULLISH";
  else if (total <= 40) label = "BEARISH";

  return { total, label, breakdown };
}

// ─── Interpretation ───────────────────────────────────────────────────────────

export function generateInterpretation(
  liquidity: LiquidityAnalysis,
  sweep: SweepDetection,
  score: TradeScore,
  fundingRate: number | null
): MarketInterpretation {
  let scenario = "";
  let direction = "";
  let risk = "";
  let action = "";
  let actionType: MarketInterpretation["actionType"] = "WAIT";

  // Scenario
  if (liquidity.dominantSide === "LONG") {
    scenario = `A fonte consultada mostra maior proporção de contas compradas.`;
  } else if (liquidity.dominantSide === "SHORT") {
    scenario = `A fonte consultada mostra maior proporção de contas vendidas.`;
  } else {
    scenario = `A fonte consultada não mostra diferença relevante entre contas compradas e vendidas.`;
  }

  // Direction
  if (score.label === "BULLISH") {
    direction = `Viés técnico comprador nesta leitura; não representa uma probabilidade validada de alta.`;
    actionType = "LONG";
  } else if (score.label === "BEARISH") {
    direction = `Viés técnico vendedor nesta leitura; não representa uma probabilidade validada de queda.`;
    actionType = "SHORT";
  } else {
    direction = `A leitura não aponta uma direção técnica predominante.`;
    actionType = "WAIT";
  }

  // Risk
  if (sweep.detected) {
    risk = `Há um padrão de rejeição em avaliação. Aguarde confirmação; movimentos rápidos podem aumentar o risco.`;
    if (score.label === "NEUTRAL") actionType = "AVOID";
  } else if (Math.abs(fundingRate ?? 0) > 0.1) {
    risk = `O funding está fora da faixa de referência do modelo. Esse dado, isoladamente, não indica direção.`;
  } else {
    risk = `O risco de mercado permanece: volatilidade, liquidez, custos e execução podem alterar o resultado.`;
  }

  // Action
  switch (actionType) {
    case "LONG":
      action = `A leitura mostra viés comprador, mas não confirma uma entrada. Revise o plano, os custos e o limite de perda.`;
      break;
    case "SHORT":
      action = `A leitura mostra viés vendedor, mas não confirma uma entrada. Revise o plano, os custos e o limite de perda.`;
      break;
    case "AVOID":
      action = `Aguardar: há incerteza ou volatilidade que merece cautela nesta leitura.`;
      break;
    default:
      action = `Aguardar confirmação antes de avaliar qualquer operação.`;
  }

  return { scenario, direction, risk, action, actionType };
}

// ─── Full Analysis Pipeline ───────────────────────────────────────────────────

export async function runFullAnalysis(symbol: string, market: MarketType = "futures"): Promise<FullMarketAnalysis> {
  // Fetch all data in parallel
  const [klines, fundingRate, openInterest, longShortRatio] = await Promise.all([
    fetchKlines(symbol, "1h", 100, market),
    market === "futures" ? fetchFundingRate(symbol) : Promise.resolve(null),
    market === "futures" ? fetchOpenInterest(symbol) : Promise.resolve(null),
    market === "futures" ? fetchLongShortRatio(symbol) : Promise.resolve(null),
  ]);

  const liquidity = analyzeLiquidity(longShortRatio, klines);
  const sweep = detectSweep(klines);
  const tradeScore = calculateTradeScore(klines, liquidity, fundingRate, sweep);
  const interpretation = generateInterpretation(liquidity, sweep, tradeScore, fundingRate);

  return {
    symbol,
    timestamp: Date.now(),
    liquidity,
    sweep,
    tradeScore,
    interpretation,
    fundingRate,
    openInterest,
    longShortRatio,
  };
}
