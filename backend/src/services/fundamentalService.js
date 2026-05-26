import axios from 'axios';
import logger from '../utils/logger.js';

/**
 * Fundamental Analysis Service
 * Proxies CoinGecko and DexScreener to avoid CORS and rate limits.
 */

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";
const DEXSCREENER_BASE = "https://api.dexscreener.com/latest";
const BINANCE_FUTURES = "https://fapi.binance.com/fapi/v1";

class FundamentalService {
  constructor() {
    this.cache = new Map();
    this.CACHE_TTL = 15 * 60 * 1000; // 15 minutes
  }

  async fetchJson(url, timeoutMs = 10000) {
    try {
      const res = await axios.get(url, { 
        timeout: timeoutMs,
        headers: { 'Accept': 'application/json' }
      });
      return res.data;
    } catch (e) {
      if (e.response?.status === 429) {
        logger.warn(`[Fundamental] Rate limited on ${url}`);
      }
      return null;
    }
  }

  async findCoinId(query) {
    const data = await this.fetchJson(`${COINGECKO_BASE}/search?query=${encodeURIComponent(query)}`);
    if (!data?.coins?.length) return null;
    const q = query.toLowerCase();
    return data.coins.find((c) => c.symbol.toLowerCase() === q) ?? data.coins[0];
  }

  async fetchBinanceFuturesData(symbol) {
    const sym = symbol.toUpperCase() + "USDT";
    const [oiNow, oiPrev, fundData] = await Promise.all([
      this.fetchJson(`${BINANCE_FUTURES}/openInterest?symbol=${sym}`),
      this.fetchJson(`${BINANCE_FUTURES}/openInterestHist?symbol=${sym}&period=1h&limit=25`),
      this.fetchJson(`${BINANCE_FUTURES}/fundingRate?symbol=${sym}&limit=1`),
    ]);

    const oiVal = oiNow?.openInterest ? parseFloat(oiNow.openInterest) : null;
    let oiChange = null;
    if (oiPrev && Array.isArray(oiPrev) && oiPrev.length >= 2) {
      const oldest = parseFloat(oiPrev[0].openInterest);
      const newest = parseFloat(oiPrev[oiPrev.length - 1].openInterest);
      oiChange = oldest > 0 ? ((newest - oldest) / oldest) * 100 : null;
    }
    const funding = fundData?.[0]?.fundingRate ? parseFloat(fundData[0].fundingRate) : null;
    return { oi: oiVal, oiChange, funding };
  }

  async fetchDexScreener(symbol) {
    const data = await this.fetchJson(`${DEXSCREENER_BASE}/dex/search?q=${encodeURIComponent(symbol)}`);
    if (!data?.pairs?.length) return [];
    const stableQuotes = ["USDT", "USDC", "BUSD", "DAI"];
    const relevant = data.pairs.filter((p) => stableQuotes.some((s) => p.quoteToken.symbol.toUpperCase().includes(s)));
    const top = (relevant.length > 0 ? relevant : data.pairs).slice(0, 5);
    return top.map((p) => ({
      dex: p.dexId, chainId: p.chainId, pairAddress: p.pairAddress,
      baseToken: p.baseToken.symbol,
      priceUsd: p.priceUsd ? parseFloat(p.priceUsd) : null,
      liquidityUsd: p.liquidity?.usd ?? null,
      volume24h: p.volume?.h24 ?? null,
    }));
  }

  async fetchPriceHistory(id, days = 7) {
    const data = await this.fetchJson(`${COINGECKO_BASE}/coins/${id}/market_chart?vs_currency=usd&days=${days}`);
    return data?.prices?.map((p) => p[1]) ?? null;
  }

