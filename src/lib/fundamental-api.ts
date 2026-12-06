// ============================================================
// FUNDAMENTAL ANALYSIS API v3 - Backend Proxied
// Centraliza requisições no Hub para evitar CORS e Rate Limits
// ============================================================

import { authFetch, getApiBaseUrl } from "./exchange-hub-api";

// Generic fetcher

async function fetchJson<T>(url: string, timeoutMs = 25000): Promise<T | null> {
  try {
    const res = await authFetch(url, {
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

// Types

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
  volumeMcapRatio?: number | null;
  holders: number | null;
  topHoldersConcentracao: number | null;
  pares: DexPair[];
  nativeDexPairs?: DexPair[];
  wrappedDexPairs?: Array<DexPair & { label: string }>;
}

export interface SocialLinks {
  website: string | null;
  twitter: string | null;
  telegram: string | null;
  reddit: string | null;
  github: string | null;
  discord: string | null;
}

export interface SecurityAuditRaw {
  isHoneypot?: boolean | null;
  buyTax?: number | null;
  sellTax?: number | null;
  hasMint?: boolean | null;
  ownershipRenounced?: boolean | null;
  cannotSellAll?: boolean | null;
  isScam?: boolean | null;
  isOpenSource?: boolean | null;
  isProxy?: boolean | null;
  isBlacklisted?: boolean | null;
  hiddenOwner?: boolean | null;
  externalCall?: boolean | null;
  riskState?: 'KNOWN_SAFE' | 'KNOWN_RISK' | 'UNKNOWN';
  selfdestruct?: boolean;
  holderCount?: number | null;
  top10HolderPercent?: number | null;
  warningFlags?: string[];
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
  utilidadeAtivo?: string;
  porQueComprarAgora?: string | null;
  potencialUpside?: string | null;
  projecaoCenario?: string | null;
}

export interface FundamentalScore {
  liquidez: number;
  tokenomics: number;
  unlock: number;
  seguranca: number;
  equipe: number;
  comunidade: number;
  desenvolvimento?: number;
  onchain?: number;
  utilidade?: number;
  total: number;
  fundamentalScore: number;
  riskScore: number;
  dataConfidenceScore: number;
  calibrationStatus?: "heuristic_unvalidated" | "validated";
  nivel: "BAIXO" | "MEDIO" | "ALTO" | "EXTREMO";
  blockers?: string[];
  explanations?: {
    fundamental: { text: string; pros: string[]; cons: string[] };
    risk: { text: string; pros: string[]; cons: string[] };
    confidence: { text: string; missing: string[] };
  };
}

export interface FundamentalDataQuality {
  level: "high" | "medium" | "low" | "insufficient";
  label: string;
  confidence: string;
  dataConfidenceScore?: number;
  mode: string;
  criticalMissing: string[];
  summary: string;
}

export interface HoldAssessment {
  recommendation: string;
  eligibility?: "AVOID" | "INSUFFICIENT_DATA" | "HIGH_RISK_OBSERVE" | "RESEARCH_CANDIDATE" | "OBSERVE" | "NOT_ELIGIBLE";
  maxPortfolioPct: number | null;
  horizon: string;
  confidence: string;
  reasons: string[];
  risks: string[];
  conditionsToImprove: string[];
}

export interface HoldTiming {
  status: "NOT_APPLICABLE" | "INSUFFICIENT_CONTEXT" | "WAIT_STABILIZATION" | "WAIT_PULLBACK" | "ACCUMULATION_WATCH" | "NEUTRAL_ENTRY";
  label: string;
  message: string;
  action: string;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
  athChangePct: number | null;
  confidence: string;
  disclaimer: string;
}

export interface CanonicalAssetIdentity {
  coinGeckoId: string | null;
  symbol: string;
  name: string | null;
  resolution: string;
  assetPlatformId: string | null;
  primaryPlatform: string | null;
  primaryContract: { platform: string; address: string; normalizedAddress: string } | null;
  contracts: Array<{ platform: string; address: string; normalizedAddress: string }>;
  nativeChain: string | null;
  status: "confirmed" | "limited";
}

export interface ProtocolMetrics {
  matched: boolean;
  source: string;
  confidence: string;
  name?: string;
  slug?: string;
  category?: string;
  chains?: string[];
  tvl?: number | null;
  tvlChange1d?: number | null;
  tvlChange7d?: number | null;
  fees24h?: number | null;
  fees30d?: number | null;
  revenue24h?: number | null;
  revenue30d?: number | null;
  sectorBenchmark?: {
    category: string | null;
    sampleSize: number;
    medianMcapToTvl: number | null;
  };
  note?: string;
}

export interface UnlockData {
  source: string;
  found: boolean;
  confidence: string;
  risk: string;
  nextUnlockDate?: string | null;
  nextUnlockUsd?: number | null;
  nextUnlockSupplyPercent?: number | null;
  nextUnlockMarketCapPercent?: number | null;
  unlockedPercent?: number | null;
  lockedPercent?: number | null;
  note?: string;
}

export interface FundamentalV2Block {
  score: number;
  label: string;
  evidence: Record<string, number | null>;
}

export interface FundamentalV2 {
  version: string;
  calibrationStatus: "shadow_unvalidated" | "validated";
  overallScore: number;
  blocks: {
    quality: FundamentalV2Block;
    growth: FundamentalV2Block;
    valuation: FundamentalV2Block;
    tokenomics: FundamentalV2Block;
    liquidity: FundamentalV2Block;
    security: FundamentalV2Block;
  };
  metrics: Record<string, number | null>;
  blockers: string[];
  historicalSnapshots: number;
  verdict: {
    status: "BLOCKED" | "INSUFFICIENT_DATA" | "STRONG_ATTRACTIVE" | "STRONG_EXPENSIVE" | "GROWING_SPECULATIVE" | "WATCH" | "WEAK";
    label: string;
    summary: string;
  };
  disclaimer: string;
}

export interface OfficialResources {
  website: string | null;
  whitepaper: string | null;
  github: string | null;
  explorer: string | null;
  announcement: string | null;
  source: string;
}

export interface AuditEvidence {
  automated: { provider: string; status: string; reportUrl: string | null; note: string } | null;
  thirdParty: { declaredCount: number; links: string[]; note: string | null; source: string };
}

export interface ListingVenue {
  name: string;
  identifier: string | null;
  tradeUrl: string | null;
  trustScore: string | null;
  quote: string | null;
}

export interface FundamentalEntryAnalysis {
  version: string;
  symbol: string;
  exchange: string;
  market: "spot";
  direction: "LONG" | "SHORT" | "NO_TRADE";
  status: "IN_ENTRY_ZONE" | "WAIT_PULLBACK" | "APPROACHING_ZONE" | "WAIT_ALIGNMENT" | "RISK_TOO_WIDE" | "INSUFFICIENT_DATA";
  confidence: number;
  currentPrice?: number | null;
  timeframes: Record<"daily" | "weekly" | "monthly", {
    timeframe: string;
    direction: "LONG" | "SHORT" | "NEUTRAL" | "INSUFFICIENT_DATA";
    score: number;
    current: number | null;
    ema20: number | null;
    ema50: number | null;
    candles: number;
  }>;
  plan: {
    status: string;
    entryZone: { low: number; high: number; ideal: number };
    stopLoss: number;
    takeProfits: number[];
    invalidation: string;
    confirmation: string;
    riskReward: number;
    distanceToZoneAtr: number;
  } | null;
  reasons: string[];
  warning: string | null;
  disclaimer: string;
}

export interface FundamentalResult {
  token: string;
  simbolo: string;
  descricao: string;
  setor: string[];
  notaUtilidade: number;
  preco: number | null;
  change24h: number | null;
  change7d?: number | null;
  change30d?: number | null;
  athChangePct?: number | null;
  ath?: number | null;
  athDate?: string | null;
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
  sourceLedger?: Record<string, { source: string; confidence: string }>;
  missingData?: string[];
  dataQuality?: FundamentalDataQuality;
  holdAssessment?: HoldAssessment;
  holdTiming?: HoldTiming;
  protocolMetrics?: ProtocolMetrics;
  unlockData?: UnlockData;
  fundamentalV2?: FundamentalV2;
  officialResources?: OfficialResources;
  auditEvidence?: AuditEvidence;
  listingVenues?: ListingVenue[];
  socialLinks?: SocialLinks;
  explorerUrl?: string | null;
  securityAudit?: SecurityAuditRaw;
  analysisMode?: string;
  sourceConfidence?: string;
  aiUsed?: boolean;
  canonicalIdentity?: CanonicalAssetIdentity;
  timestamp: number;
}

export interface FundamentalScanItem {
  coinGeckoId?: string;
  symbol: string;
  token: string;
  price: number | null;
  marketCap: number | null;
  categories: string[];
  score: number;
  riskScore: number;
  dataConfidenceScore: number;
  riskLevel: string;
  recommendation: string;
  holdTiming?: HoldTiming;
  eligibility?: HoldAssessment["eligibility"];
  maxPortfolioPct: number | null;
  confidence: string;
  discoveryTier?: "core" | "established" | "discovery";
  identityStatus?: "confirmed" | "limited";
  discoveryPrefilter?: {
    marketCapRank?: number;
    turnover?: number;
    circulatingRatio?: number | null;
    change7d?: number;
    change30d?: number;
    prefilterScore?: number;
    discoveryTvl?: number;
    tvlToMarketCap?: number;
    discoveryLane?: "PROTOCOL_TRACTION" | "MICRO_CAP" | "EMERGING" | "GROWTH";
    selectionReasons?: string[];
  } | null;
  discovery?: {
    eligible: boolean;
    discoveryScore: number;
    expansionStage: "MICRO_CAP" | "EMERGING" | "GROWTH";
    discoveryStatus: "PROMISING_RESEARCH" | "EARLY_RESEARCH";
    thesis: string[];
    risks: string[];
  };
  researchStatus?: "HIGH_RISK" | "NEEDS_DATA" | "NEEDS_REVIEW";
  researchNote?: string;
  dataQuality?: FundamentalDataQuality;
  protocolMetrics?: ProtocolMetrics;
  fundamentalV2?: FundamentalV2 | null;
  unlockData?: UnlockData;
  holders?: number | null;
  topHoldersConcentration?: number | null;
  blockers: string[];
  reasons: string[];
  risks: string[];
  missingData: string[];
  website: string;
  logoUrl: string;
}

export interface FundamentalScanResult {
  version: string;
  scanMode?: "dynamic_discovery" | "custom" | "curated_discovery_fallback";
  status?: "complete" | "partial";
  scanned: number;
  successful?: number;
  preScreenedReturned?: number;
  returned: number;
  researchReturned?: number;
  discoveryReturned?: number;
  generatedAt: string;
  universe: string[];
  preScreened?: Array<{
    coinGeckoId: string;
    symbol: string;
    token: string;
    marketCap: number;
    volume24h: number;
    marketCapRank: number;
    turnover: number;
    circulatingRatio: number | null;
    change7d: number;
    change30d: number;
    protocolTvl: number;
    tvlToMarketCap?: number;
    prefilterScore: number;
    discoveryLane: "PROTOCOL_TRACTION" | "MICRO_CAP" | "EMERGING" | "GROWTH";
    selectionReasons: string[];
    expansionStage: "MICRO_CAP" | "EMERGING" | "GROWTH";
    status: "PRE_SCREENED";
    note: string;
  }>;
  results: FundamentalScanItem[];
  discoveries?: FundamentalScanItem[];
  researchWatchlist?: FundamentalScanItem[];
  excluded?: Array<{
    symbol: string;
    eligibility?: HoldAssessment["eligibility"];
    recommendation: string;
    riskScore: number;
    dataConfidenceScore: number;
  }>;
  errors: Array<{ symbol: string; error: string }>;
  warnings: string[];
}

export interface PersonalHoldAsset {
  _id: string;
  coinGeckoId: string;
  symbol: string;
  token: string;
  logoUrl: string;
  website: string;
  priceWhenAdded: number | null;
  quantity?: number | null;
  lastObservedPrice?: number | null;
  lastObservedAt?: string | null;
  lastObservedChangePct?: number | null;
  lastObservedChangeUsd?: number | null;
  lastObservedStatus?: "PROFIT" | "LOSS" | "FLAT" | "UNKNOWN";
  lastObserved24hChangePct?: number | null;
  scoreWhenAdded: number | null;
  riskScoreWhenAdded: number | null;
  recommendationWhenAdded: string;
  timingWhenAdded?: { status?: string; label?: string };
  source: "fundamental_scan" | "fundamental_analysis" | "manual";
  note: string;
  createdAt: string;
  updatedAt: string;
}

// Helpers

type ListingTicker = { market: { name: string } };
type DeveloperActivityPayload = { commit_count_4_weeks?: number; pull_request_contributors?: number; stars?: number };
type FundamentalHubPayload = FundamentalResult & {
  tickers: ListingTicker[];
  devData?: DeveloperActivityPayload;
  vestingDescr?: string;
};

function deriveExchangeListings(tickers: ListingTicker[]): ExchangeListingData {
  if (!tickers?.length) return { cexList: [], dexOnly: true, topTier: false, insight: "Sem dados de listagem." };
  const allExchanges = [...new Set(tickers.map((t) => t.market.name))];
  const topTierNames = ["Binance", "Coinbase", "Bybit", "OKX", "Huobi", "Kraken", "Gate.io", "KuCoin"];
  const cexList = allExchanges.filter((e) => !e.toLowerCase().includes("dex")).slice(0, 10);
  const topTier = cexList.some((e) => topTierNames.some((t) => e.includes(t)));
  return { cexList, dexOnly: cexList.length === 0, topTier, insight: topTier ? "Listado em Tier 1" : "Listagem limitada" };
}

function deriveDevActivity(devData: DeveloperActivityPayload | null | undefined): DevActivityData {
  if (!devData) return { commits4w: null, contributors: null, stars: null, status: "Desconhecido", insight: " GitHub indisponível" };
  const commits = devData.commit_count_4_weeks ?? 0;
  return { commits4w: commits, contributors: devData.pull_request_contributors, stars: devData.stars, status: commits > 20 ? "Ativo" : "Pouco ativo", insight: "Atividade de desenvolvimento" };
}

function deriveWhaleActivity(volume24h: number | null, marketCap: number | null, change24h: number | null): WhaleActivityData {
  if (volume24h === null || marketCap === null) {
    return { estimatedLargeVolPct: null, alert: false, insight: "Sem dados suficientes." };
  }
  const ratio = (volume24h / marketCap) * 100;
  const alert = ratio > 15 && Math.abs(change24h || 0) > 10;
  return {
    estimatedLargeVolPct: parseFloat(ratio.toFixed(2)),
    alert,
    insight: alert ? "Volume anormal detectado em relação ao market cap! Baleias ativas." : "Movimentação de baleias sob controle."
  };
}

function calcNotaUtilidade(setores: string[], description: string, marketCap: number | null): number {
  let score = 5;
  const sectorsLower = (setores || []).map(s => s.toLowerCase());
  if (sectorsLower.some(s => s.includes("layer 1") || s.includes("smart contract") || s.includes("infrastructure"))) score += 3;
  if (sectorsLower.some(s => s.includes("defi") || s.includes("oracle") || s.includes("governance"))) score += 1.5;
  if (sectorsLower.some(s => s.includes("meme") || s.includes("dog"))) score -= 3;
  
  const descLower = (description || "").toLowerCase();
  if (descLower.includes("utility") || descLower.includes("governance token")) score += 1;
  if (descLower.includes("meme token") || descLower.includes("joke")) score -= 1.5;
  
  return Math.max(1, Math.min(10, score));
}

function calcScore(detail: Partial<FundamentalResult>, pairs: DexPair[]): FundamentalScore {
  const tokenomics: Partial<TokenomicsData> = detail.tokenomics || {};
  const community: Partial<CommunityData> = detail.community || {};
  const secAudit = detail.securityAudit;
  
  const circPct = tokenomics.percentCirculating ?? 50;
  const followers = community.twitterFollowers ?? 0;
  
  const totalDexLiq = pairs.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
  const liqScore = totalDexLiq > 1_000_000 ? 15 : totalDexLiq > 100_000 ? 10 : 5;
  
  const tokScore = circPct > 80 ? 15 : circPct > 50 ? 12 : circPct > 30 ? 8 : 4;
  
  const unlockScore = circPct > 85 ? 15 : circPct > 60 ? 12 : circPct > 40 ? 8 : 4;
  
  let segScore = 15;
  if (secAudit) {
    if (secAudit.isScam || secAudit.isHoneypot) segScore = 2;
    else if (secAudit.buyTax > 0.05 || secAudit.sellTax > 0.05) segScore = 8;
    else if (!secAudit.isOpenSource) segScore = 10;
  } else {
    segScore = 10;
  }
  
  let eqScore = 10;
  const team = detail.team;
  if (team) {
    if (team.status === "publica") eqScore = 15;
    else if (team.status === "anonima") eqScore = 8;
  }
  
  const comScore = followers > 200_000 ? 25 : followers > 50_000 ? 20 : followers > 10_000 ? 15 : 8;
  
  const total = liqScore + tokScore + unlockScore + segScore + eqScore + comScore;
  
  let nivel: "BAIXO" | "MEDIO" | "ALTO" | "EXTREMO" = "MEDIO";
  if (total >= 85) nivel = "BAIXO";
  else if (total >= 70) nivel = "MEDIO";
  else if (total >= 45) nivel = "ALTO";
  else nivel = "EXTREMO";
  
  return {
    liquidez: liqScore,
    tokenomics: tokScore,
    unlock: unlockScore,
    seguranca: segScore,
    equipe: eqScore,
    comunidade: comScore,
    total,
    fundamentalScore: total,
    riskScore: total > 70 ? 20 : total > 45 ? 50 : 80,
    dataConfidenceScore: 70,
    nivel,
    explanations: {
      fundamental: { text: "Cálculo local simplificado.", pros: [], cons: [] },
      risk: { text: "Cálculo local simplificado.", pros: [], cons: [] },
      confidence: { text: "Cálculo local simplificado.", missing: [] }
    }
  };
}

function deriveRiskReward(score: FundamentalScore, marketCap: number | null, change24h: number | null, notaUtilidade: number, listings: ExchangeListingData): RiskRewardData {
  let potencialCrescimento: "Alto" | "Médio" | "Baixo" = "Médio";
  let riscoAtual: "Alto" | "Médio" | "Baixo" = "Médio";
  
  if (marketCap && marketCap < 50_000_000) {
    potencialCrescimento = "Alto";
  } else if (marketCap && marketCap > 1_000_000_000) {
    potencialCrescimento = "Baixo";
  }
  
  if (score.total < 45) {
    riscoAtual = "Alto";
  } else if (score.total > 75) {
    riscoAtual = "Baixo";
  }
  
  let classificacao = "Neutro";
  if (riscoAtual === "Baixo" && potencialCrescimento !== "Baixo") {
    classificacao = "Assimetria Positiva";
  } else if (riscoAtual === "Alto") {
    classificacao = "Especulação de Alto Risco";
  } else if (riscoAtual === "Baixo" && potencialCrescimento === "Baixo") {
    classificacao = "Consolidado Conservador";
  }
  
  return {
    potencialCrescimento,
    riscoAtual,
    classificacao,
    insight: `Potencial: ${potencialCrescimento} | Risco: ${riscoAtual}`
  };
}

function buildAdvancedConclusion(partial: Partial<FundamentalResult>): AdvancedConclusion {
  const isMeme = partial.setor?.some((s: string) => s.toLowerCase().includes("meme"));
  const mcap = partial.tokenomics?.marketCap ?? 0;
  
  return {
    tipoAtivo: isMeme ? "Especulativo" : mcap > 1_000_000_000 ? "Projeto sólido" : "Utilitário DeFi",
    estrategia: isMeme ? "Especulação rápida" : mcap > 1_000_000_000 ? "Hold longo prazo" : "Swing Trade",
    confiancaAnalise: "Média",
    resumo: `Projeto no setor de ${partial.setor?.join(", ") || "Criptoativos"}. Fundamentos ativos sob análise técnica e on-chain.`,
    riscos: ["Correlação de mercado com BTC/ETH", "Diluição ou desbloqueio de tokens futuros"],
    oportunidades: ["Expansão do ecossistema e parcerias", "Adoção orgânica em finanças descentralizadas"]
  };
}

export async function analyzeFundamentals(query: string): Promise<FundamentalResult> {
  const url = `${getApiBaseUrl()}/market/fundamental?symbol=${encodeURIComponent(query)}`;
  const beData = await fetchJson<FundamentalHubPayload>(url);
  
  if (!beData) {
    throw new Error(`Moeda "${query}" não encontrada ou falha na conexão com o Hub.`);
  }

  const detail = beData;
  if (!detail.score || !detail.dataQuality || !detail.holdAssessment || !detail.conclusion) {
    throw new Error("A análise fundamentalista retornou um contrato incompleto. Nenhuma recomendação foi exibida.");
  }
  const tokenomics: TokenomicsData = detail.tokenomics;
  const liquidity: LiquidityData = detail.liquidity;
  const community: CommunityData = detail.community;
  const openInterest: OpenInterestData = detail.openInterest;
  const fundingRate: FundingRateData = detail.fundingRate;
  const marketSentiment: MarketSentimentData = detail.marketSentiment;
  const relativePerformance: RelativePerformanceData = detail.relativePerformance;
  const projectAge: ProjectAgeData = detail.projectAge;
  
  const team: TeamInfo = detail.team || { status: "desconhecido", members: [], transparencia: "Desconhecida" };
  
  const secAudit = detail.securityAudit;
  const security: SecurityData = {
    contratoVerificado: secAudit ? secAudit.isOpenSource : null,
    auditoria: secAudit ? (secAudit.isScam === true ? ["Contrato de alto risco / Taxas suspeitas"] : secAudit.isScam === false && secAudit.riskState === 'KNOWN_SAFE' ? ["Nenhum risco severo detectado pela verificação automatizada"] : ["Dados de segurança incompletos"]) : [],
    honeypot: secAudit ? secAudit.isHoneypot : null,
    mintInfinito: secAudit ? secAudit.hasMint : null,
    risco: secAudit?.isScam === true ? "Alto" : secAudit?.riskState !== 'KNOWN_SAFE' ? "Desconhecido" : ((secAudit.warningFlags?.length ?? 0) > 0 || (secAudit.buyTax ?? 0) > 0.05 || (secAudit.sellTax ?? 0) > 0.05) ? "Médio" : "Baixo"
  };
  
  const exchangeListings = deriveExchangeListings(detail.tickers);
  const devActivity = deriveDevActivity(detail.devData);
  const whaleActivity = deriveWhaleActivity(liquidity.volume24h, tokenomics.marketCap, detail.change24h);
  const notaUtilidade = calcNotaUtilidade(detail.setor, detail.descricao, tokenomics.marketCap);

  const percCirc = tokenomics.percentCirculating;
  const vesting: VestingData = detail.vesting || {
    percentUnlock60dias: null,
    risco: percCirc === null ? "Desconhecido" : percCirc > 70 ? "Baixo" : percCirc > 40 ? "Médio" : "Alto",
    descricao: detail.vestingDescr || "Dados via Hub",
  };

  const score = detail.score;
  
  const partial = {
    token: detail.token, 
    simbolo: detail.simbolo,
    descricao: detail.descricao,
    setor: detail.setor, 
    notaUtilidade,
    preco: detail.preco, 
    change24h: detail.change24h,
    change7d: detail.change7d,
    change30d: detail.change30d,
    athChangePct: detail.athChangePct,
    ath: detail.ath,
    athDate: detail.athDate,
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
    sourceLedger: detail.sourceLedger,
    missingData: detail.missingData || [],
    dataQuality: detail.dataQuality,
    holdAssessment: detail.holdAssessment,
    holdTiming: detail.holdTiming,
    protocolMetrics: detail.protocolMetrics,
    unlockData: detail.unlockData,
    fundamentalV2: detail.fundamentalV2,
    officialResources: detail.officialResources,
    auditEvidence: detail.auditEvidence,
    listingVenues: detail.listingVenues || [],
    analysisMode: detail.analysisMode,
    sourceConfidence: detail.sourceConfidence,
    aiUsed: detail.aiUsed === true,
    canonicalIdentity: detail.canonicalIdentity,
    socialLinks: detail.socialLinks,
    explorerUrl: detail.explorerUrl,
    securityAudit: detail.securityAudit,
    exchangeFlow: { estimatedFlow: "Neutro" as const, insight: "Consulte o Hub" },
    riskReward: deriveRiskReward(score, tokenomics.marketCap, detail.change24h, notaUtilidade, exchangeListings),
  };

  const conclusion = detail.conclusion;
  return { ...partial, conclusion, timestamp: Date.now() } as FundamentalResult;
}

export async function scanFundamentalHoldOpportunities(limit = 12): Promise<FundamentalScanResult> {
  const url = `${getApiBaseUrl()}/market/fundamental-scan?limit=${encodeURIComponent(String(limit))}`;
  const data = await fetchJson<FundamentalScanResult>(url, 180000);
  if (!data) {
    throw new Error("Falha ao executar varredura fundamentalista de hold.");
  }
  return data;
}

export async function analyzeFundamentalEntry(symbol: string): Promise<FundamentalEntryAnalysis> {
  const url = `${getApiBaseUrl()}/market/fundamental-entry?symbol=${encodeURIComponent(symbol)}`;
  const data = await fetchJson<FundamentalEntryAnalysis>(url, 120000);
  if (!data) throw new Error('Não foi possível concluir a análise gráfica 1D/1W/1M.');
  return data;
}

async function holdListRequest<T>(path = "", init: RequestInit = {}): Promise<T> {
  const response = await authFetch(`${getApiBaseUrl()}/hold-list${path}`, {
    ...init,
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      ...(init.headers || {})
    }
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.success === false) {
    throw new Error(payload?.message || payload?.error || 'Falha ao atualizar sua lista de hold.');
  }
  return payload.data as T;
}

export async function listPersonalHoldAssets(): Promise<PersonalHoldAsset[]> {
  return holdListRequest<PersonalHoldAsset[]>();
}

export async function savePersonalHoldAsset(asset: {
  coinGeckoId: string;
  symbol: string;
  token: string;
  logoUrl?: string;
  website?: string;
  price?: number | null;
  quantity?: number | null;
  score?: number | null;
  riskScore?: number | null;
  recommendation?: string;
  holdTiming?: Pick<HoldTiming, "status" | "label">;
  source?: PersonalHoldAsset["source"];
  note?: string;
}): Promise<PersonalHoldAsset> {
  return holdListRequest<PersonalHoldAsset>("", {
    method: 'POST',
    body: JSON.stringify(asset)
  });
}

export async function removePersonalHoldAsset(coinGeckoId: string): Promise<PersonalHoldAsset> {
  return holdListRequest<PersonalHoldAsset>(`/${encodeURIComponent(coinGeckoId)}`, {
    method: 'DELETE'
  });
}


// Formatadores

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
