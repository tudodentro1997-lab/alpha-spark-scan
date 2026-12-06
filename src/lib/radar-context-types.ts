export interface RadarCurrentContext {
  price?: number;
  direction?: string;
  rawPriceChangePct?: number | null;
  contextualMovePct?: number | null;
  contextualMovement?: string | null;
}

interface RadarFirstDetection {
  detectedAt?: string;
  direction?: string;
  directionAuthority?: string;
  timeframe?: string;
  price?: number;
  evidenceCount?: number;
  reasons?: unknown[];
  evidence?: unknown[];
  blockers?: unknown[];
  blockersAvailable?: boolean;
  source?: string;
}

export interface RadarMemoryContext {
  available?: boolean;
  found?: boolean;
  detectedBeforeSearch?: boolean;
  visibility?: { detailed?: boolean };
  firstDetection?: RadarFirstDetection;
  current?: RadarCurrentContext;
  teaser?: {
    firstDetection?: RadarFirstDetection;
    current?: RadarCurrentContext;
    evidenceCount?: number;
    primaryReason?: string;
    premiumDetailsAvailable?: boolean;
  };
  status?: { raw?: string; isActive?: boolean };
  integrity?: { sameDirection?: boolean };
}

export interface RadarDiagnostics {
  windowHours?: number;
  sampleSize?: number;
  generatedAt?: number;
  lastExecutable?: {
    symbol?: string;
    direction?: string;
    timestamp?: number;
    executionReasonLabel?: string;
    executionReason?: string;
    score?: number;
    rejectionReasonLabel?: string;
    executionOutcome?: string;
    rejectionReason?: string;
    executionBlockers?: string[];
  };
  lastPublished?: {
    symbol?: string;
    signalStage?: string;
    score?: number;
    timestamp?: number;
    regimeLabel?: string;
    dominantRegime?: string;
  };
  verdict?: { message?: string; severity?: string };
  fullSample?: RadarDiagnosticWindow;
  recentWindow?: RadarDiagnosticWindow;
}

interface RadarReasonCount { code?: string; reason?: string; count: number }
interface RadarDiagnosticWindow {
  total?: number;
  published?: number;
  executable?: number;
  missedOpportunities?: number;
  potentialMissedR?: number;
  missedOpportunityRecords?: number;
  scorePercentiles?: { max?: number; p95?: number };
  topExecutionBlockers?: RadarReasonCount[];
  topRejectionReasons?: RadarReasonCount[];
  topRegimeHardBlockers?: RadarReasonCount[];
  topExecutionOutcomes?: RadarReasonCount[];
  regimeMetrics?: Array<{
    regime: string;
    label?: string;
    signals?: number;
    scouts?: number;
    full?: number;
    blocked?: number;
    missed?: number;
  }>;
}
