import axios from 'axios';
import * as cheerio from 'cheerio';
import logger from '../utils/logger.js';

/**
 * News Intelligence Service
 * Fetches, deduplicates, and analyzes crypto news from multiple sources.
 */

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

const IMPACT_CATEGORIES = {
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

class NewsService {
  constructor() {
    this.cache = { data: [], timestamp: 0 };
    this.CACHE_TTL = 60 * 1000; // 1 min (backend can be more generous)
    this.isUpdating = false;
  }

  analyzeSentiment(title, description) {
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

  scoreImpact(title, description) {
    const text = `${title} ${description}`.toLowerCase();
    let maxScore = 0;
    let category = "Geral";
    const matchedKeywords = [];

    for (const [keyword, info] of Object.entries(IMPACT_CATEGORIES)) {
      if (text.includes(keyword)) {
        matchedKeywords.push(keyword);
        if (info.score > maxScore) {
          maxScore = info.score;
          category = info.label;
        }
      }
    }

    if (matchedKeywords.length >= 3) maxScore = Math.min(maxScore + 1, 10);
    return { score: maxScore, category, keywords: matchedKeywords };
  }

  generateAlert(item) {
    if (item.impactScore < 7) return null;
    const level = item.impactScore >= 9 ? "CRITICAL" : item.impactScore >= 8 ? "HIGH" : "MEDIUM";
    let suggestedAction = "CAUTELA";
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

  deduplicate(items) {
    const seen = new Map();
    for (const item of items) {
      const key = item.title.toLowerCase().replace(/[^a-z0-9\s]/g, "").split(/\s+/).slice(0, 6).join(" ");
      const existing = seen.get(key);
      if (existing) {
        existing._confirmedBy += 1;
        if (item.impactScore > existing.impactScore) {
          seen.set(key, { ...item, _confirmedBy: existing._confirmedBy });
        }
      } else {
        seen.set(key, item);
      }
    }
    return Array.from(seen.values());
  }

  async fetchRSS(url, sourceName) {
    try {
      const res = await axios.get(url, { timeout: 5000 });
      const $ = cheerio.load(res.data, { xmlMode: true });
      const items = [];
      
      $('item').each((i, el) => {
        if (i >= 15) return;
        const title = $(el).find('title').text() || "";
        const description = $(el).find('description').text().replace(/<[^>]*>/g, "").substring(0, 300) || "";
        const link = $(el).find('link').text() || "";
        const pubDate = $(el).find('pubDate').text() || new Date().toISOString();
        
        items.push({
          title,
          description,
          url: link,
          publishedAt: pubDate,
          source: sourceName.toLowerCase().replace(/\s/g, "-"),
          sourceName,
        });
      });
      return items;
    } catch (e) {
      logger.warn(`[News] RSS ${sourceName} failed: ${e.message}`);
      return [];
    }
  }

  async fetchCryptoCompare() {
    try {
      const res = await axios.get("https://min-api.cryptocompare.com/data/v2/news/?lang=EN&sortOrder=latest", { timeout: 5000 });
      return (res.data?.Data || []).slice(0, 30).map((n) => ({
        title: n.title || "",
        description: n.body?.substring(0, 300) || "",
        url: n.url || "",
        publishedAt: n.published_on ? new Date(n.published_on * 1000).toISOString() : new Date().toISOString(),
        source: "cryptocompare",
        sourceName: n.source || "CryptoCompare",
      }));
    } catch (e) {
      logger.warn(`[News] CryptoCompare failed: ${e.message}`);
      return [];
    }
  }

  async fetchAll() {
    if (Date.now() - this.cache.timestamp < this.CACHE_TTL && this.cache.data.length > 0) {
      return this.cache.data;
    }

    if (this.isUpdating) return this.cache.data;
    this.isUpdating = true;

    try {
      const results = await Promise.allSettled([
        this.fetchCryptoCompare(),
        this.fetchRSS("https://www.coindesk.com/arc/outboundfeeds/rss/", "CoinDesk"),
        this.fetchRSS("https://cointelegraph.com/rss", "CoinTelegraph"),
        this.fetchRSS("https://bitcoinmagazine.com/.rss/full/", "Bitcoin Magazine"),
        this.fetchRSS("https://decrypt.co/feed", "Decrypt"),
      ]);

      const allRaw = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
      
      const processed = allRaw.map((raw, i) => {
        const sentiment = this.analyzeSentiment(raw.title, raw.description);
        const { score, category, keywords } = this.scoreImpact(raw.title, raw.description);
        const item = {
          id: `news-${raw.source}-${i}-${Date.now()}`,
          ...raw,
          sentiment,
          impactScore: score,
          impactCategory: category,
          keywords,
          alert: null,
          _confirmedBy: 1,
        };
        item.alert = this.generateAlert(item);
        return item;
      });

      const filtered = processed.filter(n => n.impactScore >= 4);
      const result = filtered.length >= 5 ? filtered : processed;
      const deduped = this.deduplicate(result);

      deduped.sort((a, b) => {
        if (b.impactScore !== a.impactScore) return b.impactScore - a.impactScore;
        return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
      });

      this.cache = { data: deduped, timestamp: Date.now() };
      return deduped;
    } catch (e) {
      logger.error(`[News] Error fetching all news: ${e.message}`);
      return this.cache.data;
    } finally {
      this.isUpdating = false;
    }
  }
}

export const newsService = new NewsService();
