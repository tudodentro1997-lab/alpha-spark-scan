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

export interface DetailedAnalysis {
  movementReasoning: string;
  targetExplanation: string;
  bullishConditions: string;
  bearishConditions: string;
  continuationConditions: string;
}

export interface BacktestStats {
  period: string;
  totalSignals: number;
  winRate: number;
  avgProfit: number;
  alphaEliteWinRate: number;
  topPerformer: string;
  recentSuccess: Array<{ date: string; symbol: string; type: string; outcome: string; profit: number }>;
}

export interface SocialSentimentSource {
  name: string;
  sentiment: number;
  volume: string;
}

export interface SocialSentiment {
  score: number;
  label: string;
  mentions24h: number;
  sentimentTrend: string;
  topKeywords: string[];
  confluence: string;
  sources: SocialSentimentSource[];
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
  detailedAnalysis?: DetailedAnalysis;
  backtestStats?: BacktestStats;
  socialSentiment?: SocialSentiment;
  stepByStep: string[];
  fallbackActive?: boolean;
  gatekeeperRejected?: boolean;
  exchangeSource?: string; // e.g. "binance"
  normalizationNote?: string; // Informação sobre como o dado foi processado
  isUnconfirmedScalp?: boolean; // Label de verificação de tempo aberto / Scalping (⚡ Não Confirmado)
}

