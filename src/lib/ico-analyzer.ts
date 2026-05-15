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
  rugPullRisk: "ALTO" | "MÉDIO" | "BAIXO";
  anomaliesFound: string[];
};

export type ICOMetrics = {
  fundamentals: number; // 0-10
  tokenomics: number; // 0-10
  team: number; // 0-10
  engagement: number; // 0-10
  securityAndAudit: number; // 0-10
};

export type ICOStatus = "PRÉ-ICO" | "ICO ATIVO" | "FINALIZADO";
export type ICOVerdict = "ENTRAR FORTE" | "CAUTELA" | "EVITAR" | "DESCARTADO AUTOMATICAMENTE";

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
  verdict: ICOVerdict;
  missingLinks: string[];
  isScamSuspicion: boolean;
  // Multi-source consensus fields (added by aggregator)
  _sourceCount?: number;
  _sources?: string[];
  _consensusLevel?: 'ALTA' | 'MÉDIA' | 'BAIXA';
}

export function analyzeICO(project: ICOProject): ICOAnalysisResult {
  const missingLinks: string[] = [];

  if (!project.links.website) missingLinks.push("Site Oficial");
  if (!project.links.twitter) missingLinks.push("Twitter (X)");
  if (!project.links.telegram) missingLinks.push("Telegram");
  if (!project.links.whitepaper) missingLinks.push("Whitepaper");
  if (!project.links.cryptototem) missingLinks.push("Página Agregadora (CryptoTotem/etc)");

  // 1. AVALIAÇÃO DE LINKS
  let isMissingVitalLinks = false;
  if (missingLinks.length > 0) {
    // Se a fonte for o CoinGecko Trending, perdoamos a ausência de alguns links
    if (project.source && project.source.includes('CoinGecko')) {
      project.risks.push(`Aviso: Fonte agregadora (${project.source}) não fornece links diretos de redes sociais.`);
    } else {
      isMissingVitalLinks = true;
      project.risks.push(`LINKS OBRIGATÓRIOS AUSENTES: ${missingLinks.join(", ")}. Indício de projeto de baixo esforço ou golpe.`);
    }
  }

  // 2. AVALIAÇÃO DE AUDITORIA E SEGURANÇA
  if (!project.security.audited) {
    project.risks.push("PROJETO NÃO AUDITADO. Risco crítico de segurança no contrato inteligente.");
  }
  
  if (project.security.rugPullRisk === "ALTO") {
    project.risks.push("ALTO RISCO DE RUG PULL: O contrato detectou anomalias graves (ex: mint ilimitado, ownership centralizado).");
  }

  let isScamSuspicion = isMissingVitalLinks || project.security.rugPullRisk === "ALTO" || project.risks.some(r => r.toLowerCase().includes("bot") || r.toLowerCase().includes("fake"));

  // 3. CÁLCULO DE SCORE PONDERADO
  const score = (
    (project.metrics.fundamentals * 2) +
    (project.metrics.tokenomics * 2) +
    (project.metrics.team * 2) +
    (project.metrics.engagement * 1) +
    (project.metrics.securityAndAudit * 3)
  ) / 10;

  let verdict: ICOVerdict = "EVITAR";

  if (isMissingVitalLinks) {
    verdict = "DESCARTADO AUTOMATICAMENTE";
  } else if (isScamSuspicion || score < 4.5) {
    verdict = "EVITAR";
  } else if (score >= 4.5 && score < 7.5) {
    verdict = "CAUTELA";
  } else if (score >= 7.5 && project.security.audited) {
    verdict = "ENTRAR FORTE";
  } else {
    verdict = "CAUTELA"; 
  }

  return {
    ...project,
    score: parseFloat(score.toFixed(1)),
    verdict,
    missingLinks,
    isScamSuspicion
  };
}

// MOCK DATA PARA TESTE
export const mockICOs: ICOProject[] = [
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
      anomaliesFound: []
    },
    metrics: {
      fundamentals: 9,
      tokenomics: 8,
      team: 8.5,
      engagement: 7,
      securityAndAudit: 9.5
    },
    risks: ["Comunidade ainda inicial (boa tração, mas pequena)."]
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
      twitter: null, // Fake/Ausente
      telegram: "https://t.me/moondogeinu_moon",
      whitepaper: null,
      cryptototem: null
    },
    security: {
      audited: false,
      auditorList: [],
      contractAvailable: true,
      rugPullRisk: "ALTO",
      anomaliesFound: ["Função de mint bloqueada apenas parcialmente", "Ownership renunciation is fake"]
    },
    metrics: {
      fundamentals: 1,
      tokenomics: 2,
      team: 0,
      engagement: 8, // Fake engagement
      securityAndAudit: 0
    },
    risks: ["Equipe anônima", "Contrato com anomalias suspeitas", "Site não possui certificado SSL / Domínio Gratuito", "Engajamento majoritariamente oriundo de BOTs."]
  },
  {
    id: "ico-3",
    name: "Aegis AI",
    symbol: "AGI",
    category: "AI / Web3",
    blockchain: "Solana",
    status: "PRÉ-ICO",
    description: "Ferramentas de IA para automatizar auditoria e compliance de empresas Web3.",
    links: {
      website: "https://aegisai.network",
      twitter: "https://x.com/aegis_ai",
      telegram: "https://t.me/aegisai",
      whitepaper: "https://aegisai.network/wp",
      cryptototem: "https://cryptototem.com/aegis-ai"
    },
    security: {
      audited: true,
      auditorList: ["SolidProof"],
      auditLinks: {
        "SolidProof": "https://solidproof.io/audits/aegis-ai"
      },
      contractAvailable: true,
      rugPullRisk: "MÉDIO",
      anomaliesFound: ["Contrato permite fee switch mutável"]
    },
    metrics: {
      fundamentals: 7,
      tokenomics: 6,
      team: 5,
      engagement: 7,
      securityAndAudit: 6.5
    },
    risks: ["Equipe principal revelada recentemente, pouca experiência web3 nativa.", "Auditoria considerou fee switch como risco médio se mal utilizado."]
  }
];

export async function scanICOs(): Promise<ICOAnalysisResult[]> {
  try {
    const API_BASE = getApiBaseUrl();
    const res = await fetch(`${API_BASE}/market/scan-icos`);

    if (!res.ok) throw new Error("Falha ao comunicar com o servidor Scraper.");
    const json = await res.json();
    if (!json.success) throw new Error(json.message || "Erro no servidor");
    const realData: ICOProject[] = json.data;
    
    // Passa os dados recebidos pelo nosso motor rigoroso de análise no frontend
    return realData.map(analyzeICO);
    
  } catch (error) {
    console.error("⚠️ Fallback: Servidor Express não está rodando. Retornando dados simulados.", error);
    // Simula um delay de requisição/avaliação e volta ao mock se o Node estiver offline
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve(mockICOs.map(analyzeICO));
      }, 2500);
    });
  }
}