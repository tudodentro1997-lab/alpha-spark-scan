export type Signal = "Long" | "Short" | "Aguardar";
export type RiskLevel = "Baixo" | "Médio" | "Alto";

export interface Indicator {
  name: string;
  value: string;
  signal: Signal;
  description: string;
  interpretation: string;
}

export interface PatternDetected {
  name: string;
  type: "reversal" | "continuation";
  direction: Signal;
  confidence: number;
  description: string;
}

export interface MarketScenario {
  trend: "Alta" | "Baixa" | "Lateral";
  situation: "Rompimento" | "Correção" | "Consolidação";
  description: string;
}

export interface MarketStructure {
  topsBottoms: string;
  bos: string;
  choch: string;
}

export interface SetupIdentified {
  name: string;
  status: "Confirmado" | "Aguardando" | "Fraco";
  description: string;
}

export interface EntryConditions {
  whenToEnter: string;
  whenNotToEnter: string;
}

export interface TradeStrategy {
  entry: string;
  stopLoss: number;
  stopLossReason: string;
  takeProfit: number;
  takeProfitReason: string;
  riskLevel: RiskLevel;
  riskReward: string;
}

export interface TrapDetection {
  detected: boolean;
  type: string;
  description: string;
}

export interface DecisionFilter {
  action: "Entrar" | "Esperar" | "Evitar";
  reasons: string[];
}

export interface ManipulationDetection {
  manipulationDetected: boolean;
  type: "Fake Breakout" | "Bull Trap" | "Bear Trap" | "Liquidez Capturada" | "Nenhuma";
  signal: Signal;
  probability: number;
  justification: string;
  score: number;
}

export interface PreMovimento {
  ativo: boolean;
  score: number;
  direcaoProvavel: "LONG" | "SHORT";
  intensidade: "BAIXA" | "MÉDIA" | "ALTA";
  status: string;
  detalhes: string[];
}

export interface ConfirmedMovement {
  ativo: boolean;
  score: number;
  direcao: "LONG" | "SHORT";
  forca: "FORTE" | "MÉDIO" | "FRACO";
  status: string;
  detalhes: string[];
}

export type ScanClassification = "MOVIMENTO_CONFIRMADO" | "PRE_MOVIMENTO" | "IGNORAR";

export type MarketType = "futures" | "spot";

export interface SignalJustification {
  headline: string;          // Ex: "LONG: tendência de alta, volume crescente, MACD positivo, suporte rejeitado."
  probability: number;       // 0-100
  confidenceLevel: "Alta" | "Média" | "Baixa" | "Ignorado";
  indicators: string[];      // Lista de indicadores confirmando o sinal
  riskNote: string;          // Nota de risco específica
  atrNote: string;           // Explicação do stop/take baseado em ATR
  filteredReasons?: string[];// Razões por que sinal foi filtrado/ignorado
}

export interface CryptoAsset {
  marketType: MarketType;
  symbol: string;
  name: string;
  price: number;
  change24h: number;
  potentialMove: number;
  signal: Signal;
  confidenceScore: number;
  signalReason: string;
  signalJustification: SignalJustification;
  riskLevel: RiskLevel;
  volume24h: number;
  marketCap: number;
  sparklineData: number[];
  indicators: Indicator[];
  patterns: PatternDetected[];
  supports: number[];
  resistances: number[];
  rsi: number;
  macdSignal: string;
  adx: number;
  bollingerPosition: string;
  obv: string;
  timeframeConsensus: {
    weekly: Signal;
    daily: Signal;
    h4: Signal;
    h1: Signal;
  };
  chartAnalysis?: string;
  entryPrice?: number;
  takeProfit1?: number;
  takeProfit2?: number;
  takeProfit3?: number;
  stopLoss?: number;
  // New advanced fields
  marketScenario: MarketScenario;
  marketStructure: MarketStructure;
  setup: SetupIdentified;
  entryConditions: EntryConditions;
  tradeStrategy: TradeStrategy;
  traps: TrapDetection[];
  decisionFilter: DecisionFilter;
  manipulationDetection: ManipulationDetection;
  preMovimento: PreMovimento;
  confirmedMovement: ConfirmedMovement;
  scanClassification: ScanClassification;
  finalConclusion: string;
  stepByStep: string[];
  fallbackActive?: boolean;
  exchangeSource?: string; // e.g. "binance"
}

function generateSparkline(base: number, trend: "up" | "down" | "flat", points = 24): number[] {
  const data: number[] = [];
  let current = base;
  for (let i = 0; i < points; i++) {
    const noise = (Math.random() - 0.5) * base * 0.02;
    const trendFactor = trend === "up" ? base * 0.003 : trend === "down" ? -base * 0.003 : 0;
    current += trendFactor + noise;
    data.push(Math.max(current, base * 0.9));
  }
  return data;
}

export const mockCryptoAssets: CryptoAsset[] = [];

export interface MarketSentiment {
  fearGreedIndex: number;
  fearGreedLabel: string;
  btcDominance: number;
  totalMarketCap: number;
  total24hVolume: number;
  topGainers: number;
  topLosers: number;
  longShortRatio: number;
}

