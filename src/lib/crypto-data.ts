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
  normalizationNote?: string; // Informação sobre como o dado foi processado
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

/**
 * Ativo padrão usado como fallback absoluto para evitar crashes
 */
export const DEFAULT_ASSET: CryptoAsset = {
  marketType: "spot",
  symbol: "---",
  name: "Carregando...",
  price: 0,
  change24h: 0,
  potentialMove: 0,
  signal: "Aguardar",
  confidenceScore: 0,
  signalReason: "Aguardando dados...",
  signalJustification: {
    headline: "Análise em processamento",
    probability: 0,
    confidenceLevel: "Ignorado",
    indicators: [],
    riskNote: "",
    atrNote: ""
  },
  riskLevel: "Médio",
  volume24h: 0,
  marketCap: 0,
  sparklineData: [],
  indicators: [],
  patterns: [],
  supports: [],
  resistances: [],
  rsi: 50,
  macdSignal: "Neutro",
  adx: 0,
  bollingerPosition: "Médio",
  obv: "Estável",
  timeframeConsensus: { weekly: "Aguardar", daily: "Aguardar", h4: "Aguardar", h1: "Aguardar" },
  marketScenario: { trend: "Lateral", situation: "Consolidação", description: "" },
  marketStructure: { topsBottoms: "", bos: "", choch: "" },
  setup: { name: "Nenhum", status: "Aguardando", description: "" },
  entryConditions: { whenToEnter: "", whenNotToEnter: "" },
  tradeStrategy: { entry: "", stopLoss: 0, stopLossReason: "", takeProfit: 0, takeProfitReason: "", riskLevel: "Médio", riskReward: "" },
  traps: [],
  decisionFilter: { action: "Esperar", reasons: [] },
  manipulationDetection: { manipulationDetected: false, type: "Nenhuma", signal: "Aguardar", probability: 0, justification: "", score: 0 },
  preMovimento: { ativo: false, score: 0, direcaoProvavel: "LONG", intensidade: "BAIXA", status: "", detalhes: [] },
  confirmedMovement: { ativo: false, score: 0, direcao: "LONG", forca: "FRACO", status: "", detalhes: [] },
  scanClassification: "IGNORAR",
  finalConclusion: "",
  stepByStep: []
};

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
  if (!data) return DEFAULT_ASSET;

  // Se já for a estrutura flat v2, mas com alguns campos possivelmente nulos
  // Garantimos que todos os campos obrigatórios existam
  const base = { ...DEFAULT_ASSET, ...data };

  // Forçar conversões numéricas seguras
  base.price = typeof data.price === 'number' ? data.price : parseFloat(data.price || 0);
  base.change24h = typeof data.change24h === 'number' ? data.change24h : parseFloat(data.change24h || 0);
  base.potentialMove = typeof data.potentialMove === 'number' ? data.potentialMove : parseFloat(data.potentialMove || 0);
  base.confidenceScore = typeof data.confidenceScore === 'number' ? data.confidenceScore : parseInt(data.confidenceScore || 0);

  // Detecção de estrutura LEGACY (v1) -> Mapeamento para v2 Flat
  if (data.identification || data.setup || data.signal_v1) {
    const id = data.identification || {};
    const sig = data.signal || {};
    const setup = data.setup || {};
    const trade = data.tradeStrategy || {};
    const just = sig.justification || {};

    base.symbol = id.symbol || data.symbol || base.symbol;
    base.name = id.name || data.name || base.name;
    base.signal = sig.signal || data.signal || base.signal;
    base.confidenceScore = sig.score || data.confidenceScore || base.confidenceScore;
    base.signalReason = sig.justification?.headline || data.signalReason || base.signalReason;
    
    base.signalJustification = {
      headline: just.headline || base.signalJustification.headline,
      probability: just.probability || base.signalJustification.probability,
      confidenceLevel: just.confidenceLevel || base.signalJustification.confidenceLevel,
      indicators: just.indicators || [],
      riskNote: just.riskNote || "",
      atrNote: just.atrNote || ""
    };

    base.setup = {
      name: setup.name || "Nenhum",
      status: setup.status || "Aguardando",
      description: setup.description || ""
    };

    base.tradeStrategy = {
      entry: trade.entry || "",
      stopLoss: typeof trade.stopLoss === 'number' ? trade.stopLoss : parseFloat(trade.stopLoss || 0),
      stopLossReason: trade.stopLossReason || "",
      takeProfit: typeof trade.takeProfit === 'number' ? trade.takeProfit : parseFloat(trade.takeProfit || 0),
      takeProfitReason: trade.takeProfitReason || "",
      riskLevel: trade.riskLevel || "Médio",
      riskReward: trade.riskReward || ""
    };

    if (!base.normalizationNote) {
      base.normalizationNote = "Estrutura Legado Detectada: Os dados foram processados pela camada de compatibilidade do frontend.";
    }
  }

  // Garantir que objetos aninhados nunca sejam undefined
  if (!base.marketScenario) base.marketScenario = DEFAULT_ASSET.marketScenario;
  if (!base.marketStructure) base.marketStructure = DEFAULT_ASSET.marketStructure;
  if (!base.entryConditions) base.entryConditions = DEFAULT_ASSET.entryConditions;
  if (!base.decisionFilter) base.decisionFilter = DEFAULT_ASSET.decisionFilter;
  if (!base.manipulationDetection) base.manipulationDetection = DEFAULT_ASSET.manipulationDetection;
  if (!base.preMovimento) base.preMovimento = DEFAULT_ASSET.preMovimento;
  if (!base.confirmedMovement) base.confirmedMovement = DEFAULT_ASSET.confirmedMovement;

  return base as CryptoAsset;
}
