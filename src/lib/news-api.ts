// ============================================================
// NEWS INTELLIGENCE ENGINE — Backend-Proxied Monitor
// Resolves CORS and stabilizes news feed for Alpha Spark Scan
// ============================================================

import { getApiBaseUrl } from "./exchange-hub-api";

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
  sourceTier?: "official" | "tier1" | "tier2";
  sourceHomepage?: string;
  canonicalUrl?: string;
  titleOriginal?: string;
  titlePtBr?: string;
  summaryOriginal?: string;
  summaryPtBr?: string;
  sourceUrl?: string;
  fetchedAt?: string;
  languageOriginal?: string;
  relatedAssets?: string[];
  impactLevel?: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  confirmationStatus?: "primary_source" | "multi_source_confirmed" | "single_source" | "unconfirmed" | "rumor";
  confidenceScore?: number;
  confirmedBy?: Array<{
    sourceName: string;
    source: string;
    url: string;
    publishedAt: string;
  }>;
  riskFlags?: string[];
  isTranslated?: boolean;
  isAiSummarized?: boolean;
  isMock?: boolean;
}

export interface NewsAlert {
  level: "CRITICAL" | "HIGH" | "MEDIUM";
  event: string;
  impact: string;
  sentiment: Sentiment;
  suggestedAction: "LONG" | "SHORT" | "CAUTELA";
}

// ---------- Main Fetch & Process ----------

const API_BASE = getApiBaseUrl();

/**
 * Fetches processed news from our own backend proxy.
 * This resolves CORS/Rate limit issues by offloading the fetch to the server.
 */
export async function fetchAllNews(): Promise<NewsItem[]> {
  try {
    const res = await fetch(`${API_BASE}/market/news`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return json.success ? json.data : [];
  } catch (e) {
    console.error("Failed to fetch news from backend:", e);
    return [];
  }
}

// ---------- Auto-refresh ----------

let refreshInterval: ReturnType<typeof setInterval> | null = null;

/**
 * Periodically polls the backend for news updates.
 */
export function startNewsMonitor(callback: (news: NewsItem[]) => void, intervalMs = 60_000) {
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