  async analyze(query) {
    this.checkCacheSize();
    const cacheKey = query.toLowerCase();
    const cached = this.cache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < this.CACHE_TTL)) {
      return cached.data;
    }

    logger.info(`🔍 [Fundamental] Analisando moeda: ${query}`);
    const coinRef = await this.findCoinId(query);
    if (!coinRef) throw new Error(`Moeda "${query}" não encontrada no CoinGecko.`);

    const [detail, dexPairs, btcHistory, ethHistory, futuresData] = await Promise.all([
      // Otimização Crítica: Desativar tickers e community_data que consomem MUITA memória
      this.fetchJson(`${COINGECKO_BASE}/coins/${coinRef.id}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`),
      this.fetchDexScreener(coinRef.symbol),
      this.fetchPriceHistory("bitcoin", 7),
      this.fetchPriceHistory("ethereum", 7),
      this.fetchBinanceFuturesData(coinRef.symbol),
    ]);

    const assetHistory = await this.fetchPriceHistory(coinRef.id, 7);
    
    // Extrair contrato para check On-Chain
    const platforms = detail?.platforms ?? {};
    let goplusData = null;
    let contractAddress = null;
    let chainId = null;

    const CHAIN_MAP = {
      'ethereum': 1, 'binance-smart-chain': 56, 'arbitrum-one': 42161, 
      'polygon-pos': 137, 'optimistic-ethereum': 10, 'avalanche': 43114, 
      'fantom': 250, 'base': 8453
    };

    for (const [plat, addr] of Object.entries(platforms)) {
      if (CHAIN_MAP[plat] && addr) {
        chainId = CHAIN_MAP[plat];
        contractAddress = addr;
        break; // Pega o primeiro contrato suportado
      }
    }

    if (chainId && contractAddress) {
      goplusData = await this.checkGoPlusSecurity(chainId, contractAddress);
    }

    const result = this.processAnalysisResult(coinRef, detail, dexPairs, btcHistory, ethHistory, futuresData, assetHistory, goplusData);
    
    this.cache.set(cacheKey, { data: result, timestamp: Date.now() });
    return result;
  }

  async checkGoPlusSecurity(chainId, tokenAddress) {
    try {
      const res = await axios.get(`https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${tokenAddress}`, { timeout: 8000 });
      const data = res.data?.result?.[tokenAddress.toLowerCase()];
      if (!data) return null;

      return {
        isHoneypot: data.is_honeypot === '1',
        buyTax: parseFloat(data.buy_tax || '0'),
        sellTax: parseFloat(data.sell_tax || '0'),
        cannotSellAll: data.cannot_sell_all === '1',
        isOpenSource: data.is_open_source === '1',
        hasMint: data.is_mintable === '1',
        ownerAddress: data.owner_address || '',
        ownershipRenounced: (data.owner_address || '') === '' || data.owner_address === '0x0000000000000000000000000000000000000000',
        isScam: data.is_honeypot === '1' || parseFloat(data.buy_tax || '0') >= 0.1 || parseFloat(data.sell_tax || '0') >= 0.1 || data.cannot_sell_all === '1'
      };
    } catch (e) {
      logger.warn(`[Fundamental] Falha GoPlus para ${tokenAddress}: ${e.message}`);
      return null;
    }
  }

  deriveOpenInterest(oi, oiChange, priceChange) {
    if (oi === null) return { value: null, change24h: null, signal: "Desconhecido", insight: "Dados de futuros não disponíveis." };
    let signal = "Neutro";
    let insight = "";
    if (oiChange !== null && priceChange !== null) {
      if (oiChange > 5 && priceChange > 1) { signal = "Long dominante"; insight = "OI e preço em alta — tendência forte."; }
      else if (oiChange > 5 && priceChange < -1) { signal = "Short dominante"; insight = "OI subindo com preço caindo — shorts no comando."; }
      else if (oiChange < -5) { insight = "OI caindo — desalavancagem detectada."; }
      else { insight = "OI estável."; }
    }
    return { value: oi, change24h: oiChange, signal, insight };
  }

  deriveFundingRate(funding) {
    if (funding === null) return { rate: null, status: "Desconhecido", insight: "N/A" };
    const pct = funding * 100;
    let status = pct > 0.05 ? "Positivo" : pct < -0.05 ? "Negativo" : "Neutro";
    return { rate: funding, status, insight: `Funding: ${pct.toFixed(4)}%` };
  }

  deriveMarketSentiment(change24h, funding, oi) {
    let score = 0;
    const factores = [];
    if (change24h > 5) { score += 30; factores.push("Alta de preço"); }
    else if (change24h < -5) { score -= 30; factores.push("Queda de preço"); }
    if (funding.status === "Positivo") score += 10;
    if (oi.signal === "Long dominante") score += 20;
    
    return { 
      label: score > 20 ? "Bullish" : score < -20 ? "Bearish" : "Neutro", 
      score, 
      factores 
    };
  }

  deriveRelativePerformance(assetHistory, btcHistory, ethHistory) {
    const calcRet = (h) => (h && h.length > 1) ? ((h[h.length-1] - h[0]) / h[0]) * 100 : null;
    const assetRet = calcRet(assetHistory);
    const btcRet = calcRet(btcHistory);
    const ethRet = calcRet(ethHistory);
    const vsBTC = (assetRet !== null && btcRet !== null) ? assetRet - btcRet : null;
    const vsETH = (assetRet !== null && ethRet !== null) ? assetRet - ethRet : null;
    
    return { 
      vsBTC7d: vsBTC, vsETH7d: vsETH, 
      classBTC: vsBTC > 0 ? "Outperform" : "Underperform",
      classETH: vsETH > 0 ? "Outperform" : "Underperform",
      insight: "Comparativo 7d vs BTC/ETH"
    };
  }

  deriveProjectAge(genesis) {
    if (!genesis) return { categoria: "Desconhecido", genesisDate: null, insight: "N/A" };
    const months = (new Date().getFullYear() - new Date(genesis).getFullYear()) * 12;
    return { 
      genesisDate: genesis,
      ageMonths: months,
      categoria: months > 18 ? "Maduro (18m+)" : "Novo (<18m)",
      insight: "Idade do projeto"
    };
  }

  processAnalysisResult(coinRef, detail, dexPairs, btcHistory, ethHistory, futuresData, assetHistory, goplusData) {
    const md = detail?.market_data;
    const comm = detail?.community_data;
    const links = detail?.links;
    const circ = md?.circulating_supply ?? null;
    const total = md?.total_supply ?? null;
    const max = md?.max_supply ?? null;
    const mcap = md?.market_cap?.usd ?? null;
    const fdv = md?.fully_diluted_valuation?.usd ?? null;
    const vol24h = md?.total_volume?.usd ?? null;
    const change24h = md?.price_change_percentage_24h ?? null;

    const tokenomics = {
      circulatingSupply: circ, totalSupply: total, maxSupply: max,
      marketCap: mcap, fdv,
      percentCirculating: circ && total ? (circ / total) * 100 : null,
      distribuicao: null, // Removido dados fictícios
    };

    const totalDexLiq = dexPairs.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);
    const liquidity = {
      liquidezTotal: totalDexLiq > 0 ? totalDexLiq : null,
      volume24h: vol24h, volumeFalsoDetectado: null, holders: null, topHoldersConcentracao: null, pares: dexPairs,
    };

    const community = {
      twitterFollowers: comm?.twitter_followers ?? null,
      telegramMembers: comm?.telegram_channel_user_count ?? null,
      redditSubscribers: comm?.reddit_subscribers ?? null,
      scoreEngajamento: (comm?.twitter_followers ?? 0) > 50_000 ? 8 : 4,
    };

    const categories = detail?.categories || [];
    const desc = (detail?.description?.pt || detail?.description?.en || "").replace(/<[^>]*>/g, "").slice(0, 800) || "Sem descrição disponível em português.";
    
    const platforms = detail?.platforms ?? {};
    const contrato = platforms["ethereum"] ?? platforms["binance-smart-chain"] ?? platforms["solana"] ?? Object.values(platforms)[0] ?? "desconhecido";
    const blockchain = Object.keys(platforms)[0]?.replace(/-/g, " ") ?? "desconhecido";

    // Derivações
    const openInterest = this.deriveOpenInterest(futuresData.oi, futuresData.oiChange, change24h);
    const fundingRate = this.deriveFundingRate(futuresData.funding);
    const marketSentiment = this.deriveMarketSentiment(change24h, fundingRate, openInterest);
    const relativePerformance = this.deriveRelativePerformance(assetHistory, btcHistory, ethHistory);
    const projectAge = this.deriveProjectAge(detail?.genesis_date);

    return {
      token: coinRef.name,
      simbolo: coinRef.symbol.toUpperCase(),
      descricao: desc.slice(0, 500), // Reduzido para economizar memória
      setor: categories.slice(0, 3),  // Apenas top 3 categorias
      logoUrl: detail?.image?.small ?? coinRef.thumb ?? "",
      website: links?.homepage?.[0] ?? "desconhecido",
      whitepaper: links?.whitepaper ?? "desconhecido",
      blockchain,
      contrato,
      dataLancamento: detail?.genesis_date ?? "desconhecido",
      preco: md?.current_price?.usd ?? null,
      change24h,
      tokenomics,
      liquidity,
      community,
      openInterest,
      fundingRate,
      marketSentiment,
      relativePerformance,
      projectAge,
      securityAudit: goplusData, // Repasse da auditoria on-chain real
      timestamp: Date.now()
    };
  }

  // Limpeza preventiva de cache para evitar memory leak
  checkCacheSize() {
    if (this.cache.size > 100) {
      logger.info('🧹 [Fundamental] Limpando cache para liberar memória...');
      this.cache.clear();
    }
  }
}

export const fundamentalService = new FundamentalService();
