/**
 * Market Intelligence Engine - Standardized Contract Types
 * Definitions for multi-market unified analysis responses.
 */

export type MarketType = 'crypto' | 'stock' | 'forex' | 'commodity';
export type ConfidenceLevel = 'high' | 'medium' | 'low';
export type MarketBias = 'bullish' | 'bearish' | 'neutral';

export interface TechnicalAnalysis {
  trend: string;
  indicators: {
    rsi?: number | string;
    macd?: string;
    ema9?: number | string;
    ema21?: number | string;
    [key: string]: string | number;
  };
  supportResistance: string[];
  summary: string;
}

export interface FundamentalAnalysis {
  summary: string;
  metrics: {
    revenueGrowth?: string | number;
    profitMargin?: string | number;
    debtToEquity?: string | number;
    roe?: string | number;
    [key: string]: string | number;
  };
}

export interface DividendAnalysis {
  summary: string;
  dividendYield: string | number;
  payoutRatio?: string | number;
  historyQuality?: string;
}

export interface MacroSectorAnalysis {
  summary: string;
  sector: string;
  industry?: string;
  macroImpact: string;
}

export interface FlowAnalysis {
  summary: string;
  orderFlow: string;
  volumeProfile: string;
  institutionalParticipation: string;
}

export interface CatalystAnalysis {
  summary: string;
  upcomingEvents: string[];
  newsSentiment: string;
}

export interface ValuationAnalysis {
  summary: string;
  peRatio?: string | number;
  pbRatio?: string | number;
  evToEbitda?: string | number;
  fairValueEstimate?: string | number;
}

export interface RiskAnalysis {
  summary: string;
  volatilityRisk: string;
  liquidityRisk: string;
  regulatoryRisk: string;
}

export type IntelligenceBlock = Partial<TechnicalAnalysis & FundamentalAnalysis & DividendAnalysis
  & MacroSectorAnalysis & FlowAnalysis & CatalystAnalysis & ValuationAnalysis & RiskAnalysis>
  & { score?: number; bias?: string };

export interface MarketIntelligenceAnalysis {
  symbol: string;
  marketType: MarketType;
  finalScore: number | null; // 0-100 ou null se dados insuficientes
  finalBias: MarketBias;
  confidenceLevel: ConfidenceLevel;
  
  // Market specific and optional analysis blocks
  technicalAnalysis: TechnicalAnalysis | "dados indisponíveis";
  fundamentalAnalysis: FundamentalAnalysis | "dados indisponíveis";
  dividendAnalysis?: DividendAnalysis | "dados indisponíveis"; // restrito a stock, FIIs/REITs
  macroSectorAnalysis: MacroSectorAnalysis | "dados indisponíveis";
  flowAnalysis: FlowAnalysis | "dados indisponíveis";
  catalystAnalysis: CatalystAnalysis | "dados indisponíveis";
  valuationAnalysis?: ValuationAnalysis | "dados indisponíveis"; // restrito a stock
  riskAnalysis: RiskAnalysis | "dados indisponíveis";
  
  aiSummary: string;
  warnings: string[];
  unavailableData: string[];
  applicableBlocks: string[];
}

/**
 * Returns the visible/applicable analysis blocks for each market type.
 * 
 * @param marketType - The type of the market ('crypto', 'stock', 'forex', 'commodity')
 * @returns An array of visible block keys.
 */
export function getVisibleAnalysisBlocks(marketType: MarketType): string[] {
  switch (marketType) {
    case 'stock':
      return [
        'aiSummary',
        'finalScore',
        'finalBias',
        'technicalAnalysis',
        'fundamentalAnalysis',
        'dividendAnalysis',
        'macroSectorAnalysis',
        'flowAnalysis',
        'catalystAnalysis',
        'valuationAnalysis',
        'riskAnalysis'
      ];
    case 'forex':
      return [
        'aiSummary',
        'finalScore',
        'finalBias',
        'technicalAnalysis',
        'macroSectorAnalysis',
        'flowAnalysis',
        'catalystAnalysis',
        'riskAnalysis'
      ];
    case 'commodity':
      return [
        'aiSummary',
        'finalScore',
        'finalBias',
        'technicalAnalysis',
        'macroSectorAnalysis',
        'flowAnalysis',
        'catalystAnalysis',
        'riskAnalysis'
      ];
    case 'crypto':
      return [
        'aiSummary',
        'finalScore',
        'finalBias',
        'technicalAnalysis',
        'fundamentalAnalysis', // fundamentalAnalysis / tokenomics
        'flowAnalysis',
        'catalystAnalysis',
        'riskAnalysis'
      ];
    default:
      return [];
  }
}
