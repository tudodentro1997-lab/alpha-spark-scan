// Read-only presentation contracts for the isolated admin observer.
export interface StatRange {
  p25?: number | null;
  p75?: number | null;
  median?: number | null;
  avg?: number | null;
}

export interface IndicatorRole {
  indicator: string;
  weight?: number;
  anticipatedRate?: number;
  confirmedRate?: number;
}

interface IndicatorState {
  rsiZone?: string;
  macdState?: string;
  emaState?: string;
  volumeState?: string;
  candleMove?: string;
}

interface NumericIndicatorStats {
  rsi?: StatRange;
  macdHistogram?: StatRange;
  volumeRatio?: StatRange;
  adx?: StatRange;
  atrPct?: StatRange;
}

export interface LearnedPattern {
  _id?: string;
  id?: string;
  symbol?: string;
  symbolScope?: string;
  market?: string;
  assetClass?: string;
  assetTags?: string[];
  timeframe?: string;
  eventType?: string;
  expectedDirection?: string;
  stateSignature?: string;
  learnedSummary?: string;
  name?: string;
  confidence?: string | number;
  regime?: string;
  scopeType?: string;
  occurrences?: number;
  confirmationRate?: number;
  failureRate?: number;
  sampleStage?: string;
  sampleStageLabel?: string;
  indicator?: string;
  role?: string;
  avgMovePct?: number;
  avgMFEPct?: number;
  avgMAEPct?: number;
  state?: { before?: IndicatorState; anchor?: IndicatorState };
  indicatorStats?: { before?: NumericIndicatorStats; anchor?: NumericIndicatorStats; delta?: NumericIndicatorStats };
  timeframeContext?: Record<string, { trend?: string; rsiZone?: string }>;
}

export interface Observation {
  _id: string;
  symbol: string;
  market: string;
  eventType: string;
  primaryTimeframe?: string;
  hypothesis?: string;
  status?: string;
}

export interface Timeline {
  _id?: string;
  id?: string;
  symbol?: string;
  eventType?: string;
  timeframe?: string;
  primaryTimeframe?: string;
  confirmed?: boolean;
  failed?: boolean;
  summary?: string;
  outcomeLabel?: string;
  movePct?: number;
  maxFavorableMovePct?: number;
  maxAdverseMovePct?: number;
  anticipated?: string[];
  leadLag?: Array<{ status: string; indicator: string }>;
  candleIndicatorRead?: {
    learning?: string;
    firstDirectionalCandle?: { candleMove?: string; bodyPct?: number; rangePct?: number; volumeRatio?: number };
  };
}

export interface AssetHistory {
  symbol: string;
  market: string;
  tags?: string[];
  fixed?: boolean;
  observations?: { total?: number };
  timelines?: { total?: number; confirmationRate?: number };
  topEvents?: Array<{ eventType: string; count: number }>;
  lastMovement?: Timeline;
}

export interface LearningSummary {
  sinceMinutes?: number;
  totals?: Record<string, number>;
  assets?: Array<{
    symbol: string;
    market: string;
    readsLastWindow?: number;
    summary?: string;
    bestUpState?: LearnedPattern;
    bestDownState?: LearnedPattern;
    recentEvents?: Array<{ eventType: string; count: number }>;
  }>;
}

export interface ObserverAudit {
  totals?: Record<string, number>;
  last24h?: Record<string, number>;
  aggregateDepth?: Record<string, number>;
  learningDepth?: Record<string, number>;
  fragmentation?: Record<string, number>;
  outcomeHealth?: Record<string, number>;
  detectionHealth?: Record<string, number>;
  collectionHealth?: Record<string, number>;
  observationFunnel?: Record<string, number>;
  qualityFlags?: Record<string, boolean>;
  recommendations?: string[];
}

interface SimilarityMatch extends LearnedPattern {
  timeline?: Timeline;
  similarityScore?: number;
  score?: number;
  numericScore?: number;
  categoricalScore?: number;
  sequenceScore?: number;
  reasons?: string[];
}

export interface ObserverSimilarity {
  available?: boolean;
  message?: string;
  current?: { symbol?: string; timeframe?: string };
  base?: { symbol?: string; timeframe?: string };
  interpretation?: string;
  similarityScore?: number;
  candidatesScanned?: number;
  historicalSample?: number;
  outcomeStats?: Record<string, number>;
  numericScore?: number;
  categoricalScore?: number;
  sequenceScore?: number;
  confirmationRate?: number;
  failureRate?: number;
  inconclusiveRate?: number;
  adaptiveStatus?: string;
  sampleStage?: string;
  sampleWarning?: string;
  indicatorsThatUsuallyAnticipate?: IndicatorRole[];
  indicatorsThatUsuallyConfirm?: IndicatorRole[];
  indicatorsThatUsuallyLag?: IndicatorRole[];
  indicatorsThatUsuallyFail?: IndicatorRole[];
  topMatches?: SimilarityMatch[];
}

interface ConfigState {
  rsi?: StatRange;
  macdHistogram?: StatRange;
  volumeRatio?: StatRange;
  adx?: StatRange;
  bodyPct?: StatRange;
  emaState?: string;
  structureBias?: string;
  candleMove?: string;
  candlePattern?: string;
}

export interface IndicatorConfiguration extends LearnedPattern {
  score?: number;
  mismatchRate?: number;
  configuration?: { beforeMove?: ConfigState; triggerCandle?: ConfigState };
  indicatorRoles?: IndicatorRole[];
  readableRule?: string;
}

interface AssetReport {
  symbol?: string;
  market?: string;
  assetClass?: string;
  assets?: number;
  reportSummary?: string;
  analysesToday?: number;
  learnedSequences?: number;
  sequenceSimilarityRate?: number;
  indicatorSimilarityRate?: number;
  avgConfirmationRate?: number;
  avgMismatchRate?: number;
  unstableSequences?: number;
  bestIndicatorConfigurations?: IndicatorConfiguration[];
  topSimilarSequences?: Array<LearnedPattern & {
    adaptiveStatus?: string;
    sequenceSimilarityRate?: number;
    indicatorSimilarityRate?: number;
  }>;
}

export interface DailyReport {
  dateKey?: string;
  generatedAt?: string;
  updatedAt?: string;
  summary?: string;
  observationsCount?: number;
  resolvedOutcomesCount?: number;
  sequenceSimilarityStats?: {
    assetsCovered?: number;
    totalAnalysesToday?: number;
    totalResolvedMovementsToday?: number;
    totalLearnedSequences?: number;
    avgSequenceSimilarityRate?: number;
    topIndicatorConfigurations?: IndicatorConfiguration[];
  };
  assetClassReports?: AssetReport[];
  assetReports?: AssetReport[];
  bestIndicatorConfigurations?: IndicatorConfiguration[];
}

export interface ObserverDashboard {
  status?: { enabled?: boolean; running?: boolean };
  assets?: number;
  observationsToday?: number;
  observationsOpen?: number;
  timelinesToday?: number;
  aggregatePatterns?: { all?: LearnedPattern[] };
  latestReport?: DailyReport;
  recentReports?: DailyReport[];
}

export interface ObserverAnswer {
  answer?: Record<string, unknown>;
}
