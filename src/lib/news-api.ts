// ============================================================
// NEWS INTELLIGENCE ENGINE — Multi-source crypto news monitor
// with sentiment analysis, impact scoring & alert generation
// ============================================================

// ---------- Types ----------

export type Sentiment = "BULLISH" | "BEARISH" | "NEUTRAL";

export interface NewsItem {
  id: string;
  title: string;
  description: string;
  source: string;
  sourceName: string;
  url: string;
  publishedAt: string;
  sentiment: Sentiment;
  impactScore: number;        // 0-10
  impactCategory: string;
  keywords: string[];
  alert: NewsAlert | null;
  _confirmedBy: number;       // how many sources reported same event
}

export interface NewsAlert {
  level: "CRITICAL" | "HIGH" | "MEDIUM";
  event: string;
  impact: string;
  sentiment: Sentiment;
  suggestedAction: "LONG" | "SHORT" | "CAUTELA";
}

export interface NewsMonitorState {
  news: NewsItem[];
  alerts: NewsAlert[];
  lastUpdated: Date | null;
  isLoading: boolean;
  error: string | null;
  sourceStatus: Record<string, boolean>;
}

// ---------- Constants ----------

const HIGH_IMPACT_KEYWORDS = [
  "war", "attack", "conflict", "missile", "invasion", "military",
  "fed", "interest rate", "inflation", "cpi", "fomc",
  "regulation", "ban", "sec", "lawsuit",
  "etf", "approval", "spot etf",
  "hack", "exploit", "breach", "stolen",
  "liquidation", "crash", "collapse",
  "crisis", "bank collapse", "default",
  "adoption", "institutional", "blackrock", "fidelity",
  "partnership", "acquisition",
  "halving", "whale", "dump",
  "guerra", "ataque", "regulação", "inflação", "crise",
];

const IMPACT_CATEGORIES: Record<string, { score: number; label: string }> = {
  war:           { score: 10, label: "Guerra / Conflito Global" },
  conflict:      { score: 10, label: "Conflito Geopolítico" },
  attack:        { score: 9,  label: "Ataque / Conflito" },
  invasion:      { score: 10, label: "Invasão Militar" },
  military:      { score: 9,  label: "Ação Militar" },
  missile:       { score: 9,  label: "Ataque com Mísseis" },
  fed:           { score: 9,  label: "Decisão do FED" },
  fomc:          { score: 9,  label: "Reunião FOMC" },
  "interest rate": { score: 9, label: "Taxa de Juros" },
  inflation:     { score: 8,  label: "Inflação" },
  cpi:           { score: 8,  label: "Dados de Inflação (CPI)" },
  regulation:    { score: 8,  label: "Regulação" },
  ban:           { score: 8,  label: "Proibição Regulatória" },
  sec:           { score: 8,  label: "Ação da SEC" },
  lawsuit:       { score: 7,  label: "Processo Judicial" },
  etf:           { score: 8,  label: "ETF Cripto" },
  approval:      { score: 8,  label: "Aprovação Regulatória" },
  hack:          { score: 7,  label: "Hack / Exploit" },
  exploit:       { score: 7,  label: "Exploit de Segurança" },
  breach:        { score: 7,  label: "Violação de Segurança" },
  stolen:        { score: 7,  label: "Fundos Roubados" },
  liquidation:   { score: 7,  label: "Liquidação em Massa" },
  crash:         { score: 8,  label: "Crash de Mercado" },
  collapse:      { score: 9,  label: "Colapso" },
  crisis:        { score: 8,  label: "Crise Financeira" },
  default:       { score: 8,  label: "Default / Calote" },
  blackrock:     { score: 7,  label: "Adoção Institucional" },
  fidelity:      { score: 7,  label: "Adoção Institucional" },
  institutional: { score: 7,  label: "Adoção Institucional" },
  adoption:      { score: 6,  label: "Adoção" },
  partnership:   { score: 6,  label: "Parceria Estratégica" },
  acquisition:   { score: 6,  label: "Aquisição" },
  halving:       { score: 7,  label: "Halving" },
  whale:         { score: 6,  label: "Movimento de Whale" },
  dump:          { score: 7,  label: "Dump Massivo" },
};

const BEARISH_WORDS = [
  "war", "attack", "conflict", "ban", "hack", "crash", "collapse",
  "crisis", "liquidation", "stolen", "exploit", "breach", "dump",
  "invasion", "missile", "military", "lawsuit", "default", "decline",
  "sell", "bearish", "fear", "drop", "plunge", "recession",
  "guerra", "ataque", "crise", "proibição",
];

const BULLISH_WORDS = [
  "etf", "approval", "adoption", "institutional", "partnership",
  "blackrock", "fidelity", "bullish", "rally", "surge", "pump",
  "breakout", "halving", "upgrade", "launch", "buy",
  "aprovação", "adoção", "parceria",
];

