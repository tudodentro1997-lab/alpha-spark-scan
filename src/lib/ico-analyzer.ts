// @ts-nocheck
import { LucideIcon } from "lucide-react";
import { getApiBaseUrl } from "./api-config"; // Assumindo que este helper existe no projeto, caso não ajustaremos na importação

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
  rugPullRisk: "ALTO" | "MÉDIO" | "BAIXO" | "DESCONHECIDO";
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

export type ICOStatus = "PRÉ-ICO" | "ICO ATIVO" | "FINALIZADO";
export type ICOVerdict = "GEMA DETECTADA" | "ENTRAR FORTE" | "OPORTUNIDADE" | "CAUTELA" | "EVITAR" | "DESCARTADO AUTOMATICAMENTE";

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
    id: "ico-1",
    name: "Nexus Protocol",
    symbol: "NXP",
    category: "DeFi / L2",
    blockchain: "Ethereum",
    status: "PRÉ-ICO",
    description: "Um protocolo inovador de liquidez cross-chain focada em escalabilidade L2 com foco institucional real.",
    links: {
      website: "https://nexusprotocol.io",
      twitter: "https://x.com/nexus_proto",
      telegram: "https://t.me/nexus_official",
      whitepaper: "https://docs.nexusprotocol.io",
      cryptototem: "https://cryptototem.com/nexus-protocol"
    },
    security: {
      audited: true,
      auditorList: ["Certik", "Hacken"],
      auditLinks: {
        "Certik": "https://www.certik.com/projects/nexus-protocol",
        "Hacken": "https://hacken.io/audits/nexus-protocol"
      },
      contractAvailable: true,
      rugPullRisk: "BAIXO",
      anomaliesFound: [],
      contractRisks: []
    },
    metrics: {
      fundamentals: 9,
      tokenomics: 8,
      team: 8.5,
      engagement: 7,
      securityAndAudit: 9.5
    },
    risks: ["Comunidade ainda inicial (boa tração, mas pequena)."],
    score: 8.5,
    scores: {
      hype: 7,
      security: 9,
      tokenomics: 8,
      fundamentals: 9
    },
    verdict: "ENTRAR FORTE",
    missingLinks: [],
    isScamSuspicion: false,
    isGem: false,
    institutionalData: {
      isSimulated: true,
      tokenomicsChart: { team: 15, investors: 20, community: 40, treasury: 15, liquidity: 10 },
      unlockTimeline: [
        { date: "TGE", event: "Initial Unlock", percent: 10 },
        { date: "TGE + 6M", event: "Linear Vesting", percent: 30 },
      ],
      socialHeatmap: { twitterVolume: 12500, sentiment: "Bullish", botActivity: "Normal" }
    },
    _sourceCount: 3,
    _consensusLevel: "ALTA"
  },
  {
    id: "ico-2",
    name: "MoonDoge Inu",
    symbol: "MDI",
    category: "Meme",
    blockchain: "BSC",
    status: "ICO ATIVO",
    description: "The next meme coin to the moon with hyper-deflationary tokenomics. 1000x confirmed.",
    links: {
      website: "http://moondogeinu.free-site.net",
      twitter: null, 
      telegram: "https://t.me/moondogeinu_moon",
      whitepaper: null,
      cryptototem: null
    },
    security: {
      audited: false,
      auditorList: [],
      contractAvailable: true,
      rugPullRisk: "MÉDIO", // Contrato existe, mas não auditado
      anomaliesFound: ["Função de mint bloqueada apenas parcialmente", "Ownership renunciation is fake"],
      contractRisks: ["Código não verificado", "Alto risco de honeypot"]
    },
    metrics: {
      fundamentals: 1,
      tokenomics: 2,
      team: 0,
      engagement: 9, // Fake engagement
      securityAndAudit: 0
    },
    risks: ["Equipe anônima", "Contrato com anomalias suspeitas"],
    score: 3.1,
    scores: {
      hype: 9,
      security: 0, // Penalizado por missing links
      tokenomics: 2,
      fundamentals: 1
    },
    verdict: "DESCARTADO AUTOMATICAMENTE",
    missingLinks: ["Twitter (X)", "Whitepaper", "Página Agregadora"],
    isScamSuspicion: true,
    isGem: false,
    institutionalData: {
      isSimulated: true,
      tokenomicsChart: { team: 50, investors: 0, community: 10, treasury: 30, liquidity: 10 },
      unlockTimeline: [
        { date: "TGE", event: "100% Unlock (Perigo)", percent: 100 }
      ],
      socialHeatmap: { twitterVolume: 85000, sentiment: "Bullish", botActivity: "High (Suspicious)" }
    },
    _sourceCount: 1,
    _consensusLevel: "BAIXA"
  }
];

export async function scanICOs(): Promise<ICOAnalysisResult[]> {
  try {
    // Usamos chamada real se o projeto possuir getApiBaseUrl.
    // Como getApiBaseUrl as vezes é importado dinamicamente, faremos um fallback simples.
    let API_BASE = "http://localhost:3000/api";
    try {
      const apiModule = await import("./api-config");
      API_BASE = apiModule.getApiBaseUrl();
    } catch(e) {}
    
    const res = await fetch(`${API_BASE}/market/scan-icos`);

    if (!res.ok) throw new Error("Falha ao comunicar com o servidor Scraper.");
    const json = await res.json();
    if (!json.success) throw new Error(json.message || "Erro no servidor");
    
    // BACKEND É A ÚNICA FONTE DE VERDADE
    const realData: ICOAnalysisResult[] = json.data;
    return realData;
    
  } catch (error) {
    console.error("⚠️ Fallback: Servidor Express não está rodando. Retornando dados simulados.", error);
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(mockICOs);
      }, 1500);
    });
  }
}