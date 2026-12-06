import axios from 'axios';
import logger from '../utils/logger.js';
import { aiProvider } from './ai/aiProvider.js';
import { CoinPaprikaProvider } from './external/marketDataProvider.js';
import { providerMetrics } from './observability/providerMetrics.js';
import { FundamentalSnapshot } from '../models/FundamentalSnapshot.js';

/**
 * Fundamental Analysis Service
 * Proxies CoinGecko, DexScreener, and Binance Futures to avoid CORS/rate limits,
 * and enriches coin metrics with dynamic AI fundamental auditing.
 */

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";
const DEXSCREENER_BASE = "https://api.dexscreener.com/latest";
const BINANCE_FUTURES = "https://fapi.binance.com/fapi/v1";
const DEFILLAMA_BASE = "https://api.llama.fi";
const DROPSTAB_BASE = "https://public-api.dropstab.com/api/v1";
const DISCOVERY_FALLBACK_UNIVERSE = [
  'ONDO', 'PENDLE', 'INJ', 'ARB', 'OP', 'JUP',
  'RAY', 'RNDR', 'FET', 'ENA', 'TIA', 'STX'
];

const HOLD_BLUE_CHIPS = new Set(['BTC', 'ETH', 'SOL', 'BNB', 'AVAX']);
const HOLD_ESTABLISHED = new Set(['LINK', 'AAVE', 'NEAR', 'UNI']);
const DISCOVERY_EXCLUDED_SYMBOLS = new Set([
  'USDT', 'USDC', 'DAI', 'FDUSD', 'USDE', 'USDS', 'TUSD', 'PYUSD', 'FRAX',
  'WBTC', 'WETH', 'STETH', 'WSTETH', 'CBETH', 'RETH',
  'CASH', 'XAUT', 'PAXG', 'DOGE', 'SHIB', 'PEPE', 'FLOKI', 'BONK', 'WIF', 'MOG', 'FARTCOIN',
  'TRUMP', 'MELANIA', 'PENGU', 'SPX', 'BRETT', 'POPCAT', 'TURBO'
]);
const DISCOVERY_EXCLUDED_NAME_PATTERN = /\b(stable|usd|gold|tether|wrapped|bridged|staked|liquid staking|leveraged|bull|bear|2x|3x|meme|dog|cat|inu)\b/i;
const DISCOVERY_MIN_MARKET_CAP = 25_000_000;
const DISCOVERY_MAX_MARKET_CAP = 3_000_000_000;

const providerFromUrl = (url) => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes('coingecko')) return 'coingecko';
    if (host.includes('dexscreener')) return 'dexscreener';
    if (host.includes('binance')) return 'binance';
    if (host.includes('llama')) return 'defillama';
    if (host.includes('dropstab')) return 'dropstab';
    if (host.includes('goplus')) return 'goplus';
    if (host.includes('coinpaprika')) return 'coinpaprika';
    if (host.includes('cryptorank')) return 'cryptorank';
    if (host.includes('foundico')) return 'foundico';
    if (host.includes('apify')) return 'apify';
    if (host.includes('geckoterminal')) return 'geckoterminal';
    return host || 'external';
  } catch {
    return 'external';
  }
};

const MATURE_L1_WHITELIST = new Set([
  'BTC', 'ETH', 'SOL', 'BNB', 'ADA', 'AVAX', 'DOT', 'NEAR', 'ATOM',
  'XRP', 'LTC', 'TRX', 'TON', 'XLM', 'ICP', 'HBAR', 'ETC', 'FIL', 'KAS'
]);

const EXPLORER_BASE_URLS = {
  'ethereum': 'https://etherscan.io/token/',
  'binance-smart-chain': 'https://bscscan.com/token/',
  'polygon-pos': 'https://polygonscan.com/token/',
  'arbitrum-one': 'https://arbiscan.io/token/',
  'optimistic-ethereum': 'https://optimistic.etherscan.io/token/',
  'avalanche': 'https://snowtrace.io/token/',
  'fantom': 'https://ftmscan.com/token/',
  'base': 'https://basescan.org/token/',
  'solana': 'https://solscan.io/token/',
};

const DEX_CHAIN_ALIASES = {
  'ethereum': new Set(['ethereum']),
  'binance-smart-chain': new Set(['bsc', 'binance-smart-chain']),
  'polygon-pos': new Set(['polygon', 'polygon-pos']),
  'arbitrum-one': new Set(['arbitrum', 'arbitrum-one']),
  'optimistic-ethereum': new Set(['optimism', 'optimistic-ethereum']),
  'avalanche': new Set(['avalanche']),
  'fantom': new Set(['fantom']),
  'base': new Set(['base']),
  'solana': new Set(['solana']),
};

const NATIVE_DEX_CHAINS = {
  SOL: 'solana',
};

const COIN_ID_MAP = {
  'btc': { id: 'bitcoin', symbol: 'btc', name: 'Bitcoin' },
  'bitcoin': { id: 'bitcoin', symbol: 'btc', name: 'Bitcoin' },
  'eth': { id: 'ethereum', symbol: 'eth', name: 'Ethereum' },
  'ethereum': { id: 'ethereum', symbol: 'eth', name: 'Ethereum' },
  'sol': { id: 'solana', symbol: 'sol', name: 'Solana' },
  'bnb': { id: 'binancecoin', symbol: 'bnb', name: 'BNB' },
  'xrp': { id: 'ripple', symbol: 'xrp', name: 'XRP' },
  'ada': { id: 'cardano', symbol: 'ada', name: 'Cardano' },
  'doge': { id: 'dogecoin', symbol: 'doge', name: 'Dogecoin' },
  'avax': { id: 'avalanche-2', symbol: 'avax', name: 'Avalanche' },
  'dot': { id: 'polkadot', symbol: 'dot', name: 'Polkadot' },
  'link': { id: 'chainlink', symbol: 'link', name: 'Chainlink' },
  'matic': { id: 'matic-network', symbol: 'matic', name: 'Polygon' },
  'pol': { id: 'matic-network', symbol: 'matic', name: 'Polygon' },
  'near': { id: 'near', symbol: 'near', name: 'NEAR Protocol' },
  'atom': { id: 'cosmos', symbol: 'atom', name: 'Cosmos Hub' },
  'uni': { id: 'uniswap', symbol: 'uni', name: 'Uniswap' },
  'arb': { id: 'arbitrum', symbol: 'arb', name: 'Arbitrum' },
  'op': { id: 'optimism', symbol: 'op', name: 'Optimism' },
  'inj': { id: 'injective-protocol', symbol: 'inj', name: 'Injective' },
  'pepe': { id: 'pepe', symbol: 'pepe', name: 'Pepe' },
  'floki': { id: 'floki', symbol: 'floki', name: 'FLOKI' },
  'bonk': { id: 'bonk', symbol: 'bonk', name: 'Bonk' },
  'wif': { id: 'dogwifcoin', symbol: 'wif', name: 'dogwifhat' },
  'shib': { id: 'shiba-inu', symbol: 'shib', name: 'Shiba Inu' },
  'ltc': { id: 'litecoin', symbol: 'ltc', name: 'Litecoin' },
  'trx': { id: 'tron', symbol: 'trx', name: 'TRON' },
  'sui': { id: 'sui', symbol: 'sui', name: 'Sui' },
  'apt': { id: 'aptos', symbol: 'apt', name: 'Aptos' },
  'aave': { id: 'aave', symbol: 'aave', name: 'Aave' },
  'mkr': { id: 'maker', symbol: 'mkr', name: 'Maker' },
  'etc': { id: 'ethereum-classic', symbol: 'etc', name: 'Ethereum Classic' },
  'fil': { id: 'filecoin', symbol: 'fil', name: 'Filecoin' },
  'vet': { id: 'vechain', symbol: 'vet', name: 'VeChain' },
  'hbar': { id: 'hedera-hashgraph', symbol: 'hbar', name: 'Hedera' },
  'ftm': { id: 'fantom', symbol: 'ftm', name: 'Fantom' },
  'algo': { id: 'algorand', symbol: 'algo', name: 'Algorand' },
  'rndr': { id: 'render-token', symbol: 'rndr', name: 'Render' },
  'render': { id: 'render-token', symbol: 'rndr', name: 'Render' },
  'fet': { id: 'fetch-ai', symbol: 'fet', name: 'Fetch.ai' },
  'grt': { id: 'the-graph', symbol: 'grt', name: 'The Graph' },
  'theta': { id: 'theta-token', symbol: 'theta', name: 'Theta Network' },
  'sei': { id: 'sei-network', symbol: 'sei', name: 'Sei' },
  'sand': { id: 'the-sandbox', symbol: 'sand', name: 'The Sandbox' },
  'mana': { id: 'decentraland', symbol: 'mana', name: 'Decentraland' },
  'axs': { id: 'axie-infinity', symbol: 'axs', name: 'Axie Infinity' },
  'crv': { id: 'curve-dao-token', symbol: 'crv', name: 'Curve DAO' },
  'ldo': { id: 'lido-dao', symbol: 'ldo', name: 'Lido DAO' },
  'snx': { id: 'havven', symbol: 'snx', name: 'Synthetix' },
  'comp': { id: 'compound-governance-token', symbol: 'comp', name: 'Compound' },
  'sushi': { id: 'sushi', symbol: 'sushi', name: 'SushiSwap' },
  'cake': { id: 'pancakeswap-token', symbol: 'cake', name: 'PancakeSwap' },
  'jup': { id: 'jupiter-exchange-solana', symbol: 'jup', name: 'Jupiter' },
  'ray': { id: 'raydium', symbol: 'ray', name: 'Raydium' },
  'pendle': { id: 'pendle', symbol: 'pendle', name: 'Pendle' },
  'ena': { id: 'ethena', symbol: 'ena', name: 'Ethena' },
  'ondo': { id: 'ondo-finance', symbol: 'ondo', name: 'Ondo Finance' },
  'wld': { id: 'worldcoin-wld', symbol: 'wld', name: 'Worldcoin' },
  'pyth': { id: 'pyth-network', symbol: 'pyth', name: 'Pyth Network' },
  'strk': { id: 'starknet', symbol: 'strk', name: 'Starknet' },
  'mog': { id: 'mog-coin', symbol: 'mog', name: 'Mog Coin' },
  'gmx': { id: 'gmx', symbol: 'gmx', name: 'GMX' },
  'ton': { id: 'the-open-network', symbol: 'ton', name: 'Toncoin' },
  'xlm': { id: 'stellar', symbol: 'xlm', name: 'Stellar' },
  'icp': { id: 'internet-computer', symbol: 'icp', name: 'Internet Computer' },
  'kas': { id: 'kaspa', symbol: 'kas', name: 'Kaspa' },
  'tia': { id: 'celestia', symbol: 'tia', name: 'Celestia' },
  'stx': { id: 'blockstack', symbol: 'stx', name: 'Stacks' },
  'imx': { id: 'immutable-x', symbol: 'imx', name: 'Immutable' },
  'rune': { id: 'thorchain', symbol: 'rune', name: 'THORChain' },
  'egld': { id: 'elrond-erd-2', symbol: 'egld', name: 'MultiversX' },
  'flow': { id: 'flow', symbol: 'flow', name: 'Flow' },
  'mina': { id: 'mina-protocol', symbol: 'mina', name: 'Mina Protocol' },
};

function hasCuratedIdentity(symbol, identity) {
  const curated = COIN_ID_MAP[String(symbol || '').toLowerCase()];
  return Boolean(curated && identity?.status === 'confirmed' && identity.coinGeckoId === curated.id);
}

const DEFILLAMA_CURATED_SLUGS = {
  AAVE: ['aave-v3', 'aave-v2'],
  UNI: ['uniswap-v3', 'uniswap-v2'],
  GMX: ['gmx'],
  LDO: ['lido'],
  CRV: ['curve-dex'],
  COMP: ['compound-v3', 'compound'],
  BAL: ['balancer-v2'],
  SUSHI: ['sushiswap'],
  CAKE: ['pancakeswap-amm'],
  JUP: ['jupiter'],
  RAY: ['raydium'],
  PENDLE: ['pendle'],
  ENA: ['ethena'],
  INJ: ['injective'],
};

class FundamentalService {
  constructor() {
    this.cache = new Map();
    this.coinSearchCache = new Map();
    this.coinDetailCache = new Map();
    this.priceHistoryCache = new Map();
    this.simplePriceCache = new Map();
    this.marketHistoryCache = new Map();
    this.holdScanCache = new Map();
    this.defiLlamaProtocolsCache = null;
    this.dropstabUnlocksCache = null;
    this.discoveryMarketCache = null;
    this.discoveryAuditCursor = 0;
    this.marketDataProvider = new CoinPaprikaProvider({
      fetchJson: (...args) => this.fetchJson(...args),
    });
    this.CACHE_TTL = 30 * 60 * 1000; // 30 minutes
    this.SLOW_FUNDAMENTAL_TTL = 6 * 60 * 60 * 1000; // 6 hours
  }

  deriveExchangeListings(tickers) {
    if (!tickers?.length) return { cexList: [], dexOnly: true, topTier: false, insight: "Sem dados de listagem." };
    const allExchanges = [...new Set(tickers.map((t) => t.market?.name).filter(Boolean))];
    const topTierNames = ["Binance", "Coinbase", "Bybit", "OKX", "Huobi", "Kraken", "Gate.io", "KuCoin"];
    const cexList = allExchanges.filter((e) => !e.toLowerCase().includes("dex")).slice(0, 10);
    const topTier = cexList.some((e) => topTierNames.some((t) => e.includes(t)));
    return { 
      cexList, 
      dexOnly: cexList.length === 0, 
      topTier, 
      insight: topTier ? "Listado em Tier 1" : "Listagem limitada" 
    };
  }

  translateMissingCode(code) {
    const map = {
      'coingecko_detail_unavailable': 'Dados de perfil detalhados indisponíveis no CoinGecko.',
      'market_data_fallback_used': 'Dados básicos vieram do fallback CoinPaprika; confirme a cobertura em fonte primária.',
      'official_website_unverified': 'Website oficial não pôde ser verificado de forma confiável.',
      'whitepaper_unavailable': 'Documento técnico (whitepaper) não encontrado nas fontes consultadas.',
      'token_allocation_unavailable': 'Gráfico de alocação/distribuição de tokens indisponível nas fontes públicas.',
      'dropstab_unlock_schedule_unavailable': 'Calendário de desbloqueio não encontrado no DropsTab.',
      'unlock_schedule_source_missing': 'Sem fonte dedicada para o cronograma de vesting.',
      'goplus_contract_security_unavailable': 'Auditoria de contrato automatizada indisponível no GoPlus.',
      'native_or_no_contract_security_source': 'Ativo opera de forma nativa e não possui contrato EVM auditável no GoPlus.',
      'dex_liquidity_unavailable': 'Liquidez em corretoras descentralizadas (DEX) não mapeada.',
      'holders_count_unavailable': 'Número de detentores (holders) do token indisponível.',
      'top_holders_concentration_unavailable': 'Concentração do Top 10 de holders não calculada.',
      'defillama_protocol_metrics_unavailable': 'Métricas de TVL/Receita de protocolo não localizadas no DefiLlama.',
      'github_developer_data_unavailable': 'Atividade do GitHub indisponível ou repositório não configurado no CoinGecko.',
      'community_metrics_sparse': 'Métricas de redes sociais esparsas (seguidores insuficientes).',
      'ai_audit_unavailable_static_fallback_used': 'Auditoria avançada de IA indisponível, usando regras básicas estáticas.',
      'asset_identity_limited': 'A identidade canônica do ativo não possui contrato ou rede nativa confirmada.',
      'dex_contract_match_unavailable': 'Nenhum par DEX com contrato e blockchain correspondentes foi confirmado.'
    };
    return map[code] || code;
  }

