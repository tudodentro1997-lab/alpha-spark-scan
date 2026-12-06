import { formatAssetPrice } from "./price-format";
import type { SmartMoneyChartData } from './chart-types';
import type { ValidationMapLike } from './validation-map-annotations';
import type { RadarMemoryContext } from './radar-context-types';

interface MultiTimeframeComposite {
  signal?: string;
  executionTimeframe?: string;
  timeframes?: Array<{
    timeframe: string;
    signal?: string | { direction?: string; entryStatus?: string; status?: string };
    confidence?: number;
    isExecutionTimeframe?: boolean;
  }>;
}

interface ValidationPlan {
  nextCheckTimeframe?: string;
  decisionNow?: string;
  waitReason?: string;
  longScenario?: { label?: string; triggerText?: string; invalidationText?: string };
  shortScenario?: { label?: string; triggerText?: string; invalidationText?: string };
  rangePlan?: { text?: string };
}

export interface PatternLifecycle {
  state?: string;
  breakLevel?: number;
  requiresBreak?: boolean;
  requiresRetestOrAcceptance?: boolean;
  visualOnlyReason?: string;
}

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
  confirmed?: boolean;
  tradable?: boolean;
  visualOnly?: boolean;
  lifecycle?: PatternLifecycle;
}

export interface MarketScenario {
  trend: "Alta" | "Baixa" | "Lateral";
  situation: string;
  description: string;
}

export interface MarketStructure {
  topsBottoms: string;
  bos: string;
  choch: string;
}

export interface SetupIdentified {
  name: string;
  status: "Confirmado" | "Aguardando" | "Fraco" | "Ativo";
  description: string;
}

export interface EntryConditions {
  whenToEnter: string;
  whenNotToEnter: string;
}

