import axios from 'axios';
import logger from '../../utils/logger.js';
import { config } from '../../config/env.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AlphaSparkScanner/2.0';
const TIMEOUT = 15000;

/**
 * ============================================================
 * ICO AGGREGATION SERVICE — Stack Profissional
 * ============================================================
 * Fontes (em ordem de prioridade / qualidade):
 *  1. CryptoRank    → funding rounds institucionais (API KEY)
 *  2. Foundico      → ICO direto com score e filtros (API KEYS)
 *  3. Apify         → ICODrops scraper profissional (TOKEN)
 *  4. DexScreener   → validação pós-lançamento DEX (gratuito)
 *  5. CoinGecko     → fallback trending + low caps (gratuito)
 * ============================================================
 */
class ICOService {
  constructor() {
    this.cache = { data: null, timestamp: 0 };
    this.CACHE_DURATION = 10 * 60 * 1000; // 10 minutos
  }

  async getICOs() {
    const now = Date.now();
    if (this.cache.data && (now - this.cache.timestamp < this.CACHE_DURATION)) {
      logger.info(`[ico] Cache válido — ${this.cache.data.length} projetos`);
      return this.cache.data;
    }

    logger.info('[ico] Buscando dados frescos em todas as fontes...');

    const sources = await Promise.allSettled([
      this.fetchCryptoRank(),
      this.fetchFoundico(),
      this.fetchApifyICODrops(),
      this.fetchDexScreener(),
      this.fetchCoinGeckoFallback(),
    ]);

    const sourceNames = ['CryptoRank', 'Foundico', 'Apify/ICODrops', 'DexScreener', 'CoinGecko'];
    const allItems = [];

    sources.forEach((r, i) => {
      if (r.status === 'fulfilled' && Array.isArray(r.value)) {
        logger.info(`[ico] ✅ ${sourceNames[i]}: ${r.value.length} projetos`);
        allItems.push(...r.value);
      } else {
        logger.warn(`[ico] ⚠️  ${sourceNames[i]} falhou: ${r.reason?.message || 'Sem chave ou erro de rede'}`);
      }
    });

    const deduped = this.deduplicate(allItems);
    const scored  = this.scoreAndSort(deduped);

    if (scored.length > 0) {
      this.cache = { data: scored, timestamp: Date.now() };
    }

    logger.info(`[ico] ${scored.length} projetos únicos prontos para envio`);
    return scored.length > 0 ? scored : (this.cache.data || []);
  }

  // =========================================================
  // FONTE 1 — CryptoRank (Funding Rounds Institucionais)
  // =========================================================
  async fetchCryptoRank() {
    const key = config.ico.cryptorankApiKey;
    if (!key) throw new Error('CRYPTORANK_API_KEY não configurada');

    // Busca moedas com funding rounds recentes (ativo/pré-venda)
    const { data } = await axios.get('https://api.cryptorank.io/v1/currencies', {
      params: {
        api_key: key,
        limit: 50,
        status: 'active',
        type: 'token',
        sort: '-fundingRoundsCount',
      },
      headers: { 'User-Agent': UA },
      timeout: TIMEOUT,
    });

    return (data?.data || []).map(c => ({
      id: `cr-${c.id}`,
      name: c.name,
      symbol: c.symbol?.toUpperCase(),
      category: c.category || 'Token',
      blockchain: c.platform?.name || 'N/A',
      status: 'ICO ATIVO',
      description: `${c.name} — ${c.category || 'Token'}. Total de ${c.fundingRoundsCount || 0} rounds de financiamento documentados.`,
      source: 'CryptoRank',
      links: {
        website: c.links?.website?.[0] || null,
        twitter: c.links?.twitter?.[0] ? `https://twitter.com/${c.links.twitter[0]}` : null,
        telegram: c.links?.telegram?.[0] || null,
        whitepaper: c.links?.whitepaper?.[0] || null,
        cryptototem: `https://cryptorank.io/ico/${c.slug || c.id}`,
      },
      security: {
        audited: !!(c.links?.audit?.[0]),
        auditorList: c.links?.audit ? ['CryptoRank Verified'] : [],
        auditLinks: {},
        contractAvailable: !!(c.links?.github?.[0]),
        rugPullRisk: c.fundingRoundsCount > 2 ? 'BAIXO' : 'MÉDIO',
        anomaliesFound: [],
      },
      metrics: {
        fundamentals: Math.min(10, 5 + (c.fundingRoundsCount || 0)),
        tokenomics: 6,
        team: c.teamSize > 5 ? 8 : 5,
        engagement: 6,
        securityAndAudit: c.links?.audit?.[0] ? 8 : 3,
      },
      risks: [],
    }));
  }

