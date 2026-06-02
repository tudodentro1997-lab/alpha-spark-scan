import axios from 'axios';
import logger from '../utils/logger.js';
import { geminiService } from './analysis/geminiService.js';

/**
 * Fundamental Analysis Service
 * Proxies CoinGecko, DexScreener, and Binance Futures to avoid CORS/rate limits,
 * and enriches coin metrics with dynamic AI fundamental auditing.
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
      this.fetchJson(`${COINGECKO_BASE}/coins/${coinRef.id}?localization=false&tickers=true&market_data=true&community_data=true&developer_data=true`),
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

    for (const [platform, address] of Object.entries(platforms)) {
      if (CHAIN_MAP[platform]) {
        contractAddress = address;
        chainId = CHAIN_MAP[platform];
        break;
      }
    }

    if (contractAddress && chainId) {
      goplusData = await this.fetchGoPlusData(chainId, contractAddress);
    }

    const result = this.processAnalysisResult(coinRef, detail, dexPairs, btcHistory, ethHistory, futuresData, assetHistory, goplusData);
    
    // Gerar auditoria avançada de Equipe, Vesting e Conclusão com IA / Heurística
    const categories = detail?.categories || [];
    const audit = await this.generateAdvancedAudit(coinRef.symbol, coinRef.name, result.descricao, categories, result);
    
    const finalResult = {
      ...result,
      team: audit.team,
      vesting: audit.vesting,
      conclusion: audit.conclusion
    };

    this.cache.set(cacheKey, { timestamp: Date.now(), data: finalResult });
    return finalResult;
  }

  async fetchGoPlusData(chainId, tokenAddress) {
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

  async generateAdvancedAudit(symbol, name, description, categories, marketData = {}) {
    if (geminiService.model) {
      try {
        const uniqueExchanges = [...new Set((marketData.tickers || []).map(t => t.market?.name).filter(Boolean))];
        const listingsStr = uniqueExchanges.length > 0 ? uniqueExchanges.slice(0, 10).join(', ') : 'Apenas DEX ou sem dados';
        
        const securityStr = marketData.securityAudit ? 
          `Is Honeypot: ${marketData.securityAudit.isHoneypot}, Buy Tax: ${marketData.securityAudit.buyTax * 100}%, Sell Tax: ${marketData.securityAudit.sellTax * 100}%, Is Open Source: ${marketData.securityAudit.isOpenSource}, Has Mint: ${marketData.securityAudit.hasMint}, Ownership Renounced: ${marketData.securityAudit.ownershipRenounced}` :
          'Sem auditoria on-chain';

        const devStr = marketData.devData ?
          `Commits (4 semanas): ${marketData.devData.commit_count_4_weeks ?? 0}, Contribuidores PR: ${marketData.devData.pull_request_contributors ?? 0}, Stars: ${marketData.devData.stars ?? 0}` :
          'Dados de desenvolvimento indisponíveis / GitHub não cadastrado';

        const metricsText = `
          Métricas Reais de Mercado e Segurança (Use APENAS estes dados como fatos):
          - Preço Atual: $${marketData.preco ?? 'N/A'}
          - Valor de Mercado (Market Cap): $${marketData.tokenomics?.marketCap ?? 'N/A'}
          - Total Diluído (FDV): $${marketData.tokenomics?.fdv ?? 'N/A'}
          - Suprimento Circulante: ${marketData.tokenomics?.circulatingSupply ?? 'N/A'} (Cerca de ${marketData.tokenomics?.percentCirculating?.toFixed(2) ?? 'N/A'}% do total)
          - Suprimento Total: ${marketData.tokenomics?.totalSupply ?? 'N/A'}
          - Liquidez Total em DEXs: $${marketData.liquidity?.liquidezTotal ?? 'N/A'}
          - Corretoras de Listagem (Exchanges): ${listingsStr}
          - Auditoria do Contrato (GoPlus): ${securityStr}
          - Atividade do GitHub (Desenvolvedores): ${devStr}
          - Seguidores no Twitter: ${marketData.community?.twitterFollowers ?? 'N/A'}
          - Membros no Telegram: ${marketData.community?.telegramMembers ?? 'N/A'}
        `;

        const prompt = `
          Você é um analista fundamentalista de criptoativos sênior da Alpha Spark. 
          Sua tarefa é fazer uma auditoria minuciosa e realista sobre o ativo ${name} (${symbol}).
          
          Dados básicos:
          - Setores: ${(categories || []).join(', ')}
          - Descrição parcial: ${description || 'Sem descrição.'}
          
          ${metricsText}
          
          Você deve responder EXCLUSIVAMENTE um objeto JSON válido contendo dados sobre a EQUIPE por trás do projeto, o cronograma e riscos de VESTING/DESBLOQUEIO de tokens, e uma CONCLUSÃO do analista contendo pontos fortes (oportunidades) e pontos fracos (riscos).
          
          Use português do Brasil. Seja técnico, perspicaz e não use clichês.
          
          DIRETRIZES IMPORTANTES PARA EVITAR ALUCINAÇÕES (Garantir Qualidade do Laudo):
          1. EQUIPE:
             - Se o projeto for muito conhecido ou consolidado (como BTC, ETH, SOL, LINK, ADA, etc.) ou se existirem fundadores públicos documentados na descrição, mencione seus nomes reais no array "members".
             - Se for um projeto menor, memecoin ou sem informações claras de equipe, defina "status" como "anonima" ou "desconhecido" e declare no array "members" apenas o valor ["N/A"] ou ["Equipe Anônima"]. NUNCA invente nomes de pessoas.
          2. VESTING/DESBLOQUEIOS:
             - Analise o Suprimento Circulante em relação ao FDV/Total Supply. Se a proporção for baixa (ex: menos de 50%), explique que há alto risco de diluição por desbloqueios futuros. Se foi alta (ex: > 80%), explique que a maior parte já está em circulação, reduzindo a pressão de despejo.
             - Se os dados de cronograma específico de vesting não estiverem claros nas métricas ou descrição, diga de forma realista que o cronograma exato é indisponível ou pouco transparente, baseando-se apenas na proporção circulante para descrever o risco. NUNCA invente porcentagens de desbloqueio em 60 dias sem indícios claros.
          3. CONCLUSÃO:
             - O resumo deve ser uma análise fundamentalista honesta de 3 a 4 linhas. Seja crítico se o ativo tiver taxas altas no contrato, liquidez excessivamente baixa ou atividade zerada no GitHub.
             
          Estrutura JSON esperada:
          {
            "team": {
              "status": "publica" | "anonima" | "desconhecido",
              "members": ["Nome de Membros Principais ou Fundadores Fundamentais ou 'Equipe Anônima'"],
              "transparencia": "Alta" | "Média" | "Baixa" | "Desconhecida"
            },
            "vesting": {
              "risco": "Baixo" | "Médio" | "Alto" | "Desconhecido",
              "descricao": "Explicação técnica curta do cronograma de vesting/desbloqueios e pressões de venda de tokens.",
              "percentUnlock60dias": 0.0
            },
            "conclusion": {
              "tipoAtivo": "Projeto sólido" | "Possível scam" | "Especulativo" | "Utilitário DeFi",
              "estrategia": "Hold longo prazo" | "Swing Trade" | "Especulação rápida" | "Evitar",
              "confiancaAnalise": "Alta" | "Média" | "Baixa",
              "resumo": "Um resumo brilhante e profissional de 3 a 4 linhas sobre o projeto, avaliando seu valor intrínseco.",
              "riscos": ["Ponto fraco/Risco 1", "Ponto fraco/Risco 2", "Ponto fraco/Risco 3"],
              "oportunidades": ["Ponto forte/Oportunidade 1", "Ponto forte/Oportunidade 2", "Ponto forte/Oportunidade 3"]
            }
          }
        `;
        
        const result = await geminiService.model.generateContent(prompt);
        const text = result.response.text();
        const cleaned = text.replace(/```json/g, "").replace(/```/g, "").trim();
        const parsed = JSON.parse(cleaned);
        if (parsed.team && parsed.vesting && parsed.conclusion) {
          return parsed;
        }
      } catch (err) {
        logger.error(`[Fundamental] Erro ao usar Gemini para auditoria: ${err.message}`);
      }
    }
    
    // Fallback de alta qualidade
    return this.getStaticAudit(symbol, name);
  }

  getStaticAudit(symbol, name) {
    const sym = (symbol || '').toUpperCase();
    
    if (sym === "BTC" || sym === "BITCOIN") {
      return {
        team: { status: "anonima", members: ["Satoshi Nakamoto"], transparencia: "Alta" },
        vesting: { risco: "Baixo", descricao: "Sem vesting. Emissão 100% controlada por mineração. Mais de 93% de todo o suprimento já emitido. Risco de dumping institucional nulo.", percentUnlock60dias: 0.0 },
        conclusion: {
          tipoAtivo: "Projeto sólido", estrategia: "Hold longo prazo", confiancaAnalise: "Alta",
          resumo: "Bitcoin é o ouro digital e a rede descentralizada mais segura do planeta. Ativo de reserva global insubstituível.",
          riscos: ["Regulação governamental severa", "Volatilidade macroeconômica"],
          oportunidades: ["Adoção institucional contínua (ETFs)", "Escassez absoluta programada (21M)"]
        }
      };
    }
    
    if (sym === "ETH" || sym === "ETHEREUM") {
      return {
        team: { status: "publica", members: ["Vitalik Buterin", "Joseph Lubin"], transparencia: "Alta" },
        vesting: { risco: "Baixo", descricao: "Distribuição consolidada. Taxa de emissão dinâmica controlada pelo mecanismo de queima (EIP-1559) e staking do Beacon Chain.", percentUnlock60dias: 0.1 },
        conclusion: {
          tipoAtivo: "Projeto sólido", estrategia: "Hold longo prazo", confiancaAnalise: "Alta",
          resumo: "Ethereum é a principal plataforma de contratos inteligentes do mercado, líder isolada em Valor Total Travado (TVL) e ecossistema de L2s.",
          riscos: ["Taxas de gás elevadas na rede principal", "Forte concorrência de L1s mais rápidas (SOL)"],
          oportunidades: ["Deflação em momentos de alta atividade", "Padrão ouro para finanças descentralizadas (DeFi)"]
        }
      };
    }
    
    if (sym === "SOL" || sym === "SOLANA") {
      return {
        team: { status: "publica", members: ["Anatoly Yakovenko", "Raj Gokal"], transparencia: "Alta" },
        vesting: { risco: "Baixo", descricao: "A maior parte dos tokens está destravada. Vesting de investidores iniciais e equipe concluído. Emissão controlada por taxa de inflação decrescente.", percentUnlock60dias: 0.3 },
        conclusion: {
          tipoAtivo: "Projeto sólido", estrategia: "Hold longo prazo", confiancaAnalise: "Alta",
          resumo: "Solana se consolidou como a rede de alta velocidade definitiva, dominando o mercado de varejo, NFTs, memecoins e micropagamentos.",
          riscos: ["Histórico de interrupções na rede", "Alta dependência de taxas baixas para viabilidade técnica"],
          oportunidades: ["Adoção em massa por velocidade e custos imperceptíveis", "Crescimento explosivo do ecossistema de varejo"]
        }
      };
    }

    // Heurística geral para outros tokens
    return {
      team: { status: "desconhecido", members: ["Fundadores / Equipe do Projeto"], transparencia: "Média" },
      vesting: { risco: "Médio", descricao: "Dados específicos do cronograma detalhado de vesting não disponíveis na API pública do CoinGecko. Avalie a proporção de suprimento circulante.", percentUnlock60dias: null },
      conclusion: {
        tipoAtivo: "Especulativo", estrategia: "Swing Trade", confiancaAnalise: "Média",
        resumo: `Projeto no setor de criptoativos com dinâmica de mercado ativa. Fundamentos dependem do ecossistema e utilidade prática.`,
        riscos: ["Alta correlação com o BTC", "Liquidez fragmentada em DEXs menores"],
        oportunidades: ["Possível momentum de alta em altseasons", "Crescimento orgânico se utilidade prática for provada"]
      }
    };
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
      distribuicao: null,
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

    const tickers = (detail?.tickers || []).map((t) => ({ market: { name: t?.market?.name } }));
    const devData = detail?.developer_data || null;

    return {
      token: coinRef.name,
      simbolo: coinRef.symbol.toUpperCase(),
      descricao: desc.slice(0, 500),
      setor: categories.slice(0, 3),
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
      securityAudit: goplusData,
      tickers,
      devData,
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