export interface TradeStrategy {
  entry: string;
  stopLoss: number | null;
  stopLossReason: string;
  takeProfit: number | null;
  takeProfitReason: string;
  riskLevel: RiskLevel;
  riskReward: string;
  tpSource?: string;
  hasStructuralTarget?: boolean;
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

export type MarketType = "futures" | "spot" | "forex" | "stock" | "commodity";

export interface SignalJustification {
  headline: string;
  technicalScore: number;
  confidenceLevel: "Alta" | "Média" | "Baixa" | "Ignorado";
  indicators: string[];
  riskNote: string;
  atrNote: string;
  filteredReasons?: string[];
}

export interface DetailedAnalysis {
  movementReasoning: string;
  targetExplanation: string;
  bullishConditions: string;
  bearishConditions: string;
  continuationConditions: string;
  operationalPlan?: {
    whyEnter: string;
    whyNotEnter: string;
    invalidation: string;
    requiredConfirmation: string;
  };
  indicatorExplanations?: string[];
  tradeContextLabel?: string;
  tradeContextWarning?: string;
  summary?: string;
  validationMap?: ValidationMapLike;
  [key: string]: unknown;
}

export interface CockpitData {
  context: {
    structure: string;
    ema50Status: string;
    atrStretch: string;
    proximityToResistance: string;
    proximityToSupport: string;
  };
  zones: {
    buyZone: { range: string; reason: string };
    sellZone: { range: string; reason: string };
    neutralZone: { range: string; status: string };
  };
  indicators: {
    rsi: { value: string; interpretation: string };
    macd: { status: string; momentum: string };
    volume: { status: string; continuity: string };
  };
  alerts: Array<{ type: string; message: string }>;
  institutional: {
    liquidityAbove: string;
    liquidityBelow: string;
    lastMovement: string;
    sweep: string;
  };
  tradePlan: {
    action: string;
    idealEntry: string;
    tp: string;
    sl: string;
    confirmation: string;
  };
  scoreBreakdown: Array<{ label: string; value: string }>;
  finalScore: string;
}

export interface BacktestStats {
  available?: boolean;
  trusted?: boolean;
  source?: string;
  period: string;
  totalSignals: number;
  closedSignals?: number;
  winRate: number | null;
  avgProfit?: number | null;
  profitFactor?: number | null;
  expectancy?: number | null;
  maxDrawdown?: number | null;
  netProfitPct?: number | null;
  alphaEliteWinRate: number | null;
  topPerformer?: string;
  sampleWarning?: string | null;
  message?: string;
  scoreBuckets?: Record<string, unknown>;
  walkForward?: unknown;
  recentSuccess?: Array<{ date: string | null; symbol: string; type: string; outcome: string; profit: number | null }>;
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

export interface SessionInfo {
  name: string;
  emoji: string;
  quality: string;
  scoreAdj: number;
}

export interface OrderBookWall {
  price: number;
  amount: number;
  strength: number;
  distance: number;
}

export interface OrderBookAnalysis {
  buyWalls: OrderBookWall[];
  sellWalls: OrderBookWall[];
  imbalance: number;
  strongestBuyWall: OrderBookWall | null;
  strongestSellWall: OrderBookWall | null;
  totalDepthUSD: number;
}

export interface InstitutionalFlow {
  long: { percentage?: number; strength?: string };
  short: { percentage?: number; strength?: string };
  adx: { value?: number; interpretation?: string };
  cvd?: number;
  cvdStatus?: string;
  flowLabel?: string;
  volumeMomentum?: number;
  orderFlow?: unknown;
  orderBook?: OrderBookAnalysis;
}

export interface MarketRegimeModule {
  key: string;
  name: string;
  direction: "LONG" | "SHORT" | "NEUTRAL";
  action: string;
  status: "VALID" | "WATCH" | "INVALID";
  rawScore?: number;
  score: number;
  regimeScore?: number;
  score100: number;
  reasons: string[];
  invalidations?: string[];
  appliedInvalidations?: Array<{ reason: string; cap?: number; status?: string; hard?: boolean }>;
  metadata?: Record<string, unknown>;
}

export interface MarketRegimeAnalysis {
  version: string;
  mode: "shadow" | "execution_guard";
  available: boolean;
  dominantRegime: string;
  dominantModule?: string;
  action: string;
  confidence: number;
  regimeScore?: number;
  executionScore?: number;
  direction: "LONG" | "SHORT" | "NEUTRAL";
  nextTrigger?: string;
  conflicts?: Array<{ type: string; severity: string; message: string }>;
  modules: Record<string, MarketRegimeModule>;
  scoreVector: {
    trendScore: number;
    reversalScore: number;
    squeezeScore: number;
    breakoutScore: number;
    rangeScore: number;
  };
  executionPolicy?: {
    version?: string;
    mode: "shadow" | "execution_guard";
    allowsAutoExecution: boolean;
    reason: string;
    regimeAllowsExecution?: boolean;
    executionScore?: number;
    requiredTrigger?: string;
    blockers?: string[];
    hardBlockers?: string[];
    softBlockers?: string[];
    scoreCaps?: Array<{ cap: number; reason: string; severity?: string }>;
    suggestedRouter: string;
  };
  dataPolicy?: {
    usesClosedCandles: boolean;
    highVolumeIsGlobalRequirement: boolean;
    modulesRunIndependently: boolean;
  };
}

export interface CryptoAsset {
  timeframe?: string;
  chartIndicatorSnapshot?: import('./official-indicator-snapshot').OfficialIndicatorSnapshot | null;
  auxiliaryOpinion?: import('./chart-types').OfficialChartAnalysis['auxiliaryOpinion'];
  institutionalFlow?: InstitutionalFlow;
  marketRegime?: MarketRegimeAnalysis;
  hybridTrigger?: { allowed?: boolean; reason?: string };
  scannerEquivalence?: {
    manual?: { requestedTimeframe?: string; rawSignal?: string; dominantRegime?: string };
    scannerLike?: { rawSignal?: string; dominantRegime?: string };
    scannerPolicy?: { scannerWouldAnalyze?: boolean; structurePrefilter?: { reason?: string } };
  };
  sessionInfo?: SessionInfo;
  marketType: MarketType;
  symbol: string;
  name: string;
  price: number;
  change24h: number;
  potentialMove: number;
  signal: Signal;
  signalStage?: "EXECUTABLE" | "ENTRY" | "ENTRY_RELEASED" | "WAIT_PULLBACK" | "LATE_ENTRY_BLOCKED" | "SCOUT_ONLY" | "DIRECTION_ONLY" | "SETUP" | "WATCHING" | "BLOCKED" | "NEUTRAL";
  setupQuality?: string;
  scoreBucket?: string;
  isExecutable?: boolean;
  dataQualityGate?: { executionAllowed?: boolean };
  inputDataQuality?: {
    requiredTimeframes?: string[];
    timeframes?: Record<string, { lastClosedAt?: number | null }>;
  };
  finalExecutionDecision?: {
    authority?: string;
    status?: string;
    direction?: string;
    isExecutable?: boolean;
    fullAuthorized?: boolean;
    scoutAuthorized?: boolean;
  };
  blockedByGuard?: boolean;
  guardReason?: string;
  guards?: Record<string, unknown>;
  executionBlockers?: string[];
  executionWarnings?: string[];
  manualEntryVerdict?: {
    direction: "SHORT" | "LONG" | "NO_TRADE";
    entryNow: boolean;
    status: "ENTRY_RELEASED" | "WAIT_PULLBACK" | "LATE_ENTRY_BLOCKED" | "SCOUT_ONLY" | "DIRECTION_ONLY" | "NO_TRADE";
    reason: string;
    nextAction: string;
    idealPullbackZone?: { from: number | null; to: number | null; basedOn: string };
    invalidationPrice: number | null;
    triggerPrice: number | null;
    riskWarning: string | null;
  };
  tradePlan?: {
    entry?: { price?: number | null; status?: string };
    stop?: { price?: number | null; valid?: boolean };
    targets?: Array<{ level?: number; price?: number | null; executable?: boolean }>;
    planExecutionApproved?: boolean;
  };
  scoreBreakdown?: Array<{ points: number; reason: string }>;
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
  timeframeConsensus: { weekly: Signal; daily: Signal; h4: Signal; h1: Signal; m5?: Signal; m15?: Signal; composite?: Signal };
  chartAnalysis?: string;
  entryPrice?: number;
  takeProfit1?: number;
  takeProfit2?: number;
  takeProfit3?: number;
  stopLoss?: number;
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
  normalizationNote?: string;
  isUnconfirmedScalp?: boolean;
  management?: {
    tp1_weight: number;
    tp2_weight: number;
    tp3_weight: number;
    break_even_at: string;
    description: string;
  };
  aiAnalysis?: string;
  cockpit?: CockpitData;
  detectedPatterns?: Array<{
    name: string;
    type: string;
    direction: string;
    confidence: number;
    confirmed: boolean;
    tradable?: boolean;
    visualOnly?: boolean;
    lifecycle?: PatternLifecycle;
    description?: string;
    details: unknown;
    imageUrl: string | null;
    chartSvg: string | null;
    timeframe: string;
  }>;
  detectedCandlesticks?: Array<{
    name: string;
    family?: string;
    type: string;
    direction: string;
    confidence: number;
    confirmed: boolean;
    requiresConfirmation?: boolean;
    description?: string;
    trigger?: number | null;
    invalidation?: number | null;
    reasons?: string[];
    details?: unknown;
    chartSvg?: string | null;
    imageUrl?: string | null;
    timeframe: string;
  }>;
  exchangeSource?: string;
  fallbackActive?: boolean;
  gatekeeperRejected?: boolean;
  smartMoneyData?: SmartMoneyChartData;
  fundamentals?: unknown;
  reason?: string;
  rawSignal?: string;
  executionTF?: string;
  validationMap?: ValidationMapLike;
  result?: { validationMap?: ValidationMapLike };
  validationMapStatus?: string;
  analysisStatus?: string;
  validationMapMessage?: string;
  message?: string;
  visualReplayDataUri?: string;
  isMultiTimeframe?: boolean;
  analyses?: Record<string, CryptoAsset>;
  summary?: string;
  radarContext?: RadarMemoryContext;
  multiTimeframeComposite?: MultiTimeframeComposite;
  manualMultiTimeframe?: MultiTimeframeComposite;
  multiTFConfluence?: { composite?: MultiTimeframeComposite };
  candlestickPatterns?: CryptoAsset['detectedCandlesticks'];
  validationPlan?: ValidationPlan;
  volumeProfile?: unknown;
}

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
    technicalScore: 0,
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
  detectedCandlesticks: [],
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
  tradeStrategy: { entry: "", stopLoss: null, stopLossReason: "", takeProfit: null, takeProfitReason: "", riskLevel: "Médio", riskReward: "" },
  traps: [],
  decisionFilter: { action: "Esperar", reasons: [] },
  manipulationDetection: { manipulationDetected: false, type: "Nenhuma", signal: "Aguardar", probability: 0, justification: "", score: 0 },
  preMovimento: { ativo: false, score: 0, direcaoProvavel: "LONG", intensidade: "BAIXA", status: "", detalhes: [] },
  confirmedMovement: { ativo: false, score: 0, direcao: "LONG", forca: "FRACO", status: "", detalhes: [] },
  detailedAnalysis: {
    movementReasoning: "",
    targetExplanation: "",
    bullishConditions: "",
    bearishConditions: "",
    continuationConditions: ""
  },
  stepByStep: [],
  scanClassification: 'IGNORAR',
  finalConclusion: '',
  detectedPatterns: [],
};

export const mockCryptoAssets: CryptoAsset[] = [];

const ensureArray = <T>(value: T[] | null | undefined): T[] => Array.isArray(value) ? value : [];

function generateSparkline(base: number, trend: "up" | "down" | "flat", points = 24): number[] {
  return new Array(points).fill(base);
}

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
  return formatAssetPrice(value, { currency: true });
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

type NormalizationInput = Omit<Partial<CryptoAsset>, 'price' | 'entryPrice' | 'change24h' | 'potentialMove' | 'confidenceScore' | 'signal'> & {
  price?: number | string;
  entryPrice?: number | string;
  change24h?: number | string;
  potentialMove?: number | string;
  confidenceScore?: number | string;
  signal?: string | { direction?: string; reason?: string };
  signal_v1?: Signal;
  reason_v1?: string;
  indicators_v1?: { rsi?: number };
  identification?: unknown;
};

export function normalizeCryptoAsset(value: unknown): CryptoAsset {
  if (!value) return DEFAULT_ASSET;
  const data = value as NormalizationInput;
  const base = { ...DEFAULT_ASSET, ...data };
  base.signalJustification = {
    ...DEFAULT_ASSET.signalJustification,
    ...(data.signalJustification || {}),
    indicators: ensureArray(data.signalJustification?.indicators || DEFAULT_ASSET.signalJustification.indicators),
    filteredReasons: ensureArray(data.signalJustification?.filteredReasons)
  };
  base.decisionFilter = {
    ...DEFAULT_ASSET.decisionFilter,
    ...(data.decisionFilter || {}),
    reasons: ensureArray(data.decisionFilter?.reasons || DEFAULT_ASSET.decisionFilter.reasons)
  };
  base.detailedAnalysis = {
    ...DEFAULT_ASSET.detailedAnalysis,
    ...(data.detailedAnalysis || {}),
    indicatorExplanations: ensureArray(data.detailedAnalysis?.indicatorExplanations)
  };
  base.preMovimento = {
    ...DEFAULT_ASSET.preMovimento,
    ...(data.preMovimento || {}),
    detalhes: ensureArray(data.preMovimento?.detalhes || DEFAULT_ASSET.preMovimento.detalhes)
  };
  base.confirmedMovement = {
    ...DEFAULT_ASSET.confirmedMovement,
    ...(data.confirmedMovement || {}),
    detalhes: ensureArray(data.confirmedMovement?.detalhes || DEFAULT_ASSET.confirmedMovement.detalhes)
  };
  base.traps = ensureArray(data.traps || DEFAULT_ASSET.traps);
  base.indicators = ensureArray(data.indicators || DEFAULT_ASSET.indicators);
  base.patterns = ensureArray(data.patterns || DEFAULT_ASSET.patterns);
  base.detectedCandlesticks = ensureArray(data.detectedCandlesticks || DEFAULT_ASSET.detectedCandlesticks);
  base.supports = ensureArray(data.supports || DEFAULT_ASSET.supports);
  base.resistances = ensureArray(data.resistances || DEFAULT_ASSET.resistances);
  base.stepByStep = ensureArray(data.stepByStep || DEFAULT_ASSET.stepByStep);
  base.detectedPatterns = ensureArray(data.detectedPatterns || DEFAULT_ASSET.detectedPatterns);
  if (data.cockpit) {
    base.cockpit = {
      ...data.cockpit,
      alerts: ensureArray(data.cockpit.alerts),
      scoreBreakdown: ensureArray(data.cockpit.scoreBreakdown)
    };
  }
  if (data.smartMoneyData) {
    base.smartMoneyData = {
      ...data.smartMoneyData,
      orderBlocks: ensureArray(data.smartMoneyData.orderBlocks),
      fvgs: ensureArray(data.smartMoneyData.fvgs),
      liquidityZones: ensureArray(data.smartMoneyData.liquidityZones)
    };
  }
  if (data.marketType) base.marketType = data.marketType;
  base.price = typeof data.price === 'number' ? data.price : parseFloat(String(data.price || 0));
  base.entryPrice = typeof data.entryPrice === 'number' ? data.entryPrice : parseFloat(String(data.entryPrice || 0));
  base.change24h = typeof data.change24h === 'number' ? data.change24h : parseFloat(String(data.change24h || 0));
  base.potentialMove = typeof data.potentialMove === 'number' ? data.potentialMove : parseFloat(String(data.potentialMove || 0));
  base.confidenceScore = typeof data.confidenceScore === 'number' ? data.confidenceScore : parseInt(String(data.confidenceScore || 0));

  if (data.identification || data.signal_v1) {
    const sig = (data.signal || {}) as { direction?: string; reason?: string };
    const trade = data.tradeStrategy || {};
    base.signal = data.signal_v1 || (sig.direction === 'LONG' ? 'Long' : sig.direction === 'SHORT' ? 'Short' : 'Aguardar');
    base.signalReason = data.reason_v1 || sig.reason || "";
    base.tradeStrategy = { ...base.tradeStrategy, ...trade };
    base.rsi = data.indicators_v1?.rsi || 50;
  }

  // ENFORCE strict Signal type regardless of backend format
  if (base.signal) {
    const s = String(base.signal).toUpperCase();
    if (s.includes('LONG')) base.signal = 'Long';
    else if (s.includes('SHORT')) base.signal = 'Short';
    else base.signal = 'Aguardar';
  } else {
    base.signal = 'Aguardar';
  }

  const currentPrice = base.price || 1;
  const isLong = base.signal === "Long";
  if (!base.entryPrice || base.entryPrice === 0) base.entryPrice = currentPrice;
  
  if (!base.tradeStrategy.takeProfit || base.tradeStrategy.takeProfit === 0) {
    base.tradeStrategy.takeProfit = null;
  }
  if (!base.tradeStrategy.stopLoss || base.tradeStrategy.stopLoss === 0) {
    base.tradeStrategy.stopLoss = null;
  }

  if (!base.detailedAnalysis) base.detailedAnalysis = { ...DEFAULT_ASSET.detailedAnalysis };
  const resVal = base.resistances?.[0] ? formatCurrency(base.resistances[0]) : null;
  const supVal = base.supports?.[0] ? formatCurrency(base.supports[0]) : null;
  const tpText = base.tradeStrategy.takeProfit !== null ? formatCurrency(base.tradeStrategy.takeProfit) : "N/D";
  const slText = base.tradeStrategy.stopLoss !== null ? formatCurrency(base.tradeStrategy.stopLoss) : "N/D";

  if (!base.detailedAnalysis.bullishConditions || base.detailedAnalysis.bullishConditions.includes("Aguardando")) {
    base.detailedAnalysis.bullishConditions = `Alvo projetado em ${tpText}. Resistência chave em ${resVal || 'nível técnico'}.`;
  }
  if (!base.detailedAnalysis.bearishConditions || base.detailedAnalysis.bearishConditions.includes("Aguardando")) {
    base.detailedAnalysis.bearishConditions = `Suporte crítico em ${supVal || 'nível técnico'}. Stop Loss sugerido em ${slText}.`;
  }

  if (data.management) {
    base.management = data.management;
  }

  // Preservar padrões gráficos detectados pelo backend (patternEngine)
  if (data.detectedPatterns && Array.isArray(data.detectedPatterns)) {
    base.detectedPatterns = data.detectedPatterns;
  }

  return base as CryptoAsset;
}
