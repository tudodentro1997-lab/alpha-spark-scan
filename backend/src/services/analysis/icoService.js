import axios from 'axios';
import * as cheerio from 'cheerio';
import logger from '../../utils/logger.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AlphaSparkScanner/2.0';
const TIMEOUT = 12000;

/**
 * ICO & New Listing Aggregation Service
 */
class ICOService {
  constructor() {
    this.cache = { data: null, timestamp: 0 };
    this.CACHE_DURATION = 15 * 60 * 1000; // 15 minutes
  }

  async getICOs() {
    const now = Date.now();
    if (this.cache.data && (now - this.cache.timestamp < this.CACHE_DURATION)) {
      return this.cache.data;
    }

    try {
      logger.info('🔍 Buscando novos lançamentos e ICOs (CoinGecko, ICOWatch, Scraping)...');
      
      const sources = [
        this.fetchCoinGeckoTrending(),
        this.fetchICOWatchlist(),
        this.scrapeICODrops()
      ];

      const results = await Promise.allSettled(sources);
      const allICOs = results
        .filter(r => r.status === 'fulfilled')
        .map(r => r.value)
        .flat();

      const deduped = this.deduplicate(allICOs);
      this.cache = { data: deduped, timestamp: now };
      return deduped;
    } catch (error) {
      logger.error(`❌ Erro no Agregador de ICOs: ${error.message}`);
      return this.cache.data || [];
    }
  }

  async fetchCoinGeckoTrending() {
    try {
      const { data } = await axios.get('https://api.coingecko.com/api/v3/search/trending', {
        headers: { 'User-Agent': UA },
        timeout: TIMEOUT
      });
      return (data.coins || []).map(c => ({
        name: c.item.name,
        symbol: c.item.symbol,
        platform: 'N/A',
        status: 'Trending',
        source: 'CoinGecko',
        security: { audited: false, auditorList: [], auditLinks: {}, rugPullRisk: "BAIXO", anomaliesFound: [] }
      }));
    } catch (e) { return []; }
  }

  async fetchICOWatchlist() {
    try {
      const { data } = await axios.get('https://api.icowatchlist.com/public/v1/', { timeout: TIMEOUT });
      const live = data?.ico?.live || [];
      return live.slice(0, 10).map(i => ({
        name: i.name,
        symbol: i.symbol,
        platform: i.blockchain || 'ETH',
        status: 'ICO Ativo',
        source: 'ICOWatchlist',
        security: { 
           audited: i.whitepaper?.toLowerCase().includes('audit'), 
           auditorList: i.whitepaper?.toLowerCase().includes('audit') ? ["Desconhecido"] : [],
           auditLinks: i.whitepaper?.toLowerCase().includes('audit') ? { "Auditoria": i.whitepaper } : {},
           rugPullRisk: "BAIXO",
           anomaliesFound: []
        }
      }));
    } catch (e) { return []; }
  }

  async scrapeICODrops() {
    try {
      const { data: html } = await axios.get('https://icodrops.com/', { headers: { 'User-Agent': UA }, timeout: TIMEOUT });
      const $ = cheerio.load(html);
      const icos = [];
      $('.ico-card, .a_ico').each((i, el) => {
        if (i >= 5) return;
        const name = $(el).find('h3').first().text().trim();
        if (name) icos.push({ 
          name, 
          symbol: name.substring(0, 4).toUpperCase(), 
          platform: 'N/A', 
          status: 'Upcoming', 
          source: 'ICODrops',
          security: { audited: false, auditorList: [], auditLinks: {}, rugPullRisk: "MÉDIO", anomaliesFound: [] }
        });
      });
      return icos;
    } catch (e) { return []; }
  }

  deduplicate(icos) {
    const seen = new Set();
    return icos.filter(ico => {
      const key = ico.name.toLowerCase().replace(/\s/g, '');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
}

export const icoService = new ICOService();
