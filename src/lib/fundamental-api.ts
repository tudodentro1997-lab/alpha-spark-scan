// ============================================================
// FUNDAMENTAL ANALYSIS API — dados reais, zero chaves pagas
// Fontes: CoinGecko (free) + DexScreener (free)
// Regra: NUNCA inventar dados — retornar "desconhecido" se falhar
// ============================================================

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";
const DEXSCREENER_BASE = "https://api.dexscreener.com/latest";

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
  percentCirculating: number | null; // circulanting/total %
  distribuicao: {
    equipe: string;
    investidores: string;
    comunidade: string;
    liquidez: string;
  };
}

export interface SecurityData {
  contratoVerificado: boolean | null;
  auditoria: string[]; // ex: ["CertiK", "Hacken"]
  honeypot: boolean | null;
  mintInfinito: boolean | null;
  risco: "Baixo" | "Médio" | "Alto" | "Desconhecido";
}

export interface LiquidityData {
  liquidezTotal: number | null;        // USD
  volume24h: number | null;            // USD
  volumeFalsoDetectado: boolean | null;
  holders: number | null;
  topHoldersConcentracao: number | null; // %
  pares: DexPair[];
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

export interface CommunityData {
  twitterFollowers: number | null;
  telegramMembers: number | null;
  redditSubscribers: number | null;
  scoreEngajamento: number; // 0–10
}

export interface VestingData {
  risco: "Baixo" | "Médio" | "Alto" | "Desconhecido";
  descricao: string;
  percentUnlock60dias: number | null;
}

export interface FundamentalScore {
  liquidez: number;    // 0–25
  tokenomics: number;  // 0–20
  unlock: number;      // 0–20
  seguranca: number;   // 0–15
  equipe: number;      // 0–10
  comunidade: number;  // 0–10
  total: number;       // 0–100 (maior = mais arriscado)
  nivel: "BAIXO" | "MÉDIO" | "ALTO" | "EXTREMO";
}

export interface FundamentalResult {
  token: string;
  simbolo: string;
  descricao: string;
  setor: string[];
  notaUtilidade: number; // 0–10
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
  score: FundamentalScore;
  conclusao: string;
  timestamp: number;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// ─── 1. CoinGecko: Busca ID pelo query ───────────────────────────────────────

interface CoinGeckoSearchResult {
  coins: Array<{ id: string; name: string; symbol: string; thumb: string }>;
}

async function findCoinId(query: string): Promise<{ id: string; name: string; symbol: string; thumb: string } | null> {
  const data = await fetchJson<CoinGeckoSearchResult>(
    `${COINGECKO_BASE}/search?query=${encodeURIComponent(query)}`
  );
  if (!data?.coins?.length) return null;

  // Prioriza match exato de símbolo
  const q = query.toLowerCase();
  const exactMatch = data.coins.find((c) => c.symbol.toLowerCase() === q);
  return exactMatch ?? data.coins[0];
}

// ─── 2. CoinGecko: Dados completos do coin ───────────────────────────────────

interface CoinGeckoDetail {
  id: string;
  name: string;
  symbol: string;
  image?: { large?: string };
  description?: { en?: string };
  categories?: string[];
  links?: {
    homepage?: string[];
    whitepaper?: string;
    twitter_screen_name?: string;
    telegram_channel_identifier?: string;
    subreddit_url?: string;
  };
  platforms?: Record<string, string>;
  genesis_date?: string;
  market_data?: {
    current_price?: { usd?: number };
    price_change_percentage_24h?: number;
    market_cap?: { usd?: number };
    fully_diluted_valuation?: { usd?: number };
    total_volume?: { usd?: number };
    circulating_supply?: number;
    total_supply?: number;
    max_supply?: number;
  };
  community_data?: {
    twitter_followers?: number;
    telegram_channel_user_count?: number;
    reddit_subscribers?: number;
  };
}

async function fetchCoinGeckoDetail(id: string): Promise<CoinGeckoDetail | null> {
  return fetchJson<CoinGeckoDetail>(
    `${COINGECKO_BASE}/coins/${id}?localization=false&tickers=false&market_data=true&community_data=true&developer_data=false`
  );
}

// ─── 3. DexScreener: liquidez e pairs ────────────────────────────────────────

interface DexScreenerResponse {
  pairs: Array<{
    dexId: string;
    chainId: string;
    pairAddress: string;
    baseToken: { symbol: string; name: string };
    quoteToken: { symbol: string };
    priceUsd?: string;
    liquidity?: { usd?: number };
    volume?: { h24?: number };
    fdv?: number;
  }>;
}

async function fetchDexScreener(symbol: string): Promise<DexPair[]> {
  const data = await fetchJson<DexScreenerResponse>(
    `${DEXSCREENER_BASE}/dex/search?q=${encodeURIComponent(symbol)}`
  );
  if (!data?.pairs?.length) return [];

  // Filtra apenas pares relevantes (stablecoins como quote)
  const stableQuotes = ["USDT", "USDC", "BUSD", "DAI", "USD"];
  const relevant = data.pairs.filter((p) =>
    stableQuotes.some((s) => p.quoteToken.symbol.toUpperCase().includes(s))
  );

  const top = (relevant.length > 0 ? relevant : data.pairs).slice(0, 5);

  return top.map((p) => ({
    dex: p.dexId,
    chainId: p.chainId,
    pairAddress: p.pairAddress,
    baseToken: p.baseToken.symbol,
    priceUsd: p.priceUsd ? parseFloat(p.priceUsd) : null,
    liquidityUsd: p.liquidity?.usd ?? null,
    volume24h: p.volume?.h24 ?? null,
  }));
}

// ─── 4. Scoring Engine ───────────────────────────────────────────────────────

function calcScore(
  detail: CoinGeckoDetail | null,
  dexPairs: DexPair[],
): FundamentalScore {
  // --- Liquidez (25pts) ---
  const totalDexLiq = dexPairs.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
  const geckoVol = detail?.market_data?.total_volume?.usd ?? 0;
  const liqScore = totalDexLiq > 5_000_000 || geckoVol > 50_000_000
    ? 2  // alta liquidez = baixo risco
    : totalDexLiq > 500_000 || geckoVol > 5_000_000
    ? 10
    : totalDexLiq > 100_000
    ? 17
    : 23; // liquidez muito baixa = risco alto

  // --- Tokenomics (20pts) ---
  const circ = detail?.market_data?.circulating_supply ?? 0;
  const total = detail?.market_data?.total_supply ?? 0;
  const circRatio = total > 0 ? circ / total : 1;
  const tokScore = circRatio > 0.7 ? 3  // maioria circulando = pressão menor
    : circRatio > 0.4 ? 9
    : circRatio > 0.2 ? 15
    : 19;

  // --- Unlock (20pts) --- (approx pelo ratio circulante)
  const unlockRisk = circRatio > 0.9 ? 2 : circRatio > 0.6 ? 8 : circRatio > 0.3 ? 14 : 19;

  // --- Segurança (15pts) --- (sem dados de audit, estimativa conservadora)
  const secScore = 10; // desconhecido = risco médio

  // --- Equipe (10pts) ---
  const teamScore = 7; // padrão desconhecido

  // --- Comunidade (10pts) ---
  const twitter = detail?.community_data?.twitter_followers ?? 0;
  const telegram = detail?.community_data?.telegram_channel_user_count ?? 0;
  const commScore = twitter > 500_000 || telegram > 100_000
    ? 1
    : twitter > 50_000
    ? 4
    : twitter > 5_000
    ? 7
    : 9;

  const total_ = liqScore + tokScore + unlockRisk + secScore + teamScore + commScore;
  const nivel: "BAIXO" | "MÉDIO" | "ALTO" | "EXTREMO" =
    total_ <= 25 ? "BAIXO" : total_ <= 50 ? "MÉDIO" : total_ <= 75 ? "ALTO" : "EXTREMO";

  return {
    liquidez: liqScore,
    tokenomics: tokScore,
    unlock: unlockRisk,
    seguranca: secScore,
    equipe: teamScore,
    comunidade: commScore,
    total: total_,
    nivel,
  };
}

// ─── 5. Nota de Utilidade ────────────────────────────────────────────────────

function calcNotaUtilidade(cats: string[], desc: string, mcap: number | null): number {
  let nota = 5;
  const descLower = desc.toLowerCase();
  const catLower = cats.map((c) => c.toLowerCase()).join(" ");

  if (catLower.includes("defi") || catLower.includes("exchange")) nota += 1;
  if (catLower.includes("layer-1") || catLower.includes("layer 1") || catLower.includes("smart contract")) nota += 1.5;
  if (catLower.includes("ai") || catLower.includes("artificial intelligence")) nota += 0.5;
  if (catLower.includes("meme") || catLower.includes("dog") || catLower.includes("cat")) nota -= 2;
  if (descLower.length > 300) nota += 0.3; // projeto com descrição detalhada
  if (mcap && mcap > 1_000_000_000) nota += 0.5; // consolidado no mercado

  return Math.max(1, Math.min(10, Math.round(nota * 10) / 10));
}

// ─── 6. Conclusão Automática ──────────────────────────────────────────────────

function buildConclusao(result: Omit<FundamentalResult, "conclusao" | "timestamp">): string {
  const { score, tokenomics, liquidity, security, community } = result;
  const parts: string[] = [];

  parts.push(`Score de risco ${score.total}/100 (${score.nivel}).`);

  if (liquidity.liquidezTotal && liquidity.liquidezTotal > 1_000_000) {
    parts.push(`Boa liquidez disponível ($${(liquidity.liquidezTotal / 1e6).toFixed(1)}M).`);
  } else if (liquidity.liquidezTotal !== null) {
    parts.push(`Liquidez limitada ($${(liquidity.liquidezTotal / 1000).toFixed(0)}K) — cuidado com slippage.`);
  }

  if (tokenomics.percentCirculating !== null) {
    if (tokenomics.percentCirculating < 30) {
      parts.push(`Apenas ${tokenomics.percentCirculating.toFixed(0)}% do supply está circulando — risco elevado de pressão de venda com futuros unlocks.`);
    } else if (tokenomics.percentCirculating > 80) {
      parts.push(`${tokenomics.percentCirculating.toFixed(0)}% do supply já está circulando — menor risco de diluição.`);
    }
  }

  if (community.twitterFollowers && community.twitterFollowers > 100_000) {
    parts.push(`Comunidade no Twitter ativa (${(community.twitterFollowers / 1000).toFixed(0)}K seguidores).`);
  }

  if (score.nivel === "EXTREMO" || score.nivel === "ALTO") {
    parts.push("ATENÇÃO: Perfil de risco elevado. Faça sua própria pesquisa (DYOR) antes de qualquer exposição.");
  } else if (score.nivel === "BAIXO") {
    parts.push("Projeto apresenta indicadores fundamentais sólidos no contexto cripto.");
  }

  return parts.join(" ");
}

// ─── 7. Função Principal ─────────────────────────────────────────────────────

export async function analyzeFundamentals(query: string): Promise<FundamentalResult> {
  // Passo 1: encontrar o coin pelo query
  const coinRef = await findCoinId(query);
  if (!coinRef) {
    throw new Error(`Moeda "${query}" não encontrada no CoinGecko.`);
  }

  // Passo 2: dados completos em paralelo
  const [detail, dexPairs] = await Promise.all([
    fetchCoinGeckoDetail(coinRef.id),
    fetchDexScreener(coinRef.symbol),
  ]);

  // ─── Extraindo dados ───────────────────────────────────────────

  const md = detail?.market_data;
  const comm = detail?.community_data;
  const links = detail?.links;
  const circ = md?.circulating_supply ?? null;
  const total = md?.total_supply ?? null;
  const max = md?.max_supply ?? null;
  const mcap = md?.market_cap?.usd ?? null;
  const fdv = md?.fully_diluted_valuation?.usd ?? null;
  const vol24h = md?.total_volume?.usd ?? null;

  const tokenomics: TokenomicsData = {
    circulatingSupply: circ,
    totalSupply: total,
    maxSupply: max,
    marketCap: mcap,
    fdv,
    percentCirculating: circ && total ? (circ / total) * 100 : null,
    distribuicao: {
      equipe: "desconhecido",
      investidores: "desconhecido",
      comunidade: "desconhecido",
      liquidez: "desconhecido",
    },
  };

  const totalDexLiq = dexPairs.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);

