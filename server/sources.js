import axios from 'axios';
import * as cheerio from 'cheerio';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AlphaSparkScanner/2.0';
const TIMEOUT = 12000;

function safe(fn, sourceName) {
  return async () => {
    try {
      const results = await fn();
      console.log(`✅ [${sourceName}] → ${results.length} ICOs coletados`);
      return results.map(r => ({ ...r, _source: sourceName }));
    } catch (err) {
      console.warn(`⚠️ [${sourceName}] falhou: ${err.message}`);
      return [];
    }
  };
}

// ============ Helpers ============
function makeICO({ id, name, symbol, category, blockchain, status, description, links, security, metrics, risks }) {
  return {
    id: id || `ico-${name.toLowerCase().replace(/\s+/g, '-')}-${Date.now()}`,
    name: name || 'Unknown',
    symbol: symbol || '???',
    category: category || 'Unknown',
    blockchain: blockchain || 'Unknown',
    status: status || 'PRÉ-ICO',
    description: description || '',
    links: {
      website: links?.website || null,
      twitter: links?.twitter || null,
      telegram: links?.telegram || null,
      whitepaper: links?.whitepaper || null,
      cryptototem: links?.cryptototem || null,
    },
    security: {
      audited: security?.audited || false,
      auditorList: security?.auditorList || [],
      contractAvailable: security?.contractAvailable || false,
      rugPullRisk: security?.rugPullRisk || 'MÉDIO',
      anomaliesFound: security?.anomaliesFound || [],
    },
    metrics: {
      fundamentals: metrics?.fundamentals ?? 5,
      tokenomics: metrics?.tokenomics ?? 5,
      team: metrics?.team ?? 5,
      engagement: metrics?.engagement ?? 5,
      securityAndAudit: metrics?.securityAndAudit ?? 3,
    },
    risks: risks || [],
  };
}

// ============ API SOURCES ============