  async fetchJson(url, timeoutMs = 10000, extraHeaders = {}) {
    const provider = providerFromUrl(url);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const started = Date.now();
      try {
        const res = await axios.get(url, {
          timeout: timeoutMs,
          headers: { 'Accept': 'application/json', ...extraHeaders }
        });
        providerMetrics.recordRequest(provider, { ok: true, latencyMs: Date.now() - started, statusCode: res.status });
        return res.data;
      } catch (e) {
        providerMetrics.recordRequest(provider, {
          latencyMs: Date.now() - started,
          statusCode: e.response?.status,
          timeout: e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT',
        });
        if (e.response?.status === 429) {
          logger.warn(`[Fundamental] Rate limited on ${url}${attempt === 0 ? '; retrying once' : ''}`);
          if (attempt === 0) {
            const retryAfterSeconds = Math.min(Number(e.response?.headers?.['retry-after'] || 1.5), 5);
            await new Promise((resolve) => setTimeout(resolve, retryAfterSeconds * 1000));
            continue;
          }
        } else if (e.response?.status === 401) {
          logger.warn(`[Fundamental] Unauthorized on ${url}`);
        }
        return null;
      }
    }
    return null;
  }

  async findCoinId(query) {
    const key = String(query || '').trim().toLowerCase();
    const cached = this.coinSearchCache.get(key);
    if (cached && (Date.now() - cached.timestamp < this.SLOW_FUNDAMENTAL_TTL)) {
      providerMetrics.recordCacheHit('coingecko');
      return cached.data;
    }
    providerMetrics.recordCacheMiss('coingecko');

    // Curated aliases are the safest way to resolve common symbols.
    const staticEntry = COIN_ID_MAP[key];
    if (staticEntry) {
      const resolved = { ...staticEntry, resolution: 'curated_alias' };
      this.coinSearchCache.set(key, { timestamp: Date.now(), data: resolved });
      return resolved;
    }

    // IDs explicitos com hifen sao desambiguados pelo endpoint canonico do CoinGecko.
    if (key.includes('-')) {
      const directDetail = await this.fetchCoinDetail(key);
      if (directDetail?.id === key) {
        const resolved = {
          id: directDetail.id,
          symbol: directDetail.symbol,
          name: directDetail.name,
          market_cap_rank: directDetail.market_cap_rank,
          resolution: 'coingecko_explicit_id',
        };
        this.coinSearchCache.set(key, { timestamp: Date.now(), data: resolved });
        return resolved;
      }
    }

    const data = await this.fetchJson(`${COINGECKO_BASE}/search?query=${encodeURIComponent(query)}`);
    if (data?.coins?.length) {
      const normalizedQuery = this.normalizeText(query);
      const exactIdentityMatches = data.coins.filter((coin) => (
        this.normalizeText(coin.id) === normalizedQuery
        || this.normalizeText(coin.name) === normalizedQuery
      ));
      const exactSymbolMatches = data.coins.filter((coin) => String(coin.symbol || '').toLowerCase() === key);

      let found = null;
      if (exactIdentityMatches.length === 1) {
        found = exactIdentityMatches[0];
      } else if (exactSymbolMatches.length === 1) {
        found = exactSymbolMatches[0];
      } else if (data.coins.length === 1) {
        found = data.coins[0];
      }

      if (!found) {
        const candidates = (exactSymbolMatches.length ? exactSymbolMatches : data.coins)
          .slice(0, 5)
          .map((coin) => `${coin.name} (${String(coin.symbol || '').toUpperCase()}, id: ${coin.id})`)
          .join('; ');
        const error = new Error(`Ativo ambiguo para "${query}". Informe o CoinGecko ID ou escolha um ativo especifico. Candidatos: ${candidates}`);
        error.code = 'AMBIGUOUS_ASSET';
        error.statusCode = 409;
        throw error;
      }

      found = { ...found, resolution: 'coingecko_exact_match' };
      this.coinSearchCache.set(key, { timestamp: Date.now(), data: found });
      return found;
    }

    const fallback = await this.marketDataProvider.resolve(query);
    if (fallback) {
      this.coinSearchCache.set(key, { timestamp: Date.now(), data: fallback });
      return fallback;
    }
    return null;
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

  buildCanonicalIdentity(coinRef, detail) {
    const platforms = detail?.platforms || {};
    const contracts = Object.entries(platforms)
      .filter(([, address]) => Boolean(String(address || '').trim()))
      .map(([platform, address]) => ({
        platform,
        address: String(address).trim(),
        normalizedAddress: this.normalizeContractAddress(platform, address),
      }));
    const assetPlatformId = detail?.asset_platform_id || null;
    const primaryContract = contracts.find((item) => item.platform === assetPlatformId) || contracts[0] || null;
    const symbol = String(coinRef?.symbol || '').toUpperCase();
    const isKnownNative = Boolean(MATURE_L1_WHITELIST.has(symbol) && COIN_ID_MAP[symbol.toLowerCase()]?.id === coinRef?.id && coinRef?.provider !== 'coinpaprika');
    const nativeChain = contracts.length === 0 && isKnownNative ? (NATIVE_DEX_CHAINS[symbol] || null) : null;

    return {
      coinGeckoId: coinRef?.id || null,
      symbol,
      name: coinRef?.name || detail?.name || null,
      resolution: coinRef?.resolution || 'unknown',
      assetPlatformId,
      primaryPlatform: primaryContract?.platform || nativeChain,
      primaryContract,
      contracts,
      nativeChain,
      status: coinRef?.id && (contracts.length > 0 || isKnownNative)
        ? 'confirmed'
        : 'limited',
    };
  }

  normalizeContractAddress(platform, address) {
    const rawAddress = String(address || '').trim();
    const isEvmAddress = /^0x[0-9a-fA-F]+$/.test(rawAddress);
    return isEvmAddress ? rawAddress.toLowerCase() : rawAddress;
  }

  isDexPairCanonical(pair, identity) {
    if (!identity) return false;
    const pairChain = String(pair?.chainId || '').toLowerCase();
    const baseAddress = String(pair?.baseToken?.address || '').trim();

    if (identity.contracts?.length) {
      return identity.contracts.some((contract) => {
        const aliases = DEX_CHAIN_ALIASES[contract.platform] || new Set([contract.platform]);
        const normalizedBaseAddress = this.normalizeContractAddress(contract.platform, baseAddress);
        return contract.normalizedAddress === normalizedBaseAddress && aliases.has(pairChain);
      });
    }

    // Uma rede e um ticker não identificam de forma única o contrato negociado.
    return false;
  }

  async fetchDexScreener(identity) {
    const searchTerm = identity?.primaryContract?.address || identity?.symbol;
    if (!searchTerm) return [];
    const data = await this.fetchJson(`${DEXSCREENER_BASE}/dex/search?q=${encodeURIComponent(searchTerm)}`);
    if (!data?.pairs?.length) return [];
    const stableQuotes = ["USDT", "USDC", "BUSD", "DAI"];
    const canonical = data.pairs.filter((pair) => this.isDexPairCanonical(pair, identity));
    const relevant = canonical.filter((p) => stableQuotes.some((s) => p.quoteToken.symbol.toUpperCase().includes(s)));
    return (relevant.length > 0 ? relevant : canonical).slice(0, 5).map((p) => ({
      dex: p.dexId, chainId: p.chainId, pairAddress: p.pairAddress,
      baseToken: p.baseToken.symbol,
      baseTokenAddress: p.baseToken.address || null,
      priceUsd: p.priceUsd ? parseFloat(p.priceUsd) : null,
      liquidityUsd: p.liquidity?.usd ?? null,
      volume24h: p.volume?.h24 ?? null,
      identityVerified: true,
    }));
  }

  async fetchPriceHistory(id, days = 7) {
    const cacheKey = `${id}:${days}`;
    const cached = this.priceHistoryCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < this.SLOW_FUNDAMENTAL_TTL)) {
      providerMetrics.recordCacheHit('coingecko');
      return cached.data;
    }
    providerMetrics.recordCacheMiss('coingecko');
    const data = await this.fetchJson(`${COINGECKO_BASE}/coins/${id}/market_chart?vs_currency=usd&days=${days}`);
    const prices = data?.prices?.map((p) => p[1]) ?? null;
    if (prices) this.priceHistoryCache.set(cacheKey, { timestamp: Date.now(), data: prices });
    return prices;
  }

  async fetchSimplePrices(ids = []) {
    const normalizedIds = [...new Set((ids || []).map((id) => String(id || '').trim().toLowerCase()).filter(Boolean))];
    if (!normalizedIds.length) return {};
    const cacheKey = normalizedIds.sort().join(',');
    const cached = this.simplePriceCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < 15 * 60 * 1000)) {
      providerMetrics.recordCacheHit('coingecko');
      return cached.data;
    }
    providerMetrics.recordCacheMiss('coingecko');

    const data = await this.fetchJson(
      `${COINGECKO_BASE}/simple/price?ids=${encodeURIComponent(cacheKey)}&vs_currencies=usd&include_24hr_change=true`,
      12000
    );
    const prices = {};
    const optionalPriceNumber = (value) => {
      if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    };
    for (const id of normalizedIds) {
      const item = data?.[id];
      prices[id] = {
        price: optionalPriceNumber(item?.usd),
        change24h: optionalPriceNumber(item?.usd_24h_change)
      };
    }
    this.simplePriceCache.set(cacheKey, { timestamp: Date.now(), data: prices });
    return prices;
  }

  async fetchMarketHistory(id, days = 90) {
    const cacheKey = `${id}:${days}:market`;
    const cached = this.marketHistoryCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < this.SLOW_FUNDAMENTAL_TTL)) {
      providerMetrics.recordCacheHit('coingecko');
      return cached.data;
    }
    providerMetrics.recordCacheMiss('coingecko');
    const data = await this.fetchJson(`${COINGECKO_BASE}/coins/${id}/market_chart?vs_currency=usd&days=${days}`);
    if (!data) return null;
    const normalized = {
      prices: Array.isArray(data.prices) ? data.prices : [],
      marketCaps: Array.isArray(data.market_caps) ? data.market_caps : [],
      volumes: Array.isArray(data.total_volumes) ? data.total_volumes : [],
      days,
    };
    this.marketHistoryCache.set(cacheKey, { timestamp: Date.now(), data: normalized });
    return normalized;
  }

  async fetchCoinDetail(id, coinRef = null) {
    const cached = this.coinDetailCache.get(id);
    if (cached && (Date.now() - cached.timestamp < this.SLOW_FUNDAMENTAL_TTL)) {
      providerMetrics.recordCacheHit(cached.data?._providerMeta?.provider || 'coingecko');
      return cached.data;
    }
    providerMetrics.recordCacheMiss(coinRef?.provider || 'coingecko');
    if (coinRef?.provider === 'coinpaprika') {
      const fallbackDetail = await this.marketDataProvider.fetchDetail(coinRef);
      if (fallbackDetail) this.coinDetailCache.set(id, { timestamp: Date.now(), data: fallbackDetail });
      return fallbackDetail;
    }
    const detail = await this.fetchJson(`${COINGECKO_BASE}/coins/${id}?localization=false&tickers=true&market_data=true&community_data=true&developer_data=true`);
    if (detail) {
      this.coinDetailCache.set(id, { timestamp: Date.now(), data: detail });
      return detail;
    }
    return null;
  }

  selectDiscoveryMarketCandidates(markets = [], limit = 12) {
    const candidates = markets
      .map((coin) => {
        const marketCap = Number(coin.market_cap || 0);
        const volume24h = Number(coin.total_volume || 0);
        const rank = Number(coin.market_cap_rank || 9999);
        const change7d = Number(coin.price_change_percentage_7d_in_currency ?? 0);
        const change30d = Number(coin.price_change_percentage_30d_in_currency ?? 0);
        const circulating = Number(coin.circulating_supply || 0);
        const totalSupply = Number(coin.total_supply || 0);
        const discoveryTvl = Number(coin.discovery_tvl || 0);
        const turnover = marketCap > 0 ? volume24h / marketCap : 0;
        const circulatingRatio = totalSupply > 0 ? circulating / totalSupply : null;
        const symbol = String(coin.symbol || '').toUpperCase();
        const name = String(coin.name || '');

        const tvlToMarketCap = marketCap > 0 ? discoveryTvl / marketCap : 0;
        const discoveryLane = discoveryTvl >= 10_000_000
          ? 'PROTOCOL_TRACTION'
          : marketCap < 150_000_000
            ? 'MICRO_CAP'
            : marketCap < 750_000_000
              ? 'EMERGING'
              : 'GROWTH';

        let prefilterScore = 0;
        if (marketCap >= 150_000_000 && marketCap < 750_000_000) prefilterScore += 30;
        else if (marketCap < 150_000_000) prefilterScore += 24;
        else if (marketCap <= 1_500_000_000) prefilterScore += 22;
        else prefilterScore += 16;
        if (turnover >= 0.02 && turnover <= 0.35) prefilterScore += 25;
        else if (turnover >= 0.005 && turnover <= 0.6) prefilterScore += 15;
        if (circulatingRatio === null) prefilterScore += 5;
        else if (circulatingRatio >= 0.65) prefilterScore += 20;
        else if (circulatingRatio >= 0.4) prefilterScore += 10;
        if (change30d <= 40 && change30d >= -40) prefilterScore += 15;
        else if (change30d <= 80) prefilterScore += 5;
        if (change7d <= 20 && change7d >= -25) prefilterScore += 10;
        if (discoveryTvl >= 50_000_000) prefilterScore += 30;
        else if (discoveryTvl >= 10_000_000) prefilterScore += 20;
        else if (discoveryTvl >= 1_000_000) prefilterScore += 10;
        if (tvlToMarketCap >= 0.2) prefilterScore += 12;
        else if (tvlToMarketCap >= 0.05) prefilterScore += 6;

        const selectionReasons = [];
        if (discoveryLane === 'PROTOCOL_TRACTION') selectionReasons.push('Produto com TVL publico relevante.');
        if (marketCap < 150_000_000) selectionReasons.push('Projeto pequeno ainda fora do grupo dominante.');
        else if (marketCap < 750_000_000) selectionReasons.push('Projeto em faixa emergente de capitalizacao.');
        if (turnover >= 0.02 && turnover <= 0.35) selectionReasons.push('Liquidez negociada compativel com o porte.');
        if (circulatingRatio !== null && circulatingRatio >= 0.65) selectionReasons.push('Maioria do supply estimado ja esta circulando.');
        if (change30d <= 25 && change30d >= -30) selectionReasons.push('Preco sem alta excessiva no recorte de 30 dias.');

        return {
          id: coin.id,
          symbol,
          name,
          marketCap,
          volume24h,
          marketCapRank: rank,
          turnover,
          circulatingRatio,
          change7d,
          change30d,
          prefilterScore,
          discoveryTvl,
          tvlToMarketCap,
          discoveryLane,
          selectionReasons: selectionReasons.slice(0, 3),
        };
      })
      .filter((coin) => (
        coin.id
        && coin.symbol
        && coin.marketCap >= DISCOVERY_MIN_MARKET_CAP
        && coin.marketCap <= DISCOVERY_MAX_MARKET_CAP
        && coin.volume24h >= 2_000_000
        && coin.turnover >= 0.005
        && coin.turnover <= 0.75
        && coin.change7d <= 45
        && coin.change30d <= 90
        && !DISCOVERY_EXCLUDED_SYMBOLS.has(coin.symbol)
        && !DISCOVERY_EXCLUDED_NAME_PATTERN.test(coin.name)
      ))
      .sort((a, b) => b.prefilterScore - a.prefilterScore || a.marketCap - b.marketCap);

    return this.selectDiversifiedDiscoveryCandidates(candidates, Math.max(3, limit));
  }

  selectDiversifiedDiscoveryCandidates(candidates = [], limit = 12) {
    const laneOrder = ['PROTOCOL_TRACTION', 'MICRO_CAP', 'EMERGING', 'GROWTH'];
    const lanes = new Map(laneOrder.map((lane) => [lane, []]));
    candidates.forEach((candidate) => {
      const lane = lanes.has(candidate.discoveryLane) ? candidate.discoveryLane : 'GROWTH';
      lanes.get(lane).push(candidate);
    });

    const selected = [];
    while (selected.length < limit) {
      let added = false;
      for (const lane of laneOrder) {
        const candidate = lanes.get(lane).shift();
        if (!candidate) continue;
        selected.push(candidate);
        added = true;
        if (selected.length >= limit) break;
      }
      if (!added) break;
    }
    return selected;
  }

  selectDiscoveryAuditEntries(entries = [], limit = 6) {
    if (entries.length <= limit) return entries;
    const cursor = this.discoveryAuditCursor % entries.length;
    const rotated = [...entries.slice(cursor), ...entries.slice(0, cursor)];
    this.discoveryAuditCursor = (cursor + limit) % entries.length;
    return rotated.slice(0, limit);
  }

  async fetchDiscoveryMarketUniverse(limit = 12) {
    if (this.discoveryMarketCache && (Date.now() - this.discoveryMarketCache.timestamp < this.SLOW_FUNDAMENTAL_TTL)) {
      return this.discoveryMarketCache.data.slice(0, limit);
    }
    const marketUrls = [1, 2, 3].map((page) => `${COINGECKO_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${page}&sparkline=false&price_change_percentage=7d,30d`);
    const [marketPages, protocols] = await Promise.all([
      Promise.all(marketUrls.map((url) => this.fetchJson(url, 15000))),
      this.fetchDefiLlamaProtocols(),
    ]);
    const markets = marketPages.flatMap((page) => Array.isArray(page) ? page : []);
    const protocolByGeckoId = new Map(
      (Array.isArray(protocols) ? protocols : [])
        .filter((protocol) => protocol.gecko_id)
        .map((protocol) => [protocol.gecko_id, protocol])
    );
    const enrichedMarkets = (Array.isArray(markets) ? markets : []).map((coin) => ({
      ...coin,
      discovery_tvl: protocolByGeckoId.get(coin.id)?.tvl || 0,
    }));
    const selected = this.selectDiscoveryMarketCandidates(enrichedMarkets, Math.max(limit, 25));
    if (selected.length) {
      this.discoveryMarketCache = { timestamp: Date.now(), data: selected };
    }
    return selected.slice(0, limit);
  }

  async analyze(query, options = {}) {
    this.checkCacheSize();
    const normalizedQuery = String(query || '').trim();
    if (!normalizedQuery) throw new Error('Informe uma moeda para analise fundamentalista.');
    const lightMode = options.light === true;

    const cacheKey = `${normalizedQuery.toLowerCase()}:${lightMode ? 'light' : 'full'}`;
    const cached = this.cache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < this.CACHE_TTL)) {
      providerMetrics.recordCacheHit('fundamental_service');
      return cached.data;
    }
    providerMetrics.recordCacheMiss('fundamental_service');

    logger.info(`[Fundamental] Analisando moeda: ${normalizedQuery}`);
    const suppliedCoinRef = options.coinRef?.id
      ? {
          id: options.coinRef.id,
          symbol: options.coinRef.symbol,
          name: options.coinRef.name,
          market_cap_rank: options.coinRef.marketCapRank,
          provider: options.coinRef.provider || 'coingecko',
          fallbackUsed: options.coinRef.fallbackUsed === true,
          isEstimated: options.coinRef.isEstimated === true,
          resolution: 'discovery_market_universe',
        }
      : null;
    const coinRef = suppliedCoinRef || await this.findCoinId(normalizedQuery);
    if (!coinRef) throw new Error(`Moeda "${normalizedQuery}" nao encontrada nas fontes de mercado configuradas.`);

    const detail = await this.fetchCoinDetail(coinRef.id, coinRef);
    if (!detail) {
      const error = new Error(`Nao foi possivel confirmar a identidade de "${normalizedQuery}" nas fontes de mercado configuradas.`);
      error.code = 'ASSET_IDENTITY_UNAVAILABLE';
      error.statusCode = 503;
      throw error;
    }
    const canonicalIdentity = this.buildCanonicalIdentity(coinRef, detail);

    const usingMarketFallback = coinRef.provider === 'coinpaprika' || detail?._providerMeta?.provider === 'coinpaprika';
    const [dexPairs, btcHistory, ethHistory, futuresData] = await Promise.all([
      this.fetchDexScreener(canonicalIdentity),
      lightMode || usingMarketFallback ? null : this.fetchPriceHistory("bitcoin", 7),
      lightMode || usingMarketFallback ? null : this.fetchPriceHistory("ethereum", 7),
      lightMode ? { oi: null, oiChange: null, funding: null } : this.fetchBinanceFuturesData(coinRef.symbol),
    ]);

    // Extrair contrato para check On-Chain
    let goplusData = null;
    let contractAddress = canonicalIdentity.primaryContract?.address || null;
    let chainId = null;

    const CHAIN_MAP = {
      'ethereum': 1, 'binance-smart-chain': 56, 'arbitrum-one': 42161, 
      'polygon-pos': 137, 'optimistic-ethereum': 10, 'avalanche': 43114, 
      'fantom': 250, 'base': 8453
    };

    chainId = CHAIN_MAP[canonicalIdentity.primaryContract?.platform] || null;

    if (contractAddress && chainId) {
      goplusData = await this.fetchGoPlusData(chainId, contractAddress);
    }

    const [marketHistory, protocolMetrics, unlockData] = await Promise.all([
      usingMarketFallback ? null : this.fetchMarketHistory(coinRef.id, 90),
      this.fetchDefiLlamaMetrics(coinRef, detail),
      this.fetchDropstabUnlockData(coinRef.symbol, coinRef.name)
    ]);
    const assetHistory = marketHistory?.prices?.map((row) => row?.[1]).filter(Number.isFinite) || null;

    const result = this.processAnalysisResult(coinRef, detail, dexPairs, btcHistory, ethHistory, futuresData, assetHistory, goplusData, protocolMetrics, unlockData, canonicalIdentity);
    
    // Gerar auditoria avançada de Equipe, Vesting e Conclusão com IA / Heurística
    const categories = detail?.categories || [];
    const audit = await this.generateAdvancedAudit(coinRef.symbol, coinRef.name, result.descricao, categories, result);
    
    const finalResultBase = {
      ...result,
      team: audit.team,
      vesting: this.mergeVestingData(audit.vesting, unlockData),
      conclusion: audit.conclusion,
      unlockData,
      protocolMetrics,
      analysisMode: audit.analysisMode || 'ai_enriched',
      sourceConfidence: audit.sourceConfidence || 'medium',
      aiUsed: audit.aiUsed === true
    };

    const missingData = this.buildMissingData(finalResultBase, {
      detail,
      dexPairs,
      goplusData,
      audit,
      dataProvider: result.marketDataProvider,
      contractAddress,
      canonicalIdentity,
      protocolMetrics,
      unlockData
    });

    const scoredBase = {
      ...finalResultBase,
      missingData
    };
    const score = this.calcFundamentalScore(scoredBase);
    const dataQuality = this.buildDataQuality(scoredBase, missingData, score);
    const priorSnapshots = await this.loadFundamentalSnapshots(coinRef.id);
    const fundamentalV2 = this.buildFundamentalV2({ ...scoredBase, score, dataQuality }, marketHistory, priorSnapshots);
    const holdAssessment = this.buildHoldAssessment({ ...scoredBase, score, dataQuality, fundamentalV2 });
    const holdTiming = this.buildHoldTiming({ ...scoredBase, score, dataQuality, holdAssessment });
    const publicVerdictCopy = {
      BLOCKED: { label: 'Risco estrutural a esclarecer', summary: 'Foi identificado um fator de risco que precisa ser verificado antes de qualquer decisão.' },
      INSUFFICIENT_DATA: { label: 'Dados insuficientes', summary: 'A cobertura atual não permite uma conclusão fundamental responsável.' },
      STRONG_ATTRACTIVE: { label: 'Evidências para pesquisa adicional', summary: 'Os dados disponíveis justificam aprofundar a pesquisa; não indicam retorno futuro.' },
      STRONG_EXPENSIVE: { label: 'Valuation exige cautela', summary: 'A leitura relativa de valuation pede cautela e comparação com dados atuais.' },
      GROWING_SPECULATIVE: { label: 'Crescimento com riscos a revisar', summary: 'Há sinais de atividade, mas também riscos e lacunas que precisam ser avaliados.' },
      WATCH: { label: 'Acompanhar e pesquisar', summary: 'Há pontos relevantes para acompanhar, mas faltam evidências para uma conclusão firme.' },
      WEAK: { label: 'Evidências favoráveis limitadas', summary: 'Os dados reunidos não sustentam uma conclusão favorável de longo prazo neste momento.' },
    }[({ AVOID: 'BLOCKED', INSUFFICIENT_DATA: 'INSUFFICIENT_DATA', RESEARCH_CANDIDATE: 'STRONG_ATTRACTIVE', HIGH_RISK_OBSERVE: 'GROWING_SPECULATIVE', NOT_ELIGIBLE: 'WEAK', OBSERVE: 'WATCH' })[holdAssessment.eligibility]] || { label: 'Em análise', summary: 'Revise as métricas, os riscos e as fontes disponíveis antes de decidir.' };

    const finalResult = {
      ...scoredBase,
      score,
      conclusion: {
        ...scoredBase.conclusion,
        tipoAtivo: publicVerdictCopy.label,
        resumo: publicVerdictCopy.summary,
        estrategia: holdAssessment.recommendation,
        confiancaAnalise: holdAssessment.confidence,
        porQueComprarAgora: null,
        potencialUpside: null,
        projecaoCenario: null,
      },
      canonicalIdentity,
      sourceLedger: this.buildSourceLedger({ ...scoredBase, canonicalIdentity }),
      dataQuality,
      fundamentalV2,
      holdAssessment,
      holdTiming
    };

    this.cache.set(cacheKey, { timestamp: Date.now(), data: finalResult });
    await this.saveFundamentalSnapshot(coinRef.id, finalResult);
    return finalResult;
  }

  async fetchGoPlusData(chainId, tokenAddress) {
    try {
      const res = await axios.get(`https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${tokenAddress}`, { timeout: 8000 });
      const data = res.data?.result?.[tokenAddress.toLowerCase()];
      if (!data) return null;

      const toNumber = (value) => {
        if (typeof value !== 'number' && typeof value !== 'string') return null;
        if (typeof value === 'string' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())) return null;
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
      };
      const flag = (value) => value === '1' || value === 1 ? true : value === '0' || value === 0 ? false : null;
      const toPercent = (value) => {
        const n = toNumber(value);
        if (n === null) return null;
        return n <= 1 ? n * 100 : n;
      };
      const holderList = Array.isArray(data.holders) ? data.holders : [];
      const top10HolderPercent = toPercent(data.top_10_holder_rate)
        ?? (holderList.length > 0 && holderList.slice(0, 10).every((holder) => toPercent(holder.percent) !== null)
          ? holderList.slice(0, 10).reduce((sum, holder) => sum + toPercent(holder.percent), 0) : null);
      const holderCount = toNumber(data.holder_count);
      const validTax = (value) => {
        const parsed = toNumber(value);
        return parsed !== null && parsed >= 0 && parsed <= 1 ? parsed : null;
      };
      const buyTax = validTax(data.buy_tax);
      const sellTax = validTax(data.sell_tax);
      const honeypot = flag(data.is_honeypot);
      const cannotSell = flag(data.cannot_sell_all);
      // GoPlus Token Security does not document an is_transferable field.
      const transferable = null;
      const criticalKnown = honeypot !== null && cannotSell !== null && transferable !== null && buyTax !== null && sellTax !== null;
      const criticalRisk = honeypot === true || cannotSell === true || transferable === false || buyTax >= 0.1 || sellTax >= 0.1;
      const ownerAddress = typeof data.owner_address === 'string' && /^0x[0-9a-fA-F]{40}$/.test(data.owner_address) ? data.owner_address : null;
      const warningFlags = [
        data.is_honeypot === '1' ? 'HONEYPOT' : null,
        data.cannot_sell_all === '1' ? 'CANNOT_SELL_ALL' : null,
        data.is_mintable === '1' ? 'MINTABLE' : null,
        data.is_proxy === '1' ? 'PROXY_CONTRACT' : null,
        data.is_blacklisted === '1' ? 'BLACKLIST_FUNCTION' : null,
        data.owner_change_balance === '1' ? 'OWNER_CAN_CHANGE_BALANCE' : null,
        data.hidden_owner === '1' ? 'HIDDEN_OWNER' : null,
        data.selfdestruct === '1' ? 'SELFDESTRUCT' : null,
        data.external_call === '1' ? 'EXTERNAL_CALL' : null,
        buyTax !== null && buyTax >= 0.1 ? 'HIGH_BUY_TAX' : null,
        sellTax !== null && sellTax >= 0.1 ? 'HIGH_SELL_TAX' : null,
        top10HolderPercent !== null && top10HolderPercent >= 70 ? 'TOP10_HOLDERS_CONCENTRATED' : null
      ].filter(Boolean);

      return {
        isHoneypot: honeypot,
        buyTax,
        sellTax,
        cannotSellAll: cannotSell,
        transferable,
        isOpenSource: flag(data.is_open_source),
        hasMint: flag(data.is_mintable),
        isProxy: flag(data.is_proxy),
        isBlacklisted: flag(data.is_blacklisted),
        hiddenOwner: flag(data.hidden_owner),
        externalCall: flag(data.external_call),
        holderCount,
        top10HolderPercent,
        topHolders: holderList.slice(0, 10).map((holder) => ({
          address: holder.address,
          tag: holder.tag || '',
          percent: toPercent(holder.percent),
          isContract: holder.is_contract === '1',
          isLocked: holder.is_locked === '1'
        })),
        lpHolderCount: toNumber(data.lp_holder_count),
        warningFlags,
        ownerAddress,
        ownershipRenounced: ownerAddress === null ? null : ownerAddress.toLowerCase() === '0x0000000000000000000000000000000000000000',
        isScam: criticalRisk ? true : criticalKnown ? false : null,
        riskState: criticalRisk ? 'KNOWN_RISK' : criticalKnown ? 'KNOWN_SAFE' : 'UNKNOWN',
        source: 'GoPlus', observedAt: new Date().toISOString(), chainId: String(chainId)
      };
    } catch (e) {
      logger.warn(`[Fundamental] Falha GoPlus para ${tokenAddress}: ${e.message}`);
      return null;
    }
  }

  normalizeText(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  normalizeHttpUrl(value) {
    const url = String(value || '').trim();
    return /^https?:\/\//i.test(url) ? url : null;
  }

  async fetchDefiLlamaProtocols() {
    if (this.defiLlamaProtocolsCache && (Date.now() - this.defiLlamaProtocolsCache.timestamp < this.SLOW_FUNDAMENTAL_TTL)) {
      return this.defiLlamaProtocolsCache.data;
    }
    const data = await this.fetchJson(`${DEFILLAMA_BASE}/protocols`, 12000);
    const protocols = Array.isArray(data) ? data : [];
    this.defiLlamaProtocolsCache = { timestamp: Date.now(), data: protocols };
    return protocols;
  }

  findDefiLlamaProtocol(protocols, coinRef, detail) {
    const symbol = String(coinRef?.symbol || '').toUpperCase();
    const geckoId = coinRef?.id;
    if (!geckoId || coinRef?.provider === 'coinpaprika') return null;
    const curatedSlugs = COIN_ID_MAP[symbol.toLowerCase()]?.id === geckoId ? (DEFILLAMA_CURATED_SLUGS[symbol] || []) : [];
    if (curatedSlugs.length) {
      const curatedMatches = protocols.filter((p) => curatedSlugs.includes(p.slug) && p.gecko_id === geckoId);
      if (curatedMatches.length) {
        return curatedMatches.sort((a, b) => (b.tvl || 0) - (a.tvl || 0))[0];
      }
    }
    const strongCandidates = protocols.filter((p) => p.gecko_id && p.gecko_id === geckoId);
    if (strongCandidates.length) return strongCandidates.sort((a, b) => (b.tvl || 0) - (a.tvl || 0))[0];
    return null;
  }

  async fetchDefiLlamaSummary(slug, type) {
    if (!slug) return null;
    const data = await this.fetchJson(`${DEFILLAMA_BASE}/summary/${type}/${encodeURIComponent(slug)}`, 12000);
    if (!data) return null;
    const total24h = Number(data.total24h ?? data.totalDataChart?.at?.(-1)?.[1] ?? data.totalDataChartBreakdown?.at?.(-1)?.[1]);
    const total7d = Number(data.total7d ?? data.total7Days ?? data.totalDataChart?.slice?.(-7)?.reduce((s, row) => s + Number(row?.[1] || 0), 0));
    const total30d = Number(data.total30d ?? data.total30Days ?? data.totalDataChart?.slice?.(-30)?.reduce((s, row) => s + Number(row?.[1] || 0), 0));
    return {
      total24h: Number.isFinite(total24h) ? total24h : null,
      total7d: Number.isFinite(total7d) ? total7d : null,
      total30d: Number.isFinite(total30d) ? total30d : null
    };
  }

  async fetchDefiLlamaMetrics(coinRef, detail) {
    try {
      const protocols = await this.fetchDefiLlamaProtocols();
      const protocol = this.findDefiLlamaProtocol(protocols, coinRef, detail);
      if (!protocol) {
        return {
          matched: false,
          source: 'DefiLlama',
          confidence: 'unavailable',
          note: 'Protocolo nao encontrado na lista publica da DefiLlama.'
        };
      }

      const [fees, revenue] = await Promise.all([
        this.fetchDefiLlamaSummary(protocol.slug, 'fees'),
        this.fetchDefiLlamaSummary(protocol.slug, 'revenue')
      ]);
      const categoryPeers = protocols
        .filter((candidate) => candidate.slug !== protocol.slug && candidate.category === protocol.category)
        .map((candidate) => {
          const peerMcap = Number(candidate.mcap || 0);
          const peerTvl = Number(candidate.tvl || 0);
          return peerMcap > 0 && peerTvl > 0 ? peerMcap / peerTvl : null;
        })
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
      const medianMcapToTvl = categoryPeers.length
        ? categoryPeers[Math.floor(categoryPeers.length / 2)]
        : null;
      const rawAuditLinks = [
        ...(Array.isArray(protocol.audit_links) ? protocol.audit_links : protocol.audit_links ? [protocol.audit_links] : []),
        ...(Array.isArray(protocol.auditLinks) ? protocol.auditLinks : protocol.auditLinks ? [protocol.auditLinks] : []),
        protocol.audit_link,
        protocol.auditLink,
      ];
      const auditLinks = [...new Set(rawAuditLinks.map((url) => this.normalizeHttpUrl(url)).filter(Boolean))];

      return {
        matched: true,
        source: 'DefiLlama',
        confidence: protocol.gecko_id === coinRef.id ? 'confirmed' : 'symbol_name_match',
        name: protocol.name,
        slug: protocol.slug,
        category: protocol.category,
        chains: protocol.chains || (protocol.chain ? [protocol.chain] : []),
        tvl: Number.isFinite(Number(protocol.tvl)) ? Number(protocol.tvl) : null,
        tvlChange1d: Number.isFinite(Number(protocol.change_1d)) ? Number(protocol.change_1d) : null,
        tvlChange7d: Number.isFinite(Number(protocol.change_7d)) ? Number(protocol.change_7d) : null,
        fees24h: fees?.total24h ?? null,
        fees30d: fees?.total30d ?? null,
        revenue24h: revenue?.total24h ?? null,
        revenue30d: revenue?.total30d ?? null,
        sectorBenchmark: {
          category: protocol.category || null,
          sampleSize: categoryPeers.length,
          medianMcapToTvl,
        },
        audits: {
          declaredCount: Number.isFinite(Number(protocol.audits)) ? Number(protocol.audits) : auditLinks.length,
          links: auditLinks,
          note: protocol.audit_note || protocol.auditNote || null,
          source: 'DefiLlama',
        },
      };
    } catch (error) {
      logger.warn(`[Fundamental] Falha DefiLlama para ${coinRef?.symbol}: ${error.message}`);
      return {
        matched: false,
        source: 'DefiLlama',
        confidence: 'unavailable',
        note: error.message
      };
    }
  }

  extractArrayPayload(payload) {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload?.content)) return payload.content;
    if (Array.isArray(payload?.result)) return payload.result;
    if (Array.isArray(payload?.items)) return payload.items;
    return [];
  }

  pickFirst(obj, paths) {
    for (const path of paths) {
      const value = path.split('.').reduce((acc, key) => acc?.[key], obj);
      if (value !== undefined && value !== null && value !== '') return value;
    }
    return null;
  }

  pickNumber(obj, paths) {
    const value = this.pickFirst(obj, paths);
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  async fetchDropstabUnlockRows() {
    if (this.dropstabUnlocksCache && (Date.now() - this.dropstabUnlocksCache.timestamp < this.SLOW_FUNDAMENTAL_TTL)) {
      return this.dropstabUnlocksCache.data;
    }
    const apiKey = process.env.DROPSTAB_API_KEY || process.env.DROPSTAB_TOKEN || process.env.VITE_DROPSTAB_API_KEY;
    if (!apiKey) {
      this.dropstabUnlocksAuthMissing = true;
      this.dropstabUnlocksCache = { timestamp: Date.now(), data: [] };
      return [];
    }
    const data = await this.fetchJson(
      `${DROPSTAB_BASE}/tokenUnlocks?page=0&pageSize=200&sortingField=MARKET_CAP&sortingOrder=DESC`,
      12000,
      { 'x-api-key': apiKey, 'X-API-KEY': apiKey }
    );
    const rows = this.extractArrayPayload(data);
    this.dropstabUnlocksCache = { timestamp: Date.now(), data: rows };
    return rows;
  }

  normalizeDropstabUnlock(row) {
    const token = row.token || row.coin || row.cryptocurrency || row.project || {};
    const symbol = String(this.pickFirst(row, ['symbol', 'ticker', 'token.symbol', 'coin.symbol', 'cryptocurrency.symbol', 'project.symbol']) || '').toUpperCase();
    const name = String(this.pickFirst(row, ['name', 'token.name', 'coin.name', 'cryptocurrency.name', 'project.name']) || '');
    const nextUnlockDate = this.pickFirst(row, ['nextUnlockDate', 'nextUnlock.date', 'nextUnlock.unlockDate', 'nextEvent.date', 'nearestUnlock.date']);
    const nextUnlockUsd = this.pickNumber(row, ['nextUnlock.valueUsd', 'nextUnlock.amountUsd', 'nextUnlock.usd', 'nextUnlockValueUsd', 'nextUnlockAmountUsd']);
    const nextUnlockSupplyPercent = this.pickNumber(row, ['nextUnlock.percentOfSupply', 'nextUnlock.supplyPercent', 'nextUnlockPercentOfSupply', 'nextUnlock.unlockPercent']);
    const nextUnlockMarketCapPercent = this.pickNumber(row, ['nextUnlock.percentOfMarketCap', 'nextUnlock.marketCapPercent', 'nextUnlockPercentOfMarketCap']);
    const unlockedPercent = this.pickNumber(row, ['unlockProgressPercent', 'unlock_progress_percent', 'unlockedPercent', 'circulationSupplyPercent']);
    const lockedPercent = this.pickNumber(row, ['lockedPercent', 'lockedSupplyPercent']);

    let risk = 'Desconhecido';
    const pressurePct = nextUnlockMarketCapPercent ?? nextUnlockSupplyPercent;
    if (pressurePct !== null) risk = pressurePct >= 5 ? 'Alto' : pressurePct >= 2 ? 'Medio' : 'Baixo';
    else if (unlockedPercent !== null) risk = unlockedPercent < 35 ? 'Alto' : unlockedPercent < 65 ? 'Medio' : 'Baixo';

    return {
      symbol,
      name,
      source: 'DropsTab',
      found: Boolean(symbol || name),
      confidence: 'confirmed',
      nextUnlockDate: nextUnlockDate || null,
      nextUnlockUsd,
      nextUnlockSupplyPercent,
      nextUnlockMarketCapPercent,
      unlockedPercent,
      lockedPercent,
      risk,
      rawStatus: token.status || row.status || null
    };
  }

  async fetchDropstabUnlockData(symbol, name) {
    try {
      const rows = await this.fetchDropstabUnlockRows();
      const targetSymbol = String(symbol || '').toUpperCase();
      const targetName = this.normalizeText(name);
      const normalizedRows = rows.map((row) => this.normalizeDropstabUnlock(row));
      const match = normalizedRows.find((row) => row.symbol === targetSymbol)
        || normalizedRows.find((row) => this.normalizeText(row.name) === targetName);

      if (!match) {
        return {
          source: 'DropsTab',
          found: false,
          confidence: 'unavailable',
          risk: 'Desconhecido',
          note: this.dropstabUnlocksAuthMissing
            ? 'DROPSTAB_API_KEY nao configurada; unlock dedicado nao consultado.'
            : 'Ativo nao localizado no overview publico de token unlocks.'
        };
      }
      return match;
    } catch (error) {
      logger.warn(`[Fundamental] Falha DropsTab unlocks para ${symbol}: ${error.message}`);
      return {
        source: 'DropsTab',
        found: false,
        confidence: 'unavailable',
        risk: 'Desconhecido',
        note: error.message
      };
    }
  }

  mergeVestingData(aiVesting = {}, unlockData = {}) {
    if (!unlockData?.found) return aiVesting;
    const pressure = unlockData.nextUnlockMarketCapPercent ?? unlockData.nextUnlockSupplyPercent ?? null;
    const dateText = unlockData.nextUnlockDate ? ` em ${unlockData.nextUnlockDate}` : '';
    const pressureText = pressure !== null ? `${pressure.toFixed(2)}% ${unlockData.nextUnlockMarketCapPercent != null ? 'do market cap' : 'do supply'}` : 'percentual nao informado';
    return {
      ...aiVesting,
      risco: unlockData.risk || aiVesting.risco || 'Desconhecido',
      descricao: `DropsTab: proximo unlock${dateText}, pressao estimada de ${pressureText}. ${aiVesting.descricao || ''}`.trim(),
      percentUnlock60dias: unlockData.nextUnlockSupplyPercent ?? unlockData.nextUnlockMarketCapPercent ?? aiVesting.percentUnlock60dias ?? null,
      source: 'DropsTab'
    };
  }

  sanitizeAiText(value, maxLength = 600) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
  }

  sanitizeAiList(value, maxItems = 4) {
    if (!Array.isArray(value)) return [];
    return value
      .map((item) => this.sanitizeAiText(item, 240))
      .filter(Boolean)
      .slice(0, maxItems);
  }

  validateAiExplanation(parsed) {
    const conclusion = parsed?.conclusion;
    if (!conclusion || typeof conclusion !== 'object') return null;
    const resumo = this.sanitizeAiText(conclusion.resumo, 900);
    if (!resumo) return null;
    return {
      resumo,
      riscos: this.sanitizeAiList(conclusion.riscos),
      oportunidades: this.sanitizeAiList(conclusion.oportunidades),
      utilidadeAtivo: this.sanitizeAiText(conclusion.utilidadeAtivo, 500),
    };
  }

  async generateAdvancedAudit(symbol, name, description, categories, marketData = {}) {
    try {
        const uniqueExchanges = [...new Set((marketData.tickers || []).map(t => t.market?.name).filter(Boolean))];
        const listingsStr = uniqueExchanges.length > 0 ? uniqueExchanges.slice(0, 10).join(', ') : 'Apenas DEX ou sem dados';
        
        const securityStr = marketData.securityAudit ? 
          `Is Honeypot: ${marketData.securityAudit.isHoneypot ?? 'N/A'}, Buy Tax: ${marketData.securityAudit.buyTax == null ? 'N/A' : `${marketData.securityAudit.buyTax * 100}%`}, Sell Tax: ${marketData.securityAudit.sellTax == null ? 'N/A' : `${marketData.securityAudit.sellTax * 100}%`}, Is Open Source: ${marketData.securityAudit.isOpenSource ?? 'N/A'}, Has Mint: ${marketData.securityAudit.hasMint ?? 'N/A'}, Ownership Renounced: ${marketData.securityAudit.ownershipRenounced ?? 'N/A'}` :
          'Sem auditoria on-chain';

        const devStr = marketData.devData ?
          `Commits (4 semanas): ${marketData.devData.commit_count_4_weeks ?? 0}, Contribuidores PR: ${marketData.devData.pull_request_contributors ?? 0}, Stars: ${marketData.devData.stars ?? 0}` :
          'Dados de desenvolvimento indisponiveis / GitHub nao cadastrado';

        const protocolStr = marketData.protocolMetrics?.matched
          ? `DefiLlama: ${marketData.protocolMetrics.name}, TVL $${marketData.protocolMetrics.tvl ?? 'N/A'}, fees30d $${marketData.protocolMetrics.fees30d ?? 'N/A'}, revenue30d $${marketData.protocolMetrics.revenue30d ?? 'N/A'}`
          : 'Sem protocolo correspondente na DefiLlama';
        const unlockStr = marketData.unlockData?.found
          ? `DropsTab: risco ${marketData.unlockData.risk}, proximo unlock ${marketData.unlockData.nextUnlockDate ?? 'N/A'}, pressao ${marketData.unlockData.nextUnlockMarketCapPercent ?? marketData.unlockData.nextUnlockSupplyPercent ?? 'N/A'}%`
          : 'Sem unlock dedicado encontrado na fonte publica consultada';
        const holdersStr = marketData.liquidity?.holders
          ? `GoPlus: ${marketData.liquidity.holders} holders, top10 concentracao ${marketData.liquidity.topHoldersConcentracao ?? 'N/A'}%`
          : 'Holders/concentracao indisponiveis';

        const metricsText = `
          Metricas reais de mercado e seguranca (use APENAS estes dados como fatos):
          - Preco atual: $${marketData.preco ?? 'N/A'}
          - Valor de mercado (Market Cap): $${marketData.tokenomics?.marketCap ?? 'N/A'}
          - Valor totalmente diluido (FDV): $${marketData.tokenomics?.fdv ?? 'N/A'}
          - Suprimento circulante: ${marketData.tokenomics?.circulatingSupply ?? 'N/A'} (cerca de ${marketData.tokenomics?.percentCirculating?.toFixed(2) ?? 'N/A'}% do total)
          - Suprimento total: ${marketData.tokenomics?.totalSupply ?? 'N/A'}
          - Liquidez total em DEXs: $${marketData.liquidity?.liquidezTotal ?? 'N/A'}
          - Corretoras de listagem: ${listingsStr}
          - Auditoria do contrato (GoPlus): ${securityStr}
          - Holders / concentracao: ${holdersStr}
          - TVL / receita do protocolo: ${protocolStr}
          - Unlocks / vesting: ${unlockStr}
          - Atividade do GitHub: ${devStr}
          - Seguidores no Twitter/X: ${marketData.community?.twitterFollowers ?? 'N/A'}
          - Membros no Telegram: ${marketData.community?.telegramMembers ?? 'N/A'}
        `;

        const prompt = `
          Voce e um analista fundamentalista de criptoativos senior da Nexus. 
          Sua tarefa e redigir uma explicacao minuciosa e realista sobre o ativo ${name} (${symbol}).
          A politica deterministica do backend decide score, risco, equipe, vesting e elegibilidade. Sua resposta nao pode alterar essas decisoes.
          
          Dados basicos:
          - Setores: ${(categories || []).join(', ')}
          - Descricao parcial: ${description || 'Sem descricao.'}
          
          ${metricsText}
          
          Voce deve responder EXCLUSIVAMENTE um objeto JSON valido contendo dados sobre a EQUIPE por tras do projeto, o cronograma e riscos de VESTING/DESBLOQUEIO de tokens, e uma CONCLUSAO do analista.
          
          Use portugues do Brasil. Seja tecnico, perspicaz e nao use cliches.
          
          DIRETRIZES IMPORTANTES PARA EVITAR ALUCINACOES E GARANTIR A MÁXIMA QUALIDADE E PROFUNDIDADE DO LAUDO:
          1. EQUIPE:
             - Se o projeto for muito conhecido ou consolidado (como BTC, ETH, SOL, LINK, ADA, etc.) ou se existirem fundadores publicos documentados na descricao, mencione seus nomes reais no array "members".
             - Se for um projeto menor, memecoin ou sem informacoes claras de equipe, defina "status" como "anonima" ou "desconhecido" e declare no array "members" apenas o valor ["N/A"] ou ["Equipe Anonima"]. NUNCA invente nomes de pessoas.
          2. VESTING/DESBLOQUEIOS:
             - Analise o suprimento circulante em relacao ao FDV/Total Supply. Se a proporcao for baixa (ex: menos de 50%), explique que ha alto risco de diluicao por desbloqueios futuros. Se for alta (ex: > 80%), explique que a maior parte ja esta em circulacao, reduzindo a pressao de despejo.
             - Se os dados de cronograma especifico de vesting nao estiverem claros nas metricas ou descricao, diga de forma realista que o cronograma exato e indisponivel ou pouco transparente, baseando-se apenas na proporcao circulante para descrever o risco. NUNCA invente porcentagens de desbloqueio in 60 dias sem indicios claros.
          3. CONCLUSAO & ANÁLISE DO ATIVO:
             - O resumo ("resumo") deve ser uma analise fundamentalista honesta de 3 a 4 linhas. Seja critico se o ativo tiver taxas altas no contrato, liquidez excessivamente baixa ou atividade zerada no GitHub.
             - Na utilidade do ativo ("utilidadeAtivo"), descreva apenas a finalidade documentada do token ou do protocolo.
             - Baseie as afirmações somente nos dados fornecidos e identifique lacunas; não invente adoção, catalisadores, parcerias, equipe ou métricas.
             - Não recomende compra ou venda, não estime valorização, não projete preço e não apresente o ativo como oportunidade certa.
             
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
              "utilidadeAtivo": "Texto detalhando a utilidade e o ecossistema do token.",
              "riscos": ["Ponto fraco/Risco 1", "Ponto fraco/Risco 2", "Ponto fraco/Risco 3"],
              "oportunidades": ["Ponto forte/Oportunidade 1", "Ponto forte/Oportunidade 2", "Ponto forte/Oportunidade 3"]
            }
          }
        `;
        
        const aiResponse = await aiProvider.generateText({ task: 'fundamental_audit', prompt, format: 'json' });
        const text = aiResponse.text;
        const cleaned = text.replace(/```json/g, "").replace(/```/g, "").trim();
        const parsed = JSON.parse(cleaned);
        const aiExplanation = this.validateAiExplanation(parsed);
        if (aiExplanation) {
          const baseline = this.getFreeHeuristicAudit(symbol, name, categories, marketData);
          return {
            ...baseline,
            conclusion: {
              ...baseline.conclusion,
              ...aiExplanation,
            },
            analysisMode: 'ai_explained',
            sourceConfidence: baseline.sourceConfidence,
            aiProvider: aiResponse.provider,
            aiUsed: true
          };
        }
    } catch (err) {
      logger.error(`[Fundamental] Erro ao usar provider de IA para auditoria: ${err.message}`);
    }
    
    return this.getFreeHeuristicAudit(symbol, name, categories, marketData);
  }

  getFreeHeuristicAudit(symbol, name, categories = [], marketData = {}) {
    const sym = (symbol || '').toUpperCase();
    const verifiedKnownAsset = hasCuratedIdentity(sym, marketData.canonicalIdentity);
    const knownTeams = {
      BTC: { status: 'anonima', members: ['Satoshi Nakamoto'], transparencia: 'Alta' },
      ETH: { status: 'publica', members: ['Vitalik Buterin', 'Joseph Lubin'], transparencia: 'Alta' },
      SOL: { status: 'publica', members: ['Anatoly Yakovenko', 'Raj Gokal'], transparencia: 'Alta' },
      LINK: { status: 'publica', members: ['Sergey Nazarov', 'Steve Ellis'], transparencia: 'Alta' },
      AVAX: { status: 'publica', members: ['Emin Gun Sirer', 'Kevin Sekniqi'], transparencia: 'Alta' },
      BNB: { status: 'publica', members: ['Binance ecosystem'], transparencia: 'Media' },
      ADA: { status: 'publica', members: ['Charles Hoskinson', 'Input Output Global'], transparencia: 'Alta' },
    };
    const normalizedCategories = (categories || []).map((c) => this.normalizeText(c));
    const isMeme = normalizedCategories.some((c) => c.includes('meme'));
    const isDefi = normalizedCategories.some((c) => c.includes('defi') || c.includes('decentralized finance'));
    const isLayer = normalizedCategories.some((c) => c.includes('layer 1') || c.includes('smart contract') || c.includes('scaling'));
    const security = marketData.securityAudit;
    const tokenomics = marketData.tokenomics || {};
    const circPct = tokenomics.percentCirculating ?? null;
    const protocol = marketData.protocolMetrics || {};
    const liquidity = marketData.liquidity || {};
    const exchangeListings = marketData.exchangeListings || {};
    const devData = marketData.devData || {};

    let vestingRisk = 'Desconhecido';
    let vestingDescription = 'Sem fonte dedicada gratuita para calendario de unlock. A avaliacao usa proxy de supply circulante/total, FDV e dados publicos disponiveis.';
    if (marketData.unlockData?.found) {
      vestingRisk = marketData.unlockData.risk || 'Desconhecido';
      vestingDescription = `Fonte dedicada encontrou unlock: risco ${vestingRisk}.`;
    } else if (sym === 'BTC' && verifiedKnownAsset) {
      vestingRisk = 'Baixo';
      vestingDescription = 'Bitcoin nao tem vesting. Emissao programada por mineracao e supply maximo conhecido.';
    } else if (circPct !== null) {
      vestingRisk = circPct >= 80 ? 'Baixo' : circPct >= 50 ? 'Medio' : 'Alto';
      vestingDescription = `Sem calendario dedicado gratuito. Proxy por supply circulante indica ${circPct.toFixed(1)}% do supply em circulacao.`;
    }

    const risks = [];
    const opportunities = [];
    if (security?.isScam || security?.isHoneypot || security?.cannotSellAll) risks.push('Contrato on-chain possui alerta critico de seguranca.');
    if (security?.warningFlags?.length >= 3) risks.push('Contrato tem varias permissoes/flags sensiveis no GoPlus.');
    if (!security && marketData.contrato !== 'desconhecido') risks.push('Seguranca do contrato nao foi confirmada no GoPlus.');
    if (circPct !== null && circPct < 50) risks.push('Baixo supply circulante aumenta risco de diluicao futura.');
    if ((liquidity.liquidezTotal || 0) < 100_000 && !exchangeListings.topTier) risks.push('Liquidez publica fraca ou concentrada.');
    if (isMeme) risks.push('Memecoin: utilidade/captura de valor limitada para hold longo.');
    if (!devData.commit_count_4_weeks && !protocol.matched) risks.push('Sem evidencia gratuita forte de desenvolvimento ou TVL de protocolo.');

    if (protocol.matched && protocol.tvl) opportunities.push(`TVL detectado na DefiLlama: $${Math.round(protocol.tvl).toLocaleString('en-US')}.`);
    if ((protocol.revenue30d || 0) > 0 || (protocol.fees30d || 0) > 0) opportunities.push('Fees/receita de protocolo aparecem em fonte publica.');
    if (exchangeListings.topTier) opportunities.push('Listagem em exchange relevante aumenta liquidez e acesso.');
    if ((devData.commit_count_4_weeks || 0) > 20) opportunities.push('Atividade recente de desenvolvimento no CoinGecko.');
    if (isLayer) opportunities.push('Narrativa de infraestrutura/L1/L2 pode capturar ciclo de longo prazo.');
    if (isDefi) opportunities.push('Narrativa DeFi pode capturar crescimento de TVL e uso on-chain.');
    if (!opportunities.length && !isMeme) opportunities.push('Pode se beneficiar de ciclos de alta se provar utilidade e liquidez.');

    const team = (verifiedKnownAsset && knownTeams[sym]) || {
      status: 'desconhecido',
      members: ['N/A'],
      transparencia: 'Desconhecida'
    };
    const highRiskContract = security?.isScam || security?.isHoneypot || security?.cannotSellAll;
    const isEstablishedL1 = MATURE_L1_WHITELIST.has(sym) && verifiedKnownAsset;

    // Classificacao expandida: 7 categorias ao inves de 4
    let tipoAtivo;
    if (highRiskContract) {
      tipoAtivo = 'Possivel scam';
    } else if (isMeme) {
      tipoAtivo = 'Especulativo';
    } else if (isEstablishedL1 || (tokenomics.marketCap > 5_000_000_000 && verifiedKnownAsset && knownTeams[sym])) {
      tipoAtivo = 'Projeto solido';
    } else if (isLayer && (tokenomics.marketCap > 500_000_000 || protocol.matched)) {
      tipoAtivo = 'Infraestrutura / L1-L2';
    } else if (protocol.matched && protocol.tvl > 10_000_000) {
      tipoAtivo = 'DeFi com produto';
    } else if (isDefi || protocol.matched) {
      tipoAtivo = 'Utilitario DeFi';
    } else if (tokenomics.marketCap > 100_000_000 && exchangeListings.topTier) {
      tipoAtivo = 'Promissor';
    } else {
      tipoAtivo = 'Especulativo';
    }

    let estrategia;
    if (highRiskContract) {
      estrategia = 'Evitar';
    } else if (isMeme) {
      estrategia = 'Especulacao rapida';
    } else if (isEstablishedL1 || (protocol.matched && tokenomics.marketCap > 1_000_000_000)) {
      estrategia = 'Hold longo prazo';
    } else if (protocol.matched || tokenomics.marketCap > 500_000_000) {
      estrategia = 'Hold com gestao de risco';
    } else {
      estrategia = 'Swing Trade';
    }

    const confidence = isEstablishedL1 || protocol.matched || (verifiedKnownAsset && knownTeams[sym]) || exchangeListings.topTier ? 'Media' : 'Baixa';

    return {
      team,
      vesting: {
        risco: vestingRisk,
        descricao: vestingDescription,
        percentUnlock60dias: marketData.unlockData?.nextUnlockSupplyPercent ?? marketData.unlockData?.nextUnlockMarketCapPercent ?? null
      },
      conclusion: {
        tipoAtivo,
        estrategia,
        confiancaAnalise: confidence,
        resumo: `Analise gratuita baseada em dados publicos de CoinGecko, DexScreener, DefiLlama, GoPlus e Binance publica. ${isMeme ? 'Ativo especulativo; nao deve ser tratado como hold principal.' : 'A tese depende de liquidez, utilidade, seguranca e continuidade do ecossistema.'}`,
        riscos: risks.slice(0, 4),
        oportunidades: opportunities.slice(0, 4)
      },
      analysisMode: 'free_heuristic',
      sourceConfidence: confidence === 'Media' ? 'medium' : 'low',
      aiUsed: false
    };
  }

  getStaticAudit(symbol, name) {
    const sym = (symbol || '').toUpperCase();
    
    if (sym === "BTC" || sym === "BITCOIN") {
      return {
        team: { status: "anonima", members: ["Satoshi Nakamoto"], transparencia: "Alta" },
        vesting: { risco: "Baixo", descricao: "Sem vesting. Emissão 100% controlada por mineração. Mais de 93% de todo o suprimento já emitido. Risco de dumping nulo.", percentUnlock60dias: 0.0 },
        conclusion: {
          tipoAtivo: "Projeto sólido", estrategia: "Hold longo prazo", confiancaAnalise: "Alta",
          resumo: "Bitcoin é o ouro digital e a rede descentralizada mais segura do planeta. Ativo de reserva global insubstituível.",
          utilidadeAtivo: "Reserva de valor global descentralizada e moeda digital nativa sem necessidade de intermediários ou bancos centrais.",
          porQueComprarAgora: null,
          potencialUpside: null,
          projecaoCenario: null,
          riscos: ["Regulação governamental severa", "Volatilidade macroeconômica"],
          oportunidades: ["Adoção institucional contínua (ETFs)", "Escassez absoluta programada (21M)"]
        },
        analysisMode: 'static_fallback',
        sourceConfidence: 'low',
        aiUsed: false
      };
    }
    
    if (sym === "ETH" || sym === "ETHEREUM") {
      return {
        team: { status: "publica", members: ["Vitalik Buterin", "Joseph Lubin"], transparencia: "Alta" },
        vesting: { risco: "Baixo", descricao: "Distribuição consolidada. Taxa de emissão dinâmica controlada pelo mecanismo de queima (EIP-1559) e staking do Beacon Chain.", percentUnlock60dias: 0.1 },
        conclusion: {
          tipoAtivo: "Projeto sólido", estrategia: "Hold longo prazo", confiancaAnalise: "Alta",
          resumo: "Ethereum é a principal plataforma de contratos inteligentes do mercado, líder isolada em Valor Total Travado (TVL) e ecossistema de L2s.",
          utilidadeAtivo: "Blockchain de contratos inteligentes líder mundial. Serve como a camada de liquidez e segurança para DeFi, L2s e Web3.",
          porQueComprarAgora: null,
          potencialUpside: null,
          projecaoCenario: null,
          riscos: ["Taxas de gás elevadas na rede principal", "Forte concorrência de L1s mais rápidas (SOL)"],
          oportunidades: ["Deflação em momentos de alta atividade", "Padrão ouro para finanças descentralizadas (DeFi)"]
        },
        analysisMode: 'static_fallback',
        sourceConfidence: 'low',
        aiUsed: false
      };
    }
    
    if (sym === "SOL" || sym === "SOLANA") {
      return {
        team: { status: "publica", members: ["Anatoly Yakovenko", "Raj Gokal"], transparencia: "Alta" },
        vesting: { risco: "Baixo", descricao: "A maior parte dos tokens está destravada. Vesting de investidores iniciais concluído. Emissão controlada por taxa de inflação decrescente.", percentUnlock60dias: 0.3 },
        conclusion: {
          tipoAtivo: "Projeto sólido", estrategia: "Hold longo prazo", confiancaAnalise: "Alta",
          resumo: "Solana se consolidou como a rede de alta velocidade definitiva, dominando o mercado de varejo, NFTs, memecoins e micropagamentos.",
          utilidadeAtivo: "Camada 1 de altíssimo desempenho focada em escalabilidade extrema, transações baratas e velocidade próxima ao tempo real.",
          porQueComprarAgora: null,
          potencialUpside: null,
          projecaoCenario: null,
          riscos: ["Histórico de interrupções na rede", "Alta dependência de taxas baixas para viabilidade técnica"],
          oportunidades: ["Adoção em massa por velocidade e custos imperceptíveis", "Crescimento explosivo do ecossistema de varejo"]
        },
        analysisMode: 'static_fallback',
        sourceConfidence: 'low',
        aiUsed: false
      };
    }

    // Heurística geral para outros tokens
    return {
      team: { status: "desconhecido", members: ["Fundadores / Equipe do Projeto"], transparencia: "Média" },
      vesting: { risco: "Médio", descricao: "Dados específicos do cronograma detalhado de vesting não disponíveis na API pública. Avalie a proporção de suprimento circulante.", percentUnlock60dias: null },
      conclusion: {
        tipoAtivo: "Especulativo", estrategia: "Swing Trade", confiancaAnalise: "Média",
        resumo: `Projeto no setor de criptoativos com dinâmica de mercado ativa. Fundamentos dependem do ecossistema e utilidade prática.`,
        utilidadeAtivo: `Ativo digital que atua na categoria de ${categories.slice(0, 2).join(', ') || 'Criptoativos'}.`,
        porQueComprarAgora: null,
        potencialUpside: null,
        projecaoCenario: null,
        riscos: ["Alta correlação com o BTC", "Liquidez fragmentada em DEXs menores"],
        oportunidades: ["Possível momentum de alta em altseasons", "Crescimento orgânico se utilidade prática for provada"]
      },
      analysisMode: 'static_fallback',
      sourceConfidence: 'low',
      aiUsed: false
    };
  }

  buildMissingData(result, context = {}) {
    const missing = [];
    if (!context.detail) missing.push('coingecko_detail_unavailable');
    if (context.dataProvider === 'coinpaprika') {
      missing.push('coingecko_detail_unavailable');
      missing.push('market_data_fallback_used');
    }
    if (context.canonicalIdentity?.status !== 'confirmed') missing.push('asset_identity_limited');
    if (!result.website || result.website === 'desconhecido') missing.push('official_website_unverified');
    if (!result.whitepaper || result.whitepaper === 'desconhecido') missing.push('whitepaper_unavailable');
    if (!result.tokenomics?.distribuicao) missing.push('token_allocation_unavailable');
    if (!context.unlockData?.found) missing.push('dropstab_unlock_schedule_unavailable');
    if (result.vesting?.percentUnlock60dias === null || result.vesting?.percentUnlock60dias === undefined) missing.push('unlock_schedule_source_missing');
    if ((!context.goplusData || context.goplusData.riskState === 'UNKNOWN') && context.contractAddress) missing.push('goplus_contract_security_unavailable');
    if (!context.contractAddress && result.contrato === 'desconhecido') missing.push('native_or_no_contract_security_source');
    if (!result.liquidity?.liquidezTotal) {
      missing.push('dex_liquidity_unavailable');
      if (context.canonicalIdentity?.contracts?.length) missing.push('dex_contract_match_unavailable');
    }
    if (result.liquidity?.holders === null) missing.push('holders_count_unavailable');
    if (result.liquidity?.topHoldersConcentracao === null) missing.push('top_holders_concentration_unavailable');
    if (!context.protocolMetrics?.matched) missing.push('defillama_protocol_metrics_unavailable');
    if (!result.devData) missing.push('github_developer_data_unavailable');
    if (!result.community?.twitterFollowers && !result.community?.telegramMembers) missing.push('community_metrics_sparse');
    if (context.audit?.analysisMode === 'static_fallback') missing.push('ai_audit_unavailable_static_fallback_used');
    return [...new Set(missing)];
  }

  buildDataQuality(result, missingData = [], score = null) {
    const critical = [
      'ai_audit_unavailable_static_fallback_used',
      'asset_identity_limited',
      'goplus_contract_security_unavailable',
      'holders_count_unavailable',
      'top_holders_concentration_unavailable',
      'dex_contract_match_unavailable'
    ];
    const isMatureNative = MATURE_L1_WHITELIST.has(String(result.simbolo || '').toUpperCase()) && hasCuratedIdentity(result.simbolo, result.canonicalIdentity)
      && !result.canonicalIdentity?.contracts?.length;
    const nativeExemptions = new Set([
      'goplus_contract_security_unavailable',
      'holders_count_unavailable',
      'top_holders_concentration_unavailable'
    ]);
    const criticalMissing = missingData.filter((item) => (
      critical.includes(item) && !(isMatureNative && nativeExemptions.has(item))
    ));
    const dataConfidenceScore = Number(score?.dataConfidenceScore ?? result.score?.dataConfidenceScore ?? 0);
    let level = 'insufficient';
    if (criticalMissing.includes('asset_identity_limited')) level = 'insufficient';
    else if (dataConfidenceScore >= 80 && criticalMissing.length === 0) level = 'high';
    else if (dataConfidenceScore >= 60 && criticalMissing.length <= 1) level = 'medium';
    else if (dataConfidenceScore >= 40) level = 'low';

    return {
      level,
      label: level === 'high' ? 'Alta' : level === 'medium' ? 'Media' : level === 'low' ? 'Baixa' : 'Insuficiente',
      confidence: result.sourceConfidence || 'medium',
      dataConfidenceScore,
      mode: result.analysisMode || 'ai_enriched',
      criticalMissing,
      summary: level === 'insufficient'
        ? 'Dados insuficientes para avaliar elegibilidade de hold com seguranca.'
        : level === 'low'
          ? 'Analise limitada: faltam dados fundamentais criticos. Use apenas como triagem informativa.'
          : level === 'medium'
          ? 'Analise util, mas com lacunas. Confira fontes oficiais antes de investir.'
          : 'Boa cobertura de dados publicos, ainda assim nao substitui pesquisa propria.'
    };
  }

  buildSourceLedger(result) {
    const marketProvider = result.marketDataProvider || 'coingecko';
    const isFallback = marketProvider === 'coinpaprika';
    const marketSource = isFallback ? 'CoinPaprika (fallback)' : 'CoinGecko';
    return {
      identity: { source: `${isFallback ? 'CoinPaprika (fallback)' : 'CoinGecko'} ID + blockchain + contrato`, timestamp: result.timestamp || null, confidence: isFallback ? 'fallback' : (result.canonicalIdentity?.status || 'limited'), fallbackUsed: isFallback, isEstimated: isFallback },
      marketData: { source: marketSource, timestamp: result.timestamp || null, confidence: result.preco === null ? 'unavailable' : (isFallback ? 'fallback' : 'confirmed'), fallbackUsed: isFallback, isEstimated: isFallback },
      dexLiquidity: { source: 'DexScreener com correspondencia de contrato', confidence: result.liquidity?.liquidezTotal ? 'confirmed' : 'unavailable' },
      derivatives: { source: 'Binance Futures', confidence: result.openInterest?.value === null ? 'unavailable' : 'confirmed' },
      contractSecurity: { source: 'GoPlus Security', confidence: result.securityAudit?.riskState === 'UNKNOWN' ? 'partial' : result.securityAudit ? 'confirmed' : 'unavailable' },
      protocolMetrics: { source: 'DefiLlama', confidence: result.protocolMetrics?.matched ? result.protocolMetrics.confidence : 'unavailable' },
      team: { source: 'Heuristica conservadora + CoinGecko', confidence: 'estimated' },
      vesting: { source: result.unlockData?.found ? 'DropsTab' : 'Proxy gratuito por supply circulante', confidence: result.unlockData?.found ? 'confirmed' : (result.vesting?.risco && result.vesting?.risco !== 'Desconhecido' ? 'estimated' : 'unavailable') },
      development: { source: 'CoinGecko developer_data', confidence: result.devData ? 'confirmed' : 'unavailable' },
      holders: { source: 'GoPlus Security', confidence: result.liquidity?.holders !== null ? 'confirmed' : 'unavailable' },
      conclusion: { source: result.aiUsed ? `Heuristica + explicacao ${result.aiProvider || 'AI'}` : 'Heuristica gratuita', confidence: result.aiUsed ? 'ai_explained' : 'estimated' }
    };
  }

  summarizeMarketHistory(history = null) {
    const rows = (series) => (Array.isArray(series) ? series : [])
      .map((row) => ({ timestamp: Number(row?.[0]), value: Number(row?.[1]) }))
      .filter((row) => Number.isFinite(row.timestamp) && Number.isFinite(row.value));
    const prices = rows(history?.prices);
    const rawVolumes = rows(history?.volumes);
    const dailyVolumeBuckets = new Map();
    rawVolumes.forEach((row) => {
      const day = new Date(row.timestamp).toISOString().slice(0, 10);
      const bucket = dailyVolumeBuckets.get(day) || { timestamp: row.timestamp, total: 0, count: 0 };
      bucket.timestamp = Math.max(bucket.timestamp, row.timestamp);
      bucket.total += row.value;
      bucket.count += 1;
      dailyVolumeBuckets.set(day, bucket);
    });
    const volumes = [...dailyVolumeBuckets.values()]
      .map((bucket) => ({ timestamp: bucket.timestamp, value: bucket.total / bucket.count }))
      .sort((a, b) => a.timestamp - b.timestamp);
    const now = Math.max(Date.now(), prices.at(-1)?.timestamp || 0, volumes.at(-1)?.timestamp || 0);
    const valuesSince = (series, days, beforeDays = 0) => series
      .filter((row) => row.timestamp >= now - (days * 86_400_000) && row.timestamp < now - (beforeDays * 86_400_000))
      .map((row) => row.value);
    const average = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
    const sum = (values) => values.length ? values.reduce((total, value) => total + value, 0) : null;
    const returnFor = (days) => {
      const window = valuesSince(prices, days);
      if (window.length < 2 || window[0] <= 0) return null;
      return ((window.at(-1) - window[0]) / window[0]) * 100;
    };
    const volume7 = valuesSince(volumes, 7);
    const volume30 = valuesSince(volumes, 30);
    const volume90 = valuesSince(volumes, 90);
    const previous23 = valuesSince(volumes, 30, 7);
    const average7 = average(volume7);
    const previousAverage = average(previous23);

    return {
      coverageDays: history?.days || 0,
      priceReturn7d: returnFor(7),
      priceReturn30d: returnFor(30),
      priceReturn90d: returnFor(90),
      volumeAverage7d: average7,
      volumeAverage30d: average(volume30),
      volumeAverage90d: average(volume90),
      volumeTotal7d: sum(volume7),
      volumeTotal30d: sum(volume30),
      volumeTrend7dVsPrior23d: average7 !== null && previousAverage > 0
        ? ((average7 / previousAverage) - 1) * 100
        : null,
    };
  }

  async loadFundamentalSnapshots(coinGeckoId) {
    try {
      if (!coinGeckoId || FundamentalSnapshot.db.readyState !== 1) return [];
      return await FundamentalSnapshot.find({ coinGeckoId }).sort({ capturedAt: -1 }).limit(20).lean();
    } catch (error) {
      logger.warn(`[Fundamental V2] Historico indisponivel para ${coinGeckoId}: ${error.message}`);
      return [];
    }
  }

  async saveFundamentalSnapshot(coinGeckoId, result = {}) {
    try {
      if (!coinGeckoId || FundamentalSnapshot.db.readyState !== 1 || !result.fundamentalV2) return false;
      const latest = await FundamentalSnapshot.findOne({ coinGeckoId }).sort({ capturedAt: -1 }).select('capturedAt').lean();
      if (latest?.capturedAt && Date.now() - new Date(latest.capturedAt).getTime() < 6 * 60 * 60 * 1000) return false;
      const v2 = result.fundamentalV2;
      await FundamentalSnapshot.create({
        coinGeckoId,
        symbol: result.simbolo,
        price: result.preco,
        marketCap: result.tokenomics?.marketCap,
        fdv: result.tokenomics?.fdv,
        scores: {
          overall: v2.overallScore,
          quality: v2.blocks.quality.score,
          growth: v2.blocks.growth.score,
          valuation: v2.blocks.valuation.score,
          tokenomics: v2.blocks.tokenomics.score,
          liquidity: v2.blocks.liquidity.score,
          security: v2.blocks.security.score,
          risk: result.score?.riskScore,
          confidence: result.score?.dataConfidenceScore,
        },
        metrics: v2.metrics,
        verdict: v2.verdict.status,
      });
      return true;
    } catch (error) {
      logger.warn(`[Fundamental V2] Snapshot nao salvo para ${coinGeckoId}: ${error.message}`);
      return false;
    }
  }

  buildFundamentalV2(detail = {}, marketHistory = null, priorSnapshots = []) {
    const clamp = (value) => Math.round(Math.max(0, Math.min(100, Number(value) || 0)));
    const numberOrNull = (value) => {
      if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    };
    const average = (values) => {
      const valid = values.filter(Number.isFinite);
      return valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : 0;
    };
    const scorePositiveGrowth = (value) => value === null || value === undefined
      ? 45
      : value >= 30 ? 90 : value >= 10 ? 75 : value >= 0 ? 60 : value >= -15 ? 40 : 20;
    const scoreLowerMultiple = (value, bands) => {
      if (!Number.isFinite(value) || value <= 0) return null;
      for (const [limit, score] of bands) if (value <= limit) return score;
      return 20;
    };

    const history = this.summarizeMarketHistory(marketHistory);
    const tokenomics = detail.tokenomics || {};
    const protocol = detail.protocolMetrics || {};
    const liquidity = detail.liquidity || {};
    const score = detail.score || {};
    const mcap = Number(tokenomics.marketCap || 0);
    const fdv = Number(tokenomics.fdv || 0);
    const tvl = Number(protocol.tvl || 0);
    const revenue30d = Number(protocol.revenue30d || 0);
    const annualizedRevenue = revenue30d > 0 ? revenue30d * 12 : null;
    const mcapToTvl = mcap > 0 && tvl > 0 ? mcap / tvl : null;
    const mcapToRevenue = mcap > 0 && annualizedRevenue ? mcap / annualizedRevenue : null;
    const fdvToRevenue = fdv > 0 && annualizedRevenue ? fdv / annualizedRevenue : null;
    const fdvToMcap = fdv > 0 && mcap > 0 ? fdv / mcap : null;
    const turnover30d = mcap > 0 && history.volumeAverage30d ? history.volumeAverage30d / mcap : null;
    const circPct = numberOrNull(tokenomics.percentCirculating);
    const topHolderPct = numberOrNull(liquidity.topHoldersConcentracao);
    const devCommits = numberOrNull(detail.devData?.commit_count_4_weeks);
    const utilityScore = clamp(Number(score.utilidade || 5) * 10);
    const productScore = tvl >= 1_000_000_000 ? 95 : tvl >= 100_000_000 ? 82 : tvl >= 10_000_000 ? 68 : tvl >= 1_000_000 ? 52 : protocol.matched ? 35 : 45;
    const revenueScore = revenue30d >= 1_000_000 ? 92 : revenue30d >= 100_000 ? 78 : revenue30d > 0 ? 62 : protocol.matched ? 32 : 45;
    const developmentScore = devCommits === null ? 45 : devCommits > 50 ? 92 : devCommits > 20 ? 80 : devCommits > 5 ? 62 : devCommits > 0 ? 45 : 20;
    const transparency = this.normalizeText(detail.team?.transparencia);
    const teamMembers = (detail.team?.members || []).filter((member) => member && member !== 'N/A');
    let teamScore = detail.team?.status === 'publica' ? 72 : detail.team?.status === 'anonima' ? 42 : 32;
    if (transparency.includes('alta')) teamScore += 12;
    else if (transparency.includes('media')) teamScore += 6;
    if (teamMembers.length >= 2) teamScore += 6;
    teamScore = clamp(teamScore);
    const holderCount = Number(detail.liquidity?.holders || 0);
    const adoptionScore = holderCount >= 100_000 ? 90 : holderCount >= 20_000 ? 75 : holderCount >= 2_000 ? 58 : holderCount > 0 ? 40 : 38;
    const qualityScore = clamp(utilityScore * 0.25 + productScore * 0.20 + revenueScore * 0.15 + developmentScore * 0.15 + teamScore * 0.10 + adoptionScore * 0.15);

    const volumeGrowthScore = scorePositiveGrowth(history.volumeTrend7dVsPrior23d);
    const tvlGrowthScore = scorePositiveGrowth(numberOrNull(protocol.tvlChange7d));
    const snapshot = priorSnapshots[0];
    const historicalGrowthRates = [];
    if (snapshot?.metrics?.tvl > 0 && tvl > 0) historicalGrowthRates.push(((tvl / snapshot.metrics.tvl) - 1) * 100);
    if (snapshot?.metrics?.revenue30d > 0 && revenue30d > 0) historicalGrowthRates.push(((revenue30d / snapshot.metrics.revenue30d) - 1) * 100);
    const snapshotGrowth = historicalGrowthRates.length
      ? clamp(average(historicalGrowthRates.map((rate) => scorePositiveGrowth(rate))))
      : 45;
    const growthScore = clamp(volumeGrowthScore * 0.35 + tvlGrowthScore * 0.35 + developmentScore * 0.20 + snapshotGrowth * 0.10);

    const valuationParts = [
      scoreLowerMultiple(mcapToTvl, [[1, 92], [2, 82], [4, 67], [8, 45]]),
      scoreLowerMultiple(mcapToRevenue, [[10, 92], [20, 82], [40, 66], [80, 45]]),
      scoreLowerMultiple(fdvToRevenue, [[12, 90], [25, 78], [50, 62], [100, 42]]),
    ].filter(Number.isFinite);
    const sectorMedianMcapToTvl = Number(protocol.sectorBenchmark?.medianMcapToTvl);
    if (mcapToTvl !== null && Number.isFinite(sectorMedianMcapToTvl) && sectorMedianMcapToTvl > 0) {
      valuationParts.push(mcapToTvl <= sectorMedianMcapToTvl * 0.75 ? 88 : mcapToTvl <= sectorMedianMcapToTvl * 1.25 ? 68 : 38);
    }
    let valuationScore = valuationParts.length ? clamp(average(valuationParts)) : 45;
    if (fdvToMcap !== null && fdvToMcap > 2) valuationScore = Math.min(valuationScore, 45);

    const supplyScore = circPct === null ? 40 : circPct >= 80 ? 90 : circPct >= 60 ? 72 : circPct >= 40 ? 52 : 25;
    const dilutionScore = fdvToMcap === null ? 40 : fdvToMcap <= 1.2 ? 90 : fdvToMcap <= 1.5 ? 72 : fdvToMcap <= 2 ? 50 : 25;
    const unlockPressure = numberOrNull(detail.unlockData?.nextUnlockMarketCapPercent ?? detail.unlockData?.nextUnlockSupplyPercent);
    const unlockScore = Number.isFinite(unlockPressure) ? (unlockPressure < 1 ? 90 : unlockPressure < 2 ? 72 : unlockPressure < 5 ? 45 : 15) : detail.unlockData?.found ? 55 : 35;
    const distributionScore = topHolderPct === null ? 40 : topHolderPct < 35 ? 90 : topHolderPct < 50 ? 70 : topHolderPct < 70 ? 45 : 15;
    const tokenomicsScore = clamp(supplyScore * 0.30 + dilutionScore * 0.25 + unlockScore * 0.25 + distributionScore * 0.20);

    const turnoverScore = turnover30d === null ? 35 : turnover30d >= 0.02 && turnover30d <= 0.35 ? 88 : turnover30d >= 0.005 && turnover30d <= 0.6 ? 65 : 25;
    const dexScore = Number(liquidity.liquidezTotal || 0) >= 5_000_000 ? 90 : Number(liquidity.liquidezTotal || 0) >= 1_000_000 ? 75 : Number(liquidity.liquidezTotal || 0) >= 100_000 ? 50 : detail.exchangeListings?.topTier ? 70 : 20;
    const exchangeScore = detail.exchangeListings?.topTier ? 90 : detail.exchangeListings?.dexOnly ? 35 : 55;
    const volumeConsistencyScore = history.volumeTrend7dVsPrior23d === null ? 40 : Math.abs(history.volumeTrend7dVsPrior23d) <= 50 ? 80 : Math.abs(history.volumeTrend7dVsPrior23d) <= 150 ? 55 : 30;
    const liquidityScore = clamp(turnoverScore * 0.35 + dexScore * 0.30 + exchangeScore * 0.20 + volumeConsistencyScore * 0.15);

    const securityScore = clamp(100 - Number(score.riskScore ?? 100));
    let overallScore = clamp(qualityScore * 0.25 + growthScore * 0.15 + valuationScore * 0.20 + tokenomicsScore * 0.15 + liquidityScore * 0.10 + securityScore * 0.15);
    const blockers = [...(score.blockers || [])];
    if (tokenomicsScore < 35) blockers.push('V2_TOKENOMICS_CRITICAL');
    if (liquidityScore < 30) blockers.push('V2_LIQUIDITY_CRITICAL');
    if (Number(score.dataConfidenceScore || 0) < 50) blockers.push('V2_INSUFFICIENT_DATA');
    if (blockers.includes('V2_TOKENOMICS_CRITICAL')) overallScore = Math.min(overallScore, 54);
    if (blockers.includes('V2_LIQUIDITY_CRITICAL')) overallScore = Math.min(overallScore, 49);
    if (blockers.includes('CONTRACT_HIGH_RISK')) overallScore = Math.min(overallScore, 20);

    let verdict = { status: 'WATCH', label: 'Projeto para acompanhar', summary: 'Existem pontos positivos, mas ainda falta assimetria suficiente para classificar como tese forte.' };
    if (blockers.includes('CONTRACT_HIGH_RISK') || Number(score.riskScore ?? 100) >= 75) {
      verdict = { status: 'BLOCKED', label: 'Tese bloqueada por risco', summary: 'Um risco estrutural grave impede considerar o ativo como candidato de hold.' };
    } else if (blockers.includes('V2_INSUFFICIENT_DATA')) {
      verdict = { status: 'INSUFFICIENT_DATA', label: 'Dados insuficientes', summary: 'A cobertura atual nao permite uma conclusao fundamental confiavel.' };
    } else if (qualityScore >= 70 && valuationScore >= 65 && overallScore >= 68 && tokenomicsScore >= 50) {
      verdict = { status: 'STRONG_ATTRACTIVE', label: 'Projeto forte com valuation atraente', summary: 'Qualidade, valuation e riscos estao alinhados para aprofundar a tese de hold.' };
    } else if (qualityScore >= 70 && valuationScore < 45) {
      verdict = { status: 'STRONG_EXPENSIVE', label: 'Projeto forte, mas valuation caro', summary: 'Os fundamentos sao bons, mas o preco relativo exige paciencia ou melhor ponto de entrada.' };
    } else if (growthScore >= 70 && qualityScore >= 55) {
      verdict = { status: 'GROWING_SPECULATIVE', label: 'Projeto crescendo, ainda especulativo', summary: 'A tracao melhorou, mas qualidade, valuation ou tokenomics ainda nao sustentam aprovacao forte.' };
    } else if (qualityScore < 45 || overallScore < 45) {
      verdict = { status: 'WEAK', label: 'Fundamentos fracos ou pouco comprovados', summary: 'As evidencias atuais nao justificam uma tese de hold.' };
    }

    return {
      version: 'fundamental-v2-shadow-1',
      calibrationStatus: 'shadow_unvalidated',
      overallScore,
      blocks: {
        quality: { score: qualityScore, label: 'Qualidade', evidence: { utilityScore, productScore, revenueScore, developmentScore, teamScore, adoptionScore } },
        growth: { score: growthScore, label: 'Crescimento', evidence: { volumeGrowthScore, tvlGrowthScore, developmentScore, snapshotGrowth } },
        valuation: { score: valuationScore, label: 'Valuation', evidence: { mcapToTvl, mcapToRevenue, fdvToRevenue, fdvToMcap } },
        tokenomics: { score: tokenomicsScore, label: 'Tokenomics', evidence: { supplyScore, dilutionScore, unlockScore, distributionScore } },
        liquidity: { score: liquidityScore, label: 'Liquidez', evidence: { turnoverScore, dexScore, exchangeScore, volumeConsistencyScore } },
        security: { score: securityScore, label: 'Seguranca', evidence: { legacyRiskScore: score.riskScore } },
      },
      metrics: { ...history, mcapToTvl, mcapToRevenue, fdvToRevenue, fdvToMcap, sectorMedianMcapToTvl: Number.isFinite(sectorMedianMcapToTvl) ? sectorMedianMcapToTvl : null, sectorPeerSampleSize: protocol.sectorBenchmark?.sampleSize || 0, turnover30d, tvl, revenue30d, devCommits, topHolderPct, unlockPressure },
      blockers: [...new Set(blockers)],
      historicalSnapshots: priorSnapshots.length,
      verdict,
      disclaimer: 'Modelo V2 em validacao shadow. Classifica evidencias e risco; ainda nao possui validacao suficiente para prever retorno futuro.',
    };
  }

  calcFundamentalScore(detail = {}) {
    const tokenomics = detail.tokenomics || {};
    const community = detail.community || {};
    const secAudit = detail.securityAudit;
    const missing = new Set(detail.missingData || []);
    const circPct = tokenomics.percentCirculating ?? null;
    const followers = community.twitterFollowers ?? 0;
    const dexLiq = detail.liquidity?.liquidezTotal ?? 0;
    const vol24h = detail.liquidity?.volume24h ?? 0;
    const mcap = tokenomics.marketCap ?? 0;
    const protocolTvl = detail.protocolMetrics?.tvl ?? 0;
    const protocolRevenue30d = detail.protocolMetrics?.revenue30d ?? 0;
    const protocolFees30d = detail.protocolMetrics?.fees30d ?? 0;
    const holderCount = detail.liquidity?.holders ?? null;
    const topHolderPct = detail.liquidity?.topHoldersConcentracao ?? null;
    const isMeme = (detail.setor || []).some((s) => String(s).toLowerCase().includes('meme'));
    const symbol = String(detail.simbolo || '').toUpperCase();
    const isNativeL1 = MATURE_L1_WHITELIST.has(symbol) && hasCuratedIdentity(symbol, detail.canonicalIdentity);
    const categoriesLower = (detail.setor || []).map((s) => String(s).toLowerCase());
    const isDefiProtocol = categoriesLower.some((c) => c.includes('defi') || c.includes('decentralized finance'));
    const isInfraL1 = categoriesLower.some((c) => c.includes('layer 1') || c.includes('smart contract') || c.includes('infrastructure') || c.includes('scaling'));

    const cexLiquidityProxy = vol24h > 500_000_000 ? 10 : vol24h > 50_000_000 ? 8 : vol24h > 5_000_000 ? 6 : 2;
    const dexLiquidityScore = dexLiq > 5_000_000 ? 10 : dexLiq > 1_000_000 ? 8 : dexLiq > 100_000 ? 5 : 2;
    const protocolLiquidityScore = protocolTvl > 1_000_000_000 ? 10 : protocolTvl > 100_000_000 ? 8 : protocolTvl > 10_000_000 ? 6 : 2;
    const liquidezBase = Math.max(dexLiquidityScore, cexLiquidityProxy, protocolLiquidityScore);
    
    // Regra de cap para tokenomics se dados críticos estiverem ausentes (max supply, vesting, holders, top holders, distribuição)
    const tokenomicsBase = circPct === null ? 4 : circPct > 80 ? 9 : circPct > 55 ? 7 : circPct > 30 ? 5 : 2;
    
    let hasCriticalTokenomicsMissing = false;
    if (!isNativeL1) {
      if (missing.has('dropstab_unlock_schedule_unavailable') ||
          missing.has('holders_count_unavailable') ||
          missing.has('top_holders_concentration_unavailable') ||
          missing.has('token_allocation_unavailable')) {
        hasCriticalTokenomicsMissing = true;
      }
    }
    const finalTokenomicsBase = hasCriticalTokenomicsMissing ? Math.min(tokenomicsBase, 5) : tokenomicsBase;

    let unlockBase = circPct === null ? 3 : circPct > 85 ? 9 : circPct > 60 ? 7 : circPct > 40 ? 5 : 2;
    if (detail.unlockData?.found) {
      const unlockRisk = String(detail.unlockData.risk || '').toLowerCase();
      unlockBase = unlockRisk.includes('baixo') ? 9 : unlockRisk.includes('medio') || unlockRisk.includes('médio') ? 6 : unlockRisk.includes('alto') ? 3 : unlockBase;
    }
    
    let segurancaBase = 5;
    if (isNativeL1 && !secAudit) {
      // L1s maduras sem contrato EVM nao devem ser penalizadas por ausencia de GoPlus
      segurancaBase = 9;
    } else if (secAudit) {
      if (secAudit.isScam || secAudit.isHoneypot) segurancaBase = 1;
      else if (secAudit.warningFlags?.length >= 3) segurancaBase = 3;
      else if (secAudit.buyTax > 0.05 || secAudit.sellTax > 0.05 || secAudit.hasMint || secAudit.isProxy || secAudit.hiddenOwner) segurancaBase = 4;
      else if (!secAudit.isOpenSource) segurancaBase = 6;
      else segurancaBase = 9;
    }

    // Equipe: L1s maduras com equipe anonima mas conhecida (ex: BTC/Satoshi) recebem bonus
    let equipeBase = detail.team?.status === 'publica' ? 8 : detail.team?.status === 'anonima' ? 2 : 4;
    if (isNativeL1 && equipeBase < 7) equipeBase = 7;

    // Comunidade: graduada + minimo para L1s maduras
    let comunidadeBase = followers > 500_000 ? 10 : followers > 200_000 ? 8 : followers > 50_000 ? 6 : followers > 10_000 ? 4 : 2;
    if (isNativeL1 && comunidadeBase < 6) comunidadeBase = 6;

    const desenvolvimentoBase = detail.devData?.commit_count_4_weeks > 20 ? 8 : detail.devData ? 5 : protocolTvl > 50_000_000 ? 5 : isNativeL1 ? 6 : 2;

    // On-chain: L1s maduras sem dados GoPlus recebem score justo
    let onchainBase = 2;
    if (holderCount !== null && topHolderPct !== null) {
      onchainBase = holderCount > 100_000 && topHolderPct < 45 ? 9
        : holderCount > 20_000 && topHolderPct < 60 ? 7
          : holderCount > 2_000 && topHolderPct < 75 ? 5
            : 3;
    } else if (isNativeL1) {
      onchainBase = 8; // L1s maduras com milhoes de holders conhecidos publicamente
    }
    let utilidadeBase = Number(detail.notaUtilidade || 5);
    if (isMeme) utilidadeBase = Math.min(utilidadeBase, 3);
    if (protocolTvl > 100_000_000) utilidadeBase = Math.min(10, utilidadeBase + 2);
    else if (protocolTvl > 10_000_000) utilidadeBase = Math.min(10, utilidadeBase + 1);
    if (protocolRevenue30d > 0 || protocolFees30d > 0) utilidadeBase = Math.min(10, utilidadeBase + 1);

    const weights = {
      utilidade: 0.15,
      tokenomics: 0.15,
      seguranca: 0.15,
      equipe: 0.10,
      liquidez: 0.10,
      comunidade: 0.10,
      desenvolvimento: 0.10,
      onchain: 0.10
    };
    const weightTotal = Object.values(weights).reduce((sum, weight) => sum + weight, 0);

    let weighted10 = (
      utilidadeBase * weights.utilidade +
      finalTokenomicsBase * weights.tokenomics +
      segurancaBase * weights.seguranca +
      equipeBase * weights.equipe +
      liquidezBase * weights.liquidez +
      comunidadeBase * weights.comunidade +
      desenvolvimentoBase * weights.desenvolvimento +
      onchainBase * weights.onchain
    ) / weightTotal;

    const blockers = [];
    if (secAudit?.isScam || secAudit?.isHoneypot || secAudit?.cannotSellAll) blockers.push('CONTRACT_HIGH_RISK');
    if (detail.analysisMode === 'static_fallback') blockers.push('STATIC_FALLBACK_LIMITS_CONFIDENCE');
    if (missing.has('dropstab_unlock_schedule_unavailable')) blockers.push('UNLOCK_SCHEDULE_UNKNOWN');
    if (missing.has('holders_count_unavailable')) blockers.push('HOLDERS_UNKNOWN');
    if (topHolderPct !== null && topHolderPct >= 70) blockers.push('HOLDERS_CONCENTRATED');
    if (isMeme) blockers.push('MEMECOIN_HOLD_CAP');

    if (blockers.includes('CONTRACT_HIGH_RISK')) weighted10 = Math.min(weighted10, 3.5);
    if (blockers.includes('STATIC_FALLBACK_LIMITS_CONFIDENCE')) weighted10 = Math.min(weighted10, 5.5);
    if (blockers.includes('HOLDERS_CONCENTRATED')) weighted10 = Math.min(weighted10, 5.5);
    if (isMeme) weighted10 = Math.min(weighted10, 4.5);

    const total = Math.round(Math.max(0, Math.min(10, weighted10)) * 10);

    // ────────────────────────────────────────────────────────────────────────
    // NOVAS MÉTRICAS: CONFIDENCE SCORE & RISK SCORE
    // ────────────────────────────────────────────────────────────────────────
    
    // 1. Data Confidence Score (0 - 100)
    let confidencePenalties = 0;
    if (missing.has('coingecko_detail_unavailable')) confidencePenalties += 25;
    if (!isNativeL1) {
      if (missing.has('goplus_contract_security_unavailable')) confidencePenalties += 20;
      if (missing.has('holders_count_unavailable')) confidencePenalties += 10;
      if (missing.has('top_holders_concentration_unavailable')) confidencePenalties += 10;
    }
    const exchangeListings = detail.exchangeListings || {};
    if (missing.has('dex_liquidity_unavailable')) {
      if (!exchangeListings.topTier) {
        confidencePenalties += 15;
      }
    }
    if (missing.has('dropstab_unlock_schedule_unavailable')) confidencePenalties += 10;
    if (missing.has('token_allocation_unavailable')) confidencePenalties += 10;
    if (missing.has('github_developer_data_unavailable')) confidencePenalties += 10;
    if (missing.has('defillama_protocol_metrics_unavailable')) {
      if (isDefiProtocol) confidencePenalties += 10;
      else confidencePenalties += 5;
    }
    if (missing.has('official_website_unverified')) confidencePenalties += 5;
    if (missing.has('whitepaper_unavailable')) confidencePenalties += 5;
    if (missing.has('community_metrics_sparse')) confidencePenalties += 5;
    if (missing.has('ai_audit_unavailable_static_fallback_used')) confidencePenalties += 15;
    if (missing.has('asset_identity_limited')) confidencePenalties += 35;
    if (missing.has('dex_contract_match_unavailable')) confidencePenalties += 10;

    const dataConfidenceScore = Math.max(10, 100 - confidencePenalties);

    // 2. Risk Score (0 - 100)
    let riscoSeguranca = 20;
    if (isNativeL1) {
      riscoSeguranca = 10;
    } else if (secAudit) {
      if (secAudit.isScam || secAudit.isHoneypot || secAudit.cannotSellAll) riscoSeguranca = 100;
      else if (secAudit.warningFlags?.length >= 3) riscoSeguranca = 80;
      else if (secAudit.buyTax > 0.05 || secAudit.sellTax > 0.05 || secAudit.hasMint || secAudit.isProxy || secAudit.hiddenOwner) riscoSeguranca = 60;
      else if (!secAudit.isOpenSource) riscoSeguranca = 45;
      else riscoSeguranca = 15;
    } else {
      riscoSeguranca = 50;
    }

    let riscoConcentracao = 20;
    if (isNativeL1) {
      riscoConcentracao = 15;
    } else if (topHolderPct !== null) {
      if (topHolderPct >= 70) riscoConcentracao = 85;
      else if (topHolderPct >= 50) riscoConcentracao = 55;
      else riscoConcentracao = 20;
    } else {
      riscoConcentracao = 40;
    }

    let riscoVesting = 20;
    if (isNativeL1) {
      riscoVesting = 10;
    } else {
      let dtabRisk = String(detail.unlockData?.risk || '').toLowerCase();
      if (dtabRisk.includes('alto')) riscoVesting = 80;
      else if (dtabRisk.includes('medio') || dtabRisk.includes('médio')) riscoVesting = 50;
      else if (circPct !== null && circPct < 35) riscoVesting = 75;
      else if (circPct !== null && circPct < 60) riscoVesting = 45;
      else riscoVesting = 20;
    }

    let riscoLiquidez = 20;
    if (dexLiq < 100000 && !exchangeListings.topTier) riscoLiquidez = 85;
    else if (dexLiq < 500000 && !exchangeListings.topTier) riscoLiquidez = 55;
    else riscoLiquidez = 20;

    let riscoEspeculativo = isMeme ? 80 : 15;

    const maxRisk = Math.max(riscoSeguranca, riscoConcentracao, riscoVesting, riscoLiquidez, riscoEspeculativo);
    const avgRisk = (riscoSeguranca + riscoConcentracao + riscoVesting + riscoLiquidez + riscoEspeculativo) / 5;
    const riskScore = Math.round(0.85 * maxRisk + 0.15 * avgRisk);

    let nivel = 'MEDIO';
    if (riskScore >= 75) nivel = 'EXTREMO';
    else if (riskScore >= 50) nivel = 'ALTO';
    else if (riskScore >= 25) nivel = 'MEDIO';
    else nivel = 'BAIXO';

    // ────────────────────────────────────────────────────────────────────────
    // EXPLICADOR DE NOTAS & PRÓS/CONTRAS
    // ────────────────────────────────────────────────────────────────────────
    const translateMissing = (code) => this.translateMissingCode(code);

    const getFundamentalPros = () => {
      const pros = [];
      if (isNativeL1) pros.push("Infraestrutura nativa L1 consolidada no mercado.");
      if (protocolTvl > 10000000) pros.push(`Produto DeFi ativo com TVL relevante: $${Math.round(protocolTvl).toLocaleString('en-US')}.`);
      if (detail.devData?.commit_count_4_weeks > 20) pros.push("Desenvolvimento contínuo e ativo no repositório do GitHub.");
      if (exchangeListings.topTier) pros.push("Listagem robusta em corretoras de grande porte (Tier 1).");
      return pros.length > 0 ? pros.slice(0, 3) : ["Pontuação base regular."];
    };

    const getFundamentalCons = () => {
      const cons = [];
      if (isMeme) cons.push("Caráter especulativo / Memecoin (utilidade intrínseca nula).");
      if (detail.devData && detail.devData.commit_count_4_weeks === 0) cons.push("Inatividade total de commits no repositório nas últimas 4 semanas.");
      if (missing.has('official_website_unverified')) cons.push("Ausência de website verificado nas plataformas públicas.");
      if (hasCriticalTokenomicsMissing) cons.push("Penalizado por falta de dados críticos de Tokenomics.");
      return cons;
    };

    const getRiskPros = () => {
      const pros = [];
      if (secAudit && !secAudit.isScam && !secAudit.isHoneypot) pros.push("Contrato limpo de vulnerabilidades conhecidas.");
      if (secAudit?.ownershipRenounced) pros.push("Propriedade do contrato renunciada pelo desenvolvedor.");
      if (topHolderPct !== null && topHolderPct < 40) pros.push("Distribuição saudável de baleias (Top 10 holds < 40%).");
      return pros;
    };

    const getRiskCons = () => {
      const cons = [];
      if (secAudit?.isHoneypot) cons.push("Contrato marcado como Honeypot (venda bloqueada pelo dono).");
      if (secAudit?.buyTax > 0.05 || secAudit?.sellTax > 0.05) cons.push(`Taxas de trade abusivas detectadas (${(secAudit.buyTax*100).toFixed(0)}% / ${(secAudit.sellTax*100).toFixed(0)}%).`);
      if (topHolderPct !== null && topHolderPct >= 70) cons.push(`Top 10 carteiras detêm ${(topHolderPct).toFixed(0)}% do supply (centralização extrema).`);
      if (riscoLiquidez === 85) cons.push("Liquidez de negociação on-chain criticamente baixa.");
      if (circPct !== null && circPct < 35) cons.push("Alta diluição futura iminente (vesting / desbloqueios de equipe).");
      return cons;
    };

    const explainFundamental = (scoreValue) => {
      if (scoreValue >= 75) {
        return `Fundamentos muito robustos (${scoreValue}/100). O projeto se destaca por ${isNativeL1 ? 'ser uma infraestrutura L1 madura com ampla adoção' : 'apresentar boa utilidade DeFi, ecossistema ativo e desenvolvimento recente'}.`;
      } else if (scoreValue >= 50) {
        return `Fundamentos moderados (${scoreValue}/100). É um projeto ativo, mas ${isMeme ? 'sendo uma memecoin, possui utilidade intrínseca muito limitada' : 'apresenta desafios competitivos ou distribuição de tokenomics a ser provada'}.`;
      } else {
        return `Fundamentos fracos (${scoreValue}/100). Ativo de caráter altamente especulativo, com pouca utilidade comprovada ou inatividade de desenvolvimento.`;
      }
    };

    const explainRisk = (scoreValue) => {
      if (riscoSeguranca === 100) return "Risco crítico: o contrato inteligente apresenta indícios severos de honeypot ou bloqueio de fundos.";
      if (scoreValue >= 75) {
        return `Risco muito elevado (${scoreValue}/100) devido a ${topHolderPct >= 70 ? 'alta concentração de tokens nas mãos de baleias' : isMeme ? 'altíssima volatilidade e caráter de memecoin' : 'pressão de venda futura e baixa liquidez DEX'}. A tese precisa ser revisada antes de considerar hold.`;
      } else if (scoreValue >= 50) {
        return `Risco alto (${scoreValue}/100). Apresenta vulnerabilidades em corretoras ou na governança, exigindo posições pequenas.`;
      } else if (scoreValue >= 25) {
        return `Risco moderado (${scoreValue}/100). Indicadores saudáveis, compatíveis com a média geral do mercado.`;
      } else {
        return `Risco baixo (${scoreValue}/100). Excelente liquidez, distribuição de holders equilibrada e contrato seguro.`;
      }
    };

    const explainConfidence = (scoreValue) => {
      if (scoreValue >= 80) return "Confiança alta nos dados. Quase todas as fontes públicas consultadas responderam com sucesso.";
      if (scoreValue >= 50) return "Confiança média. Algumas fontes secundárias não retornaram dados (ex: vesting), mas a segurança e o mercado foram validados.";
      return "Confiança baixa. Faltam dados essenciais para uma análise fundamentalista precisa. Proceda com cautela.";
    };

    return {
      liquidez: Math.round(liquidezBase * 2.5),
      tokenomics: Math.round(finalTokenomicsBase * 2),
      unlock: Math.round(unlockBase * 2),
      seguranca: Math.round(segurancaBase * 1.5),
      equipe: Math.round(equipeBase),
      comunidade: Math.round(comunidadeBase),
      desenvolvimento: Math.round(desenvolvimentoBase),
      onchain: Math.round(onchainBase),
      utilidade: Math.round(utilidadeBase),
      total,
      fundamentalScore: total,
      riskScore,
      dataConfidenceScore,
      calibrationStatus: 'heuristic_unvalidated',
      nivel,
      weights,
      blockers,
      explanations: {
        fundamental: {
          text: explainFundamental(total),
          pros: getFundamentalPros(),
          cons: getFundamentalCons()
        },
        risk: {
          text: explainRisk(riskScore),
          pros: getRiskPros(),
          cons: getRiskCons()
        },
        confidence: {
          text: explainConfidence(dataConfidenceScore),
          missing: Array.from(missing).map((m) => translateMissing(m))
        }
      }
    };
  }

  buildHoldAssessment(detail = {}) {
    const score = detail.score || this.calcFundamentalScore(detail);
    const blockers = new Set(score.blockers || []);
    const riskScore = Number(score.riskScore ?? 100);
    const dataConfidenceScore = Number(score.dataConfidenceScore ?? 0);
    const dataQuality = detail.dataQuality?.level || 'insufficient';
    const identityConfirmed = detail.canonicalIdentity?.status === 'confirmed';
    const v2 = detail.fundamentalV2?.calibrationStatus === 'validated' ? detail.fundamentalV2 : null;
    const v2Status = v2?.verdict?.status;
    let eligibility = 'NOT_ELIGIBLE';
    let recommendation = 'Ainda nao reune evidencias suficientes para estudo de hold';

    if (v2Status === 'BLOCKED' || blockers.has('CONTRACT_HIGH_RISK')) {
      eligibility = 'AVOID';
      recommendation = 'Risco estrutural identificado; esclareça antes de considerar o ativo';
    } else if (detail.securityAudit?.riskState === 'UNKNOWN' || detail.missingData?.includes('goplus_contract_security_unavailable') || v2Status === 'INSUFFICIENT_DATA' || !identityConfirmed || dataConfidenceScore < 50 || dataQuality === 'insufficient') {
      eligibility = 'INSUFFICIENT_DATA';
      recommendation = 'Dados insuficientes para avaliar hold';
    } else if (riskScore >= 75) {
      eligibility = 'AVOID';
      recommendation = 'Riscos atuais exigem revisão antes de considerar o ativo';
    } else if (riskScore >= 50 || blockers.has('MEMECOIN_HOLD_CAP')) {
      eligibility = 'HIGH_RISK_OBSERVE';
      recommendation = 'Acompanhar com cautela e revisar os riscos identificados';
    } else if (v2Status === 'STRONG_ATTRACTIVE') {
      eligibility = 'RESEARCH_CANDIDATE';
      recommendation = 'As evidências justificam pesquisa adicional; não indicam retorno futuro';
    } else if (v2Status === 'STRONG_EXPENSIVE') {
      eligibility = 'OBSERVE';
      recommendation = 'A leitura de valuation pede cautela e comparação com dados atuais';
    } else if (v2Status === 'GROWING_SPECULATIVE') {
      eligibility = riskScore >= 50 ? 'HIGH_RISK_OBSERVE' : 'OBSERVE';
      recommendation = 'Há sinais de atividade, mas persistem riscos e lacunas a revisar';
    } else if (v2Status === 'WEAK') {
      eligibility = 'NOT_ELIGIBLE';
      recommendation = 'As evidências disponíveis não sustentam uma conclusão favorável de longo prazo';
    } else if (v2Status === 'WATCH') {
      eligibility = 'OBSERVE';
      recommendation = 'Acompanhar; ainda faltam evidências para uma conclusão firme';
    } else if (riskScore >= 75) {
      eligibility = 'AVOID';
      recommendation = 'Riscos atuais exigem revisão antes de considerar o ativo';
    } else if (riskScore >= 50 || blockers.has('MEMECOIN_HOLD_CAP')) {
      eligibility = 'HIGH_RISK_OBSERVE';
      recommendation = 'Acompanhar com cautela e revisar os riscos identificados';
    } else if (score.total >= 70 && riskScore < 40 && dataConfidenceScore >= 70 && ['high', 'medium'].includes(dataQuality)) {
      eligibility = 'RESEARCH_CANDIDATE';
      recommendation = 'Candidato a pesquisa adicional; sem indicação de retorno';
    } else if (score.total >= 60 && riskScore < 50 && dataConfidenceScore >= 60 && ['high', 'medium'].includes(dataQuality)) {
      eligibility = 'OBSERVE';
      recommendation = 'Acompanhar; confirme os dados e as condições de mercado';
    }

    const reasons = [];
    if (v2?.overallScore >= 65) reasons.push('A triagem encontrou evidências em qualidade, crescimento, valuation e risco que justificam pesquisa adicional.');
    else if (score.total >= 65) reasons.push('Os indicadores fundamentais atenderam parte dos critérios desta triagem.');
    if (dataConfidenceScore >= 70) reasons.push('A cobertura das fontes consultadas permite uma triagem inicial.');
    if (riskScore < 40) reasons.push('Os fatores avaliados não acionaram um bloqueio nesta triagem.');
    if (detail.liquidity?.liquidezTotal) reasons.push('Existe liquidez DEX mensuravel.');
    if (detail.exchangeListings?.topTier) reasons.push('Possui listagem em exchange relevante.');
    if (detail.devData?.commit_count_4_weeks > 20) reasons.push('Atividade de desenvolvimento recente.');
    if (detail.protocolMetrics?.tvl > 10_000_000) reasons.push(`TVL mensuravel na DefiLlama: $${Math.round(detail.protocolMetrics.tvl).toLocaleString('en-US')}.`);
    if ((detail.protocolMetrics?.revenue30d || 0) > 0) reasons.push('Receita de protocolo detectada na DefiLlama.');
    if (detail.unlockData?.found && detail.unlockData?.risk === 'Baixo') reasons.push('Unlocks proximos parecem baixos na fonte publica consultada.');

    const risks = [];
    if (blockers.has('UNLOCK_SCHEDULE_UNKNOWN')) risks.push('Cronograma de unlock/vesting nao foi verificado em fonte dedicada.');
    if (blockers.has('HOLDERS_UNKNOWN')) risks.push('Concentracao de holders e baleias ainda nao foi medida.');
    if (blockers.has('HOLDERS_CONCENTRATED')) risks.push('Top holders concentrados: risco de dump ou governanca dominada.');
    if (detail.dataQuality?.level === 'low') risks.push('Qualidade dos dados baixa ou fallback usado.');
    if (detail.dataQuality?.level === 'insufficient') risks.push('Dados insuficientes para avaliar hold.');
    if (dataConfidenceScore < 50) risks.push('A cobertura das fontes é limitada; faltam dados importantes para avaliar o ativo.');
    if (riskScore >= 50) risks.push('A triagem sinalizou fatores de risco; confira as evidências listadas e as fontes originais.');
    if (blockers.has('MEMECOIN_HOLD_CAP')) risks.push('Memecoin: utilidade/captura de valor limitada para hold.');
    if (blockers.has('CONTRACT_HIGH_RISK')) risks.push('Contrato marcado com risco alto.');
    if (detail.unlockData?.found && String(detail.unlockData?.risk || '').toLowerCase().includes('alto')) risks.push('Proximo unlock indica pressao vendedora relevante.');

    return {
      recommendation,
      eligibility,
      maxPortfolioPct: null,
      horizon: 'medio/longo prazo, sujeito a reavaliacao',
      confidence: dataConfidenceScore >= 80 ? 'Alta' : dataConfidenceScore >= 60 ? 'Media' : dataConfidenceScore >= 40 ? 'Baixa' : 'Insuficiente',
      reasons,
      risks,
      conditionsToImprove: [
        'Confirmar unlocks em fonte dedicada.',
        'Validar holders e concentracao on-chain.',
        'Confirmar produto/receita/TVL quando aplicavel.',
        'Revisar links oficiais e equipe.'
      ]
    };
  }

  buildHoldTiming(detail = {}) {
    const score = detail.score || this.calcFundamentalScore(detail);
    const assessment = detail.holdAssessment || this.buildHoldAssessment(detail);
    const blockers = new Set(score.blockers || []);
    const eligibility = assessment.eligibility || 'NOT_ELIGIBLE';
    const toNumberOrNull = (value) => {
      if (value === null || value === undefined || value === '') return null;
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    };
    const change24h = toNumberOrNull(detail.change24h);
    const change7d = toNumberOrNull(detail.change7d);
    const change30d = toNumberOrNull(detail.change30d);
    const athChangePct = toNumberOrNull(detail.athChangePct);
    const hasMultiDayContext = change7d !== null || change30d !== null;
    const base = {
      change24h,
      change7d,
      change30d,
      athChangePct,
      confidence: hasMultiDayContext ? 'Media' : 'Baixa',
      disclaimer: 'Timing baseado apenas em variacao de preco e risco fundamental; nao substitui analise grafica nem confirma entrada.'
    };

    if (blockers.has('CONTRACT_HIGH_RISK') || eligibility === 'AVOID') {
      return {
        ...base,
        status: 'NOT_APPLICABLE',
        label: 'Preco nao e o problema principal',
        message: 'Antes de procurar uma queda para comprar, os riscos estruturais precisam ser esclarecidos.',
        action: 'Nao planejar entrada enquanto a tese fundamental permanecer bloqueada.'
      };
    }

    if (eligibility === 'INSUFFICIENT_DATA') {
      return {
        ...base,
        status: 'INSUFFICIENT_CONTEXT',
        label: 'Momento de entrada ainda nao avaliavel',
        message: 'Faltam dados fundamentais para separar uma oportunidade de uma queda perigosa.',
        action: 'Complete a auditoria e reavalie antes de considerar compra.'
      };
    }

    if (eligibility === 'NOT_ELIGIBLE' || eligibility === 'HIGH_RISK_OBSERVE') {
      return { ...base, status: 'NOT_APPLICABLE', label: 'Tese precisa de revisão', message: 'O risco ou a qualidade da tese impede uma leitura favorável de entrada.', action: 'Revise os fundamentos e os riscos antes de avaliar uma entrada.' };
    }

    if ((change24h !== null && change24h <= -10) || (change7d !== null && change7d <= -25)) {
      return {
        ...base,
        status: 'WAIT_STABILIZATION',
        label: 'Espere a queda estabilizar',
        message: 'O preco esta em queda forte. Comprar apenas porque caiu pode antecipar um fundo que ainda nao existe.',
        action: 'Aguarde estabilizacao, recuperacao de suporte ou confirmacao grafica antes de montar posicao.'
      };
    }

    if ((change24h !== null && change24h >= 8) || (change7d !== null && change7d >= 18) || (change30d !== null && change30d >= 40)) {
      return {
        ...base,
        status: 'WAIT_PULLBACK',
        label: 'Espere uma correcao ou reteste',
        message: 'O projeto pode ser interessante para hold, mas o preco esta esticado e perseguir a alta piora a relacao risco/retorno.',
        action: 'Evite FOMO; aguarde uma correcao saudavel e confirme que a tese continua intacta.'
      };
    }

    if (change30d !== null && change30d <= -20 && (change24h === null || change24h > -10) && (change7d === null || change7d > -25)) {
      return {
        ...base,
        status: 'ACCUMULATION_WATCH',
        label: 'Correcao relevante: observar acumulacao',
        message: 'O preco ja corrigiu sem mostrar queda livre no recorte atual. Isso melhora o interesse, mas nao confirma fundo.',
        action: 'Considere entrada parcelada somente apos estabilizacao e confirmacao grafica.'
      };
    }

    return {
      ...base,
      status: 'NEUTRAL_ENTRY',
      label: 'Sem desconto claro no momento',
      message: 'Os fundamentos podem justificar acompanhamento, mas a variacao de preco nao mostra uma oportunidade evidente de entrada.',
      action: 'Aguardar melhor preco ou usar entrada parcelada com confirmacao grafica.'
    };
  }

  calculateHoldRank(item = {}) {
    const contractPenalty = item.blockers?.includes('CONTRACT_HIGH_RISK') ? 100 : 0;
    const riskValue = item.riskScore === null || item.riskScore === undefined || item.riskScore === '' ? NaN : Number(item.riskScore);
    const risk = Number.isFinite(riskValue) && riskValue >= 0 && riskValue <= 100 ? riskValue : 100;
    return Number(item.score || 0)
      - (risk * 0.55)
      - ((100 - Number(item.dataConfidenceScore || 0)) * 0.45)
      - contractPenalty;
  }

  rankHoldCandidates(results = [], limit = 12) {
    return [...results]
      .filter((item) => ['RESEARCH_CANDIDATE', 'OBSERVE'].includes(item.eligibility))
      .sort((a, b) => this.calculateHoldRank(b) - this.calculateHoldRank(a))
      .slice(0, limit);
  }

  rankResearchWatchlist(results = [], approved = [], limit = 8) {
    const approvedIds = new Set(approved.map((item) => item.coinGeckoId).filter(Boolean));
    return [...results]
      .filter((item) => !item.coinGeckoId || !approvedIds.has(item.coinGeckoId))
      .filter((item) => item.eligibility !== 'AVOID' && !item.blockers?.includes('CONTRACT_HIGH_RISK'))
      .filter((item) => (
        Number(item.score || 0) >= 55
        || HOLD_BLUE_CHIPS.has(item.symbol)
        || HOLD_ESTABLISHED.has(item.symbol)
      ))
      .sort((a, b) => this.calculateHoldRank(b) - this.calculateHoldRank(a))
      .slice(0, limit)
      .map((item) => ({
        ...item,
        researchStatus: item.eligibility === 'HIGH_RISK_OBSERVE'
          ? 'HIGH_RISK'
          : item.eligibility === 'INSUFFICIENT_DATA'
            ? 'NEEDS_DATA'
            : 'NEEDS_REVIEW',
        researchNote: item.eligibility === 'HIGH_RISK_OBSERVE'
          ? 'Projeto relevante, mas o risco atual impede aprovacao conservadora.'
          : item.eligibility === 'INSUFFICIENT_DATA'
            ? 'Projeto relevante, mas faltam dados para concluir a elegibilidade.'
            : 'Projeto relevante para aprofundar, ainda abaixo do criterio de aprovacao.'
      }));
  }

  buildDiscoveryProfile(item = {}) {
    const marketCap = Number(item.marketCap || 0);
    const riskScore = Number(item.riskScore ?? 100);
    const dataConfidenceScore = Number(item.dataConfidenceScore || 0);
    const fundamentalScore = Number(item.score || 0);
    const protocolTvl = Number(item.protocolMetrics?.tvl || 0);
    const protocolRevenue30d = Number(item.protocolMetrics?.revenue30d || 0);
    const prefilter = item.discoveryPrefilter || {};
    const expansionStage = marketCap < 150_000_000
      ? 'MICRO_CAP'
      : marketCap < 750_000_000
        ? 'EMERGING'
        : 'GROWTH';
    const stageBonus = expansionStage === 'EMERGING' ? 18 : expansionStage === 'MICRO_CAP' ? 12 : 8;
    const evidenceBonus = (protocolTvl >= 10_000_000 ? 8 : 0)
      + (protocolRevenue30d > 0 ? 6 : 0)
      + (Number(item.devCommits4w || 0) > 20 ? 6 : 0)
      + (item.exchangeTopTier ? 4 : 0);
    const discoveryScore = Math.round(Math.max(0, Math.min(100,
      fundamentalScore
      - (riskScore * 0.45)
      - ((100 - dataConfidenceScore) * 0.3)
      + stageBonus
      + evidenceBonus
    )));
    const eligible = (
      marketCap >= DISCOVERY_MIN_MARKET_CAP
      && marketCap <= DISCOVERY_MAX_MARKET_CAP
      && fundamentalScore >= 55
      && riskScore < 65
      && dataConfidenceScore >= 55
      && item.identityStatus === 'confirmed'
      && ['RESEARCH_CANDIDATE', 'OBSERVE'].includes(item.eligibility)
      && !item.blockers?.includes('CONTRACT_HIGH_RISK')
      && !item.blockers?.includes('MEMECOIN_HOLD_CAP')
    );

    const thesis = [];
    if (expansionStage === 'MICRO_CAP') thesis.push('Market cap pequeno: potencial de expansao existe, com risco elevado.');
    if (expansionStage === 'EMERGING') thesis.push('Projeto em faixa emergente, ainda abaixo dos grandes ativos do mercado.');
    if (expansionStage === 'GROWTH') thesis.push('Projeto em fase de crescimento, ainda distante dos maiores criptoativos.');
    if (protocolTvl >= 10_000_000) thesis.push(`Produto com TVL mensuravel de $${Math.round(protocolTvl).toLocaleString('en-US')}.`);
    if (protocolRevenue30d > 0) thesis.push('Receita de protocolo detectada em fonte publica.');
    if (Number(item.devCommits4w || 0) > 20) thesis.push('Desenvolvimento recente ativo.');
    if (Number(prefilter.change30d || 0) <= 40) thesis.push('Nao aparece excessivamente esticado nos ultimos 30 dias.');

    const risks = [...(item.risks || [])];
    if (expansionStage === 'MICRO_CAP') risks.unshift('Microcap: maior volatilidade, menor liquidez e maior risco de perda permanente.');
    if (Number(prefilter.circulatingRatio || 1) < 0.5) risks.unshift('Menos de metade do supply estimado esta circulando.');

    return {
      eligible,
      discoveryScore,
      expansionStage,
      discoveryStatus: discoveryScore >= 65 && riskScore < 50 ? 'PROMISING_RESEARCH' : 'EARLY_RESEARCH',
      thesis: thesis.slice(0, 4),
      risks: risks.slice(0, 4),
    };
  }

  rankDiscoveryCandidates(results = [], limit = 8) {
    return results
      .map((item) => ({ ...item, discovery: this.buildDiscoveryProfile(item) }))
      .filter((item) => item.discovery.eligible)
      .sort((a, b) => b.discovery.discoveryScore - a.discovery.discoveryScore)
      .slice(0, limit);
  }

  buildPreScreenedDiscoveries(entries = [], limit = 12) {
    return entries
      .filter((entry) => entry.source === 'coingecko_markets_discovery')
      .slice(0, limit)
      .map((entry) => ({
        coinGeckoId: entry.id,
        symbol: entry.symbol,
        token: entry.name,
        marketCap: entry.marketCap,
        volume24h: entry.volume24h,
        marketCapRank: entry.marketCapRank,
        turnover: entry.turnover,
        circulatingRatio: entry.circulatingRatio,
        change7d: entry.change7d,
        change30d: entry.change30d,
        protocolTvl: entry.discoveryTvl,
        tvlToMarketCap: entry.tvlToMarketCap,
        prefilterScore: entry.prefilterScore,
        discoveryLane: entry.discoveryLane,
        selectionReasons: entry.selectionReasons || [],
        expansionStage: entry.marketCap < 150_000_000
          ? 'MICRO_CAP'
          : entry.marketCap < 750_000_000
            ? 'EMERGING'
            : 'GROWTH',
        status: 'PRE_SCREENED',
        note: 'Pre-selecionado por porte, liquidez, turnover, anti-FOMO e evidencia publica de produto. Ainda exige auditoria fundamental profunda.',
      }));
  }

  async scanHoldOpportunities(options = {}) {
    const scanLimit = Math.max(3, Math.min(Number(options.limit || 12), 25));
    const maxUniverse = options.symbols?.length
      ? 25
      : Math.max(scanLimit, Math.min(Number(options.maxUniverse || 24), 40));
    const dynamicDiscovery = options.symbols?.length
      ? []
      : await this.fetchDiscoveryMarketUniverse(maxUniverse);
    const universeEntries = options.symbols?.length
      ? options.symbols.map((symbol) => ({ id: symbol, symbol: String(symbol).toUpperCase(), source: 'custom' }))
      : dynamicDiscovery.length >= 3
        ? dynamicDiscovery.map((coin) => ({ ...coin, source: 'coingecko_markets_discovery' }))
        : DISCOVERY_FALLBACK_UNIVERSE.slice(0, maxUniverse).map((symbol) => ({ id: symbol, symbol, source: 'curated_discovery_fallback' }));
    const preScreened = this.buildPreScreenedDiscoveries(universeEntries, maxUniverse);
    const deepAuditLimit = options.symbols?.length ? maxUniverse : Math.min(maxUniverse, 6);
    const isTest = process.env.NODE_ENV === 'test' || process.env.VITEST || process.execArgv.includes('--test') || process.argv.some(arg => String(arg).includes('test'));
    if (!isTest && !options.symbols?.length && universeEntries.length > 0) {
      const hourBlock = Math.floor(Date.now() / (4 * 60 * 60 * 1000));
      this.discoveryAuditCursor = (hourBlock * deepAuditLimit) % universeEntries.length;
    }
    const selectedEntries = options.symbols?.length
      ? universeEntries.slice(0, deepAuditLimit)
      : this.selectDiscoveryAuditEntries(universeEntries, deepAuditLimit);
    const symbols = selectedEntries.map((entry) => entry.symbol);
    const cacheKey = `${selectedEntries.map((entry) => entry.id).join(',')}:${scanLimit}:discovery-v2`;
    const cached = this.holdScanCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < this.CACHE_TTL)) {
      return {
        ...cached.data,
        cached: true,
        cacheAgeSeconds: Math.round((Date.now() - cached.timestamp) / 1000)
      };
    }
    const results = [];
    const errors = [];
    const discoveryPacingMs = dynamicDiscovery.length >= 3
      ? Math.max(0, Math.min(Number(options.discoveryPacingMs ?? 900), 3000))
      : 0;

    for (let index = 0; index < selectedEntries.length; index += 1) {
      const entry = selectedEntries[index];
      try {
        const analysis = await this.analyze(entry.id, {
          light: true,
          coinRef: entry.source === 'coingecko_markets_discovery' ? entry : undefined,
        });
        const score = analysis.score || this.calcFundamentalScore(analysis);
        const hold = analysis.holdAssessment || this.buildHoldAssessment({ ...analysis, score });
        const fundamentalV2 = analysis.fundamentalV2 || null;
        results.push({
          coinGeckoId: analysis.canonicalIdentity?.coinGeckoId || entry.id,
          symbol: analysis.simbolo,
          token: analysis.token,
          price: analysis.preco,
          marketCap: analysis.tokenomics?.marketCap ?? null,
          categories: analysis.setor || [],
          score: score.total,
          riskScore: score.riskScore,
          dataConfidenceScore: score.dataConfidenceScore,
          riskLevel: score.nivel,
          recommendation: hold.recommendation,
          holdTiming: analysis.holdTiming || this.buildHoldTiming({ ...analysis, score, holdAssessment: hold }),
          eligibility: hold.eligibility,
          maxPortfolioPct: hold.maxPortfolioPct,
          confidence: hold.confidence,
          discoveryTier: HOLD_BLUE_CHIPS.has(analysis.simbolo)
            ? 'core'
            : HOLD_ESTABLISHED.has(analysis.simbolo)
              ? 'established'
              : 'discovery',
          identityStatus: analysis.canonicalIdentity?.status || 'limited',
          discoveryPrefilter: entry.source === 'coingecko_markets_discovery' ? {
            marketCapRank: entry.marketCapRank,
            turnover: entry.turnover,
            circulatingRatio: entry.circulatingRatio,
            change7d: entry.change7d,
            change30d: entry.change30d,
            prefilterScore: entry.prefilterScore,
            discoveryTvl: entry.discoveryTvl,
            tvlToMarketCap: entry.tvlToMarketCap,
            discoveryLane: entry.discoveryLane,
            selectionReasons: entry.selectionReasons || [],
          } : null,
          dataQuality: analysis.dataQuality,
          fundamentalV2,
          protocolMetrics: analysis.protocolMetrics,
          devCommits4w: analysis.devData?.commit_count_4_weeks ?? null,
          exchangeTopTier: analysis.exchangeListings?.topTier === true,
          unlockData: analysis.unlockData,
          holders: analysis.liquidity?.holders ?? null,
          topHoldersConcentration: analysis.liquidity?.topHoldersConcentracao ?? null,
          blockers: score.blockers || [],
          reasons: hold.reasons || [],
          risks: hold.risks || [],
          missingData: analysis.missingData || [],
          website: analysis.website,
          logoUrl: analysis.logoUrl
        });
      } catch (error) {
        errors.push({ symbol: entry.symbol, error: error.message });
      }
      if (discoveryPacingMs > 0 && index < selectedEntries.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, discoveryPacingMs));
      }
    }

    const ranked = this.rankHoldCandidates(results, scanLimit);
    const researchWatchlist = this.rankResearchWatchlist(results, ranked, Math.min(scanLimit, 8));
    const discoveries = this.rankDiscoveryCandidates(results, Math.min(scanLimit, 8));

    if (results.length === 0 || errors.length > results.length) {
      const error = new Error(`Varredura fundamentalista indisponivel: ${errors.length}/${symbols.length} ativos falharam nas fontes publicas.`);
      error.code = 'FUNDAMENTAL_SCAN_INSUFFICIENT_COVERAGE';
      error.statusCode = 503;
      throw error;
    }

    const displayedIds = new Set([
      ...ranked.map((item) => item.coinGeckoId),
      ...researchWatchlist.map((item) => item.coinGeckoId)
    ].filter(Boolean));
    const payload = {
      version: 'fundamental-hold-scan-v5-diversified-discovery',
      scanMode: dynamicDiscovery.length >= 3 ? 'dynamic_discovery' : options.symbols?.length ? 'custom' : 'curated_discovery_fallback',
      status: errors.length > 0 ? 'partial' : 'complete',
      scanned: symbols.length,
      successful: results.length,
      preScreenedReturned: preScreened.length,
      returned: ranked.length,
      researchReturned: researchWatchlist.length,
      discoveryReturned: discoveries.length,
      generatedAt: new Date().toISOString(),
      universe: universeEntries.slice(0, maxUniverse).map((entry) => entry.symbol),
      preScreened,
      results: ranked,
      discoveries,
      researchWatchlist,
      excluded: results
        .filter((item) => !item.coinGeckoId || !displayedIds.has(item.coinGeckoId))
        .map((item) => ({
          symbol: item.symbol,
          eligibility: item.eligibility,
          recommendation: item.recommendation,
          riskScore: item.riskScore,
          dataConfidenceScore: item.dataConfidenceScore,
        })),
      errors,
      warnings: [
        'Varredura fundamentalista nao executa ordem.',
        errors.length > 0 ? `Cobertura parcial: ${results.length}/${symbols.length} ativos analisados; ${errors.length} falharam nas fontes publicas.` : 'Todas as fontes essenciais responderam nesta rodada.',
        dynamicDiscovery.length >= 3
          ? `Radar inicial pre-selecionou ${preScreened.length} projetos em faixas diferentes e auditou profundamente ${symbols.length} nesta rodada.`
          : `Rodada analisou ${symbols.length} projetos do universo ${options.symbols?.length ? 'personalizado' : 'curado de fallback'}.`,
        'Descobertas menores, aprovados conservadores e projetos para aprofundar sao exibidos separadamente.',
        dynamicDiscovery.length >= 3 ? 'Descoberta dinamica consulta ate 750 ativos e equilibra produto com TVL, microcaps, emergentes e projetos em crescimento.' : 'Fonte dinamica indisponivel; usando universo de descoberta curado como fallback.',
        dynamicDiscovery.length >= 3 ? 'A fila de auditoria profunda gira entre as rodadas para nao repetir sempre os mesmos seis projetos.' : null,
        'Contratos criticos e riscos muito elevados continuam fora do radar de pesquisa.'
      ].filter(Boolean)
    };
    this.holdScanCache.set(cacheKey, { timestamp: Date.now(), data: payload });
    return payload;
  }

  deriveOpenInterest(oi, oiChange, priceChange) {
    if (oi === null) return { value: null, change24h: null, signal: "Desconhecido", insight: "Dados de futuros não disponíveis." };
    let signal = "Neutro";
    let insight = "";
    if (oiChange !== null && priceChange !== null) {
      if (oiChange > 5 && priceChange > 1) { signal = "Long dominante"; insight = "OI e preço em alta - tendência forte."; }
      else if (oiChange > 5 && priceChange < -1) { signal = "Short dominante"; insight = "OI subindo com preço caindo - shorts no comando."; }
      else if (oiChange < -5) { insight = "OI caindo - desalavancagem detectada."; }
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
      classBTC: vsBTC === null ? "Desconhecido" : vsBTC > 0 ? "Outperform" : "Underperform",
      classETH: vsETH === null ? "Desconhecido" : vsETH > 0 ? "Outperform" : "Underperform",
      insight: "Comparativo 7d vs BTC/ETH"
    };
  }

  deriveProjectAge(genesis) {
    if (!genesis) return { categoria: "Desconhecido", genesisDate: null, insight: "N/A" };
    const genesisDate = new Date(genesis);
    if (Number.isNaN(genesisDate.getTime())) return { categoria: "Desconhecido", genesisDate: null, insight: "Data de genesis invalida" };
    const now = new Date();
    const fullMonths = ((now.getFullYear() - genesisDate.getFullYear()) * 12)
      + (now.getMonth() - genesisDate.getMonth())
      - (now.getDate() < genesisDate.getDate() ? 1 : 0);
    const months = Math.max(0, fullMonths);
    return { 
      genesisDate: genesis,
      ageMonths: months,
      categoria: months > 18 ? "Maduro (18m+)" : "Novo (<18m)",
      insight: "Idade do projeto"
    };
  }

  processAnalysisResult(coinRef, detail, dexPairs, btcHistory, ethHistory, futuresData, assetHistory, goplusData, protocolMetrics = null, unlockData = null, canonicalIdentity = null) {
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
    const change7d = md?.price_change_percentage_7d ?? null;
    const change30d = md?.price_change_percentage_30d ?? null;
    const athChangePct = md?.ath_change_percentage?.usd ?? null;
    const ath = md?.ath?.usd ?? null;
    const athDate = md?.ath_date?.usd ?? null;

    const tokenomics = {
      circulatingSupply: circ, totalSupply: total, maxSupply: max,
      marketCap: mcap, fdv,
      percentCirculating: circ && total ? (circ / total) * 100 : null,
      distribuicao: null,
    };

    const totalDexLiq = dexPairs.reduce((s, p) => s + (p.liquidityUsd ?? 0), 0);

    // Turnover atipico: sinaliza necessidade de verificacao, sem afirmar wash trading.
    const volMcapRatio = (vol24h && mcap && mcap > 0) ? vol24h / mcap : null;
    const volumeFalsoDetectado = volMcapRatio !== null ? volMcapRatio > 1.5 : null;

    const platforms = detail?.platforms ?? {};
    const contrato = canonicalIdentity?.primaryContract?.address || "desconhecido";
    const blockchain = canonicalIdentity?.primaryPlatform?.replace(/-/g, " ") || "desconhecido";
    const platformKey = canonicalIdentity?.primaryPlatform?.toLowerCase() || '';
    const symbol = String(coinRef.symbol || '').toUpperCase();

    // Separar pares em nativos e wrapped
    const nativeDexPairs = [];
    const wrappedDexPairs = [];

    for (const pair of dexPairs) {
      const pairChainId = String(pair.chainId || '').toLowerCase();
      let isNative = false;
      if (platformKey === 'solana' && pairChainId === 'solana') {
        isNative = true;
      } else if (platformKey === 'ethereum' && pairChainId === 'ethereum') {
        isNative = true;
      } else if ((platformKey === 'binance-smart-chain' || platformKey === 'binancecoin') && (pairChainId === 'bsc' || pairChainId === 'binance-smart-chain')) {
        isNative = true;
      } else if (platformKey === pairChainId) {
        isNative = true;
      } else if (platformKey === '' && symbol === 'SOL' && pairChainId === 'solana') {
        isNative = true;
      } else if (platformKey === '' && symbol === 'ETH' && pairChainId === 'ethereum') {
        isNative = true;
      }

      if (isNative) {
        nativeDexPairs.push(pair);
      } else {
        wrappedDexPairs.push({
          ...pair,
          label: `Wrapped ${symbol} em ${pairChainId.toUpperCase()}`
        });
      }
    }

    // Para Solana, priorizar DEXs nativas Raydium, Orca, Meteora, Jupiter na ordenação
    if (symbol === 'SOL' || platformKey === 'solana') {
      const solanaDexOrder = ['raydium', 'orca', 'meteora', 'jupiter'];
      nativeDexPairs.sort((a, b) => {
        const indexA = solanaDexOrder.indexOf(String(a.dex || '').toLowerCase());
        const indexB = solanaDexOrder.indexOf(String(b.dex || '').toLowerCase());
        const posA = indexA === -1 ? 99 : indexA;
        const posB = indexB === -1 ? 99 : indexB;
        if (posA !== posB) return posA - posB;
        return (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0);
      });
    }

    const liquidity = {
      liquidezTotal: totalDexLiq > 0 ? totalDexLiq : null,
      volume24h: vol24h,
      volumeFalsoDetectado,
      volumeMcapRatio: volMcapRatio !== null ? Math.round(volMcapRatio * 100) / 100 : null,
      holders: goplusData?.holderCount ?? null,
      topHoldersConcentracao: goplusData?.top10HolderPercent ?? null,
      pares: dexPairs,
      nativeDexPairs,
      wrappedDexPairs
    };

    // Comunidade com score graduado (nao mais binario)
    const twitterFollowers = comm?.twitter_followers ?? 0;
    const community = {
      twitterFollowers: comm?.twitter_followers ?? null,
      telegramMembers: comm?.telegram_channel_user_count ?? null,
      redditSubscribers: comm?.reddit_subscribers ?? null,
      scoreEngajamento: twitterFollowers > 500_000 ? 10
        : twitterFollowers > 200_000 ? 8
          : twitterFollowers > 50_000 ? 6
            : twitterFollowers > 10_000 ? 4
              : twitterFollowers > 1_000 ? 3 : 2,
    };

    const categories = detail?.categories || [];
    const desc = (detail?.description?.pt || detail?.description?.en || "").replace(/<[^>]*>/g, "").slice(0, 800) || "Sem descrição disponível em português.";

    // Derivações
    const openInterest = this.deriveOpenInterest(futuresData.oi, futuresData.oiChange, change24h);
    const fundingRate = this.deriveFundingRate(futuresData.funding);
    const marketSentiment = this.deriveMarketSentiment(change24h, fundingRate, openInterest);
    const relativePerformance = this.deriveRelativePerformance(assetHistory, btcHistory, ethHistory);
    const projectAge = this.deriveProjectAge(detail?.genesis_date);

    const tickers = (detail?.tickers || []).map((t) => ({
      market: { name: t?.market?.name, identifier: t?.market?.identifier || null },
      tradeUrl: this.normalizeHttpUrl(t?.trade_url),
      trustScore: t?.trust_score || null,
      target: t?.target || null,
    }));
    const devData = detail?.developer_data || null;

    // Social links extraction
    const socialLinks = {
      website: links?.homepage?.[0] || null,
      twitter: links?.twitter_screen_name ? `https://x.com/${links.twitter_screen_name}` : null,
      telegram: links?.telegram_channel_identifier ? `https://t.me/${links.telegram_channel_identifier}` : null,
      reddit: links?.subreddit_url || null,
      github: links?.repos_url?.github?.[0] || null,
      discord: links?.chat_url?.[0] || null,
    };

    // Explorer URL
    const chainKey = canonicalIdentity?.primaryPlatform || '';
    const explorerUrl = (contrato && contrato !== 'desconhecido' && EXPLORER_BASE_URLS[chainKey])
      ? `${EXPLORER_BASE_URLS[chainKey]}${contrato}`
      : null;

    const exchangeListings = this.deriveExchangeListings(detail?.tickers || []);
    const listingVenues = [...new Map(tickers
      .filter((ticker) => ticker.market.name)
      .map((ticker) => [ticker.market.name, {
        name: ticker.market.name,
        identifier: ticker.market.identifier,
        tradeUrl: ticker.tradeUrl,
        trustScore: ticker.trustScore,
        quote: ticker.target,
      }])).values()].slice(0, 20);
    const officialResources = {
      website: this.normalizeHttpUrl(links?.homepage?.[0]),
      whitepaper: this.normalizeHttpUrl(links?.whitepaper),
      github: this.normalizeHttpUrl(links?.repos_url?.github?.[0]),
      explorer: explorerUrl,
      announcement: this.normalizeHttpUrl(links?.announcement_url?.[0]),
      source: 'CoinGecko + site oficial informado pelo projeto',
    };
    const auditEvidence = {
      automated: goplusData ? {
        provider: 'GoPlus',
        status: goplusData.isScam === true ? 'CRITICAL' : goplusData.riskState === 'UNKNOWN' ? 'UNKNOWN' : 'CHECKED',
        reportUrl: null,
        note: 'Verificacao automatizada de contrato; nao equivale a auditoria independente completa.',
      } : null,
      thirdParty: protocolMetrics?.audits || { declaredCount: 0, links: [], note: null, source: 'DefiLlama' },
    };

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
      change7d,
      change30d,
      athChangePct,
      ath,
      athDate,
      tokenomics,
      liquidity,
      community,
      openInterest,
      fundingRate,
      marketSentiment,
      relativePerformance,
      projectAge,
      securityAudit: goplusData,
      protocolMetrics,
      unlockData,
      tickers,
      devData,
      socialLinks,
      officialResources,
      auditEvidence,
      listingVenues,
      explorerUrl,
      exchangeListings,
      canonicalIdentity,
      marketDataProvider: coinRef.provider || detail?._providerMeta?.provider || 'coingecko',
      fallbackUsed: coinRef.fallbackUsed === true || detail?._providerMeta?.fallbackUsed === true,
      isEstimated: coinRef.isEstimated === true || detail?._providerMeta?.isEstimated === true,
      timestamp: Date.now()
    };
  }

  // Limpeza preventiva de cache para evitar memory leak
  checkCacheSize() {
    const cacheLimits = [
      [this.cache, 100],
      [this.coinSearchCache, 250],
      [this.coinDetailCache, 100],
      [this.priceHistoryCache, 250],
      [this.marketHistoryCache, 150],
      [this.holdScanCache, 25],
    ];
    for (const [cache, limit] of cacheLimits) {
      if (cache.size > limit) cache.clear();
    }
  }
}

export const fundamentalService = new FundamentalService();

