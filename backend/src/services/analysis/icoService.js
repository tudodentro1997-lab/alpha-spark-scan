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
  // FONTE 4 — DexScreener (Desativado temporariamente devido a bloqueio de API gratuita)
  // =========================================================
  async fetchDexScreener() {
    logger.warn('[ico] DexScreener desativado (API gratuita bloqueada para varredura genérica).');
    return [];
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
  // ENGINE: Scoring, Deduplicação e Ordenação (INSTITUCIONAL V2)
  // =========================================================
  scoreAndSort(items) {
    return items
      .map(item => {
        // 1. Validação de Links
        const missingLinks = [];
        if (!item.links?.website) missingLinks.push("Site Oficial");
        if (!item.links?.twitter) missingLinks.push("Twitter (X)");
        if (!item.links?.telegram) missingLinks.push("Telegram");
        if (!item.links?.whitepaper) missingLinks.push("Whitepaper");
        if (!item.links?.cryptototem) missingLinks.push("Página Agregadora");

        // 2. Risco Real de Contrato (Rug Pull Risk)
        const isAudited = item.security?.audited || false;
        const hasContract = item.security?.contractAvailable || false;
        
        let rugPullRisk = 'DESCONHECIDO';
        if (!hasContract && !isAudited) rugPullRisk = 'ALTO'; // Presale sem contrato visível e sem auditoria
        else if (hasContract && !isAudited) rugPullRisk = 'MÉDIO'; // Contrato existe, mas ninguém checou
        else if (isAudited) rugPullRisk = 'BAIXO'; // Auditado

        // Penalidade severa por falta de links ou auditoria
        const isScamSuspicion = missingLinks.length >= 2 || rugPullRisk === 'ALTO';

        // 3. Scores Especializados
        // Hype Score (Engajamento Social, rank, etc)
        const hypeScore = item.metrics?.engagement || 5;
        
        // Security Score (Auditoria, contrato)
        let securityScore = isAudited ? 9 : (hasContract ? 4 : 2);
        if (missingLinks.length > 0) securityScore -= missingLinks.length; // Perde ponto por cada link faltando
        securityScore = Math.max(0, securityScore);

        // Tokenomics Score (Simulado com base em Fundamentals e Team)
        const tokenomicsScore = item.metrics?.tokenomics || 5;
        
        // Fundamentals Score
        const fundamentalsScore = item.metrics?.fundamentals || 5;

        // Overall Score (Backend é a ÚNICA fonte de verdade)
        const rawScore = (
          (fundamentalsScore * 2) + 
          (tokenomicsScore * 2) + 
          (hypeScore * 1) + 
          (securityScore * 4)
        ) / 9;
        
        const score = parseFloat(rawScore.toFixed(1));

        // 4. Veredito Oficial
        let verdict = 'CAUTELA';
        if (missingLinks.length >= 3) {
          verdict = 'DESCARTADO AUTOMATICAMENTE';
        } else if (isScamSuspicion || score < 4) {
          verdict = 'EVITAR';
        } else if (score >= 7.5 && isAudited) {
          verdict = 'ENTRAR FORTE';
        } else if (score >= 6.5 && hypeScore < 6 && isAudited) {
          verdict = 'GEMA DETECTADA'; // Bons fundamentos, baixa visibilidade (verdadeira Gema)
        } else if (score >= 5.0) {
          verdict = 'OPORTUNIDADE';
        }

        // 5. Mock Dados Institucionais (Tokenomics, Heatmap)
        // Geramos randomicamente dados consistentes baseados no id para manter estável
        const hash = String(item.id).split('').reduce((a, b) => a + b.charCodeAt(0), 0);
        
        const mockTokenomics = {
          team: 10 + (hash % 10), // 10-19%
          investors: 15 + (hash % 15), // 15-29%
          community: 30 + (hash % 20), // 30-49%
          treasury: 10 + (hash % 15), // 10-24%
          liquidity: 10 + (hash % 5), // 10-14%
        };
        
        const mockTimeline = [
          { date: "TGE", event: "Initial Unlock", percent: 15 + (hash % 5) },
          { date: "TGE + 3M", event: "Cliff Ends", percent: 0 },
          { date: "TGE + 6M", event: "Linear Vesting", percent: 25 },
          { date: "TGE + 12M", event: "Team Unlock", percent: 20 },
        ];

        return {
          ...item,
          score,
          scores: {
            hype: hypeScore,
            security: securityScore,
            tokenomics: tokenomicsScore,
            fundamentals: fundamentalsScore
          },
          verdict,
          isGem: verdict === 'GEMA DETECTADA',
          missingLinks,
          isScamSuspicion,
          security: {
            ...item.security,
            rugPullRisk,
            // Mock GoPlus/TokenSniffer insights
            contractRisks: isAudited ? [] : (hasContract ? ['Código não verificado', 'Possível fee oculto'] : ['Contrato indisponível para análise on-chain']),
          },
          institutionalData: {
            isSimulated: true, // Aviso legal
            tokenomicsChart: mockTokenomics,
            unlockTimeline: mockTimeline,
            socialHeatmap: {
              twitterVolume: hypeScore * 1000 + (hash % 500),
              sentiment: hypeScore >= 7 ? 'Bullish' : (hypeScore <= 4 ? 'Bearish' : 'Neutral'),
              botActivity: hypeScore >= 8 && missingLinks.length > 0 ? 'High (Suspicious)' : 'Normal'
            }
          },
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
      const sym = item.symbol?.toLowerCase() || '';
      const nameHash = item.name?.toLowerCase().substring(0, 4) || '';
      if (!sym) continue;
      
      const key = `${sym}-${nameHash}`; // Deduplicação mais inteligente (Symbol + Name)
      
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
          // Mescla score mantendo o mais seguro/validado
          existing.metrics.engagement = Math.max(existing.metrics.engagement || 0, item.metrics?.engagement || 0);
          if (item.security?.audited) existing.security.audited = true;
          if (item.security?.contractAvailable) existing.security.contractAvailable = true;
          existing.links = { ...existing.links, ...item.links }; // Junta links encontrados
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
