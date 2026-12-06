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
  { id: 'cryptocompare', type: 'api', name: 'CryptoCompare', homepage: 'https://www.cryptocompare.com', tier: 'tier1', language: 'en', category: 'crypto_news' },
  { id: 'coindesk', type: 'rss', name: 'CoinDesk', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', homepage: 'https://www.coindesk.com', tier: 'tier1', language: 'en', category: 'crypto_news' },
  { id: 'cointelegraph', type: 'rss', name: 'CoinTelegraph', url: 'https://cointelegraph.com/rss', homepage: 'https://cointelegraph.com', tier: 'tier1', language: 'en', category: 'crypto_news' },
  { id: 'the-block', type: 'rss', name: 'The Block', url: 'https://www.theblock.co/rss.xml', homepage: 'https://www.theblock.co', tier: 'tier1', language: 'en', category: 'crypto_news' },
  { id: 'decrypt', type: 'rss', name: 'Decrypt', url: 'https://decrypt.co/feed', homepage: 'https://decrypt.co', tier: 'tier1', language: 'en', category: 'crypto_news' },
  { id: 'bitcoin-magazine', type: 'rss', name: 'Bitcoin Magazine', url: 'https://bitcoinmagazine.com/.rss/full/', homepage: 'https://bitcoinmagazine.com', tier: 'tier1', language: 'en', category: 'crypto_news' },
  { id: 'cryptoslate', type: 'rss', name: 'CryptoSlate', url: 'https://cryptoslate.com/feed/', homepage: 'https://cryptoslate.com', tier: 'tier2', language: 'en', category: 'crypto_news' },
  { id: 'bitcoin-com', type: 'rss', name: 'Bitcoin.com News', url: 'https://news.bitcoin.com/feed/', homepage: 'https://news.bitcoin.com', tier: 'tier2', language: 'en', category: 'crypto_news' },
  { id: 'binance-blog', type: 'rss', name: 'Binance Blog', url: 'https://www.binance.com/en/blog/rss', homepage: 'https://www.binance.com/en/blog', tier: 'official', language: 'en', category: 'exchange_official' },
  { id: 'coinbase-blog', type: 'rss', name: 'Coinbase Blog', url: 'https://www.coinbase.com/blog/rss.xml', homepage: 'https://www.coinbase.com/blog', tier: 'official', language: 'en', category: 'exchange_official' },
  { id: 'kraken-blog', type: 'rss', name: 'Kraken Blog', url: 'https://blog.kraken.com/feed', homepage: 'https://blog.kraken.com', tier: 'official', language: 'en', category: 'exchange_official' },
  
  // Novas Fontes Cripto Tier1
  { id: 'blockworks', type: 'rss', name: 'Blockworks', url: 'https://blockworks.co/feed', homepage: 'https://blockworks.co', tier: 'tier1', language: 'en', category: 'crypto_news' },
  { id: 'dl-news', type: 'rss', name: 'DL News', url: 'https://www.dlnews.com/feed', homepage: 'https://www.dlnews.com', tier: 'tier1', language: 'en', category: 'crypto_news' },
  { id: 'crypto-briefing', type: 'rss', name: 'Crypto Briefing', url: 'https://cryptobriefing.com/feed', homepage: 'https://cryptobriefing.com', tier: 'tier1', language: 'en', category: 'crypto_news' },
  
  // Novas Fontes Regulatórias e Macro Oficiais
  { id: 'sec-news', type: 'rss', name: 'SEC Press Releases', url: 'https://www.sec.gov/news/pressreleases.rss', homepage: 'https://www.sec.gov', tier: 'official', language: 'en', category: 'regulatory_official' },
  { id: 'cftc-news', type: 'rss', name: 'CFTC Press Releases', url: 'https://www.cftc.gov/PressRoom/PressReleases/rss.xml', homepage: 'https://www.cftc.gov', tier: 'official', language: 'en', category: 'regulatory_official' },
  { id: 'fed-news', type: 'rss', name: 'Federal Reserve Press Releases', url: 'https://www.federalreserve.gov/feeds/press_all.xml', homepage: 'https://www.federalreserve.gov', tier: 'official', language: 'en', category: 'macro_official' },
  
  // Novas Fontes de Segurança / Hacks
  { id: 'rekt-news', type: 'rss', name: 'Rekt News', url: 'https://rekt.news/feed.xml', homepage: 'https://rekt.news', tier: 'tier1', language: 'en', category: 'security' },
  
  // Novas Fontes de Ecossistemas
  { id: 'ethereum-foundation', type: 'rss', name: 'Ethereum Foundation Blog', url: 'https://blog.ethereum.org/feed.xml', homepage: 'https://blog.ethereum.org', tier: 'official', language: 'en', category: 'ecosystem_official' }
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
  listing: { score: 6, label: 'Listagem de Exchange' },
  list: { score: 6, label: 'Listagem de Exchange' },
  delisting: { score: 6, label: 'Delistagem de Exchange' },
  delist: { score: 6, label: 'Delistagem de Exchange' },
  launchpool: { score: 6, label: 'Listagem de Exchange' },
  upgrade: { score: 6, label: 'Atualizacao de Rede' },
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

const EVENT_TYPE_LABELS = {
  REGULATION: 'Regulação',
  ETF: 'ETF Cripto',
  MACRO: 'Macroeconomia',
  SECURITY: 'Segurança / Hack',
  EXCHANGE_LISTING: 'Listagem de Exchange',
  EXCHANGE_DELISTING: 'Delistagem de Exchange',
  INSTITUTIONAL: 'Institucional',
  ECOSYSTEM: 'Ecossistema / Atualização',
  ONCHAIN: 'Dados Onchain',
  LIQUIDATION: 'Liquidação de Mercado',
  GEOPOLITICAL: 'Geopolítico',
  GENERAL: 'Geral'
};

function classifyNewsEventType(item) {
  const text = `${item.title || ''} ${item.description || ''} ${item.impactCategory || ''}`.toLowerCase();
  
  if (/\b(etf|blackrock|fidelity|sec filing|spot etf|etfs)\b/i.test(text)) {
    return 'ETF';
  }
  if (/\b(sec|lawsuit|regulation|ban|regulatory|enforcement|proibicao|processo|judicial|regulacao)\b/i.test(text)) {
    return 'REGULATION';
  }
  if (/\b(fed|fomc|cpi|inflation|interest rate|rates|cut|hike|taxa de juros|inflacao)\b/i.test(text)) {
    return 'MACRO';
  }
  if (/\b(hack|exploit|breach|stolen|funds stolen|security breach|rug pull|drainer|phishing|attack|ataque|vulnerabilidade)\b/i.test(text)) {
    return 'SECURITY';
  }
  if (/\b(listing|launchpool|new listing|listagem|novas listagens)\b/i.test(text)) {
    return 'EXCHANGE_LISTING';
  }
  if (/\b(delisting|removed|delistada|remocao)\b/i.test(text)) {
    return 'EXCHANGE_DELISTING';
  }
  if (/\b(liquidation|open interest|leverage|margin call|long squeeze|short squeeze|liquidacao)\b/i.test(text)) {
    return 'LIQUIDATION';
  }
  if (/\b(war|missile|conflict|geopolitical|invasion|military|guerra|conflito|tensao)\b/i.test(text)) {
    return 'GEOPOLITICAL';
  }
  if (/\b(upgrade|mainnet|outage|governance|hard fork|fork|proposal|tokenomics|voto|atualizacao|parada)\b/i.test(text)) {
    return 'ECOSYSTEM';
  }
  if (item.sourceCategory === 'security' || item.sourceCategory === 'onchain') {
    return 'ONCHAIN';
  }
  
  return 'GENERAL';
}

function calculateMarketMoverScore(item) {
  let score = 0;

  // impacto bruto
  score += Number(item.impactScore || 0) * 5.5;

  // confiança
  score += Number(item.confidenceScore || 0) * 0.20;

  // fonte
  if (item.sourceTier === 'official') score += 12;
  else if (item.sourceTier === 'tier1') score += 8;
  else if (item.sourceTier === 'tier2') score += 3;
  else if (item.sourceTier === 'watchlist') score -= 8;

  // confirmação
  if (item.confirmationStatus === 'multi_source_confirmed') score += 12;
  else if (item.confirmationStatus === 'primary_source') score += 10;
  else if (item.confirmationStatus === 'single_source') score += 0;
  else if (item.confirmationStatus === 'unconfirmed') score -= 12;
  else if (item.confirmationStatus === 'rumor') score -= 25;

  // recência
  const ageHours = (Date.now() - new Date(item.publishedAt).getTime()) / 36e5;
  if (ageHours <= 1) score += 12;
  else if (ageHours <= 3) score += 9;
  else if (ageHours <= 6) score += 6;
  else if (ageHours <= 12) score += 3;
  else if (ageHours > 24) score -= 8;
  else if (ageHours > 48) score -= 20;

  // tipo de evento
  if (['MACRO', 'REGULATION', 'ETF', 'SECURITY', 'GEOPOLITICAL'].includes(item.eventType)) score += 12;
  else if (['EXCHANGE_LISTING', 'EXCHANGE_DELISTING', 'INSTITUTIONAL', 'LIQUIDATION'].includes(item.eventType)) score += 8;
  else if (['ECOSYSTEM', 'ONCHAIN'].includes(item.eventType)) score += 5;

  // ativos relacionados
  const assets = item.relatedAssets || [];
  if (assets.includes('BTC')) score += 8;
  if (assets.includes('ETH')) score += 7;
  if (assets.some(a => ['SOL', 'BNB', 'XRP', 'ADA', 'AVAX', 'LINK'].includes(a))) score += 4;
  if (assets.length >= 3) score += 2;

  // penalidades
  const flags = item.riskFlags || [];
  if (flags.includes('missing_source_url')) score -= 20;
  if (flags.includes('unknown_source')) score -= 20;
  if (flags.includes('rumor_language')) score -= 25;
  if (flags.includes('high_impact_single_source')) score -= 10;
  if (flags.includes('stale_news')) score -= 15;

  return Math.max(0, Math.min(100, Math.round(score)));
}

function isEligibleForOverview(item) {
  if (!item.publishedAt || Number.isNaN(new Date(item.publishedAt).getTime())) return false;
  
  const ageHours = (Date.now() - new Date(item.publishedAt).getTime()) / 36e5;
  if (ageHours > 48) return false;
  
  if (!item.url || typeof item.url !== 'string' || item.url.trim() === '') return false;
  if (item.isMock === true) return false;
  
  const scorePasses = (item.impactScore >= 7) || (item.marketMoverScore >= 70);
  if (!scorePasses) return false;
  
  if (!(item.confidenceScore >= 60)) return false;
  
  const flags = item.riskFlags || [];
  if (flags.includes('missing_source_url')) return false;
  if (flags.includes('unknown_source')) return false;
  
  const isCriticalRumorAllowed = ['SECURITY', 'REGULATION', 'MACRO'].includes(item.eventType) && 
                                 ['official', 'tier1'].includes(item.sourceTier);
  if (flags.includes('rumor_language') && !isCriticalRumorAllowed) return false;
  
  const isSingleSource = item.confirmationStatus === 'single_source';
  if (isSingleSource) {
    const isOfficial = item.sourceTier === 'official';
    const isStrongTier1 = item.sourceTier === 'tier1' && item.impactScore >= 8 && item.confidenceScore >= 75;
    const hasAnyRisks = flags.includes('rumor_language') || flags.includes('missing_source_url') || flags.includes('unknown_source');
    
    if (!(isOfficial || isStrongTier1) || hasAnyRisks) {
      return false;
    }
  }
  
  if (item.sourceTier === 'watchlist' && item.confirmationStatus !== 'multi_source_confirmed') {
    return false;
  }
  
  return true;
}

function getOverviewTierRank(tier) {
  if (tier === 'official') return 4;
  if (tier === 'tier1') return 3;
  if (tier === 'tier2') return 2;
  return 1;
}

function getOverviewConfirmationRank(status) {
  if (status === 'multi_source_confirmed') return 3;
  if (status === 'primary_source') return 2;
  return 1;
}

function diversifyOverviewNews(items, limit = 3) {
  const sorted = [...items].sort((a, b) => {
    if (b.marketMoverScore !== a.marketMoverScore) {
      return b.marketMoverScore - a.marketMoverScore;
    }
    if (b.overviewImportanceScore !== a.overviewImportanceScore) {
      return b.overviewImportanceScore - a.overviewImportanceScore;
    }
    const aConf = getOverviewConfirmationRank(a.confirmationStatus);
    const bConf = getOverviewConfirmationRank(b.confirmationStatus);
    if (bConf !== aConf) return bConf - aConf;
    
    const aTier = getOverviewTierRank(a.sourceTier);
    const bTier = getOverviewTierRank(b.sourceTier);
    if (bTier !== aTier) return bTier - aTier;
    
    if (b.confidenceScore !== a.confidenceScore) {
      return b.confidenceScore - a.confidenceScore;
    }
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });

  const selected = [];
  const seenUrls = new Set();
  const seenEventKeys = new Set();
  const seenTypes = new Set();
  const assetCount = {};

  for (const item of sorted) {
    if (selected.length >= limit) break;
    if (item.url && seenUrls.has(item.url)) continue;
    if (item.eventKey && seenEventKeys.has(item.eventKey)) continue;

    const isHighMover = item.marketMoverScore >= 90 || item.overviewImportanceScore >= 90;
    if (seenTypes.has(item.eventType) && !isHighMover) continue;

    const assets = item.relatedAssets || [];
    let exceedsAssetLimit = false;
    for (const asset of assets) {
      if (assetCount[asset] >= 2) {
        exceedsAssetLimit = true;
        break;
      }
    }
    if (exceedsAssetLimit) continue;

    selected.push(item);
    if (item.url) seenUrls.add(item.url);
    if (item.eventKey) seenEventKeys.add(item.eventKey);
    seenTypes.add(item.eventType);
    for (const asset of assets) {
      assetCount[asset] = (assetCount[asset] || 0) + 1;
    }
  }

  if (selected.length < limit) {
    for (const item of sorted) {
      if (selected.length >= limit) break;
      if (selected.some(s => s.id === item.id)) continue;
      if (item.url && seenUrls.has(item.url)) continue;
      if (item.eventKey && seenEventKeys.has(item.eventKey)) continue;

      selected.push(item);
      if (item.url) seenUrls.add(item.url);
      if (item.eventKey) seenEventKeys.add(item.eventKey);
    }
  }

  return selected;
}

function buildStrongerEventKey(item) {
  const title = normalizeText(item.title || '');
  const desc = normalizeText(item.description || '');
  const combinedText = `${title} ${desc}`;
  
  const tokens = [];
  const eventType = classifyNewsEventType(item);
  tokens.push(eventType.toLowerCase());
  
  const assets = extractAssets(item.title, item.description);
  if (assets.length > 0) {
    tokens.push(...assets.map(a => a.toLowerCase()).sort());
  }
  
  const topics = [
    { keys: ['sec', 'cftc', 'regulator', 'sec', 'judicial'], label: 'sec' },
    { keys: ['fed', 'fomc', 'interest rate', 'rates', 'cut', 'hike'], label: 'fed' },
    { keys: ['etf', 'etfs', 'blackrock', 'fidelity'], label: 'etf' },
    { keys: ['hack', 'exploit', 'breach', 'stolen', 'drain'], label: 'hack' },
    { keys: ['listing', 'list', 'launchpool'], label: 'listing' },
    { keys: ['delisting', 'delist'], label: 'delisting' },
    { keys: ['delay', 'postpone', 'schedule'], label: 'delay' },
    { keys: ['approval', 'approve', 'ok'], label: 'approval' }
  ];
  
  for (const topic of topics) {
    if (topic.keys.some(k => combinedText.includes(k))) {
      tokens.push(topic.label);
    }
  }
  
  if (tokens.length <= 1) {
    const words = combinedText
      .split(' ')
      .filter(w => w.length > 4 && !STOPWORDS.has(w))
      .slice(0, 5)
      .sort();
    tokens.push(...words);
  }
  
  const uniqueTokens = Array.from(new Set(tokens)).sort();
  return uniqueTokens.join('-');
}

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
    this.sourceFailures = [];
    this.lastFetchStatus = 'unknown';
    this.nextRetryAt = 0;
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
    
    const ageHours = (Date.now() - new Date(item.publishedAt).getTime()) / 36e5;
    const hasUrl = Boolean(item.url);
    const flags = buildRiskFlags(item, sourceCount);
    
    // Classify event type
    const eventType = classifyNewsEventType(item);
    const eventTypeLabel = EVENT_TYPE_LABELS[eventType] || 'Geral';
    
    // Recalculate impactScore using the new composite formula (preserving float range 0-10)
    const baseKeywordScore = item.impactScore || 0;
    
    let eventTypeWeight = 0;
    if (['MACRO', 'REGULATION', 'ETF', 'SECURITY', 'GEOPOLITICAL'].includes(eventType)) eventTypeWeight = 1.5;
    else if (['EXCHANGE_LISTING', 'EXCHANGE_DELISTING', 'INSTITUTIONAL', 'LIQUIDATION'].includes(eventType)) eventTypeWeight = 1.0;
    else if (['ECOSYSTEM', 'ONCHAIN'].includes(eventType)) eventTypeWeight = 0.5;

    let sourceAuthorityWeight = 0;
    if (item.sourceTier === 'official') sourceAuthorityWeight = 1.0;
    else if (item.sourceTier === 'tier1') sourceAuthorityWeight = 0.7;
    else if (item.sourceTier === 'tier2') sourceAuthorityWeight = 0.3;

    const assets = item.relatedAssets || [];
    let assetRelevanceWeight = 0;
    if (assets.includes('BTC') || assets.includes('ETH')) assetRelevanceWeight = 1.0;
    else if (assets.some(a => ['SOL', 'BNB', 'XRP', 'ADA', 'AVAX', 'LINK'].includes(a))) assetRelevanceWeight = 0.5;

    let confirmationWeight = 0;
    if (confirmationStatus === 'multi_source_confirmed') confirmationWeight = 1.2;
    else if (confirmationStatus === 'primary_source') confirmationWeight = 1.0;

    let recencyWeight = 0;
    if (ageHours <= 2) recencyWeight = 1.0;
    else if (ageHours <= 6) recencyWeight = 0.6;
    else if (ageHours <= 12) recencyWeight = 0.3;

    let riskPenalty = 0;
    if (flags.includes('stale_news')) riskPenalty += 1.5;
    if (flags.includes('rumor_language')) riskPenalty += 2.0;
    if (flags.includes('high_impact_single_source')) riskPenalty += 1.0;
    if (flags.includes('missing_source_url')) riskPenalty += 1.5;
    if (flags.includes('unknown_source')) riskPenalty += 2.0;

    const rawCompositeImpact = baseKeywordScore + eventTypeWeight + sourceAuthorityWeight + assetRelevanceWeight + confirmationWeight + recencyWeight - riskPenalty;
    const impactScore = clamp(Number(rawCompositeImpact.toFixed(1)), 0, 10);
    const impactLevel = getImpactLevel(impactScore);

    // Calculate confidenceScore
    const confidenceScore = calculateConfidence({
      sourceTier: item.sourceTier,
      sourceCount,
      impactScore,
      publishedAt: item.publishedAt,
      hasUrl,
    });

    // Create a temporary object to pass to calculateMarketMoverScore
    const tempItem = {
      ...item,
      impactScore,
      confidenceScore,
      confirmationStatus,
      eventType,
      riskFlags: flags
    };
    
    const marketMoverScore = calculateMarketMoverScore(tempItem);
    const overviewImportanceScore = marketMoverScore;

    // Dynamically calculate riskLabel and whyItMatters/marketImpact
    let riskLabel = "Normal. Sem alertas de risco críticos.";
    if (flags.includes('high_impact_single_source')) {
      if (item.sourceTier === 'official' || (item.sourceTier === 'tier1' && impactScore >= 8 && confidenceScore >= 75)) {
        riskLabel = "Fonte única confiável — usar cautela";
      } else {
        riskLabel = "Alerta de cautela: Notícia de alto impacto de fonte única.";
      }
    } else if (flags.includes('rumor_language') || confirmationStatus === 'rumor') {
      riskLabel = "Alerta: Linguagem baseada em rumores ou não confirmada.";
    } else if (flags.includes('unknown_source')) {
      riskLabel = "Cautela: Fonte não verificada ou desconhecida.";
    } else if (flags.includes('stale_news')) {
      riskLabel = "Informação antiga / histórica.";
    }

    let whyItMatters = "Evento de relevância geral no mercado de criptoativos.";
    if (['SECURITY'].includes(eventType)) {
      whyItMatters = "Evento de segurança pode gerar aversão a risco no setor.";
    } else if (['MACRO'].includes(eventType)) {
      whyItMatters = "Evento macro pode aumentar volatilidade em ativos de risco.";
    } else if (['REGULATION'].includes(eventType)) {
      whyItMatters = "Notícia regulatória com potencial de afetar sentimento do mercado.";
    } else if (['EXCHANGE_LISTING', 'EXCHANGE_DELISTING'].includes(eventType)) {
      whyItMatters = "Fonte oficial envolvendo exchange relevante; pode impactar liquidez e atenção do mercado.";
    } else if (assets.includes('BTC') || assets.includes('ETH')) {
      whyItMatters = "Notícia envolvendo BTC/ETH tende a ter leitura macro mais ampla.";
    }

    let marketImpact = "Projeta impacto neutro ou volatilidade lateral no curto prazo.";
    if (item.sentiment === 'BULLISH') {
      marketImpact = `Projeta possível reação positiva no sentimento do mercado para os ativos afetados (${assets.join(', ') || 'geral'}).`;
    } else if (item.sentiment === 'BEARISH') {
      marketImpact = `Projeta possível pressão vendedora ou aumento de aversão ao risco para os ativos afetados (${assets.join(', ') || 'geral'}).`;
    }

    const canonicalUrl = canonicalizeUrl(item.url);

    return {
      ...item,
      url: canonicalUrl,
      canonicalUrl,
      confirmationStatus,
      confirmation_status: confirmationStatus,
      confidenceScore,
      confidence_score: confidenceScore,
      impactScore,
      impactLevel,
      impact_level: impactLevel,
      riskFlags: flags,
      risk_flags: flags,
      summaryPtBr: item.summaryPtBr || buildPtBrSummary(tempItem, sourceCount),
      summary_ptbr: item.summaryPtBr || buildPtBrSummary(tempItem, sourceCount),
      titleOriginal: item.title,
      title_original: item.title,
      titlePtBr: item.titlePtBr || item.title,
      title_ptbr: item.titlePtBr || item.title,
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
      isTranslated: item.isTranslated || false,
      is_translated: item.isTranslated || false,
      isAiSummarized: true,
      is_ai_summarized: true,
      isMock: item.isMock || false,
      is_mock: item.isMock || false,

      // New properties
      eventType,
      eventTypeLabel,
      marketMoverScore,
      overviewImportanceScore,
      whyItMatters,
      marketImpact,
      riskLabel,
    };
  }

  deduplicate(items) {
    const seen = new Map();

    for (const item of items) {
      const key = buildStrongerEventKey(item);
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
          seen.set(key, { 
            ...item, 
            eventKey: key,
            confirmedBy, 
            _confirmedBy: confirmedBy.length,
            duplicateGroupSize: confirmedBy.length,
            duplicateSources: confirmedBy.map(s => s.sourceName)
          });
        } else {
          existing.confirmedBy = confirmedBy;
          existing._confirmedBy = confirmedBy.length;
          existing.duplicateGroupSize = confirmedBy.length;
          existing.duplicateSources = confirmedBy.map(s => s.sourceName);
        }
      } else {
        seen.set(key, {
          ...item,
          eventKey: key,
          confirmedBy: [{
            sourceName: item.sourceName,
            source: item.source,
            url: item.url,
            publishedAt: item.publishedAt,
          }],
          _confirmedBy: 1,
          duplicateGroupSize: 1,
          duplicateSources: [item.sourceName]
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
        const pubDate = $(el).find('pubDate').text();

        if (!title) return;
        items.push({
          title,
          description,
          url: link,
          publishedAt: safeDate(pubDate),
          publishedAtEstimated: !pubDate || Number.isNaN(new Date(pubDate).getTime()),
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
      this.sourceFailures.push(source.id);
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
        publishedAtEstimated: !n.published_on,
        source: source.id,
        sourceName: n.source || source.name,
        sourceHomepage: source.homepage,
        sourceTier: source.tier,
        languageOriginal: source.language,
      })).filter(item => item.title);
    } catch (e) {
      logger.warn(`[Alpha News] CryptoCompare failed: ${e.message}`);
      this.sourceFailures.push('cryptocompare');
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
    if (Date.now() < this.nextRetryAt) return this.cache.data;
    if (Date.now() - this.cache.timestamp < this.CACHE_TTL && this.cache.data.length > 0) {
      return this.cache.data;
    }

    if (this.isUpdating) return this.cache.data;
    this.isUpdating = true;
    this.sourceFailures = [];

    try {
      const results = await Promise.allSettled([
        this.fetchCryptoCompare(),
        ...SOURCE_CONFIGS
          .filter(source => source.type === 'rss')
          .map(source => this.fetchRSS(source)),
      ]);

      const allRaw = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
      const failed = this.sourceFailures.length + results.filter(result => result.status === 'rejected').length;
      this.lastFetchStatus = failed ? (allRaw.length ? 'partial' : 'failed') : 'ok';
      if (!allRaw.length && failed) { this.nextRetryAt = Date.now() + 60_000; return this.cache.data; }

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
      this.lastFetchStatus = 'failed';
      this.nextRetryAt = Date.now() + 60_000;
      logger.error(`[Alpha News] Error fetching all news: ${e.message}`);
      return this.cache.data;
    } finally {
      this.isUpdating = false;
    }
  }

  async getImportantNewsForOverview(limit = 3) {
    try {
      const allNews = await this.fetchAll();
      const eligibleNews = [];
      const rejectedLogs = [];
      
      for (const item of allNews) {
        if (isEligibleForOverview(item)) {
          eligibleNews.push({
            id: item.id,
            title: item.title,
            titlePtBr: item.titlePtBr || item.title,
            summaryPtBr: item.summaryPtBr || item.description,
            url: item.url,
            sourceName: item.sourceName,
            sourceTier: item.sourceTier,
            publishedAt: item.publishedAt,
            sentiment: item.sentiment,
            impactScore: item.impactScore,
            impactLevel: item.impactLevel,
            impactCategory: item.impactCategory,
            confidenceScore: item.confidenceScore,
            confirmationStatus: item.confirmationStatus,
            relatedAssets: item.relatedAssets || [],
            riskFlags: item.riskFlags || [],

            eventType: item.eventType,
            eventTypeLabel: item.eventTypeLabel,
            marketMoverScore: item.marketMoverScore,
            overviewImportanceScore: item.overviewImportanceScore,

            whyItMatters: item.whyItMatters,
            marketImpact: item.marketImpact,
            riskLabel: item.riskLabel,

            eventKey: item.eventKey,
            duplicateGroupSize: item.duplicateGroupSize || 1,
            selectedForOverview: true
          });
        } else {
          rejectedLogs.push(`Rejeitada "${item.title.substring(0, 40)}...": MMS=${item.marketMoverScore}, IS=${item.impactScore}, CS=${item.confidenceScore}, Conf=${item.confirmationStatus}, Risc=${item.riskFlags?.join(',')}`);
        }
      }

      // Diversify and limit items
      const selected = diversifyOverviewNews(eligibleNews, limit);
      
      // Log auditing summary
      logger.info(`[Alpha News Overview] selected=${selected.length} candidates=${allNews.length} rejected=${rejectedLogs.length}`);
      
      // Detailed logs (simulating logger.debug or info details)
      if (selected.length > 0) {
        const details = selected.map(item => `[Aceita] "${item.title.substring(0, 40)}..." MMS=${item.marketMoverScore} Evt=${item.eventType} Fonte=${item.sourceName}`).join('\n');
        logger.info(`[Alpha News Overview Triage Details]:\n${details}`);
      }

      return selected;
    } catch (error) {
      logger.error(`[Alpha News Overview Error] getImportantNewsForOverview failed: ${error.message}`);
      return [];
    }
  }
}

export const newsService = new NewsService();
