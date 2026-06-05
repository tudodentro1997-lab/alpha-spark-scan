// @ts-nocheck
import { LucideIcon } from "lucide-react";


export type ICOLinks = {
  website: string | null;
  twitter: string | null;
  telegram: string | null;
  whitepaper: string | null;
  cryptototem: string | null;
};

export type ICOSecurity = {
  audited: boolean;
  auditorList: string[]; // e.g. "Certik", "Hacken"
  auditLinks?: Record<string, string>; // e.g. { "Certik": "https://..." }
  contractAvailable: boolean;
  rugPullRisk: "CRÍTICO" | "ALTO" | "MÉDIO" | "BAIXO" | "DESCONHECIDO";
  anomaliesFound: string[];
  contractRisks?: string[];
};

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
  };
  unlockTimeline: Array<{
    date: string;
    event: string;
    percent: number;
  }>;
  socialHeatmap: {
    twitterVolume: number;
    sentiment: 'Bullish' | 'Bearish' | 'Neutral';
    botActivity: 'High (Suspicious)' | 'Normal';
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
  scores: {
    hype: number;
    security: number;
    tokenomics: number;
    fundamentals: number;
  };
  verdict: ICOVerdict;
  missingLinks: string[];
  isScamSuspicion: boolean;
  isGem: boolean;
  institutionalData: ICOInstitutionalData;
  _sourceCount?: number;
  _sources?: string[];
  _consensusLevel?: 'ALTA' | 'MÉDIA' | 'BAIXA';
}

