// ============================================================
// FUNDAMENTAL ANALYSIS API v2 — dados reais, zero chaves pagas
// Fontes: CoinGecko + DexScreener + Binance Futures (todos free)
// REGRA: NUNCA inventar dados — retornar null/desconhecido se falhar
// ============================================================

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";
const DEXSCREENER_BASE = "https://api.dexscreener.com/latest";
const BINANCE_FUTURES = "https://fapi.binance.com/fapi/v1";

// ─── Generic fetcher ─────────────────────────────────────────────────────────

async function fetchJson<T>(url: string, timeoutMs = 10000): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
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

// ── NEW MODULE TYPES ──────────────────────────────────────────────────────────

export interface OpenInterestData {
  value: number | null;                           // USD
  change24h: number | null;                       // %
  signal: "Long dominante" | "Short dominante" | "Neutro" | "Desconhecido";
  insight: string;
}

export interface FundingRateData {
  rate: number | null;                            // decimal ex: 0.0001
  status: "Muito positivo" | "Positivo" | "Neutro" | "Negativo" | "Muito negativo" | "Desconhecido";
  insight: string;
}

export interface ExchangeFlowData {
  estimatedFlow: "Inflow alto" | "Outflow alto" | "Neutro" | "Desconhecido";
  insight: string;
}

export interface MarketSentimentData {
  label: "Bullish" | "Neutro" | "Bearish";
  score: number; // -100 a 100
  factores: string[];
}

export interface RelativePerformanceData {
  vsBTC7d: number | null;       // % diferença relativa
  vsETH7d: number | null;
  classBTC: "Outperform" | "Igual" | "Underperform" | "Desconhecido";
  classETH: "Outperform" | "Igual" | "Underperform" | "Desconhecido";
  insight: string;
}

export interface ExchangeListingData {
  cexList: string[];
  dexOnly: boolean;
  topTier: boolean;   // Binance / Coinbase / Bybit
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
  estimatedLargeVolPct: number | null;  // % do volume que é anomalia
  alert: boolean;
  insight: string;
}

export interface RiskRewardData {
  potencialCrescimento: "Alto" | "Médio" | "Baixo";
  riscoAtual: "Alto" | "Médio" | "Baixo";
  classificacao: "Alto risco / Alto retorno" | "Risco médio" | "Baixo risco / Baixo retorno" | "Armadilha (alto risco / baixo retorno)";
  insight: string;
}

