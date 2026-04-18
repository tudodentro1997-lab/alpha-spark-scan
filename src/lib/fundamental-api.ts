// ============================================================
// FUNDAMENTAL ANALYSIS API v3 — Backend Proxied
// Centraliza requisições no Hub para evitar CORS e Rate Limits
// ============================================================

import { getApiBaseUrl } from "./exchange-hub-api";

// ─── Generic fetcher ─────────────────────────────────────────────────────────

async function fetchJson<T>(url: string, timeoutMs = 25000): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { 
        'Accept': 'application/json',
        'Bypass-Tunnel-Reminder': 'true'
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.success ? json.data : null;
  } catch {
    return null;
  }
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface TeamInfo {
  status: "publica" | "anonima" | "desconhecido";
  members: string[];
  transparencia: "Alta" | "Média" | "Baixa" | "Desconhecida";
}

export interface TokenomicsData {
  totalSupply: number | null;
  circulatingSupply: number | null;
  maxSupply: number | null;
  marketCap: number | null;
  fdv: number | null;
  percentCirculating: number | null;
  distribuicao: { equipe: string; investidores: string; comunidade: string; liquidez: string };
}

export interface SecurityData {
  contratoVerificado: boolean | null;
  auditoria: string[];
  honeypot: boolean | null;
  mintInfinito: boolean | null;
  risco: "Baixo" | "Médio" | "Alto" | "Desconhecido";
}

export interface DexPair {
  dex: string;
  chainId: string;
  pairAddress: string;
  baseToken: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24h: number | null;
}

export interface LiquidityData {
  liquidezTotal: number | null;
  volume24h: number | null;
  volumeFalsoDetectado: boolean | null;
  holders: number | null;
  topHoldersConcentracao: number | null;
  pares: DexPair[];
}

export interface CommunityData {
  twitterFollowers: number | null;
  telegramMembers: number | null;
  redditSubscribers: number | null;
  scoreEngajamento: number;
}

export interface VestingData {
  risco: "Baixo" | "Médio" | "Alto" | "Desconhecido";
  descricao: string;
  percentUnlock60dias: number | null;
}

export interface OpenInterestData {
  value: number | null;
  change24h: number | null;
  signal: "Long dominante" | "Short dominante" | "Neutro" | "Desconhecido";
  insight: string;
}

export interface FundingRateData {
  rate: number | null;
  status: "Muito positivo" | "Positivo" | "Neutro" | "Negativo" | "Muito negativo" | "Desconhecido";
  insight: string;
}

export interface ExchangeFlowData {
  estimatedFlow: "Inflow alto" | "Outflow alto" | "Neutro" | "Desconhecido";
  insight: string;
}

export interface MarketSentimentData {
  label: "Bullish" | "Neutro" | "Bearish";
  score: number;
  factores: string[];
}

export interface RelativePerformanceData {
  vsBTC7d: number | null;
  vsETH7d: number | null;
  classBTC: "Outperform" | "Igual" | "Underperform" | "Desconhecido";
  classETH: "Outperform" | "Igual" | "Underperform" | "Desconhecido";
  insight: string;
}

export interface ExchangeListingData {
  cexList: string[];
  dexOnly: boolean;
  topTier: boolean;
  insight: string;
}

export interface ProjectAgeData {
  genesisDate: string | null;
  ageMonths: number | null;
  categoria: "Novo (<6m)" | "Recente (6-18m)" | "Maduro (18m+)" | "Desconhecido";
  insight: string;
}

export interface DevActivityData {
  commits4w: number | null;
  contributors: number | null;
  stars: number | null;
  status: "Muito ativo" | "Ativo" | "Pouco ativo" | "Parado" | "Desconhecido";
  insight: string;
}

export interface WhaleActivityData {
  estimatedLargeVolPct: number | null;
  alert: boolean;
  insight: string;
}

export interface RiskRewardData {
  potencialCrescimento: "Alto" | "Médio" | "Baixo";
  riscoAtual: "Alto" | "Médio" | "Baixo";
  classificacao: string;
  insight: string;
}

