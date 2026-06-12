import axios from 'axios';
import * as cheerio from 'cheerio';
import mongoose from 'mongoose';
import { News } from '../models/News.js';
import logger from '../utils/logger.js';

/**
 * Alpha News service
 *
 * Free-source news intelligence layer:
 * - aggregates API/RSS sources;
 * - normalizes metadata;
 * - adds confirmation status and confidence;
 * - creates a conservative PT-BR summary without inventing facts;
 * - persists the latest feed when MongoDB is available.
 */

const SOURCE_CONFIGS = [
  { id: 'cryptocompare', type: 'api', name: 'CryptoCompare', homepage: 'https://www.cryptocompare.com', tier: 'tier1', language: 'en' },
  { id: 'coindesk', type: 'rss', name: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', homepage: 'https://www.coindesk.com', tier: 'tier1', language: 'en' },
  { id: 'cointelegraph', type: 'rss', name: 'CoinTelegraph', url: 'https://cointelegraph.com/rss', homepage: 'https://cointelegraph.com', tier: 'tier1', language: 'en' },
  { id: 'the-block', type: 'rss', name: 'The Block', url: 'https://www.theblock.co/rss.xml', homepage: 'https://www.theblock.co', tier: 'tier1', language: 'en' },
  { id: 'decrypt', type: 'rss', name: 'Decrypt', url: 'https://decrypt.co/feed', homepage: 'https://decrypt.co', tier: 'tier1', language: 'en' },
  { id: 'bitcoin-magazine', type: 'rss', name: 'Bitcoin Magazine', url: 'https://bitcoinmagazine.com/.rss/full/', homepage: 'https://bitcoinmagazine.com', tier: 'tier1', language: 'en' },
  { id: 'cryptoslate', type: 'rss', name: 'CryptoSlate', url: 'https://cryptoslate.com/feed/', homepage: 'https://cryptoslate.com', tier: 'tier2', language: 'en' },
  { id: 'bitcoin-com', type: 'rss', name: 'Bitcoin.com News', url: 'https://news.bitcoin.com/feed/', homepage: 'https://news.bitcoin.com', tier: 'tier2', language: 'en' },
  { id: 'binance-blog', type: 'rss', name: 'Binance Blog', url: 'https://www.binance.com/en/blog/rss', homepage: 'https://www.binance.com/en/blog', tier: 'official', language: 'en' },
  { id: 'coinbase-blog', type: 'rss', name: 'Coinbase Blog', url: 'https://www.coinbase.com/blog/rss.xml', homepage: 'https://www.coinbase.com/blog', tier: 'official', language: 'en' },
  { id: 'kraken-blog', type: 'rss', name: 'Kraken Blog', url: 'https://blog.kraken.com/feed', homepage: 'https://blog.kraken.com', tier: 'official', language: 'en' },
];

const TRUSTED_SOURCE_IDS = new Set(SOURCE_CONFIGS.map(source => source.id));

const ASSET_KEYWORDS = {
  BTC: ['btc', 'bitcoin'],
  ETH: ['eth', 'ethereum'],
  SOL: ['sol', 'solana'],
  BNB: ['bnb', 'binance coin'],
  XRP: ['xrp', 'ripple'],
  ADA: ['ada', 'cardano'],
  AVAX: ['avax', 'avalanche'],
  DOGE: ['doge', 'dogecoin'],
  SHIB: ['shib', 'shiba'],
  PEPE: ['pepe'],
  LINK: ['link', 'chainlink'],
  ARB: ['arb', 'arbitrum'],
  OP: ['op', 'optimism'],
};

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'after', 'before',
  'about', 'over', 'under', 'amid', 'says', 'said', 'will', 'new', 'crypto',
  'bitcoin', 'ethereum', 'market', 'markets', 'price', 'prices', 'update',
]);