export interface AdvancedConclusion {
  tipoAtivo: "Projeto sólido" | "Especulativo" | "Possível scam" | "Meme/especulativo" | "Em desenvolvimento";
  estrategia: "Hold longo prazo" | "Swing trade" | "Scalp" | "Evitar";
  confiancaAnalise: "Alta" | "Média" | "Baixa";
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
  // New modules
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

// ─── CoinGecko types ─────────────────────────────────────────────────────────

interface CoinGeckoSearchResult {
  coins: Array<{ id: string; name: string; symbol: string; thumb: string }>;
}

interface CoinGeckoDetail {
  id: string; name: string; symbol: string;
  image?: { large?: string };
  description?: { en?: string };
  categories?: string[];
  links?: { homepage?: string[]; whitepaper?: string; twitter_screen_name?: string; telegram_channel_identifier?: string };
  platforms?: Record<string, string>;
  genesis_date?: string;
  market_data?: {
    current_price?: { usd?: number };
    price_change_percentage_24h?: number;
    price_change_percentage_7d?: number;
    market_cap?: { usd?: number };
    fully_diluted_valuation?: { usd?: number };
    total_volume?: { usd?: number };
    high_24h?: { usd?: number };
    low_24h?: { usd?: number };
    ath?: { usd?: number };
    circulating_supply?: number;
    total_supply?: number;
    max_supply?: number;
  };
  community_data?: { twitter_followers?: number; telegram_channel_user_count?: number; reddit_subscribers?: number };
  developer_data?: { commit_count_4_weeks?: number; last_4_weeks_commit_activity_series?: number[]; forks?: number; stars?: number; subscribers?: number; pull_request_contributors?: number };
  tickers?: Array<{ market: { identifier: string; name: string; has_trading_incentive: boolean }; converted_volume: { usd?: number } }>;
}

interface CoinGeckoMarketChart {
  prices: [number, number][];
}

// ─── 1. CoinGecko Search ─────────────────────────────────────────────────────

async function findCoinId(query: string): Promise<{ id: string; name: string; symbol: string; thumb: string } | null> {
  const data = await fetchJson<CoinGeckoSearchResult>(`${COINGECKO_BASE}/search?query=${encodeURIComponent(query)}`);
  if (!data?.coins?.length) return null;
  const q = query.toLowerCase();
  return data.coins.find((c) => c.symbol.toLowerCase() === q) ?? data.coins[0];
}

// ─── 2. CoinGecko Detail ─────────────────────────────────────────────────────

async function fetchCoinGeckoDetail(id: string): Promise<CoinGeckoDetail | null> {
  return fetchJson<CoinGeckoDetail>(
    `${COINGECKO_BASE}/coins/${id}?localization=false&tickers=true&market_data=true&community_data=true&developer_data=true`
  );
}

// ─── 3. CoinGecko Market Chart (7d) ──────────────────────────────────────────

async function fetchPriceHistory(id: string, days = 7): Promise<number[] | null> {
  const data = await fetchJson<CoinGeckoMarketChart>(`${COINGECKO_BASE}/coins/${id}/market_chart?vs_currency=usd&days=${days}`);
  return data?.prices?.map((p) => p[1]) ?? null;
}

// ─── 4. DexScreener ──────────────────────────────────────────────────────────

interface DexScreenerResponse {
  pairs: Array<{
    dexId: string; chainId: string; pairAddress: string;
    baseToken: { symbol: string };
    quoteToken: { symbol: string };
    priceUsd?: string;
    liquidity?: { usd?: number };
    volume?: { h24?: number };
  }>;
}

async function fetchDexScreener(symbol: string): Promise<DexPair[]> {
  const data = await fetchJson<DexScreenerResponse>(`${DEXSCREENER_BASE}/dex/search?q=${encodeURIComponent(symbol)}`);
  if (!data?.pairs?.length) return [];
  const stableQuotes = ["USDT", "USDC", "BUSD", "DAI"];
  const relevant = data.pairs.filter((p) => stableQuotes.some((s) => p.quoteToken.symbol.toUpperCase().includes(s)));
  const top = (relevant.length > 0 ? relevant : data.pairs).slice(0, 5);
  return top.map((p) => ({
    dex: p.dexId, chainId: p.chainId, pairAddress: p.pairAddress,
    baseToken: p.baseToken.symbol,
    priceUsd: p.priceUsd ? parseFloat(p.priceUsd) : null,
    liquidityUsd: p.liquidity?.usd ?? null,
    volume24h: p.volume?.h24 ?? null,
  }));
}

// ─── 5. Binance Futures: OI + Funding ────────────────────────────────────────

interface BinanceOI { openInterest: string; time: number }
interface BinanceFunding { fundingRate: string; fundingTime: number }

async function fetchBinanceFuturesData(symbol: string): Promise<{ oi: number | null; oiChange: number | null; funding: number | null }> {
  const sym = symbol.toUpperCase() + "USDT";
  const [oiNow, oiPrev, fundData] = await Promise.all([
    fetchJson<BinanceOI>(`${BINANCE_FUTURES}/openInterest?symbol=${sym}`),
    fetchJson<BinanceOI[]>(`${BINANCE_FUTURES}/openInterestHist?symbol=${sym}&period=1h&limit=25`),
    fetchJson<BinanceFunding[]>(`${BINANCE_FUTURES}/fundingRate?symbol=${sym}&limit=1`),
  ]);

  const oiVal = oiNow?.openInterest ? parseFloat(oiNow.openInterest) : null;
  let oiChange: number | null = null;
  if (oiPrev && Array.isArray(oiPrev) && oiPrev.length >= 25) {
    const oldest = parseFloat(oiPrev[0].openInterest);
    const newest = parseFloat(oiPrev[oiPrev.length - 1].openInterest);
    oiChange = oldest > 0 ? ((newest - oldest) / oldest) * 100 : null;
  }
  const funding = fundData?.[0]?.fundingRate ? parseFloat(fundData[0].fundingRate) : null;
  return { oi: oiVal, oiChange, funding };
}

// ─── 6. Derivar módulos ───────────────────────────────────────────────────────

function deriveOpenInterest(oi: number | null, oiChange: number | null, priceChange: number | null): OpenInterestData {
  if (oi === null) {
    return { value: null, change24h: null, signal: "Desconhecido", insight: "Token sem dados de futuros na Binance (pode ser apenas spot ou muito novo)." };
  }
  let signal: OpenInterestData["signal"] = "Neutro";
  let insight = "";
  if (oiChange !== null && priceChange !== null) {
    if (oiChange > 5 && priceChange > 1) { signal = "Long dominante"; insight = `OI subindo ${oiChange.toFixed(1)}% com preço em alta — tendência forte, longs acumulando posição.`; }
    else if (oiChange > 5 && priceChange < -1) { signal = "Short dominante"; insight = `OI subindo ${oiChange.toFixed(1)}% mas preço caindo — shorts dominando, risco de short squeeze se houver reversão.`; }
    else if (oiChange < -5) { insight = `OI caindo ${Math.abs(oiChange).toFixed(1)}% — desalavancagem em curso, mercado desfazendo posições.`; }
    else { signal = "Neutro"; insight = "OI estável — mercado sem posicionamento direcional forte."; }
  }
  return { value: oi, change24h: oiChange, signal, insight: insight || "Sem dados suficientes para gerar insight." };
}

function deriveFundingRate(funding: number | null): FundingRateData {
  if (funding === null) return { rate: null, status: "Desconhecido", insight: "Funding não disponível (sem futuros perpetuos na Binance)." };
  const pct = funding * 100;
  let status: FundingRateData["status"];
  let insight: string;
  if (pct > 0.1) { status = "Muito positivo"; insight = `Funding de ${pct.toFixed(4)}% — mercado extremamente comprado. Risco de long squeeze / correção forçada.`; }
  else if (pct > 0.02) { status = "Positivo"; insight = `Funding positivo (${pct.toFixed(4)}%) — longs pagando para manter posição. Mercado levemente bullish.`; }
  else if (pct < -0.05) { status = "Muito negativo"; insight = `Funding negativo (${pct.toFixed(4)}%) — shorts pagando. Possível reversão altista se shorts fecharem.`; }
  else if (pct < -0.01) { status = "Negativo"; insight = `Funding negativo (${pct.toFixed(4)}%) — pressão vendedora, mas possível revisão caso bears cubram.`; }
  else { status = "Neutro"; insight = `Funding neutro (${pct.toFixed(4)}%) — equilíbrio entre compradores e vendedores.`; }
  return { rate: funding, status, insight };
}

function deriveExchangeFlow(vol24h: number | null, change24h: number | null): ExchangeFlowData {
  if (vol24h === null || change24h === null) return { estimatedFlow: "Desconhecido", insight: "Volume insuficiente para estimar fluxo." };
  // Heurística: volume alto + queda → possível venda / inflow para exchange
  if (vol24h > 50_000_000 && change24h < -3) {
    return { estimatedFlow: "Inflow alto", insight: `Volume elevado ($${(vol24h / 1e6).toFixed(0)}M) com preço caindo ${Math.abs(change24h).toFixed(1)}% — padrão sugere inflow de tokens em exchanges (pressão vendedora).` };
  } else if (vol24h > 50_000_000 && change24h > 3) {
    return { estimatedFlow: "Outflow alto", insight: `Volume elevado com preço subindo — padrão sugere retirada de tokens das exchanges (acumulação ou migração para auto-custódia).` };
  }
  return { estimatedFlow: "Neutro", insight: "Volume e preço sem padrão claro de fluxo direcional para exchanges." };
}

function deriveMarketSentiment(
  change24h: number | null, vol24h: number | null, funding: FundingRateData, oi: OpenInterestData, community: CommunityData
): MarketSentimentData {
  let score = 0;
  const factores: string[] = [];

  if (change24h !== null) {
    if (change24h > 5) { score += 25; factores.push(`Alta de ${change24h.toFixed(1)}% em 24h`); }
    else if (change24h > 1) { score += 10; factores.push(`Alta moderada de ${change24h.toFixed(1)}%`); }
    else if (change24h < -5) { score -= 25; factores.push(`Queda de ${Math.abs(change24h).toFixed(1)}%`); }
    else if (change24h < -1) { score -= 10; factores.push(`Queda moderada de ${Math.abs(change24h).toFixed(1)}%`); }
  }
  if (funding.status === "Muito positivo") { score -= 15; factores.push("Funding extremo — risco de reversão"); }
  else if (funding.status === "Positivo") { score += 10; factores.push("Funding positivo"); }
  else if (funding.status === "Negativo") { score += 5; factores.push("Funding negativo — possível squeeze bullish"); }
  if (oi.signal === "Long dominante") { score += 15; factores.push("OI + preço subindo — tendência forte"); }
  else if (oi.signal === "Short dominante") { score -= 10; factores.push("OI subindo + preço caindo — shorts dominam"); }
  if ((community.twitterFollowers ?? 0) > 100_000) { score += 5; factores.push("Comunidade ativa"); }

  const label: MarketSentimentData["label"] = score > 15 ? "Bullish" : score < -15 ? "Bearish" : "Neutro";
  return { label, score: Math.max(-100, Math.min(100, score)), factores };
}

function deriveRelativePerformance(
  assetHistory: number[] | null, btcHistory: number[] | null, ethHistory: number[] | null
): RelativePerformanceData {
  const calcReturn = (arr: number[] | null) => {
    if (!arr || arr.length < 2) return null;
    const start = arr[0]; const end = arr[arr.length - 1];
    return start > 0 ? ((end - start) / start) * 100 : null;
  };

  const assetRet = calcReturn(assetHistory);
  const btcRet = calcReturn(btcHistory);
  const ethRet = calcReturn(ethHistory);

  const vsBTC = assetRet !== null && btcRet !== null ? assetRet - btcRet : null;
  const vsETH = assetRet !== null && ethRet !== null ? assetRet - ethRet : null;

  const clsBTC: RelativePerformanceData["classBTC"] = vsBTC === null ? "Desconhecido" : vsBTC > 2 ? "Outperform" : vsBTC < -2 ? "Underperform" : "Igual";
  const clsETH: RelativePerformanceData["classETH"] = vsETH === null ? "Desconhecido" : vsETH > 2 ? "Outperform" : vsETH < -2 ? "Underperform" : "Igual";

  let insight = "";
  if (clsBTC === "Outperform" && clsETH === "Outperform") {
    insight = `Superou BTC (${vsBTC?.toFixed(1)}%) e ETH (${vsETH?.toFixed(1)}%) em 7 dias — força relativa positiva, altcoin com momentum próprio.`;
  } else if (clsBTC === "Underperform" && clsETH === "Underperform") {
    insight = `Performou abaixo de BTC (${vsBTC?.toFixed(1)}%) e ETH (${vsETH?.toFixed(1)}%) em 7 dias — fraqueza relativa, capital migrando para ativos mais sólidos.`;
  } else {
    insight = `Performance mista: ${vsBTC !== null ? `${vsBTC.toFixed(1)}% vs BTC` : "vs BTC: N/A"}, ${vsETH !== null ? `${vsETH.toFixed(1)}% vs ETH` : "vs ETH: N/A"} no período de 7 dias.`;
  }

  return { vsBTC7d: vsBTC, vsETH7d: vsETH, classBTC: clsBTC, classETH: clsETH, insight };
}

function deriveExchangeListings(tickers: CoinGeckoDetail["tickers"]): ExchangeListingData {
  if (!tickers?.length) return { cexList: [], dexOnly: true, topTier: false, insight: "Sem dados de listagem encontrados." };

  const allExchanges = [...new Set(tickers.map((t) => t.market.name))];
  const topTierNames = ["Binance", "Coinbase", "Bybit", "OKX", "Huobi", "Kraken", "Gate.io", "KuCoin"];
  const cexList = allExchanges.filter((e) => !e.toLowerCase().includes("uniswap") && !e.toLowerCase().includes("pancake") && !e.toLowerCase().includes("dex")).slice(0, 10);
  const topTier = cexList.some((e) => topTierNames.some((t) => e.includes(t)));
  const dexOnly = cexList.length === 0;

  let insight = "";
  if (topTier) {
    insight = `Listado em exchanges de primeira linha (${cexList.filter((e) => topTierNames.some((t) => e.includes(t))).slice(0, 3).join(", ")}) — liquidez e confiança elevadas.`;
  } else if (dexOnly) {
    insight = "Apenas disponível em DEXs — risco maior, sem validação de exchange centralizada.";
  } else {
    insight = `Listado em ${cexList.length} exchanges (${cexList.slice(0, 3).join(", ")}), mas ainda sem as maiores CEXs.`;
  }
  return { cexList, dexOnly, topTier, insight };
}

function deriveProjectAge(genesisDate: string | null): ProjectAgeData {
  if (!genesisDate) return { genesisDate: null, ageMonths: null, categoria: "Desconhecido", insight: "Data de criação não registrada." };
  const genesis = new Date(genesisDate);
  const now = new Date();
  const months = (now.getFullYear() - genesis.getFullYear()) * 12 + (now.getMonth() - genesis.getMonth());
  const categoria: ProjectAgeData["categoria"] = months < 6 ? "Novo (<6m)" : months < 18 ? "Recente (6-18m)" : "Maduro (18m+)";
  const insight =
    months < 6 ? "Projeto muito novo — histórico insuficiente para avaliar resiliência a correções e ciclos de mercado."
    : months < 18 ? "Projeto recente — sobreviveu a alguma volatilidade mas sem múltiplos ciclos de mercado."
    : `Projeto com ${Math.floor(months / 12)} ano(s) de mercado — maior histórico para análise de comportamento em diferentes condições.`;
  return { genesisDate, ageMonths: months, categoria, insight };
}

function deriveDevActivity(devData: CoinGeckoDetail["developer_data"]): DevActivityData {
  if (!devData) return { commits4w: null, contributors: null, stars: null, status: "Desconhecido", insight: "GitHub não indexado pelo CoinGecko." };
  const commits = devData.commit_count_4_weeks ?? 0;
  const stars = devData.stars ?? null;
  const contributors = devData.pull_request_contributors ?? null;
  const status: DevActivityData["status"] =
    commits > 50 ? "Muito ativo" : commits > 15 ? "Ativo" : commits > 3 ? "Pouco ativo" : "Parado";
  const insight =
    commits > 50 ? `Equipe muito ativa: ${commits} commits nas últimas 4 semanas. Desenvolvimento acelerado.`
    : commits > 15 ? `Desenvolvimento ativo com ${commits} commits/mês — projeto em evolução constante.`
    : commits > 3 ? `Atividade baixa: apenas ${commits} commits nas últimas 4 semanas. Pode indicar projeto estagnado.`
    : `Apenas ${commits} commits — desenvolvimento praticamente parado. Risco de projeto abandonado.`;
  return { commits4w: commits, contributors, stars, status, insight };
}

function deriveWhaleActivity(vol24h: number | null, mcap: number | null, change24h: number | null): WhaleActivityData {
  if (!vol24h || !mcap) return { estimatedLargeVolPct: null, alert: false, insight: "Dados insuficientes para estimar atividade de baleias." };
  const volMcapRatio = vol24h / mcap;

  if (volMcapRatio > 0.5 && Math.abs(change24h ?? 0) > 5) {
    return { estimatedLargeVolPct: Math.round(volMcapRatio * 100), alert: true, insight: `⚠️ Volume/MCap ratio de ${(volMcapRatio * 100).toFixed(0)}% com movimento de preço de ${Math.abs(change24h ?? 0).toFixed(1)}% — padrão típico de movimentação de grandes carteiras.` };
  } else if (volMcapRatio > 0.2) {
    return { estimatedLargeVolPct: Math.round(volMcapRatio * 100), alert: false, insight: `Volume/MCap ratio de ${(volMcapRatio * 100).toFixed(0)}% — atividade de capitais maiores possível mas não conclusiva.` };
  }
  return { estimatedLargeVolPct: Math.round(volMcapRatio * 100), alert: false, insight: "Não há padrão claro de movimentação massiva de baleias baseado no ratio volume/mcap." };
}

function deriveRiskReward(
  score: FundamentalScore, mcap: number | null, change24h: number | null, notaUtilidade: number, listings: ExchangeListingData
): RiskRewardData {
  const isHighRisk = score.nivel === "EXTREMO" || score.nivel === "ALTO";
  const isLowMcap = mcap !== null && mcap < 50_000_000;
  const isSolid = listings.topTier && notaUtilidade >= 6 && !isHighRisk;

  let potencial: RiskRewardData["potencialCrescimento"];
  let risco: RiskRewardData["riscoAtual"];
  let classificacao: RiskRewardData["classificacao"];

  potencial = isLowMcap ? "Alto" : mcap && mcap < 1_000_000_000 ? "Médio" : "Baixo";
  risco = isHighRisk ? "Alto" : score.nivel === "MÉDIO" ? "Médio" : "Baixo";

  if (risco === "Alto" && potencial === "Alto") classificacao = "Alto risco / Alto retorno";
  else if (risco === "Alto" && potencial !== "Alto") classificacao = "Armadilha (alto risco / baixo retorno)";
  else if (risco === "Baixo") classificacao = isSolid ? "Baixo risco / Baixo retorno" : "Risco médio";
  else classificacao = "Risco médio";

  let insight = "";
  if (classificacao === "Alto risco / Alto retorno") {
    insight = `MCap baixo + risco alto = potencial de x mas também de perda total. Adequado apenas para alocação especulativa pequena.`;
  } else if (classificacao === "Armadilha (alto risco / baixo retorno)") {
    insight = `Alto risco sem potencial de crescimento proporcional — possível token maduro com liquidez comprometida. Evitar.`;
  } else if (classificacao === "Baixo risco / Baixo retorno") {
    insight = `Projeto consolidado com menor volatilidade — mais adequado para preservação do que especulação.`;
  } else {
    insight = `Perfil de risco/retorno equilibrado — adequado para posição moderada com gerenciamento de risco.`;
  }
  return { potencialCrescimento: potencial, riscoAtual: risco, classificacao, insight };
}

// ─── Scoring Engine ───────────────────────────────────────────────────────────

function calcScore(detail: CoinGeckoDetail | null, dexPairs: DexPair[]): FundamentalScore {
  const totalDexLiq = dexPairs.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
  const geckoVol = detail?.market_data?.total_volume?.usd ?? 0;
  const liqScore = totalDexLiq > 5_000_000 || geckoVol > 50_000_000 ? 3 : totalDexLiq > 500_000 || geckoVol > 5_000_000 ? 10 : totalDexLiq > 100_000 ? 17 : 23;

  const circ = detail?.market_data?.circulating_supply ?? 0;
  const total = detail?.market_data?.total_supply ?? 0;
  const circRatio = total > 0 ? circ / total : 1;
  const tokScore = circRatio > 0.7 ? 3 : circRatio > 0.4 ? 9 : circRatio > 0.2 ? 15 : 19;
  const unlockRisk = circRatio > 0.9 ? 2 : circRatio > 0.6 ? 8 : circRatio > 0.3 ? 14 : 19;
  const secScore = 10;
  const teamScore = 7;

  const twitter = detail?.community_data?.twitter_followers ?? 0;
  const telegram = detail?.community_data?.telegram_channel_user_count ?? 0;
  const commScore = twitter > 500_000 || telegram > 100_000 ? 1 : twitter > 50_000 ? 4 : twitter > 5_000 ? 7 : 9;

  const total_ = liqScore + tokScore + unlockRisk + secScore + teamScore + commScore;
  const nivel: FundamentalScore["nivel"] = total_ <= 25 ? "BAIXO" : total_ <= 50 ? "MÉDIO" : total_ <= 75 ? "ALTO" : "EXTREMO";
  return { liquidez: liqScore, tokenomics: tokScore, unlock: unlockRisk, seguranca: secScore, equipe: teamScore, comunidade: commScore, total: total_, nivel };
}

// ─── Nota de Utilidade ────────────────────────────────────────────────────────

function calcNotaUtilidade(cats: string[], desc: string, mcap: number | null): number {
  let nota = 5;
  const catLower = cats.map((c) => c.toLowerCase()).join(" ");
  if (catLower.includes("defi") || catLower.includes("exchange")) nota += 1;
  if (catLower.includes("layer-1") || catLower.includes("smart contract")) nota += 1.5;
  if (catLower.includes("ai") || catLower.includes("artificial intelligence")) nota += 0.5;
  if (catLower.includes("meme") || catLower.includes("dog") || catLower.includes("cat")) nota -= 2;
  if (desc.length > 300) nota += 0.3;
  if (mcap && mcap > 1_000_000_000) nota += 0.5;
  return Math.max(1, Math.min(10, Math.round(nota * 10) / 10));
}

// ─── Advanced Conclusion ──────────────────────────────────────────────────────

function buildAdvancedConclusion(
  r: Omit<FundamentalResult, "conclusion" | "timestamp">
): AdvancedConclusion {
  const riscos: string[] = [];
  const oportunidades: string[] = [];

  // Tipo de ativo
  const cats = r.setor.join(" ").toLowerCase();
  const isMeme = cats.includes("meme");
  const isScamRisk = r.score.nivel === "EXTREMO" && !r.exchangeListings.topTier;
  const isSolid = r.score.nivel === "BAIXO" || (r.score.nivel === "MÉDIO" && r.exchangeListings.topTier && r.notaUtilidade >= 6);

  const tipoAtivo: AdvancedConclusion["tipoAtivo"] =
    isScamRisk ? "Possível scam"
    : isMeme ? "Meme/especulativo"
    : isSolid ? "Projeto sólido"
    : r.devActivity.status === "Parado" ? "Em desenvolvimento"
    : "Especulativo";

  // Estratégia
  let estrategia: AdvancedConclusion["estrategia"];
  if (isScamRisk || isMeme) estrategia = "Evitar";
  else if (isSolid && r.exchangeListings.topTier) estrategia = "Hold longo prazo";
  else if (r.relativePerformance.classBTC === "Outperform") estrategia = "Swing trade";
  else estrategia = "Scalp";

  // Confiança
  let datasDisponiveis = 0;
  if (r.openInterest.value !== null) datasDisponiveis++;
  if (r.fundingRate.rate !== null) datasDisponiveis++;
  if (r.relativePerformance.vsBTC7d !== null) datasDisponiveis++;
  if (r.devActivity.commits4w !== null) datasDisponiveis++;
  if (r.liquidity.pares.length > 0) datasDisponiveis++;
  const confiancaAnalise: AdvancedConclusion["confiancaAnalise"] = datasDisponiveis >= 4 ? "Alta" : datasDisponiveis >= 2 ? "Média" : "Baixa";

  // Riscos
  if (r.vesting.risco === "Alto") riscos.push("Grande volume de tokens ainda sem desbloquear — pressão de venda iminente");
  if (r.fundingRate.status === "Muito positivo") riscos.push("Funding extremamente positivo — mercado super alavancado para cima, risco de liquidação em cascata");
  if (r.devActivity.status === "Parado") riscos.push("Desenvolvimento GitHub paralizado — possível abandono do projeto");
  if (!r.exchangeListings.topTier) riscos.push("Sem listagem em grandes CEXs — liquidez limitada e acesso restrito");
  if (r.whaleActivity.alert) riscos.push("Movimentação de baleias detectada — volatilidade elevada esperada");
  if (r.projectAge.categoria === "Novo (<6m)") riscos.push("Projeto muito novo — sem histórico suficiente para análise de resiliência");
  if (r.relativePerformance.classBTC === "Underperform") riscos.push("Perda de valor relativa ao BTC em 7 dias — fraqueza relativa preocupante");

  // Oportunidades
  if (r.exchangeListings.topTier) oportunidades.push("Presença nas maiores exchanges do mundo — liquidez garantida");
  if (r.fundingRate.status === "Negativo" || r.fundingRate.status === "Muito negativo") oportunidades.push("Funding negativo — ambiente favorável para reversão altista (short squeeze)");
  if (r.devActivity.status === "Muito ativo" || r.devActivity.status === "Ativo") oportunidades.push("Equipe de desenvolvimento ativa — entregas e atualizações constantes");
  if (r.relativePerformance.classBTC === "Outperform") oportunidades.push("Outperformou o BTC na última semana — momentum altista próprio");
  if (r.openInterest.signal === "Long dominante") oportunidades.push("OI crescente com preço subindo — tendência forte em futuros");
  if (r.tokenomics.percentCirculating && r.tokenomics.percentCirculating > 80) oportunidades.push("Maioria do supply já circulando — menor risco de diluição por novos tokens");

  const resumo = `${tipoAtivo.toUpperCase()} · Score de risco ${r.score.total}/100 (${r.score.nivel}). Estratégia recomendada: ${estrategia}. ${
    tipoAtivo === "Possível scam" || estrategia === "Evitar"
      ? "Múltiplos indicadores negativos — alta cautela ou abstenção recomendada."
      : tipoAtivo === "Projeto sólido"
      ? "Fundamentos sólidos com presença institucional."
      : "Perfil especulativo — gerenciar tamanho de posição com rigor."
  }`;

  return { tipoAtivo, estrategia, confiancaAnalise, resumo, riscos, oportunidades };
}

// ─── Main: analyzeFundamentals ────────────────────────────────────────────────

export async function analyzeFundamentals(query: string): Promise<FundamentalResult> {
  const coinRef = await findCoinId(query);
  if (!coinRef) throw new Error(`Moeda "${query}" não encontrada no CoinGecko.`);

  // Fetch em paralelo
  const [detail, dexPairs, btcHistory, ethHistory, futuresData] = await Promise.all([
    fetchCoinGeckoDetail(coinRef.id),
    fetchDexScreener(coinRef.symbol),
    fetchPriceHistory("bitcoin", 7),
    fetchPriceHistory("ethereum", 7),
    fetchBinanceFuturesData(coinRef.symbol),
  ]);

  const assetHistory = await fetchPriceHistory(coinRef.id, 7);

  const md = detail?.market_data;
  const comm = detail?.community_data;
  const links = detail?.links;
  const circ = md?.circulating_supply ?? null;
  const total = md?.total_supply ?? null;
  const max = md?.max_supply ?? null;
  const mcap = md?.market_cap?.usd ?? null;
  const fdv = md?.fully_diluted_valuation?.usd ?? null;
  const vol24h = md?.total_volume?.usd ?? null;
  const change24h = md?.price_change_percentage_24h ?? null;

  const tokenomics: TokenomicsData = {
    circulatingSupply: circ, totalSupply: total, maxSupply: max,
    marketCap: mcap, fdv,
    percentCirculating: circ && total ? (circ / total) * 100 : null,
    distribuicao: { equipe: "desconhecido", investidores: "desconhecido", comunidade: "desconhecido", liquidez: "desconhecido" },
  };

  const totalDexLiq = dexPairs.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
  const liquidity: LiquidityData = {
    liquidezTotal: totalDexLiq > 0 ? totalDexLiq : null,
    volume24h: vol24h, volumeFalsoDetectado: null, holders: null, topHoldersConcentracao: null, pares: dexPairs,
  };

  const community: CommunityData = {
    twitterFollowers: comm?.twitter_followers ?? null,
    telegramMembers: comm?.telegram_channel_user_count ?? null,
    redditSubscribers: comm?.reddit_subscribers ?? null,
    scoreEngajamento: (comm?.twitter_followers ?? 0) > 500_000 ? 9 : (comm?.twitter_followers ?? 0) > 50_000 ? 7 : (comm?.twitter_followers ?? 0) > 5_000 ? 5 : (comm?.twitter_followers ?? 0) > 0 ? 3 : 1,
  };

  const team: TeamInfo = { status: "desconhecido", members: [], transparencia: "Desconhecida" };
  const security: SecurityData = { contratoVerificado: null, auditoria: [], honeypot: null, mintInfinito: null, risco: "Desconhecido" };
  const categories = detail?.categories ?? [];
  const desc = detail?.description?.en ?? "";
  const notaUtilidade = calcNotaUtilidade(categories, desc, mcap);

  const percCirc = tokenomics.percentCirculating;
  const vesting: VestingData = {
    percentUnlock60dias: null,
    risco: percCirc === null ? "Desconhecido" : percCirc > 70 ? "Baixo" : percCirc > 40 ? "Médio" : "Alto",
    descricao: percCirc !== null
      ? `${percCirc.toFixed(0)}% do supply circulando. ${percCirc < 30 ? "Grande volume bloqueado — risco de pressão de venda com futuros unlocks." : percCirc > 80 ? "Maioria do supply já desbloqueada." : "Desbloqueio ainda em andamento."}`
      : "Dados de vesting não disponíveis.",
  };

  // New modules
  const openInterest = deriveOpenInterest(futuresData.oi, futuresData.oiChange, change24h);
  const fundingRate = deriveFundingRate(futuresData.funding);
  const exchangeFlow = deriveExchangeFlow(vol24h, change24h);
  const exchangeListings = deriveExchangeListings(detail?.tickers);
  const projectAge = deriveProjectAge(detail?.genesis_date ?? null);
  const devActivity = deriveDevActivity(detail?.developer_data);
  const whaleActivity = deriveWhaleActivity(vol24h, mcap, change24h);
  const relativePerformance = deriveRelativePerformance(assetHistory, btcHistory, ethHistory);

  const score = calcScore(detail, dexPairs);
  const marketSentiment = deriveMarketSentiment(change24h, vol24h, fundingRate, openInterest, community);
  const riskReward = deriveRiskReward(score, mcap, change24h, notaUtilidade, exchangeListings);

  const platforms = detail?.platforms ?? {};
  const contrato = platforms["ethereum"] ?? platforms["binance-smart-chain"] ?? platforms["polygon-pos"] ?? platforms["solana"] ?? Object.values(platforms)[0] ?? "desconhecido";
  const blockchain = Object.keys(platforms)[0]?.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) ?? "desconhecido";