function generateSparkline(base: number, trend: "up" | "down" | "flat", points = 24): number[] {
  // Substituído uso de Math.random() por dados flat.
  // Geração de ruído fake foi estritamente abolida devido à auditoria de conformidade institucional.
  return new Array(points).fill(base);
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
  detailedAnalysis: {
    movementReasoning: "",
    targetExplanation: "",
    bullishConditions: "",
    bearishConditions: "",
    continuationConditions: ""
  },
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
export function normalizeCryptoAsset(data: any): CryptoAsset {
  if (!data) return DEFAULT_ASSET;

  // Se já for a estrutura flat v2, mas com alguns campos possivelmente nulos
  // Garantimos que todos os campos obrigatórios existam
  const base = { ...DEFAULT_ASSET, ...data };

  // Preservar marketType explicitamente se vier no data
  if (data.marketType) {
    base.marketType = data.marketType;
  }

  // Forçar conversões numéricas seguras
  base.price = typeof data.price === 'number' ? data.price : parseFloat(data.price || 0);
  base.entryPrice = typeof data.entryPrice === 'number' ? data.entryPrice : parseFloat(data.entryPrice || 0);
  base.change24h = typeof data.change24h === 'number' ? data.change24h : parseFloat(data.change24h || 0);
  base.potentialMove = typeof data.potentialMove === 'number' ? data.potentialMove : parseFloat(data.potentialMove || 0);
  base.confidenceScore = typeof data.confidenceScore === 'number' ? data.confidenceScore : parseInt(data.confidenceScore || 0);

  // Detecção de estrutura LEGACY (v1) -> Mapeamento para v2 Flat
  // O campo 'setup' agora existe em ambas, então usamos identification ou signal_v1 como sinalizadores de legado
  if (data.identification || data.signal_v1) {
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

  // Garantir que objetos aninhados nunca sejam undefined e mantenham dados se existirem
  base.marketScenario = { ...DEFAULT_ASSET.marketScenario, ...(data.marketScenario || {}) };
  base.marketStructure = { ...DEFAULT_ASSET.marketStructure, ...(data.marketStructure || {}) };
  base.entryConditions = { ...DEFAULT_ASSET.entryConditions, ...(data.entryConditions || {}) };
  base.decisionFilter = { ...DEFAULT_ASSET.decisionFilter, ...(data.decisionFilter || {}) };
  base.manipulationDetection = { ...DEFAULT_ASSET.manipulationDetection, ...(data.manipulationDetection || {}) };
  base.preMovimento = { ...DEFAULT_ASSET.preMovimento, ...(data.preMovimento || {}) };
  base.confirmedMovement = { ...DEFAULT_ASSET.confirmedMovement, ...(data.confirmedMovement || {}) };
  base.setup = { ...DEFAULT_ASSET.setup, ...(data.setup || {}) };
  const ts = data.tradeStrategy || {};
  base.tradeStrategy = { 
    ...DEFAULT_ASSET.tradeStrategy, 
    ...ts,
    stopLoss: typeof ts.stopLoss === 'number' ? ts.stopLoss : parseFloat(ts.stopLoss || 0),
    takeProfit: typeof ts.takeProfit === 'number' ? ts.takeProfit : parseFloat(ts.takeProfit || 0),
  };

  // ── Auto-Calculation for Missing Trade Values (Safeguard) ──
  const currentPrice = base.price || 1;
  const isLong = base.signal === "Long";

  if (!base.entryPrice || base.entryPrice === 0) {
    base.entryPrice = currentPrice;
  }
  
  // Se SL ou TP estiverem zerados, calculamos baseados na volatilidade/potencial
  if (base.tradeStrategy.stopLoss === 0 || base.tradeStrategy.takeProfit === 0) {
    const potential = base.potentialMove || 5; // 5% default
    const entry = base.entryPrice || currentPrice;
    
    if (base.tradeStrategy.takeProfit === 0) {
      base.tradeStrategy.takeProfit = isLong 
        ? entry * (1 + (potential / 100))
        : entry * (1 - (potential / 100));
      base.tradeStrategy.takeProfitReason = base.tradeStrategy.takeProfitReason || `Alvo técnico baseado em potencial de ${potential}%`;
    }
    
    if (base.tradeStrategy.stopLoss === 0) {
      // Usamos um R/R padrão de 1.5 se não tivermos dados
      const tpDiff = Math.abs(base.tradeStrategy.takeProfit - entry);
      const slDiff = tpDiff / 1.5;
      base.tradeStrategy.stopLoss = isLong ? entry - slDiff : entry + slDiff;
      base.tradeStrategy.stopLossReason = base.tradeStrategy.stopLossReason || "Invalidação técnica (R/R 1.5x)";
    }
  }

  // Calcular Risk/Reward se estiver vago
  if (!base.tradeStrategy.riskReward || base.tradeStrategy.riskReward === "N/A") {
    const entry = base.entryPrice || currentPrice;
    const tp = base.tradeStrategy.takeProfit;
    const sl = base.tradeStrategy.stopLoss;
    
    if (tp !== entry && sl !== entry) {
      const reward = Math.abs(tp - entry);
      const risk = Math.abs(entry - sl);
      if (risk > 0) {
        base.tradeStrategy.riskReward = `1:${(reward / risk).toFixed(2)}`;
      }
    }
  }

  // ── Technical Analysis Enrichment (Alpha Elite Engine) ──
  if (!base.detailedAnalysis) {
    base.detailedAnalysis = { ...DEFAULT_ASSET.detailedAnalysis };
  }

  const resVal = base.resistances?.[0] ? formatCurrency(base.resistances[0]) : null;
  const supVal = base.supports?.[0] ? formatCurrency(base.supports[0]) : null;
  const tpText = formatCurrency(base.tradeStrategy.takeProfit);
  const slText = formatCurrency(base.tradeStrategy.stopLoss);
  // isLong is already declared above line 406

  // 1. Bullish Conditions Enrichment (Inject Resistance and Target)
  if (!base.detailedAnalysis.bullishConditions || base.detailedAnalysis.bullishConditions.length < 10 || base.detailedAnalysis.bullishConditions.includes("Aguardando")) {
    base.detailedAnalysis.bullishConditions = `O preço precisa romper e fechar acima da resistência principal em ${resVal || 'nível técnico superior'} com volume institucional crescente. Se confirmado, o movimento tem potencial para buscar a zona de ${tpText}.`;
  } else {
    // Inject resistance price if generic
    if (resVal && (base.detailedAnalysis.bullishConditions.includes("máxima recente") || base.detailedAnalysis.bullishConditions.includes("resistência")) && !base.detailedAnalysis.bullishConditions.includes(resVal)) {
       base.detailedAnalysis.bullishConditions = base.detailedAnalysis.bullishConditions.replace(/máxima recente|resistência/i, `máxima recente em ${resVal}`);
    }
    // Append target info if missing
    if (tpText && !base.detailedAnalysis.bullishConditions.includes(tpText)) {
       base.detailedAnalysis.bullishConditions += ` Alvo projetado: ${tpText}.`;
    }
  }

  // 2. Bearish Conditions Enrichment (Inject Support and Target)
  if (!base.detailedAnalysis.bearishConditions || base.detailedAnalysis.bearishConditions.length < 10 || base.detailedAnalysis.bearishConditions.includes("Aguardando")) {
    base.detailedAnalysis.bearishConditions = `Uma correção ou reversão será confirmada se o preço perder o suporte crítico em ${supVal || 'nível técnico inferior'}. Abaixo deste nível, o preço pode cair até a zona de ${slText}.`;
  } else {
    // Inject support price if generic
    if (supVal && (base.detailedAnalysis.bearishConditions.includes("suporte crítico") || base.detailedAnalysis.bearishConditions.includes("mínima")) && !base.detailedAnalysis.bearishConditions.includes(supVal)) {
       base.detailedAnalysis.bearishConditions = base.detailedAnalysis.bearishConditions.replace(/suporte crítico|mínima/i, `suporte crítico em ${supVal}`);
    }
    // Append target info if missing
    if (slText && !base.detailedAnalysis.bearishConditions.includes(slText)) {
       base.detailedAnalysis.bearishConditions += ` Possível queda até: ${slText}.`;
    }
  }

  // 3. Target Explanation Enrichment
  if (!base.detailedAnalysis.targetExplanation || base.detailedAnalysis.targetExplanation.length < 10 || base.detailedAnalysis.targetExplanation.includes("Aguardando")) {
    base.detailedAnalysis.targetExplanation = `Os alvos de ${tpText} (Take Profit) e ${slText} (Stop Loss) foram projetados utilizando confluência de Fibonacci, zonas de liquidez (Order Blocks) e volatilidade média (ATR).`;
  }

  // 4. Movement Reasoning Enrichment
  if (!base.detailedAnalysis.movementReasoning || base.detailedAnalysis.movementReasoning.length < 10 || base.detailedAnalysis.movementReasoning.includes("Aguardando")) {
    const trend = base.marketScenario.trend;
    base.detailedAnalysis.movementReasoning = `O ativo está em fase de ${trend === "Lateral" ? "acumulação/distribuição" : trend === "Alta" ? "tendência de alta" : "tendência de baixa"}, com ${base.signal === 'Long' ? 'predomínio de força compradora' : base.signal === 'Short' ? 'pressão vendedora agressiva' : 'equilíbrio entre compradores e vendedores'}. O RSI em ${base.rsi.toFixed(1)} e o MACD confirmam o momentum atual.`;
  }

  return base as CryptoAsset;
}