// ---------- Sentiment Analysis ----------

function analyzeSentiment(title: string, description: string): Sentiment {
  const text = `${title} ${description}`.toLowerCase();
  let bullishScore = 0;
  let bearishScore = 0;

  for (const word of BEARISH_WORDS) {
    if (text.includes(word)) bearishScore += 2;
  }
  for (const word of BULLISH_WORDS) {
    if (text.includes(word)) bullishScore += 2;
  }

  if (bearishScore > bullishScore + 2) return "BEARISH";
  if (bullishScore > bearishScore + 2) return "BULLISH";
  return "NEUTRAL";
}

// ---------- Impact Scoring ----------

function scoreImpact(title: string, description: string): { score: number; category: string; keywords: string[] } {
  const text = `${title} ${description}`.toLowerCase();
  let maxScore = 0;
  let category = "Geral";
  const matchedKeywords: string[] = [];

  for (const [keyword, info] of Object.entries(IMPACT_CATEGORIES)) {
    if (text.includes(keyword)) {
      matchedKeywords.push(keyword);
      if (info.score > maxScore) {
        maxScore = info.score;
        category = info.label;
      }
    }
  }

  // Boost if multiple high-impact keywords found
  if (matchedKeywords.length >= 3) maxScore = Math.min(maxScore + 1, 10);

  return { score: maxScore, category, keywords: matchedKeywords };
}

// ---------- Alert Generation ----------

function generateAlert(item: NewsItem): NewsAlert | null {
  if (item.impactScore < 7) return null;

  const level = item.impactScore >= 9 ? "CRITICAL" : item.impactScore >= 8 ? "HIGH" : "MEDIUM";

  let suggestedAction: "LONG" | "SHORT" | "CAUTELA" = "CAUTELA";
  if (item.sentiment === "BEARISH" && item.impactScore >= 8) suggestedAction = "SHORT";
  if (item.sentiment === "BULLISH" && item.impactScore >= 8) suggestedAction = "LONG";

  return {
    level,
    event: item.title.substring(0, 120),
    impact: item.impactCategory,
    sentiment: item.sentiment,
    suggestedAction,
  };
}

// ---------- Deduplication ----------

function deduplicateNews(items: NewsItem[]): NewsItem[] {
  const seen = new Map<string, NewsItem>();

  for (const item of items) {
    // Normalize title for dedup
    const key = item.title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .slice(0, 6)
      .join(" ");

    const existing = seen.get(key);
    if (existing) {
      existing._confirmedBy += 1;
      // Keep higher impact
      if (item.impactScore > existing.impactScore) {
        seen.set(key, { ...item, _confirmedBy: existing._confirmedBy });
      }
    } else {
      seen.set(key, item);
    }
  }

  return Array.from(seen.values());
}

// ---------- Free API Sources ----------

interface RawNews {
  title: string;
  description: string;
  url: string;
  publishedAt: string;
  source: string;
  sourceName: string;
}

async function fetchCryptoCompareNews(): Promise<RawNews[]> {
  try {
    const res = await fetch(
      "https://min-api.cryptocompare.com/data/v2/news/?lang=EN&sortOrder=latest"
    );
    if (!res.ok) throw new Error(`CryptoCompare: ${res.status}`);
    const data = await res.json();
    return (data.Data || []).slice(0, 30).map((n: any) => ({
      title: n.title || "",
      description: n.body?.substring(0, 300) || "",
      url: n.url || n.guid || "",
      publishedAt: n.published_on
        ? new Date(n.published_on * 1000).toISOString()
        : new Date().toISOString(),
      source: "cryptocompare",
      sourceName: n.source || "CryptoCompare",
    }));
  } catch (e) {
    console.warn("CryptoCompare fetch failed:", e);
    return [];
  }
}

async function fetchCoinGeckoNews(): Promise<RawNews[]> {
  try {
    // CoinGecko status updates as pseudo-news
    const res = await fetch(
      "https://api.coingecko.com/api/v3/status_updates?per_page=20"
    );
    if (!res.ok) throw new Error(`CoinGecko News: ${res.status}`);
    const data = await res.json();
    return (data.status_updates || []).map((u: any) => ({
      title: u.project?.name
        ? `${u.project.name}: ${u.user_title || "Update"}`
        : u.user_title || "CoinGecko Update",
      description: u.description?.substring(0, 300) || "",
      url: u.project?.id
        ? `https://www.coingecko.com/en/coins/${u.project.id}`
        : "https://www.coingecko.com",
      publishedAt: u.created_at || new Date().toISOString(),
      source: "coingecko",
      sourceName: "CoinGecko",
    }));
  } catch (e) {
    console.warn("CoinGecko news failed:", e);
    return [];
  }
}