  // =========================================================
  // FONTE 2 — Foundico (ICO direto, score embutido)
  // =========================================================
  async fetchFoundico() {
    const pub  = config.ico.foundicoPublicKey;
    const priv = config.ico.foundicoPrivateKey;
    if (!pub || !priv) throw new Error('FOUNDICO_PUBLIC_KEY / FOUNDICO_PRIVATE_KEY não configuradas');

    const res = await axios.post(
      'https://foundico.com/api/v1/icos/',
      { status: 'upcoming', ico_score: 6 },
      {
        headers: {
          'X-API-PUBLIC':  pub,
          'X-API-PRIVATE': priv,
          'Content-Type':  'application/json',
          'User-Agent':    UA,
        },
        timeout: TIMEOUT,
      }
    );

    const icos = res.data?.results || res.data?.data || res.data || [];
    return icos.slice(0, 30).map(i => ({
      id: `foundico-${i.id || i.slug}`,
      name: i.name,
      symbol: i.ticker?.toUpperCase() || i.name?.substring(0, 4).toUpperCase(),
      category: i.category || 'ICO',
      blockchain: i.platform || 'N/A',
      status: i.status === 'active' ? 'ICO ATIVO' : 'PRÉ-ICO',
      description: i.short_description || i.description || `${i.name} ICO via Foundico.`,
      source: 'Foundico',
      foundicoScore: i.ico_score,
      links: {
        website:     i.website  || null,
        twitter:     i.twitter  || null,
        telegram:    i.telegram || null,
        whitepaper:  i.whitepaper || null,
        cryptototem: i.foundico_url || `https://foundico.com/ico/${i.slug}`,
      },
      security: {
        audited: !!(i.is_audited),
        auditorList: i.is_audited ? ['Foundico Verified'] : [],
        auditLinks: {},
        contractAvailable: !!(i.contract_address),
        rugPullRisk: i.ico_score >= 8 ? 'BAIXO' : i.ico_score >= 6 ? 'MÉDIO' : 'ALTO',
        anomaliesFound: [],
      },
      metrics: {
        fundamentals:     this._scale(i.ico_score, 10),
        tokenomics:       this._scale(i.tokenomics_score || i.ico_score * 0.9, 10),
        team:             this._scale(i.team_score || i.ico_score * 0.8, 10),
        engagement:       this._scale(i.community_score || 5, 10),
        securityAndAudit: i.is_audited ? 8 : 3,
      },
      risks: i.risks || [],
    }));
  }

  // =========================================================
  // FONTE 3 — Apify / ICODrops Scrapper Pro
  // =========================================================
  async fetchApifyICODrops() {
    const token = config.ico.apifyToken;
    if (!token) throw new Error('APIFY_TOKEN não configurado');

    const { data } = await axios.get(
      `https://api.apify.com/v2/acts/pintxuki~icodrops-scrapper-pro-ico-projects-crypto/run-sync-get-dataset-items`,
      {
        params: { token },
        timeout: 30000, // Apify pode demorar mais
      }
    );

    const items = Array.isArray(data) ? data : [];
    return items.slice(0, 40).map(item => ({
      id: `apify-${item.id || item.slug || item.name?.replace(/\s/g, '-')}`,
      name: item.name,
      symbol: item.ticker?.toUpperCase() || item.symbol?.toUpperCase() || item.name?.substring(0, 4).toUpperCase(),
      category: item.category || item.type || 'ICO',
      blockchain: item.blockchain || item.platform || 'N/A',
      status: item.status === 'active' ? 'ICO ATIVO' : item.status === 'ended' ? 'FINALIZADO' : 'PRÉ-ICO',
      description: item.description || item.shortDescription || `${item.name} — via ICODrops.`,
      source: 'ICODrops (Apify)',
      icodropsInterest: item.interest,
      links: {
        website:     item.website    || null,
        twitter:     item.twitter    || null,
        telegram:    item.telegram   || null,
        whitepaper:  item.whitepaper || null,
        cryptototem: item.url        || `https://icodrops.com/${item.slug || ''}`,
      },
      security: {
        audited: !!(item.kyc || item.audit),
        auditorList: item.audit ? ['ICODrops Verified'] : [],
        auditLinks: {},
        contractAvailable: !!(item.contractAddress),
        rugPullRisk: item.interest === 'High' ? 'BAIXO' : item.interest === 'Medium' ? 'MÉDIO' : 'ALTO',
        anomaliesFound: [],
      },
      metrics: {
        fundamentals:     item.interest === 'High' ? 8 : item.interest === 'Medium' ? 6 : 3,
        tokenomics:       6,
        team:             5,
        engagement:       item.interest === 'High' ? 9 : 5,
        securityAndAudit: item.audit ? 7 : 3,
      },
      risks: !item.audit ? ['Sem auditoria documentada no ICODrops.'] : [],
    }));
  }

