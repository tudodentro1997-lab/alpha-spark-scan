import type { HistogramData, LineData } from 'lightweight-charts';
import type { CockpitData, DetailedAnalysis, PatternDetected } from './crypto-data';
import type { ValidationMapLike } from './validation-map-annotations';

export interface SmartMoneyChartData {
  zoneMap?: import('./chart-simulation').SimulationZoneMap;
  liquidityZones?: Array<{ price?: number | string; type?: string; points?: number; strength?: string }>;
  orderBlocks?: Array<{ midpoint?: number | string; price?: number | string; type?: string }>;
  fvgs?: Array<{ top?: number | string; bottom?: number | string; gap?: string; type?: string }>;
}

export interface OfficialChartAnalysis {
  symbol?: string;
  isExecutable?: boolean;
  executionWarnings?: string[];
  publicLabel?: string;
  publicExplanation?: string;
  indicators?: Array<{ name: string; value: string; signal: string; interpretation?: string }>;
  chartIndicatorSnapshot?: import('./official-indicator-snapshot').OfficialIndicatorSnapshot | null;
  auxiliaryOpinion?: { status: string; verdict?: string; snapshotId?: string; marketSnapshotId?: string; validUntil?: number; reason?: string; favorable?: string[]; contrary?: string[]; risks?: string[] };
  confidenceScore?: number;
  rawSignal?: string;
  signal?: string;
  signalReason?: string;
  noTradeReason?: string;
  executionBlockers?: string[];
  supports?: number[];
  resistances?: number[];
  entryPrice?: number;
  stopLoss?: number;
  takeProfit1?: number;
  takeProfit2?: number;
  takeProfit3?: number;
  tradeStrategy?: { entry?: string | number; stopLoss?: number; takeProfit?: number; takeProfit2?: number; takeProfit3?: number };
  setup?: { name?: string };
  patterns?: PatternDetected[];
  detectedPatterns?: Array<{ name?: string; confidence?: number; direction?: string }>;
  bullishConditions?: string;
  smartMoneyData?: SmartMoneyChartData;
  cockpit?: CockpitData;
  validationMap?: ValidationMapLike;
  result?: { validationMap?: ValidationMapLike };
  detailedAnalysis?: Partial<DetailedAnalysis> & { validationMap?: ValidationMapLike };
}

export type ChartEmaHistory = Record<'ema9' | 'ema21' | 'ema50' | 'ema200', LineData[]>;
export interface ChartIndicatorHistory {
  rsi: number[];
  macd: { macdLine: number[]; signalLine: number[]; histogram: number[] };
  volumes: HistogramData[];
}

export interface ChartIndicatorSetting {
  period?: number;
  multiplier?: number;
  type?: string;
  valueArea?: number;
  fast?: number;
  slow?: number;
  signal?: number;
}
export type ChartIndicatorSettings = Record<string, ChartIndicatorSetting>;