async function fetchRSSviaPubAPI(feed: string, sourceName: string): Promise<RawNews[]> {
  try {
    // Use rss2json public API
    const res = await fetch(
      `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feed)}`
    );
    if (!res.ok) throw new Error(`RSS ${sourceName}: ${res.status}`);
    const data = await res.json();
    return (data.items || []).slice(0, 15).map((item: any) => ({
      title: item.title || "",
      description: (item.description || "").replace(/<[^>]*>/g, "").substring(0, 300),
      url: item.link || "",
      publishedAt: item.pubDate || new Date().toISOString(),
      source: sourceName.toLowerCase().replace(/\s/g, "-"),
      sourceName,
    }));
  } catch (e) {
    console.warn(`RSS ${sourceName} failed:`, e);
    return [];
  }
}

// ---------- Main Fetch & Process ----------

const NEWS_CACHE: { data: NewsItem[]; timestamp: number } = { data: [], timestamp: 0 };
const CACHE_TTL = 30_000; // 30s

export async function fetchAllNews(): Promise<NewsItem[]> {
  // Return cache if fresh
  if (Date.now() - NEWS_CACHE.timestamp < CACHE_TTL && NEWS_CACHE.data.length > 0) {
    return NEWS_CACHE.data;
  }

  // Fetch from all sources in parallel
  const [
    cryptoCompare,
    coinGecko,
    coindesk,
    cointelegraph,
    bitcoinMag,
    decrypt,
  ] = await Promise.allSettled([
    fetchCryptoCompareNews(),
    fetchCoinGeckoNews(),
    fetchRSSviaPubAPI("https://www.coindesk.com/arc/outboundfeeds/rss/", "CoinDesk"),
    fetchRSSviaPubAPI("https://cointelegraph.com/rss", "CoinTelegraph"),
    fetchRSSviaPubAPI("https://bitcoinmagazine.com/.rss/full/", "Bitcoin Magazine"),
    fetchRSSviaPubAPI("https://decrypt.co/feed", "Decrypt"),
  ]);

  const allRaw: RawNews[] = [
    ...(cryptoCompare.status === "fulfilled" ? cryptoCompare.value : []),
    ...(coinGecko.status === "fulfilled" ? coinGecko.value : []),
    ...(coindesk.status === "fulfilled" ? coindesk.value : []),
    ...(cointelegraph.status === "fulfilled" ? cointelegraph.value : []),
    ...(bitcoinMag.status === "fulfilled" ? bitcoinMag.value : []),
    ...(decrypt.status === "fulfilled" ? decrypt.value : []),
  ];

  // Process each item
  const processed: NewsItem[] = allRaw.map((raw, i) => {
    const sentiment = analyzeSentiment(raw.title, raw.description);
    const { score, category, keywords } = scoreImpact(raw.title, raw.description);

    const item: NewsItem = {
      id: `news-${raw.source}-${i}-${Date.now()}`,
      title: raw.title,
      description: raw.description,
      source: raw.source,
      sourceName: raw.sourceName,
      url: raw.url,
      publishedAt: raw.publishedAt,
      sentiment,
      impactScore: score,
      impactCategory: category,
      keywords,
      alert: null,
      _confirmedBy: 1,
    };

    item.alert = generateAlert(item);
    return item;
  });

  // Filter: only high-impact news (score >= 4) OR keep all if very few
  const filtered = processed.filter((n) => n.impactScore >= 4);
  const result = filtered.length >= 5 ? filtered : processed;

  // Deduplicate
  const deduped = deduplicateNews(result);

  // Sort by impact score desc, then date
  deduped.sort((a, b) => {
    if (b.impactScore !== a.impactScore) return b.impactScore - a.impactScore;
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });

  // Cache
  NEWS_CACHE.data = deduped;
  NEWS_CACHE.timestamp = Date.now();

  return deduped;
}

// ---------- Auto-refresh ----------

let refreshInterval: ReturnType<typeof setInterval> | null = null;

export function startNewsMonitor(callback: (news: NewsItem[]) => void, intervalMs = 30_000) {
  // Initial fetch
  fetchAllNews().then(callback);

  // Periodic refresh
  refreshInterval = setInterval(async () => {
    const news = await fetchAllNews();
    callback(news);
  }, intervalMs);

  return () => {
    if (refreshInterval) clearInterval(refreshInterval);
  };
}

// ---------- Utility ----------

export function getActiveAlerts(news: NewsItem[]): NewsAlert[] {
  return news
    .filter((n) => n.alert !== null)
    .map((n) => n.alert!)
    .sort((a, b) => {
      const levelOrder = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
      return levelOrder[a.level] - levelOrder[b.level];
    });
}

export function getSourceStats(news: NewsItem[]): Record<string, number> {
  const stats: Record<string, number> = {};
  for (const n of news) {
    stats[n.sourceName] = (stats[n.sourceName] || 0) + 1;
  }
  return stats;
}