  const liquidity: LiquidityData = {
    liquidezTotal: totalDexLiq > 0 ? totalDexLiq : null,
    volume24h: vol24h,
    volumeFalsoDetectado: null, // sem heurística de volume falso disponível
    holders: null,
    topHoldersConcentracao: null,
    pares: dexPairs,
  };

  const community: CommunityData = {
    twitterFollowers: comm?.twitter_followers ?? null,
    telegramMembers: comm?.telegram_channel_user_count ?? null,
    redditSubscribers: comm?.reddit_subscribers ?? null,
    scoreEngajamento:
      (comm?.twitter_followers ?? 0) > 500_000 ? 9
      : (comm?.twitter_followers ?? 0) > 50_000 ? 7
      : (comm?.twitter_followers ?? 0) > 5_000 ? 5
      : (comm?.twitter_followers ?? 0) > 0 ? 3
      : 1,
  };

  const team: TeamInfo = {
    status: "desconhecido",
    members: [],
    transparencia: "Desconhecida",
  };

  const security: SecurityData = {
    contratoVerificado: null,
    auditoria: [],
    honeypot: null,
    mintInfinito: null,
    risco: "Desconhecido",
  };

  const categories = detail?.categories ?? [];
  const desc = detail?.description?.en ?? "";
  const notaUtilidade = calcNotaUtilidade(categories, desc, mcap);