export const mockSentiment: MarketSentiment = {
  fearGreedIndex: 62,
  fearGreedLabel: "Ganância",
  btcDominance: 52.3,
  totalMarketCap: 2_420_000_000_000,
  total24hVolume: 98_500_000_000,
  topGainers: 156,
  topLosers: 94,
  longShortRatio: 1.24,
};

export function formatCurrency(value: number): string {
  if (typeof value !== 'number' || isNaN(value)) return "$0.00";
  if (value >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(2)}T`;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1) return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `$${value.toFixed(6)}`;
}

export function formatCompact(value: number): string {
  if (typeof value !== 'number' || isNaN(value)) return "0";
  if (value >= 1_000_000_000_000) return `${(value / 1_000_000_000_000).toFixed(1)}T`;
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  return value.toLocaleString();
}

export function getSignalColor(signal: Signal): string {
  switch (signal) {
    case "Long": return "text-success";
    case "Short": return "text-destructive";
    case "Aguardar": return "text-warning";
  }
}

export function getSignalBgClass(signal: Signal): string {
  switch (signal) {
    case "Long": return "gradient-bg-long";
    case "Short": return "gradient-bg-short";
    case "Aguardar": return "gradient-bg-wait";
  }
}

/**
 * Normaliza um ativo vindo do backend, suportando tanto a estrutura
 * antiga (nested/v1) quanto a nova estrutura flat (v2).
 */
export function normalizeAsset(data: any): CryptoAsset {
  if (!data) return mockCryptoAssets[0];

  // Se já for a estrutura flat v2, apenas garante tipos e retorna
  if (data.symbol && !data.identification) {
    return {
      ...data,
      price: typeof data.price === 'number' ? data.price : parseFloat(data.price || 0),
      change24h: typeof data.change24h === 'number' ? data.change24h : parseFloat(data.change24h || 0),
    } as CryptoAsset;
  }

  // Mapeamento de estrutura LEGACY (v1) para a nova interface flat (v2)
  const id = data.identification || {};
  const sig = data.signal || {};
  const setup = data.setup || {};
  const trade = data.tradeStrategy || {};
  
  return {
    marketType: data.marketType || "spot",
    symbol: id.symbol || data.symbol || "BTC",
    name: id.name || data.name || "Bitcoin",
    price: typeof data.price === 'number' ? data.price : parseFloat(data.price || 0),
    change24h: typeof data.change24h === 'number' ? data.change24h : parseFloat(data.change24h || 0),
    potentialMove: data.potentialMove || 0,
    signal: sig.signal || data.signal || "Aguardar",
    confidenceScore: data.confidenceScore || sig.score || 50,
    signalReason: data.signalReason || sig.justification?.headline || "Aguardando análise profunda...",
    signalJustification: {
      headline: sig.justification?.headline || "",
      probability: sig.justification?.probability || 50,
      confidenceLevel: sig.justification?.confidenceLevel || "Média",
      indicators: sig.justification?.indicators || [],
      riskNote: sig.justification?.riskNote || "",
      atrNote: sig.justification?.atrNote || ""
    },
    riskLevel: data.riskLevel || "Médio",
    volume24h: data.volume24h || 0,
    marketCap: data.marketCap || 0,
    sparklineData: data.sparklineData || [],
    indicators: data.indicators || [],
    patterns: data.patterns || [],
    supports: data.supports || [],
    resistances: data.resistances || [],
    rsi: data.rsi || 50,
    macdSignal: data.macdSignal || "Neutro",
    adx: data.adx || 25,
    bollingerPosition: data.bollingerPosition || "Médio",
    obv: data.obv || "Estável",
    timeframeConsensus: data.timeframeConsensus || { weekly: "Aguardar", daily: "Aguardar", h4: "Aguardar", h1: "Aguardar" },
    marketScenario: data.marketScenario || { trend: "Lateral", situation: "Consolidação", description: "" },
    marketStructure: data.marketStructure || { topsBottoms: "", bos: "", choch: "" },
    setup: {
      name: setup.name || "Nenhum",
      status: setup.status || "Aguardando",
      description: setup.description || ""
    },
    entryConditions: data.entryConditions || { whenToEnter: "", whenNotToEnter: "" },
    tradeStrategy: {
      entry: trade.entry || "",
      stopLoss: trade.stopLoss || 0,
      stopLossReason: trade.stopLossReason || "",
      takeProfit: trade.takeProfit || 0,
      takeProfitReason: trade.takeProfitReason || "",
      riskLevel: trade.riskLevel || "Médio",
      riskReward: trade.riskReward || ""
    },
    traps: data.traps || [],
    decisionFilter: data.decisionFilter || { action: "Esperar", reasons: [] },
    manipulationDetection: data.manipulationDetection || { manipulationDetected: false, type: "Nenhuma", signal: "Aguardar", probability: 0, justification: "", score: 0 },
    preMovimento: data.preMovimento || { ativo: false, score: 0, direcaoProvavel: "LONG", intensidade: "BAIXA", status: "", detalhes: [] },
    confirmedMovement: data.confirmedMovement || { ativo: false, score: 0, direcao: "LONG", forca: "FRACO", status: "", detalhes: [] },
    scanClassification: data.scanClassification || "IGNORAR",
    finalConclusion: data.finalConclusion || "",
    stepByStep: data.stepByStep || [],
    fallbackActive: data.fallbackActive || false,
    exchangeSource: data.exchangeSource || "Binance"
  };
}