async function fetchCoinGeckoTrending() {
  const { data } = await axios.get('https://api.coingecko.com/api/v3/search/trending', {
    headers: { Accept: 'application/json', 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  return (data.coins || []).slice(0, 15).map((c, i) => {
    const coin = c.item;
    return makeICO({
      id: `cg-${coin.id}`,
      name: coin.name,
      symbol: coin.symbol,
      category: 'Trending',
      blockchain: coin.platforms ? Object.keys(coin.platforms)[0] || 'Multi-chain' : 'Multi-chain',
      status: 'ICO ATIVO',
      description: `CoinGecko trending #${i + 1}. Market cap rank: ${coin.market_cap_rank || 'N/A'}.`,
      links: {
        website: `https://www.coingecko.com/en/coins/${coin.id}`,
        twitter: coin.slug ? `https://x.com/${coin.slug}` : null,
        telegram: null,
        whitepaper: null,
        cryptototem: null,
      },
      security: { audited: false, rugPullRisk: 'MÉDIO' },
      metrics: { fundamentals: 6, tokenomics: 5, team: 5, engagement: 7, securityAndAudit: 3 },
    });
  });
}

async function fetchICOWatchlist() {
  const { data } = await axios.get('https://api.icowatchlist.com/public/v1/', {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const icos = [];
  const sections = ['live', 'upcoming', 'finished'];
  for (const section of sections) {
    const list = data?.ico?.[section] || [];
    for (const item of list.slice(0, 10)) {
      icos.push(makeICO({
        id: `icw-${(item.name || '').toLowerCase().replace(/\s+/g, '-')}`,
        name: item.name,
        symbol: item.symbol || item.name?.substring(0, 4).toUpperCase(),
        category: item.category || 'ICO',
        blockchain: item.blockchain || 'Ethereum',
        status: section === 'live' ? 'ICO ATIVO' : section === 'upcoming' ? 'PRÉ-ICO' : 'FINALIZADO',
        description: item.description || `ICO from ICOWatchlist (${section}).`,
        links: {
          website: item.website || item.url || null,
          twitter: item.twitter || null,
          telegram: item.telegram || null,
          whitepaper: item.whitepaper || null,
          cryptototem: null,
        },
        security: { audited: false, rugPullRisk: 'MÉDIO' },
        metrics: {
          fundamentals: item.rating ? Math.min(item.rating * 2, 10) : 5,
          tokenomics: 5, team: 5, engagement: 5, securityAndAudit: 3,
        },
      }));
    }
  }
  return icos;
}

async function fetchCoinGeckoICOs() {
  // CoinGecko categories endpoint - get new coins
  const { data } = await axios.get('https://api.coingecko.com/api/v3/coins/markets', {
    params: {
      vs_currency: 'usd',
      order: 'market_cap_asc',
      per_page: 15,
      page: 1,
      sparkline: false,
    },
    headers: { Accept: 'application/json', 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  return (data || []).map(coin => makeICO({
    id: `cgm-${coin.id}`,
    name: coin.name,
    symbol: coin.symbol?.toUpperCase(),
    category: 'New Listing',
    blockchain: 'Multi-chain',
    status: 'ICO ATIVO',
    description: `New low-cap coin on CoinGecko. Price: $${coin.current_price || 0}. 24h change: ${coin.price_change_percentage_24h?.toFixed(1) || 0}%`,
    links: {
      website: `https://www.coingecko.com/en/coins/${coin.id}`,
      twitter: null,
      telegram: null,
      whitepaper: null,
      cryptototem: null,
    },
    security: { audited: false, rugPullRisk: 'MÉDIO' },
    metrics: {
      fundamentals: 4, tokenomics: 4, team: 3, engagement: 4, securityAndAudit: 2,
    },
    risks: ['Baixo market cap - alto risco de volatilidade'],
  }));
}

// ============ SCRAPING SOURCES (FALLBACK) ============

async function scrapeICODrops() {
  const { data: html } = await axios.get('https://icodrops.com/', {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const $ = cheerio.load(html);
  const icos = [];

  $('#ico-list .ico-card, .a_ico').each((i, el) => {
    if (i >= 12) return false;
    const name = $(el).find('.ico-row-a h3, .ico-main-info h3, a').first().text().trim();
    const category = $(el).find('.categ_type, .category').first().text().trim();
    const interest = $(el).find('.interest .interest-val, .rating').first().text().trim();
    const link = $(el).find('a').attr('href');

    if (!name) return;
    icos.push(makeICO({
      id: `icodrops-${name.toLowerCase().replace(/\s+/g, '-')}`,
      name,
      symbol: name.substring(0, 4).toUpperCase(),
      category: category || 'ICO',
      blockchain: 'Unknown',
      status: 'PRÉ-ICO',
      description: `From ICODrops. Interest: ${interest || 'N/A'}.`,
      links: {
        website: link?.startsWith('http') ? link : link ? `https://icodrops.com${link}` : null,
      },
      metrics: {
        fundamentals: interest === 'Very High' ? 8 : interest === 'High' ? 7 : 5,
        tokenomics: 5, team: 5, engagement: 6, securityAndAudit: 3,
      },
    }));
  });
  return icos;
}

async function scrapeCoinCodexICO() {
  const { data: html } = await axios.get('https://coincodex.com/ico-calendar/', {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const $ = cheerio.load(html);
  const icos = [];

  $('table tbody tr, .ico-row, .ico-item').each((i, el) => {
    if (i >= 12) return false;
    const name = $(el).find('td:first-child a, .name, h3').first().text().trim();
    const link = $(el).find('a').attr('href');
    if (!name) return;
    icos.push(makeICO({
      id: `coincodex-${name.toLowerCase().replace(/\s+/g, '-')}`,
      name,
      symbol: name.substring(0, 4).toUpperCase(),
      category: 'ICO Calendar',
      blockchain: 'Unknown',
      status: 'PRÉ-ICO',
      description: `From CoinCodex ICO Calendar.`,
      links: {
        website: link?.startsWith('http') ? link : link ? `https://coincodex.com${link}` : null,
      },
    }));
  });
  return icos;
}

async function scrapeICOBench() {
  const { data: html } = await axios.get('https://icobench.com/icos', {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const $ = cheerio.load(html);
  const icos = [];

  $('.ico_list .ico_card, .ico-listing tr, .ico_item').each((i, el) => {
    if (i >= 10) return false;
    const name = $(el).find('.ico_name, .name, h3, a').first().text().trim();
    const rating = parseFloat($(el).find('.rating, .score').first().text().trim()) || 0;
    const link = $(el).find('a').attr('href');
    if (!name) return;
    icos.push(makeICO({
      id: `icobench-${name.toLowerCase().replace(/\s+/g, '-')}`,
      name,
      symbol: name.substring(0, 4).toUpperCase(),
      category: 'ICO',
      blockchain: 'Unknown',
      status: 'ICO ATIVO',
      description: `From ICOBench. Rating: ${rating || 'N/A'}/5.`,
      links: {
        website: link?.startsWith('http') ? link : link ? `https://icobench.com${link}` : null,
      },
      metrics: {
        fundamentals: Math.min(rating * 2, 10) || 5,
        tokenomics: 5, team: 5, engagement: 5, securityAndAudit: 3,
      },
    }));
  });
  return icos;
}

async function scrapeICOHotlist() {
  const { data: html } = await axios.get('https://icohotlist.com/', {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const $ = cheerio.load(html);
  const icos = [];

  $('.ico-item, .listing-item, table tbody tr').each((i, el) => {
    if (i >= 10) return false;
    const name = $(el).find('.name, h3, td:first-child a').first().text().trim();
    const link = $(el).find('a').attr('href');
    if (!name) return;
    icos.push(makeICO({
      id: `icohotlist-${name.toLowerCase().replace(/\s+/g, '-')}`,
      name,
      symbol: name.substring(0, 4).toUpperCase(),
      category: 'ICO Hotlist',
      blockchain: 'Unknown',
      status: 'PRÉ-ICO',
      description: 'From ICOHotlist.',
      links: {
        website: link?.startsWith('http') ? link : null,
      },
    }));
  });
  return icos;
}

async function scrapeBestICOList() {
  const { data: html } = await axios.get('https://besticolist.com/', {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const $ = cheerio.load(html);
  const icos = [];

  $('.ico-card, .listing-item, table tbody tr').each((i, el) => {
    if (i >= 10) return false;
    const name = $(el).find('.ico-name, h3, td:first-child').first().text().trim();
    const link = $(el).find('a').attr('href');
    if (!name) return;
    icos.push(makeICO({
      id: `bestico-${name.toLowerCase().replace(/\s+/g, '-')}`,
      name,
      symbol: name.substring(0, 4).toUpperCase(),
      category: 'Best ICO',
      blockchain: 'Unknown',
      status: 'PRÉ-ICO',
      description: 'From BestICOList.',
      links: {
        website: link?.startsWith('http') ? link : null,
      },
    }));
  });
  return icos;
}

async function scrapeCoinSpeaker() {
  const { data: html } = await axios.get('https://www.coinspeaker.com/ico/', {
    headers: { 'User-Agent': UA },
    timeout: TIMEOUT,
  });
  const $ = cheerio.load(html);
  const icos = [];

  $('article, .post-item, .ico-item').each((i, el) => {
    if (i >= 8) return false;
    const name = $(el).find('h2, h3, .entry-title').first().text().trim();
    const link = $(el).find('a').attr('href');
    if (!name || name.length > 60) return;
    icos.push(makeICO({
      id: `coinspeaker-${name.toLowerCase().replace(/\s+/g, '-').substring(0, 40)}`,
      name: name.substring(0, 50),
      symbol: name.substring(0, 4).toUpperCase(),
      category: 'ICO News',
      blockchain: 'Unknown',
      status: 'PRÉ-ICO',
      description: 'From CoinSpeaker ICO section.',
      links: {
        website: link || null,
      },
    }));
  });
  return icos;
}

// ============ EXPORT ALL SOURCES ============

export const apiSources = [
  safe(fetchCoinGeckoTrending, 'CoinGecko Trending'),
  safe(fetchCoinGeckoICOs, 'CoinGecko New Coins'),
  safe(fetchICOWatchlist, 'ICO Watchlist'),
];

export const scrapeSources = [
  safe(scrapeICODrops, 'ICODrops'),
  safe(scrapeCoinCodexICO, 'CoinCodex ICO'),
  safe(scrapeICOBench, 'ICOBench'),
  safe(scrapeICOHotlist, 'ICOHotlist'),
  safe(scrapeBestICOList, 'BestICOList'),
  safe(scrapeCoinSpeaker, 'CoinSpeaker'),
];

export const allSources = [...apiSources, ...scrapeSources];