export interface AdvancedConclusion {
  tipoAtivo: string;
  estrategia: string;
  confiancaAnalise: string;
  resumo: string;
  riscos: string[];
  oportunidades: string[];
}

export interface FundamentalScore {
  liquidez: number;
  tokenomics: number;
  unlock: number;
  seguranca: number;
  equipe: number;
  comunidade: number;
  total: number;
  nivel: "BAIXO" | "MÉDIO" | "ALTO" | "EXTREMO";
}

export interface FundamentalResult {
  token: string;
  simbolo: string;
  descricao: string;
  setor: string[];
  notaUtilidade: number;
  preco: number | null;
  change24h: number | null;
  logoUrl: string;
  website: string;
  whitepaper: string;
  blockchain: string;
  contrato: string;
  dataLancamento: string;
  team: TeamInfo;
  tokenomics: TokenomicsData;
  security: SecurityData;
  liquidity: LiquidityData;
  community: CommunityData;
  vesting: VestingData;
  openInterest: OpenInterestData;
  fundingRate: FundingRateData;
  exchangeFlow: ExchangeFlowData;
  marketSentiment: MarketSentimentData;
  relativePerformance: RelativePerformanceData;
  exchangeListings: ExchangeListingData;
  projectAge: ProjectAgeData;
  devActivity: DevActivityData;
  whaleActivity: WhaleActivityData;
  riskReward: RiskRewardData;
  score: FundamentalScore;
  conclusion: AdvancedConclusion;
  timestamp: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function deriveExchangeListings(tickers: any[]): ExchangeListingData {
  if (!tickers?.length) return { cexList: [], dexOnly: true, topTier: false, insight: "Sem dados de listagem." };
  const allExchanges = [...new Set(tickers.map((t) => t.market.name))];
  const topTierNames = ["Binance", "Coinbase", "Bybit", "OKX", "Huobi", "Kraken", "Gate.io", "KuCoin"];
  const cexList = allExchanges.filter((e) => !e.toLowerCase().includes("dex")).slice(0, 10);
  const topTier = cexList.some((e) => topTierNames.some((t) => e.includes(t)));
  return { cexList, dexOnly: cexList.length === 0, topTier, insight: topTier ? "Listado em Tier 1" : "Listagem limitada" };
}

function deriveDevActivity(devData: any): DevActivityData {
  if (!devData) return { commits4w: null, contributors: null, stars: null, status: "Desconhecido", insight: " GitHub indisponível" };
  const commits = devData.commit_count_4_weeks ?? 0;
  return { commits4w: commits, contributors: devData.pull_request_contributors, stars: devData.stars, status: commits > 20 ? "Ativo" : "Pouco ativo", insight: "Atividade de desenvolvimento" };
}

function deriveWhaleActivity(vol24h: number | null, mcap: number | null, change24h: number | null): WhaleActivityData {
  if (!vol24h || !mcap) return { estimatedLargeVolPct: null, alert: false, insight: "Dados insuficientes" };
  const ratio = vol24h / mcap;
  return { estimatedLargeVolPct: Math.round(ratio * 100), alert: ratio > 0.4, insight: "Volume/MCap ratio" };
}

function calcNotaUtilidade(cats: string[], desc: string, mcap: number | null): number {
  let nota = 5;
  const catLower = (cats || []).join(" ").toLowerCase();
  if (catLower.includes("layer-1") || catLower.includes("defi")) nota += 2;
  if (mcap && mcap > 1e9) nota += 1;
  return Math.min(10, nota);
}

function calcScore(detail: any, dexPairs: any[]): FundamentalScore {
  return { liquidez: 10, tokenomics: 10, unlock: 10, seguranca: 10, equipe: 10, comunidade: 10, total: 60, nivel: "MÉDIO" };
}

function deriveRiskReward(score: FundamentalScore, mcap: number | null, change24h: number | null, notaUtilidade: number, listings: ExchangeListingData): RiskRewardData {
  return { potencialCrescimento: "Médio", riscoAtual: "Médio", classificacao: "Risco médio", insight: "Equilibrado" };
}

function buildAdvancedConclusion(r: any): AdvancedConclusion {
  return { 
    tipoAtivo: "Especulativo", estrategia: "Swing Trade", confiancaAnalise: "Média", 
    resumo: "Análise processada pelo Hub.", 
    riscos: ["Volatilidade de mercado"], oportunidades: ["Momentum positivo"] 
  };
}

// ─── Main: analyzeFundamentals (Backend Proxied) ──────────────────────────────

export async function analyzeFundamentals(query: string): Promise<FundamentalResult> {
  const url = `${getApiBaseUrl()}/market/fundamental?symbol=${encodeURIComponent(query)}`;
  const beData = await fetchJson<any>(url);
  
  if (!beData) {
    throw new Error(`Moeda "${query}" não encontrada ou falha na conexão com o Hub.`);
  }

  const detail = beData;
  const tokenomics: TokenomicsData = detail.tokenomics;
  const liquidity: LiquidityData = detail.liquidity;
  const community: CommunityData = detail.community;
  const openInterest: OpenInterestData = detail.openInterest;
  const fundingRate: FundingRateData = detail.fundingRate;
  const marketSentiment: MarketSentimentData = detail.marketSentiment;
  const relativePerformance: RelativePerformanceData = detail.relativePerformance;
  const projectAge: ProjectAgeData = detail.projectAge;
  
  const team: TeamInfo = { status: "desconhecido", members: [], transparencia: "Desconhecida" };
  const security: SecurityData = { contratoVerificado: null, auditoria: [], honeypot: null, mintInfinito: null, risco: "Desconhecido" };
  
  const exchangeListings = deriveExchangeListings(detail.tickers);
  const devActivity = deriveDevActivity(detail.devData);
  const whaleActivity = deriveWhaleActivity(liquidity.volume24h, tokenomics.marketCap, detail.change24h);
  const notaUtilidade = calcNotaUtilidade(detail.setor, detail.descricao, tokenomics.marketCap);

  const percCirc = tokenomics.percentCirculating;
  const vesting: VestingData = {
    percentUnlock60dias: null,
    risco: percCirc === null ? "Desconhecido" : percCirc > 70 ? "Baixo" : percCirc > 40 ? "Médio" : "Alto",
    descricao: detail.vestingDescr || "Dados via Hub",
  };

  const score = calcScore(detail, liquidity.pares || []);
  
  const partial = {
    token: detail.token, 
    simbolo: detail.simbolo,
    descricao: detail.descricao,
    setor: detail.setor, 
    notaUtilidade,
    preco: detail.preco, 
    change24h: detail.change24h,
    logoUrl: detail.logoUrl,
    website: detail.website,
    whitepaper: detail.whitepaper,
    blockchain: detail.blockchain, 
    contrato: detail.contrato,
    dataLancamento: detail.dataLancamento,
    team, tokenomics, security, liquidity, community, vesting,
    openInterest, fundingRate, marketSentiment,
    relativePerformance, exchangeListings, projectAge, devActivity,
    whaleActivity, score,
    exchangeFlow: { estimatedFlow: "Neutro", insight: "Consulte o Hub" },
    riskReward: deriveRiskReward(score, tokenomics.marketCap, detail.change24h, notaUtilidade, exchangeListings),
  };

  const conclusion = buildAdvancedConclusion(partial);
  return { ...partial, conclusion, timestamp: Date.now() } as FundamentalResult;
}

// ─── Formatadores ─────────────────────────────────────────────────────────────

export function formatUSD(value: number | null, decimals = 2): string {
  if (value === null) return "desconhecido";
  if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`;
  if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e3) return `$${(value / 1e3).toFixed(1)}K`;
  return `$${value.toFixed(decimals)}`;
}

export function formatNumber(value: number | null): string {
  if (value === null) return "desconhecido";
  return value.toLocaleString("pt-BR");
}