// MOCK DATA PARA TESTE (Pré-formatado como se viesse do backend)
export const mockICOs: ICOAnalysisResult[] = [
  {
    id: "mock-1", name: "Nexus Protocol", symbol: "NXP", category: "DeFi / L2", blockchain: "Ethereum", status: "PRÉ-ICO",
    description: "Protocolo inovador de liquidez cross-chain focada em escalabilidade L2 com foco institucional real.",
    links: { website: "https://nexusprotocol.io", twitter: "https://x.com/nexus_proto", telegram: "https://t.me/nexus", whitepaper: "https://docs.nexusprotocol.io", cryptototem: "https://cryptototem.com" },
    security: { audited: true, auditorList: ["Certik", "Hacken"], contractAvailable: true, anomaliesFound: [], rugPullRisk: "BAIXO", contractRisks: [] },
    metrics: { fundamentals: 9, tokenomics: 8, team: 8, engagement: 7, securityAndAudit: 9 },
    risks: [], score: 8.5, scores: { hype: 7, security: 9, tokenomics: 8, fundamentals: 9 },
    verdict: "ENTRAR FORTE", missingLinks: [], isScamSuspicion: false, isGem: false,
    institutionalData: {
      isSimulated: true, tokenomicsChart: { team: 15, investors: 20, community: 40, treasury: 15, liquidity: 10 },
      unlockTimeline: [{ date: "TGE", event: "Initial Unlock", percent: 10 }, { date: "TGE + 6M", event: "Linear Vesting", percent: 30 }],
      socialHeatmap: { twitterVolume: 12500, sentiment: "Bullish", botActivity: "Normal" }
    }, _sourceCount: 3, _consensusLevel: "ALTA"
  },
  {
    id: "mock-2", name: "MoonDoge Inu", symbol: "MDI", category: "Meme", blockchain: "BSC", status: "ICO ATIVO",
    description: "Meme coin hiper-deflacionária. Promete 1000x.",
    links: { website: "http://moondoge.net", twitter: null, telegram: "https://t.me/moondoge", whitepaper: null, cryptototem: null },
    security: { audited: false, auditorList: [], contractAvailable: true, anomaliesFound: ["Mint partially blocked"], rugPullRisk: "MÉDIO", contractRisks: ["Código não verificado"] },
    metrics: { fundamentals: 1, tokenomics: 2, team: 1, engagement: 9, securityAndAudit: 1 },
    risks: [], score: 3.2, scores: { hype: 9, security: 0, tokenomics: 2, fundamentals: 1 },
    verdict: "DADOS INCOMPLETOS", missingLinks: ["Twitter (X)", "Whitepaper"], isScamSuspicion: true, isGem: false,
    institutionalData: {
      isSimulated: true, tokenomicsChart: { team: 50, investors: 0, community: 10, treasury: 30, liquidity: 10 },
      unlockTimeline: [{ date: "TGE", event: "100% Unlock (Perigo)", percent: 100 }],
      socialHeatmap: { twitterVolume: 85000, sentiment: "Bullish", botActivity: "High (Suspicious)" }
    }, _sourceCount: 1, _consensusLevel: "BAIXA"
  },
  {
    id: "mock-3", name: "Aegis AI", symbol: "AGI", category: "AI / Web3", blockchain: "Solana", status: "PRÉ-ICO",
    description: "Ferramentas de IA para automatizar auditoria de contratos inteligentes.",
    links: { website: "https://aegisai.network", twitter: "https://x.com/aegis", telegram: "https://t.me/aegis", whitepaper: "https://docs.aegisai.network", cryptototem: "https://cryptototem.com" },
    security: { audited: true, auditorList: ["SolidProof"], contractAvailable: true, anomaliesFound: [], rugPullRisk: "BAIXO", contractRisks: [] },
    metrics: { fundamentals: 7, tokenomics: 6, team: 5, engagement: 6, securityAndAudit: 7 },
    risks: [], score: 6.8, scores: { hype: 6, security: 9, tokenomics: 6, fundamentals: 7 },
    verdict: "OPORTUNIDADE", missingLinks: [], isScamSuspicion: false, isGem: false,
    institutionalData: {
      isSimulated: true, tokenomicsChart: { team: 20, investors: 20, community: 30, treasury: 20, liquidity: 10 },
      unlockTimeline: [{ date: "TGE", event: "Initial Unlock", percent: 15 }, { date: "TGE + 3M", event: "Team Cliff", percent: 0 }],
      socialHeatmap: { twitterVolume: 8500, sentiment: "Neutral", botActivity: "Normal" }
    }, _sourceCount: 2, _consensusLevel: "MÉDIA"
  },
  {
    id: "mock-4", name: "Synthetix Layer", symbol: "SYL", category: "Infra", blockchain: "Polkadot", status: "ICO ATIVO",
    description: "Infraestrutura de camada de interoperabilidade para sintéticos globais.",
    links: { website: "https://syl.network", twitter: "https://x.com/syl", telegram: "https://t.me/syl", whitepaper: "https://docs.syl.network", cryptototem: "https://cryptototem.com" },
    security: { audited: true, auditorList: ["Halborn"], contractAvailable: true, anomaliesFound: [], rugPullRisk: "BAIXO", contractRisks: [] },
    metrics: { fundamentals: 8, tokenomics: 7, team: 9, engagement: 5, securityAndAudit: 8 },
    risks: [], score: 7.6, scores: { hype: 5, security: 9, tokenomics: 7, fundamentals: 8 },
    verdict: "ENTRAR FORTE", missingLinks: [], isScamSuspicion: false, isGem: true,
    institutionalData: {
      isSimulated: true, tokenomicsChart: { team: 15, investors: 30, community: 20, treasury: 20, liquidity: 15 },
      unlockTimeline: [{ date: "TGE", event: "Initial", percent: 10 }, { date: "TGE + 12M", event: "Vesting", percent: 40 }],
      socialHeatmap: { twitterVolume: 3200, sentiment: "Bullish", botActivity: "Normal" }
    }, _sourceCount: 2, _consensusLevel: "MÉDIA"
  },
  {
    id: "mock-5", name: "GameFi Forge", symbol: "GFF", category: "Gaming", blockchain: "Polygon", status: "FINALIZADO",
    description: "SDK para integração facilitada de games tradicionais na Web3.",
    links: { website: "https://gff.gg", twitter: "https://x.com/gff", telegram: "https://t.me/gff", whitepaper: "https://docs.gff.gg", cryptototem: "https://cryptototem.com" },
    security: { audited: false, auditorList: [], contractAvailable: true, anomaliesFound: ["Taxa de fee variável"], rugPullRisk: "MÉDIO", contractRisks: ["Código não verificado", "Fee variável"] },
    metrics: { fundamentals: 6, tokenomics: 5, team: 6, engagement: 8, securityAndAudit: 4 },
    risks: [], score: 5.2, scores: { hype: 8, security: 4, tokenomics: 5, fundamentals: 6 },
    verdict: "CAUTELA", missingLinks: [], isScamSuspicion: false, isGem: false,
    institutionalData: {
      isSimulated: true, tokenomicsChart: { team: 25, investors: 25, community: 30, treasury: 10, liquidity: 10 },
      unlockTimeline: [{ date: "TGE", event: "Initial", percent: 20 }, { date: "TGE + 3M", event: "Vesting", percent: 80 }],
      socialHeatmap: { twitterVolume: 15000, sentiment: "Bullish", botActivity: "Normal" }
    }, _sourceCount: 1, _consensusLevel: "BAIXA"
  },
  {
    id: "mock-6", name: "Zenith Storage", symbol: "ZST", category: "DePIN", blockchain: "Filecoin", status: "PRÉ-ICO",
    description: "Rede descentralizada de armazenamento escalável de ultra-alta velocidade.",
    links: { website: "https://zenith.storage", twitter: "https://x.com/zenith", telegram: "https://t.me/zenith", whitepaper: "https://docs.zenith.storage", cryptototem: "https://cryptototem.com" },
    security: { audited: true, auditorList: ["Trail of Bits"], contractAvailable: true, anomaliesFound: [], rugPullRisk: "BAIXO", contractRisks: [] },
    metrics: { fundamentals: 9, tokenomics: 9, team: 8, engagement: 4, securityAndAudit: 9 },
    risks: [], score: 8.2, scores: { hype: 4, security: 9, tokenomics: 9, fundamentals: 9 },
    verdict: "GEMA DETECTADA", missingLinks: [], isScamSuspicion: false, isGem: true,
    institutionalData: {
      isSimulated: true, tokenomicsChart: { team: 10, investors: 20, community: 50, treasury: 10, liquidity: 10 },
      unlockTimeline: [{ date: "TGE", event: "Initial Unlock", percent: 5 }, { date: "TGE + 6M", event: "Node Rewards", percent: 15 }],
      socialHeatmap: { twitterVolume: 1200, sentiment: "Neutral", botActivity: "Normal" }
    }, _sourceCount: 3, _consensusLevel: "ALTA"
  },
  {
    id: "mock-7", name: "Pepe Inu AI", symbol: "PEPEAI", category: "Meme", blockchain: "Ethereum", status: "ICO ATIVO",
    description: "Pepe finds artificial intelligence.",
    links: { website: "https://pepeai.xyz", twitter: "https://x.com/pepeai", telegram: "https://t.me/pepeai", whitepaper: null, cryptototem: null },
    security: { audited: false, auditorList: [], contractAvailable: false, anomaliesFound: [], rugPullRisk: "ALTO", contractRisks: ["Contrato indisponível"] },
    metrics: { fundamentals: 2, tokenomics: 2, team: 1, engagement: 10, securityAndAudit: 1 },
    risks: [], score: 2.1, scores: { hype: 10, security: 0, tokenomics: 2, fundamentals: 2 },
    verdict: "ALTO RISCO", missingLinks: ["Whitepaper", "Página Agregadora"], isScamSuspicion: true, isGem: false,
    institutionalData: {
      isSimulated: true, tokenomicsChart: { team: 40, investors: 0, community: 20, treasury: 30, liquidity: 10 },
      unlockTimeline: [{ date: "TGE", event: "Dump Imminente", percent: 100 }],
      socialHeatmap: { twitterVolume: 120000, sentiment: "Bullish", botActivity: "High (Suspicious)" }
    }, _sourceCount: 1, _consensusLevel: "BAIXA"
  },
  {
    id: "mock-8", name: "RWA Finance", symbol: "RWAF", category: "RWA", blockchain: "Avalanche", status: "PRÉ-ICO",
    description: "Tokenização de ativos do mundo real, focada em mercado imobiliário europeu.",
    links: { website: "https://rwaf.finance", twitter: "https://x.com/rwaf", telegram: "https://t.me/rwaf", whitepaper: "https://docs.rwaf.finance", cryptototem: "https://cryptototem.com" },
    security: { audited: true, auditorList: ["Hacken"], contractAvailable: true, anomaliesFound: [], rugPullRisk: "BAIXO", contractRisks: [] },
    metrics: { fundamentals: 8, tokenomics: 7, team: 7, engagement: 6, securityAndAudit: 8 },
    risks: [], score: 7.3, scores: { hype: 6, security: 9, tokenomics: 7, fundamentals: 8 },
    verdict: "OPORTUNIDADE", missingLinks: [], isScamSuspicion: false, isGem: false,
    institutionalData: {
      isSimulated: true, tokenomicsChart: { team: 15, investors: 25, community: 30, treasury: 20, liquidity: 10 },
      unlockTimeline: [{ date: "TGE", event: "Initial Unlock", percent: 15 }, { date: "TGE + 12M", event: "Cliff Ends", percent: 0 }],
      socialHeatmap: { twitterVolume: 5600, sentiment: "Bullish", botActivity: "Normal" }
    }, _sourceCount: 2, _consensusLevel: "MÉDIA"
  }
];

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
    console.error("Radar ICO falhou com dados reais. Mock bloqueado por seguranca.", error);
    if (import.meta.env.DEV && import.meta.env.VITE_ENABLE_ICO_MOCKS === "true") {
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve(mockICOs);
        }, 1500);
      });
    }
    throw new Error(error?.message || "Falha ao executar varredura com dados reais.");
  }
}