  // Vesting: estimativa pelo % circulante
  const percCirc = tokenomics.percentCirculating;
  const vesting: VestingData = {
    percentUnlock60dias: null, // não disponível sem dados de vesting específicos
    risco: percCirc === null
      ? "Desconhecido"
      : percCirc > 70
      ? "Baixo"
      : percCirc > 40
      ? "Médio"
      : "Alto",
    descricao: percCirc !== null
      ? `${percCirc.toFixed(0)}% do supply está circulando. ${percCirc < 30 ? "Grande volume ainda não desbloqueado — atenção a pressão de venda futura." : percCirc > 80 ? "Maioria do supply já foi desbloqueada." : "Desbloqueio em andamento."}`
      : "Dados de vesting não disponíveis.",
  };

  // Score
  const score = calcScore(detail, dexPairs);

  // Contrato
  const platforms = detail?.platforms ?? {};
  const contrato =
    platforms["ethereum"] ??
    platforms["binance-smart-chain"] ??
    platforms["polygon-pos"] ??
    platforms["solana"] ??
    Object.values(platforms)[0] ??
    "desconhecido";

  const blockchain =
    Object.keys(platforms)[0]
      ?.replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase()) ?? "desconhecido";

  const tempResult = {
    token: coinRef.name,
    simbolo: coinRef.symbol.toUpperCase(),
    descricao: desc.replace(/<[^>]*>/g, "").slice(0, 500) || "Sem descrição disponível",
    setor: categories.slice(0, 5),
    notaUtilidade,
    preco: md?.current_price?.usd ?? null,
    change24h: md?.price_change_percentage_24h ?? null,
    logoUrl: detail?.image?.large ?? coinRef.thumb ?? "",
    website: links?.homepage?.[0] ?? "desconhecido",
    whitepaper: links?.whitepaper ?? "desconhecido",
    blockchain,
    contrato,
    dataLancamento: detail?.genesis_date ?? "desconhecido",
    team,
    tokenomics,
    security,
    liquidity,
    community,
    vesting,
    score,
  };

  const conclusao = buildConclusao(tempResult);

  return {
    ...tempResult,
    conclusao,
    timestamp: Date.now(),
  };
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
