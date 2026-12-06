import { KlineData } from "./binance-api";

export type TradeStatus = "ABERTO" | "WIN" | "LOSS" | "NEUTRO" | "CANCELADO";
export type TradeType = "LONG" | "SHORT";

export interface TradeRecord {
  id: string;
  moeda: string;
  tipo: TradeType;
  entrada: number;
  stop: number;
  take: number;
  resultado: TradeStatus;
  
  // Snapshots at entry
  rsi: number;
  macd: "positivo" | "negativo" | "neutro";
  volume: "alto" | "médio" | "baixo";
  tendencia: "alta" | "baixa" | "lateral";
  vwapPosition: "acima" | "abaixo";
  score: number;
  
  // Control
  timestamp: number;
  expiresAt: number; // e.g. 72h
  maxPriceReached: number;
  minPriceReached: number;
}

export interface AIWeights {
  tendencia: number;
  volume: number;
  macd: number;
  rsi: number;
  vwap: number;
}

const DEFAULT_WEIGHTS: AIWeights = {
  tendencia: 3.0,
  volume: 3.0,
  macd: 2.0,
  rsi: 2.0,
  vwap: 1.0,
};

const EXPIRATION_MS = 72 * 60 * 60 * 1000; // 72 hours
const TRADES_KEY = "@AlphaSpark_AITrades";
const WEIGHTS_KEY = "@AlphaSpark_AIWeights";

export function getAIWeights(): AIWeights {
  try {
    const data = localStorage.getItem(WEIGHTS_KEY);
    if (data) return JSON.parse(data);
  } catch { /* Optional operation: retain the existing fallback. */ }
  return { ...DEFAULT_WEIGHTS };
}

export function saveAIWeights(weights: AIWeights) {
  localStorage.setItem(WEIGHTS_KEY, JSON.stringify(weights));
}

export function getAllTrades(): TradeRecord[] {
  try {
    const data = localStorage.getItem(TRADES_KEY);
    if (data) return JSON.parse(data);
  } catch { /* Optional operation: retain the existing fallback. */ }
  return [];
}

export function saveTrades(trades: TradeRecord[]) {
  localStorage.setItem(TRADES_KEY, JSON.stringify(trades));
}

// Penalize or Rewad Weights based on trade outcome
function adjustWeightsBasedOnTrade(trade: TradeRecord, isWin: boolean) {
  const currentWeights = getAIWeights();
  const step = 0.5;
  const bound = (val: number) => Math.max(0.5, Math.min(5.0, val));

  // Heuristic adjustments mappings. 
  // If the trade matched the signal logic, we enforce or penalize the relevant indicators.

  // 1. Tendência
  if ((trade.tipo === "LONG" && trade.tendencia === "alta") || (trade.tipo === "SHORT" && trade.tendencia === "baixa")) {
    currentWeights.tendencia = bound(currentWeights.tendencia + (isWin ? step : -step));
  }
  
  // 2. Volume
  if (trade.volume === "alto") {
    currentWeights.volume = bound(currentWeights.volume + (isWin ? step : -step));
  }

  // 3. MACD
  if ((trade.tipo === "LONG" && trade.macd === "positivo") || (trade.tipo === "SHORT" && trade.macd === "negativo")) {
    currentWeights.macd = bound(currentWeights.macd + (isWin ? step : -step));
  }

  // 4. RSI
  const rsiGoodForLong = trade.rsi > 40 && trade.rsi < 70;
  const rsiGoodForShort = trade.rsi < 60 && trade.rsi > 30;
  if ((trade.tipo === "LONG" && rsiGoodForLong) || (trade.tipo === "SHORT" && rsiGoodForShort)) {
     currentWeights.rsi = bound(currentWeights.rsi + (isWin ? step : -step));
  }
  
  // 5. VWAP
  if ((trade.tipo === "LONG" && trade.vwapPosition === "acima") || (trade.tipo === "SHORT" && trade.vwapPosition === "abaixo")) {
     currentWeights.vwap = bound(currentWeights.vwap + (isWin ? step : -step));
  }

  saveAIWeights(currentWeights);
}

