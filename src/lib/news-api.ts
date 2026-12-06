// ============================================================
// NEWS INTELLIGENCE ENGINE — Backend-Proxied Monitor
// Resolves CORS and stabilizes news feed for Nexus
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
  publishedAtEstimated?: boolean;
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
export interface NewsStatus { status: 'ok' | 'partial' | 'failed' | 'unknown'; failedSources: string[]; lastSuccessfulCollectionAt: string | null }
async function fetchNewsStrict(): Promise<{ items: NewsItem[]; status: NewsStatus }> {
    const res = await fetch(`${API_BASE}/market/news`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json.success || !Array.isArray(json.data)) throw new Error('Resposta de notícias inválida');
    const raw = json.meta || {};
    return { items: json.data, status: { status: ['ok', 'partial', 'failed'].includes(raw.status) ? raw.status : 'unknown', failedSources: Array.isArray(raw.failedSources) ? raw.failedSources.filter((v: unknown) => typeof v === 'string') : [], lastSuccessfulCollectionAt: typeof raw.lastSuccessfulCollectionAt === 'string' ? raw.lastSuccessfulCollectionAt : null } };
}

export async function fetchAllNews(): Promise<NewsItem[]> {
  try {
    return (await fetchNewsStrict()).items;
  } catch (e) {
    console.error("Failed to fetch news from backend:", e);
    return [];
  }
}

// ---------- Auto-refresh ----------

/**
 * Periodically polls the backend for news updates.
 */
export function startNewsMonitor(callback: (news: NewsItem[], status: NewsStatus) => void, intervalMs = 60_000, onError?: () => void) {
  let active = true;
  let pending = false;
  const refresh = async () => {
    if (!active || pending || document.hidden) return;
    pending = true;
    try { const result = await fetchNewsStrict(); if (active) callback(result.items, result.status); }
    catch { if (active) onError?.(); }
    finally { pending = false; }
  };
  void refresh();
  const timer = setInterval(() => void refresh(), intervalMs);
  const onVisibility = () => { if (!document.hidden) void refresh(); };
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    active = false;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibility);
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