  // =========================================================
  // FONTE 4 — DexScreener (validação pós-lançamento DEX)
  // =========================================================
  async fetchDexScreener() {
    const chains = ['ethereum', 'bsc', 'solana', 'arbitrum', 'base'];
    const results = await Promise.allSettled(
      chains.map(chain =>
        axios.get(`https://api.dexscreener.com/latest/dex/pairs/${chain}`, {
          params: { sortBy: 'creationTime', order: 'desc', limit: 10 },
          headers: { 'User-Agent': UA },
          timeout: 8000,
        })
      )
    );

    const pairs = results
      .filter(r => r.status === 'fulfilled')
      .flatMap(r => r.value.data?.pairs || [])
      .filter(p => {
        const liq = parseFloat(p.liquidity?.usd || 0);
        const vol = parseFloat(p.volume?.h24 || 0);
        // Filtro Anti-Scam: Liquidez mínima de $100k e volume real
        return p?.baseToken && liq > 100_000 && vol > 50_000;
      })
      .slice(0, 50);

    return pairs.map(p => {
      const liq = parseFloat(p.liquidity?.usd || 0);
      const vol = parseFloat(p.volume?.h24 || 0);
      const change = parseFloat(p.priceChange?.h24 || 0);
      return {
        id: `dex-${p.pairAddress}`,
        name: p.baseToken.name || p.baseToken.symbol,
        symbol: p.baseToken.symbol?.toUpperCase(),
        category: 'DEX / New Listing',
        blockchain: p.chainId?.toUpperCase(),
        status: 'ICO ATIVO',
        description: `${p.baseToken.name} em ${p.dexId}. Liquidez: $${this._fmt(liq)} | Vol 24h: $${this._fmt(vol)} | ${change > 0 ? '+' : ''}${change.toFixed(1)}%`,
        source: 'DexScreener',
        priceUsd: parseFloat(p.priceUsd || 0),
        change24h: change,
        links: {
          website: `https://dexscreener.com/${p.chainId}/${p.pairAddress}`,
          twitter: null, telegram: null, whitepaper: null, cryptototem: null,
        },
        security: {
          audited: false,
          auditorList: [],
          auditLinks: {},
          contractAvailable: true,
          rugPullRisk: liq < 200_000 ? 'ALTO' : liq < 1_000_000 ? 'MÉDIO' : 'BAIXO',
          anomaliesFound: [],
        },
        metrics: {
          fundamentals:     liq > 1_000_000 ? 6 : 4,
          tokenomics:       5,
          team:             3,
          engagement:       vol > 1_000_000 ? 8 : 5,
          securityAndAudit: 2,
        },
        risks: [
          liq < 500_000 && 'Liquidez baixa — risco de manipulação.',
          change > 50 && `Alta de ${change.toFixed(0)}% em 24h — risco de dump.',
          'Sem auditoria — validar contrato manualmente.`,
        ].filter(Boolean),
      };
    });
  }