// Registration logic
export function registerTrade(params: Omit<TradeRecord, "id" | "resultado" | "timestamp" | "expiresAt" | "maxPriceReached" | "minPriceReached">): boolean {
  const trades = getAllTrades();
  
  // Check if there is already an ABERTO trade for this symbol in the same direction
  const alreadyActive = trades.some(t => t.moeda === params.moeda && t.resultado === "ABERTO" && t.tipo === params.tipo);
  if (alreadyActive) return false;

  // Filtro de Qualidade: Risk / Reward mínimo de 1:2 (aproximado)
  const risk = Math.abs(params.entrada - params.stop);
  const reward = Math.abs(params.take - params.entrada);
  if (risk > 0 && (reward / risk) < 1.9) {
     return false; // Rejeita entry ruim do aprendizado (filtro inteligente de qualidade)
  }

  const now = Date.now();
  const newTrade: TradeRecord = {
    ...params,
    id: `${params.moeda}-${now}`,
    resultado: "ABERTO",
    timestamp: now,
    expiresAt: now + EXPIRATION_MS,
    maxPriceReached: params.entrada,
    minPriceReached: params.entrada
  };

  trades.push(newTrade);
  saveTrades(trades);
  return true;
}

// Evaluation Engine using exact Historical Klines to prevent false positives and missed stops
export function evaluateActiveTrades(assetSymbol: string, recentKlines: KlineData[]) {
  const trades = getAllTrades();
  let modified = false;
  
  const now = Date.now();

  for (const trade of trades) {
    if (trade.resultado !== "ABERTO" || trade.moeda !== assetSymbol) continue;

    // Filter klines that happened AFTER the trade was opened
    const validKlines = recentKlines.filter(k => k.closeTime >= trade.timestamp);
    if (validKlines.length === 0) continue;

    let resolvedState: TradeStatus | null = null;

    for (const k of validKlines) {
      if (resolvedState) break;

      // Update Historical High/Lows for telemetry
      if (k.high > trade.maxPriceReached) trade.maxPriceReached = k.high;
      if (k.low < trade.minPriceReached) trade.minPriceReached = k.low;

      // Verifica dentro do KLINE quem pegou primeiro.
      // O correto matemático na ausência de 1tick data é assumir o PIOR CENÁRIO para segurança.
      // Se cruzou as duas fronteiras no mesmo tempo, consideramos LOSS.
      
      const touchedTake = trade.tipo === "LONG" ? k.high >= trade.take : k.low <= trade.take;
      const touchedStop = trade.tipo === "LONG" ? k.low <= trade.stop : k.high >= trade.stop;
      
      if (touchedStop && touchedTake) {
         resolvedState = "LOSS"; // Prioriza segurança/pior cenário (Erro 2 evitado)
      } else if (touchedTake) {
         resolvedState = "WIN";
      } else if (touchedStop) {
         resolvedState = "LOSS";
      }
    }

    if (resolvedState) {
      trade.resultado = resolvedState;
      modified = true;
      adjustWeightsBasedOnTrade(trade, resolvedState === "WIN");
    } else if (now > trade.expiresAt) {
      trade.resultado = "NEUTRO"; // Expirado (Erro 3 evitado)
      modified = true;
    }
  }

  if (modified) {
    saveTrades(trades);
  }
}

// Analytical Outputs
export function getAIStats() {
  const trades = getAllTrades();
  const finished = trades.filter(t => t.resultado === "WIN" || t.resultado === "LOSS");
  const wins = finished.filter(t => t.resultado === "WIN");
  const losses = finished.filter(t => t.resultado === "LOSS");
  
  const winRate = finished.length > 0 ? (wins.length / finished.length) * 100 : 0;
  
  // Calculate average Risk/Reward actual execution
  let totalProfitPct = 0;
  let totalLossPct = 0;
  
  wins.forEach(w => totalProfitPct += Math.abs(w.take - w.entrada) / w.entrada);
  losses.forEach(l => totalLossPct += Math.abs(l.stop - l.entrada) / l.entrada);
  
  const avgProfit = wins.length > 0 ? totalProfitPct / wins.length : 0;
  const avgLoss = losses.length > 0 ? totalLossPct / losses.length : 0;

  // Auto correcao: se ultimos 3 trades forem loss diretos, manda "HOLD" signal.
  const last3 = finished.slice(-3);
  const isInDrawdown = last3.length === 3 && last3.every(t => t.resultado === "LOSS");

  return {
    totalTrades: trades.length,
    finishedTrades: finished.length,
    activeTrades: trades.length - finished.length - trades.filter(t => t.resultado === "NEUTRO").length,
    wins: wins.length,
    losses: losses.length,
    winRate: winRate,
    avgProfitPct: avgProfit * 100,
    avgLossPct: avgLoss * 100,
    expectedValue: (winRate/100 * avgProfit) - ((100-winRate)/100 * avgLoss),
    isInDrawdown
  };
}