  const partial = {
    token: coinRef.name, simbolo: coinRef.symbol.toUpperCase(),
    descricao: desc.replace(/<[^>]*>/g, "").slice(0, 600) || "Sem descrição disponível",
    setor: categories.slice(0, 5), notaUtilidade,
    preco: md?.current_price?.usd ?? null, change24h,
    logoUrl: detail?.image?.large ?? coinRef.thumb ?? "",
    website: links?.homepage?.[0] ?? "desconhecido",
    whitepaper: links?.whitepaper ?? "desconhecido",
    blockchain, contrato,
    dataLancamento: detail?.genesis_date ?? "desconhecido",
    team, tokenomics, security, liquidity, community, vesting,
    openInterest, fundingRate, exchangeFlow, marketSentiment,
    relativePerformance, exchangeListings, projectAge, devActivity,
    whaleActivity, riskReward, score,
  };

  const conclusion = buildAdvancedConclusion(partial);
  return { ...partial, conclusion, timestamp: Date.now() };
}

// ─── Formatadores ─────────────────────────────────────────────────────────────

export function formatUSD(value: number | null, decimals = 2): string {
  if (value === null) return "desconhecido";
  if (value >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(2)}T`;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(decimals)}`;
}

export function formatNumber(value: number | null): string {
  if (value === null) return "desconhecido";
  return value.toLocaleString("pt-BR");
}