const IMPACT_CATEGORIES = {
  war: { score: 10, label: 'Guerra / Conflito Global' },
  conflict: { score: 10, label: 'Conflito Geopolitico' },
  attack: { score: 9, label: 'Ataque / Conflito' },
  invasion: { score: 10, label: 'Invasao Militar' },
  military: { score: 9, label: 'Acao Militar' },
  missile: { score: 9, label: 'Ataque com Misseis' },
  fed: { score: 9, label: 'Decisao do FED' },
  fomc: { score: 9, label: 'Reuniao FOMC' },
  'interest rate': { score: 9, label: 'Taxa de Juros' },
  inflation: { score: 8, label: 'Inflacao' },
  cpi: { score: 8, label: 'Dados de Inflacao (CPI)' },
  regulation: { score: 8, label: 'Regulacao' },
  ban: { score: 8, label: 'Proibicao Regulatoria' },
  sec: { score: 8, label: 'Acao da SEC' },
  lawsuit: { score: 7, label: 'Processo Judicial' },
  etf: { score: 8, label: 'ETF Cripto' },
  approval: { score: 8, label: 'Aprovacao Regulatoria' },
  hack: { score: 7, label: 'Hack / Exploit' },
  exploit: { score: 7, label: 'Exploit de Seguranca' },
  breach: { score: 7, label: 'Violacao de Seguranca' },
  stolen: { score: 7, label: 'Fundos Roubados' },
  liquidation: { score: 7, label: 'Liquidacao em Massa' },
  crash: { score: 8, label: 'Crash de Mercado' },
  collapse: { score: 9, label: 'Colapso' },
  crisis: { score: 8, label: 'Crise Financeira' },
  default: { score: 8, label: 'Default / Calote' },
  blackrock: { score: 7, label: 'Adocao Institucional' },
  fidelity: { score: 7, label: 'Adocao Institucional' },
  institutional: { score: 7, label: 'Adocao Institucional' },
  adoption: { score: 6, label: 'Adocao' },
  partnership: { score: 6, label: 'Parceria Estrategica' },
  acquisition: { score: 6, label: 'Aquisicao' },
  halving: { score: 7, label: 'Halving' },
  whale: { score: 6, label: 'Movimento de Whale' },
  dump: { score: 7, label: 'Dump Massivo' },
};

const BEARISH_WORDS = [
  'war', 'attack', 'conflict', 'ban', 'hack', 'crash', 'collapse',
  'crisis', 'liquidation', 'stolen', 'exploit', 'breach', 'dump',
  'invasion', 'missile', 'military', 'lawsuit', 'default', 'decline',
  'sell', 'bearish', 'fear', 'drop', 'plunge', 'recession',
  'guerra', 'ataque', 'crise', 'proibicao',
];

const BULLISH_WORDS = [
  'etf', 'approval', 'adoption', 'institutional', 'partnership',
  'blackrock', 'fidelity', 'bullish', 'rally', 'surge', 'pump',
  'breakout', 'halving', 'upgrade', 'launch', 'buy',
  'aprovacao', 'adocao', 'parceria',
];

function stripHtml(value = '') {
  return String(value).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function canonicalizeUrl(url = '') {
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    for (const param of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) {
      parsed.searchParams.delete(param);
    }
    return parsed.toString();
  } catch {
    return String(url || '').trim();
  }
}

function safeDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function normalizeText(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractAssets(title = '', description = '') {
  const normalized = normalizeText(`${title} ${description}`);
  const assets = [];
  for (const [symbol, words] of Object.entries(ASSET_KEYWORDS)) {
    const found = words.some(word => {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(normalized);
    });
    if (found) assets.push(symbol);
  }
  return assets;
}

function buildEventKey(item) {
  const words = normalizeText(`${item.title} ${item.description}`)
    .split(' ')
    .filter(word => word.length > 3 && !STOPWORDS.has(word))
    .slice(0, 12);
  return words.slice(0, 8).sort().join('-') || canonicalizeUrl(item.url) || item.title;
}

function getImpactLevel(score) {
  if (score >= 9) return 'CRITICAL';
  if (score >= 7) return 'HIGH';
  if (score >= 4) return 'MEDIUM';
  return 'LOW';
}

function getSentimentPtBr(sentiment) {
  if (sentiment === 'BULLISH') return 'positivo';
  if (sentiment === 'BEARISH') return 'negativo';
  return 'neutro';
}

function getConfirmationStatus(sourceTier, sourceCount) {
  if (sourceTier === 'official') return 'primary_source';
  if (sourceCount >= 2) return 'multi_source_confirmed';
  return 'single_source';
}

function calculateConfidence({ sourceTier, sourceCount, impactScore, publishedAt, hasUrl }) {
  const tierBase = sourceTier === 'official' ? 78 : sourceTier === 'tier1' ? 70 : 58;
  const sourceBonus = Math.min(16, Math.max(0, sourceCount - 1) * 8);
  const impactBonus = Math.min(8, impactScore);
  const ageHours = (Date.now() - new Date(publishedAt).getTime()) / 36e5;
  const agePenalty = ageHours > 72 ? 18 : ageHours > 48 ? 10 : ageHours > 24 ? 4 : 0;
  const urlPenalty = hasUrl ? 0 : 18;
  return clamp(Math.round(tierBase + sourceBonus + impactBonus - agePenalty - urlPenalty), 0, 100);
}

function buildRiskFlags(item, sourceCount) {
  const flags = [];
  const ageHours = (Date.now() - new Date(item.publishedAt).getTime()) / 36e5;
  if (!item.url) flags.push('missing_source_url');
  if (ageHours > 48) flags.push('stale_news');
  if (!TRUSTED_SOURCE_IDS.has(item.source)) flags.push('unknown_source');
  if (sourceCount === 1 && item.impactScore >= 8) flags.push('high_impact_single_source');
  if (/\b(rumor|unconfirmed|reportedly|allegedly)\b/i.test(`${item.title} ${item.description}`)) flags.push('rumor_language');
  return flags;
}

function buildPtBrSummary(item, sourceCount) {
  const title = item.title || 'noticia sem titulo';
  const description = item.description ? ` O resumo original informa: ${item.description}` : '';
  const assets = item.relatedAssets?.length ? ` Ativos citados: ${item.relatedAssets.join(', ')}.` : '';
  const confirmation = sourceCount > 1
    ? ` Evento encontrado em ${sourceCount} fontes distintas.`
    : ' Evento encontrado em uma unica fonte; exige cautela antes de usar como gatilho.';

  return `Alpha News: ${item.sourceName} publicou "${title}".${description} Leitura automatica: impacto ${item.impactCategory}, sentimento ${getSentimentPtBr(item.sentiment)}.${assets}${confirmation}`.slice(0, 650);
}

class NewsService {
  constructor() {
    this.cache = { data: [], timestamp: 0 };
    this.CACHE_TTL = 5 * 60 * 1000;
    this.isUpdating = false;
  }

  analyzeSentiment(title, description) {
    const text = normalizeText(`${title} ${description}`);
    let bullishScore = 0;
    let bearishScore = 0;

    for (const word of BEARISH_WORDS) {
      if (text.includes(word)) bearishScore += 2;
    }
    for (const word of BULLISH_WORDS) {
      if (text.includes(word)) bullishScore += 2;
    }

    if (bearishScore > bullishScore + 2) return 'BEARISH';
    if (bullishScore > bearishScore + 2) return 'BULLISH';
    return 'NEUTRAL';
  }

  scoreImpact(title, description) {
    const text = normalizeText(`${title} ${description}`);
    let maxScore = 0;
    let category = 'Geral';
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
    const level = item.impactScore >= 9 ? 'CRITICAL' : item.impactScore >= 8 ? 'HIGH' : 'MEDIUM';

    return {
      level,
      event: item.title.substring(0, 120),
      impact: item.impactCategory,
      sentiment: item.sentiment,
      suggestedAction: 'CAUTELA',
    };
  }

  enrichConfirmation(item) {
    const sourceCount = Math.max(1, item.confirmedBy?.length || item._confirmedBy || 1);
    const confirmationStatus = getConfirmationStatus(item.sourceTier, sourceCount);
    const confidenceScore = calculateConfidence({
      sourceTier: item.sourceTier,
      sourceCount,
      impactScore: item.impactScore,
      publishedAt: item.publishedAt,
      hasUrl: Boolean(item.url),
    });
    const riskFlags = buildRiskFlags(item, sourceCount);
    const summaryPtBr = buildPtBrSummary(item, sourceCount);
    const impactLevel = getImpactLevel(item.impactScore);
    const canonicalUrl = canonicalizeUrl(item.url);

    return {
      ...item,
      url: canonicalUrl,
      canonicalUrl,
      confirmationStatus,
      confirmation_status: confirmationStatus,
      confidenceScore,
      confidence_score: confidenceScore,
      impactLevel,
      impact_level: impactLevel,
      riskFlags,
      risk_flags: riskFlags,
      summaryPtBr,
      summary_ptbr: summaryPtBr,
      titleOriginal: item.title,
      title_original: item.title,
      titlePtBr: item.title,
      title_ptbr: item.title,
      summaryOriginal: item.description,
      summary_original: item.description,
      source_name: item.sourceName,
      sourceUrl: canonicalUrl,
      source_url: canonicalUrl,
      published_at: item.publishedAt,
      fetched_at: item.fetchedAt,
      languageOriginal: item.languageOriginal || 'en',
      language_original: item.languageOriginal || 'en',
      related_assets: item.relatedAssets || [],
      category: item.impactCategory,
      confirmed_by: item.confirmedBy || [],
      isTranslated: false,
      is_translated: false,
      isAiSummarized: true,
      is_ai_summarized: true,
      isMock: false,
      is_mock: false,
    };
  }

  deduplicate(items) {
    const seen = new Map();

    for (const item of items) {
      const key = buildEventKey(item);
      const existing = seen.get(key);

      if (existing) {
        const sources = new Map((existing.confirmedBy || []).map(source => [source.sourceName, source]));
        sources.set(item.sourceName, {
          sourceName: item.sourceName,
          source: item.source,
          url: item.url,
          publishedAt: item.publishedAt,
        });
        const confirmedBy = Array.from(sources.values());
        if (item.impactScore > existing.impactScore) {
          seen.set(key, { ...item, confirmedBy, _confirmedBy: confirmedBy.length });
        } else {
          existing.confirmedBy = confirmedBy;
          existing._confirmedBy = confirmedBy.length;
        }
      } else {
        seen.set(key, {
          ...item,
          confirmedBy: [{
            sourceName: item.sourceName,
            source: item.source,
            url: item.url,
            publishedAt: item.publishedAt,
          }],
          _confirmedBy: 1,
        });
      }
    }

    return Array.from(seen.values()).map(item => this.enrichConfirmation(item));
  }

  async fetchRSS(source) {
    try {
      const res = await axios.get(source.url, { timeout: 5000 });
      const $ = cheerio.load(res.data, { xmlMode: true });
      const items = [];

      $('item').each((i, el) => {
        if (i >= 15) return;
        const title = stripHtml($(el).find('title').text() || '');
        const description = stripHtml($(el).find('description').text()).substring(0, 350);
        const link = canonicalizeUrl($(el).find('link').text() || '');
        const pubDate = $(el).find('pubDate').text() || new Date().toISOString();

        if (!title) return;
        items.push({
          title,
          description,
          url: link,
          publishedAt: safeDate(pubDate),
          source: source.id,
          sourceName: source.name,
          sourceHomepage: source.homepage,
          sourceTier: source.tier,
          languageOriginal: source.language,
        });
      });

      return items;
    } catch (e) {
      logger.warn(`[Alpha News] RSS ${source.name} failed: ${e.message}`);
      return [];
    }
  }

  async fetchCryptoCompare() {
    const source = SOURCE_CONFIGS.find(item => item.id === 'cryptocompare');
    try {
      const res = await axios.get('https://min-api.cryptocompare.com/data/v2/news/?lang=EN&sortOrder=latest', { timeout: 5000 });
      return (res.data?.Data || []).slice(0, 30).map((n) => ({
        title: stripHtml(n.title || ''),
        description: stripHtml(n.body || '').substring(0, 350),
        url: canonicalizeUrl(n.url || ''),
        publishedAt: n.published_on ? new Date(n.published_on * 1000).toISOString() : new Date().toISOString(),
        source: source.id,
        sourceName: n.source || source.name,
        sourceHomepage: source.homepage,
        sourceTier: source.tier,
        languageOriginal: source.language,
      })).filter(item => item.title);
    } catch (e) {
      logger.warn(`[Alpha News] CryptoCompare failed: ${e.message}`);
      return [];
    }
  }

  async persistNews(items) {
    if (mongoose.connection.readyState !== 1 || !Array.isArray(items) || items.length === 0) return;

    try {
      const operations = items
        .filter(item => item.canonicalUrl)
        .slice(0, 80)
        .map(item => ({
          updateOne: {
            filter: { canonicalUrl: item.canonicalUrl },
            update: { $set: item },
            upsert: true,
          },
        }));

      if (operations.length > 0) {
        await News.bulkWrite(operations, { ordered: false });
      }
    } catch (err) {
      logger.warn(`[Alpha News] Persistencia ignorada: ${err.message}`);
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
        ...SOURCE_CONFIGS
          .filter(source => source.type === 'rss')
          .map(source => this.fetchRSS(source)),
      ]);

      const allRaw = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);

      const processed = allRaw.map((raw, i) => {
        const sentiment = this.analyzeSentiment(raw.title, raw.description);
        const { score, category, keywords } = this.scoreImpact(raw.title, raw.description);
        const relatedAssets = extractAssets(raw.title, raw.description);
        const fetchedAt = new Date().toISOString();
        const item = {
          id: `alpha-news-${raw.source}-${i}-${Date.now()}`,
          ...raw,
          sentiment,
          impactScore: score,
          impactCategory: category,
          keywords,
          relatedAssets,
          fetchedAt,
          alert: null,
          _confirmedBy: 1,
        };
        item.alert = this.generateAlert(item);
        return item;
      });

      const filtered = processed.filter(news => news.impactScore >= 4);
      const result = filtered.length >= 5 ? filtered : processed;
      const deduped = this.deduplicate(result);

      deduped.sort((a, b) => {
        if (b.impactScore !== a.impactScore) return b.impactScore - a.impactScore;
        if (b.confidenceScore !== a.confidenceScore) return b.confidenceScore - a.confidenceScore;
        return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
      });

      this.cache = { data: deduped, timestamp: Date.now() };
      await this.persistNews(deduped);
      return deduped;
    } catch (e) {
      logger.error(`[Alpha News] Error fetching all news: ${e.message}`);
      return this.cache.data;
    } finally {
      this.isUpdating = false;
    }
  }
}

export const newsService = new NewsService();
