import { LucideIcon } from "lucide-react";


export type ICOLinks = {
  website: string | null;
  twitter: string | null;
  telegram: string | null;
  whitepaper: string | null;
  cryptototem: string | null;
};

export type ICOSecurity = {
  historyStatus?: "UNAVAILABLE";
  audited: boolean;
  auditorList: string[]; // e.g. "Certik", "Hacken"
  auditLinks?: Record<string, string>; // e.g. { "Certik": "https://..." }
  contractAvailable: boolean;
  rugPullRisk: "CRÍTICO" | "ALTO" | "MÉDIO" | "BAIXO" | "DESCONHECIDO";
  anomaliesFound: string[];
  contractRisks?: string[];
  goPlusData?: {
    isScam: boolean | null;
    isHoneypot: boolean | null;
    buyTax: number | null;
    sellTax: number | null;
    cannotSellAll: boolean | null;
    isOpenSource: boolean | null;
    ownershipRenounced: boolean | null;
    hasMint: boolean | null;
    slippageModifiable: boolean | null;
    isProxy: boolean | null;
    transferable: boolean | null;
    lpLocked: boolean | null;
  } | null;
};

export type ICOEvidenceStatus = 'verified' | 'present' | 'weak' | 'missing' | 'suspicious';

export interface ICOEvidenceItem {
  key: string;
  label: string;
  status: ICOEvidenceStatus;
  confidence: number;
  source: string;
  value: unknown;
  risk?: string | null;
  note?: string | null;
  checkedAt: string;
}

export interface ICOHardBlocker {
  code: string;
  severity: 'critical' | 'high';
  message: string;
}

export interface ICODueDiligence {
  version: string;
  projectType: string;
  sourceType: string;
  evidence: ICOEvidenceItem[];
  evidenceScore: number;
  confidenceScore: number;
  riskScore: number;
  hardBlockers: ICOHardBlocker[];
  warnings: string[];
  summary: string;
}

export type ICOMetrics = {
  fundamentals: number; // 0-10
  tokenomics: number; // 0-10
  team: number; // 0-10
  engagement: number; // 0-10
  securityAndAudit: number; // 0-10
};

export type ICOStatus = "PRÉ-ICO" | "ICO ATIVO" | "FINALIZADO" | "DEX_NEW_LISTING" | "MARKET_TRENDING" | "AGUARDANDO_DADOS";
export type ICOVerdict =
  | "MONITORAR"
  | "AGUARDAR DADOS"
  | "POTENCIAL - VALIDAR"
  | "EVITAR"
  | "ALTO RISCO"
  | "RISCO CRITICO"
  | "RISCO CRÍTICO"
  | "DADOS INCOMPLETOS"
  | "CAUTELA"
  | "OPORTUNIDADE"
  | "GEMA DETECTADA"
  | "ENTRAR FORTE";

export interface ICOInstitutionalData {
  isSimulated: boolean;
  tokenomicsChart: {
    team: number;
    investors: number;
    community: number;
    treasury: number;
    liquidity: number;
  } | null;
  unlockTimeline: Array<{
    date: string;
    event: string;
    percent: number;
  }>;
  socialHeatmap: {
    twitterVolume: number | null;
    sentiment: 'Bullish' | 'Bearish' | 'Neutral' | 'Unavailable';
    botActivity: 'High (Suspicious)' | 'Normal' | 'Unavailable';
  };
}

export interface ICOProject {
  id: string;
  name: string;
  symbol: string;
  category: string;
  blockchain: string;
  status: ICOStatus;
  description: string;
  links: ICOLinks;
  security: ICOSecurity;
  metrics: ICOMetrics;
  risks: string[]; // Red flags list
}

export interface ICOAnalysisResult extends ICOProject {
  score: number;
  qualityScore?: number;
  confidenceScore?: number;
  riskScore?: number;
  evidenceScore?: number;
  scores: {
    hype: number;
    security: number;
    tokenomics: number;
    fundamentals: number;
    linkQuality?: number;
  };
  verdict: ICOVerdict;
  missingLinks: string[];
  isScamSuspicion: boolean;
  isGem: boolean;
  institutionalData: ICOInstitutionalData;
  dueDiligence?: ICODueDiligence;
  evidence?: ICOEvidenceItem[];
  hardBlockers?: ICOHardBlocker[];
  _sourceCount?: number;
  _sources?: string[];
  _consensusLevel?: 'ALTA' | 'MÉDIA' | 'BAIXA';
}

import { getApiBaseUrl, authFetch } from "./exchange-hub-api";

export async function scanICOs(): Promise<ICOAnalysisResult[]> {
  try {
    const API_BASE = getApiBaseUrl();
    const res = await authFetch(`${API_BASE}/market/scan-icos`);

    let json;
    try {
      json = await res.json();
    } catch (e) {
      throw new Error(`Resposta inválida do servidor: ${res.status}`);
    }

    if (!res.ok || !json.success) {
      throw new Error(json.message || json.error || `Erro ${res.status} ao escanear ICOs.`);
    }
    
    // BACKEND É A ÚNICA FONTE DE VERDADE
    const realData: ICOAnalysisResult[] = json.data;
    return realData;
    
  } catch (error) {
    console.error("Radar ICO falhou com dados reais.", error);
    throw new Error(error?.message || "Falha ao executar varredura com dados reais.");
  }
}