  // =========================================================
  // FONTE 5 — CoinGecko (fallback gratuito)
  // =========================================================
  async fetchCoinGeckoFallback() {
    const { data } = await axios.get('https://api.coingecko.com/api/v3/search/trending', {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      timeout: TIMEOUT,
    });

    return (data.coins || []).slice(0, 15).map(c => ({
      id: `cg-${c.item.id}`,
      name: c.item.name,
      symbol: c.item.symbol?.toUpperCase(),
      category: c.item.category || 'Trending',
      blockchain: 'N/A',
      status: 'ICO ATIVO',
      description: `${c.item.name} está entre os mais buscados no CoinGecko. Rank: #${c.item.market_cap_rank || 'N/D'}.`,
      source: 'CoinGecko Trending',
      links: {
        website: `https://www.coingecko.com/en/coins/${c.item.id}`,
        twitter: null, telegram: null, whitepaper: null, cryptototem: null,
      },
      security: {
        audited: false,
        auditorList: [],
        auditLinks: {},
        contractAvailable: false,
        rugPullRisk: 'MÉDIO',
        anomaliesFound: [],
      },
      metrics: {
        fundamentals:     5,
        tokenomics:       5,
        team:             4,
        engagement:       c.item.market_cap_rank <= 100 ? 9 : 6,
        securityAndAudit: 3,
      },
      risks: ['Fonte de suporte — verificar fundamentos antes de entrar.'],
    }));
  }

  // =========================================================
  // ENGINE: Scoring, Deduplicação e Ordenação
  // =========================================================
  scoreAndSort(items) {
    return items
      .map(item => {
        const m = item.metrics || {};
        // Peso maior para Segurança (4x) e Engajamento (2x) - Com fallbacks seguros
        const fundamentals = m.fundamentals || 5;
        const tokenomics = m.tokenomics || 5;
        const team = m.team || 5;
        const engagement = m.engagement || 5;
        const securityAndAudit = m.securityAndAudit || 3;

        const raw = (fundamentals * 2 + tokenomics * 2 + team * 1 + engagement * 2 + securityAndAudit * 4) / 11;
        const score = parseFloat(raw.toFixed(1));
        const rug = item.security?.rugPullRisk || 'MÉDIO';
        const isAudited = item.security?.audited || false;

        let verdict = 'CAUTELA';
        const isGem = score >= 7.0 && (item._sourceCount || 1) >= 2 && fundamentals >= 7;

        if (rug === 'ALTO' || score < 4) verdict = 'EVITAR';
        else if (isGem) verdict = 'GEMA DETECTADA';
        else if (score >= 7.5 && isAudited) verdict = 'ENTRAR FORTE';
        else if (score >= 5.5) verdict = 'OPORTUNIDADE';
        else verdict = 'CAUTELA';

        return {
          ...item,
          score,
          verdict,
          isGem,
          missingLinks: [],
          isScamSuspicion: rug === 'ALTO' || score < 3,
          _sourceCount: item._sourceCount || 1,
          _sources: item._sources || [item.source],
          _consensusLevel: item._consensusLevel || 'BAIXA',
        };
      })
      .filter(item => item.verdict !== 'EVITAR' || item.score > 3.5) // Remove lixo total
      .sort((a, b) => b.score - a.score);
  }

  deduplicate(items) {
    const seen = new Map();
    for (const item of items) {
      const key = item.symbol?.toLowerCase();
      if (!key) continue;
      
      if (!seen.has(key)) {
        seen.set(key, { 
          ...item, 
          _sources: [item.source], 
          _sourceCount: 1,
          _consensusLevel: 'BAIXA'
        });
      } else {
        const existing = seen.get(key);
        if (!existing._sources.includes(item.source)) {
          existing._sources.push(item.source);
          existing._sourceCount = existing._sources.length;
          existing._consensusLevel = existing._sourceCount >= 3 ? 'ALTA' : existing._sourceCount === 2 ? 'MÉDIA' : 'BAIXA';
          // Mescla score favorecendo a fonte com maior valor
          existing.score = Math.max(existing.score || 0, item.score || 0);
        }
      }
    }
    return Array.from(seen.values());
  }

  // Helpers
  _fmt(n) {
    if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(0)}K`;
    return String(n.toFixed(0));
  }

  _scale(val, max) {
    return Math.min(10, Math.max(0, (val / max) * 10));
  }
}

export const icoService = new ICOService();
