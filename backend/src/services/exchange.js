import ccxt from 'ccxt';
import logger from '../utils/logger.js';

/**
 * Serviço de Exchange centralizado usando CCXT
 */
class ExchangeService {
  constructor() {
    this.marketsLoaded = false;
    this.refreshClients();
  }

  refreshClients() {
    // Configuração de Proxy
    const proxyUrl = process.env.PROXY_URL;
    const commonConfig = {
      enableRateLimit: true,
      timeout: 15000,
      options: { defaultType: 'spot' }
    };

    if (proxyUrl) {
      commonConfig.proxy = proxyUrl;
    }

    // 1. Configuração da Binance Spot
    const binanceSpotConfig = {
      ...commonConfig,
      options: { defaultType: 'spot', fetchMarkets: { types: ['spot'] } }
    };
    if (process.env.BINANCE_API_KEY) {
      binanceSpotConfig.apiKey = process.env.BINANCE_API_KEY;
      binanceSpotConfig.secret = process.env.BINANCE_API_SECRET;
    }
    this.binanceSpot = new ccxt.binance(binanceSpotConfig);

    // 2. Configuração da Binance Futures
    const binanceFuturesConfig = { 
      ...commonConfig, 
      options: { defaultType: 'future', fetchMarkets: { types: ['linear'] } } 
    };
    if (process.env.BINANCE_API_KEY) {
      binanceFuturesConfig.apiKey = process.env.BINANCE_API_KEY;
      binanceFuturesConfig.secret = process.env.BINANCE_API_SECRET;
    }
    this.binanceFutures = new ccxt.binance(binanceFuturesConfig);

    // 3. Configuração da ByBit Spot
    const bybitSpotConfig = { ...commonConfig };
    if (process.env.BYBIT_API_KEY) {
      bybitSpotConfig.apiKey = process.env.BYBIT_API_KEY;
      bybitSpotConfig.secret = process.env.BYBIT_API_SECRET;
    }
    this.bybitSpot = new ccxt.bybit(bybitSpotConfig);

    // 4. Configuração da ByBit Futures
    const bybitFuturesConfig = { 
      ...commonConfig, 
      options: { defaultType: 'swap' }
    };
    if (process.env.BYBIT_API_KEY) {
      bybitFuturesConfig.apiKey = process.env.BYBIT_API_KEY;
      bybitFuturesConfig.secret = process.env.BYBIT_API_SECRET;
    }
    this.bybitFutures = new ccxt.bybit(bybitFuturesConfig);

    // Alias legado
    this.binance = this.binanceSpot;
    this.bybit = this.bybitSpot;
    this.exchange = this.binanceSpot;
    
    // Resetar flag de mercados para forçar recarregamento se chaves mudaram
    this.marketsLoaded = false;
    logger.info('🔄 [ENGINE] Conectores de exchange atualizados com chaves do ambiente.');
  }

  // Seletor de motor aprimorado
  getClient(exchangeName = "binance", marketType = 'spot') {
    const name = exchangeName.toLowerCase();
    const type = (marketType === 'future' || marketType === 'futures') ? 'futures' : marketType;
    
    if (name === "bybit") {
      return type === 'futures' ? this.bybitFutures : this.bybitSpot;
    }
    return type === 'futures' ? this.binanceFutures : this.binanceSpot;
  }

  /**
   * Inicialização Resiliente:
   * Isola as corretoras para que um bloqueio de IP na Bybit não trave a Binance.
   */
  async initExchange() {
    if (this.marketsLoaded) return true;
    
    logger.info('🔄 [ENGINE] Iniciando conexão seletiva com as exchanges...');
    
    try {
      const tasks = [
        { name: 'binanceSpot', client: this.binanceSpot, required: false },
        { name: 'binanceFutures', client: this.binanceFutures, required: false }
      ];

      // Só carregar Bybit se houver chaves para economizar RAM
      if (process.env.BYBIT_API_KEY && process.env.BYBIT_API_SECRET) {
        tasks.push({ name: 'bybitSpot', client: this.bybitSpot, required: false });
        tasks.push({ name: 'bybitFutures', client: this.bybitFutures, required: false });
      } else {
        logger.info('ℹ️ [ENGINE] Bybit ignorada (sem chaves) para economizar memória.');
      }

      const results = await Promise.allSettled(tasks.map(task => task.client.loadMarkets(true)));
      const failedRequired = [];
      results.forEach((result, index) => {
        const task = tasks[index];
        const marketCount = Object.keys(task.client.markets || {}).length;
        if (result.status === 'rejected' || marketCount === 0) {
          const message = result.status === 'rejected' ? result.reason?.message : '0 mercados carregados';
          const logMessage = `[ENGINE] Falha ao carregar mercados ${task.name}: ${message}`;
          if (task.required) {
            failedRequired.push(task.name);
            logger.error(logMessage);
          } else {
            logger.warn(logMessage);
          }
        } else {
          logger.info(`[ENGINE] ${task.name} carregou ${marketCount} mercados.`);
        }
      });

      const loadedBinanceClients = tasks.filter(task =>
        task.name.startsWith('binance') &&
        Object.keys(task.client.markets || {}).length > 0
      );

      if (loadedBinanceClients.length === 0) {
        this.marketsLoaded = false;
        logger.error('[ENGINE] Inicializacao abortada: nenhum mercado Binance foi carregado.');
        return false;
      }
      // Limpeza agressiva em Spot e Futuros para economizar RAM
      [this.binanceSpot, this.binanceFutures].forEach(client => {
        const allSymbols = Object.keys(client.markets || {});
        allSymbols.forEach(s => {
          if (!s.includes('USDT')) {
            delete client.markets[s];
            const symIdx = client.symbols.indexOf(s);
            if (symIdx > -1) client.symbols.splice(symIdx, 1);
          }
        });
      });

      this.marketsLoaded = true;
      if (global.gc) global.gc(); 
      logger.info('✅ [ENGINE] Mercados carregados (Apenas USDT - Modo Econômico).');
      return true;
    } catch (error) {
      logger.error('❌ [ENGINE] Erro na inicialização:', error.message);
      return false;
    }
  }

  /**
   * Normaliza o símbolo para o padrão da CCXT (ex: BTCUSDT -> BTC/USDT)
   */
  normalizeSymbol(symbol, marketType = 'spot') {
    if (!symbol) return null;
    
    // 1. Limpeza e padronização
    let normalized = symbol.toUpperCase().trim().replace(/\s+/g, '').replace(/[-_]/g, '/');
    
    // 2. Extrair apenas o par base se vier com lixo (ex: BTC:USDT -> BTC/USDT)
    normalized = normalized.split(':')[0];

    // 3. Caso o usuário digite apenas o nome da moeda (ex: BTC, SOL, ETH)
    const quotes = ['USDT', 'USDC', 'BUSD', 'DAI', 'EUR', 'BRL'];
    const hasQuote = quotes.some(q => normalized.endsWith(q) && normalized.length > q.length);
    
    if (!normalized.includes('/') && !hasQuote) {
      normalized = `${normalized}/USDT`;
    }

    // 4. Se o usuário digitou colado (ex: BTCUSDT -> BTC/USDT)
    if (!normalized.includes('/')) {
      for (const q of quotes) {
        if (normalized.endsWith(q) && normalized.length > q.length) {
          normalized = normalized.replace(new RegExp(`${q}$`), `/${q}`);
          break;
        }
      }
    }

    // 5. Ajuste fino para Futuros (Padrão CCXT Unificado para Swaps)
    const isFutures = marketType === 'futures' || marketType === 'future';
    if (isFutures) {
      let [base, quote] = normalized.split('/');
      if (!quote) quote = 'USDT';

      // Correção para ativos com prefixo 1000 na Binance (SHIB1000 -> 1000SHIB)
      const symbolsWith1000 = ['SHIB', 'PEPE', 'FLOKI', 'BONK', 'LUNC', 'XEC', 'SATS', 'RATS'];
      for (const s of symbolsWith1000) {
        if (base === `${s}1000` || base === `${s}_1000`) {
          base = `1000${s}`;
          break;
        }
      }

      if (!normalized.includes(':')) {
        return `${base}/${quote}:${quote}`;
      }
      return `${base}/${quote}`;
    }

    return normalized;
  }

  hasMarket(symbol, exchangeName = "binance", marketType = 'spot') {
    const client = this.getClient(exchangeName, marketType);
    const markets = client.markets || {};
    const marketKeys = Object.keys(markets);

    if (marketKeys.length === 0) {
      return true;
    }

    const normalized = this.normalizeSymbol(symbol, marketType);
    return Boolean(markets[normalized]);
  }

  validateSymbol(symbol) {
    if (!symbol) throw new Error("Símbolo inválido");
  }

  async fetchOHLCV(symbol, timeframe = '1h', limit = 100, exchangeName = "binance", marketType = 'spot') {
    try {
      const client = this.getClient(exchangeName, marketType);
      const candles = await client.fetchOHLCV(symbol, timeframe, undefined, limit);
      return candles.map(c => ({
        time: c[0],
        openTime: c[0],
        open: parseFloat(c[1]),
        high: parseFloat(c[2]),
        low: parseFloat(c[3]),
        close: parseFloat(c[4]),
        volume: parseFloat(c[5])
      }));
    } catch (error) {
      logger.error(`❌ [CCXT] Erro ao buscar OHLCV (${symbol}, ${timeframe}, ${exchangeName}): ${error.message}`);
      return [];
    }
  }

  async fetchTicker(symbol, exchangeName = "binance", marketType = 'spot') {
    const client = this.getClient(exchangeName, marketType);
    const normalized = this.normalizeSymbol(symbol, marketType);
    return await client.fetchTicker(normalized);
  }

  async fetchFundingRate(symbol, exchangeName = "binance", marketType = 'futures') {
    try {
      const client = this.getClient(exchangeName, marketType);
      if (client.has['fetchFundingRate']) {
        return await client.fetchFundingRate(symbol);
      }
      return null;
    } catch (e) {
      return null;
    }
  }

  async fetchOpenInterest(symbol, exchangeName = "binance", marketType = 'futures') {
    try {
      const client = this.getClient(exchangeName, marketType);
      if (client.has['fetchOpenInterest']) {
        return await client.fetchOpenInterest(symbol);
      }
      return null;
    } catch (e) {
      return null;
    }
  }

  async fetchOpenInterestHistory(symbol, exchangeName = "binance", marketType = 'futures', timeframe = '1h', limit = 6) {
    try {
      const client = this.getClient(exchangeName, marketType);
      if (client.has['fetchOpenInterestHistory']) {
        return await client.fetchOpenInterestHistory(symbol, timeframe, undefined, limit);
      }
      return [];
    } catch (e) {
      return [];
    }
  }

  extractOpenInterestValue(point) {
    if (!point) return 0;
    const value = point.openInterestValue ??
      point.quoteVolume ??
      point.sumOpenInterestValue ??
      point.openInterestAmount ??
      point.quoteUnits ??
      point.baseVolume ??
      point.sumOpenInterest ??
      point.openInterest ??
      point.baseUnits ??
      point.info?.sumOpenInterestValue ??
      point.info?.sumOpenInterest ??
      point.info?.openInterest;

    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : 0;
  }

  buildDerivativesPayload(funding, openInterest, openInterestHistory = []) {
    const oiHistory = (Array.isArray(openInterestHistory) ? openInterestHistory : [])
      .map(point => this.extractOpenInterestValue(point))
      .filter(value => Number.isFinite(value) && value > 0);

    const currentFromSnapshot = this.extractOpenInterestValue(openInterest);
    const currentFromHistory = oiHistory[oiHistory.length - 1] || 0;
    const currentOI = currentFromHistory || currentFromSnapshot || 0;
    const prevOI = oiHistory.length >= 5 ? oiHistory[oiHistory.length - 5] : oiHistory[0] || 0;
    const oiChangePct = prevOI > 0 && currentOI > 0
      ? ((currentOI - prevOI) / prevOI) * 100
      : 0;

    return {
      fundingRate: funding?.fundingRate || 0,
      openInterest: openInterest?.baseUnits || openInterest?.openInterestAmount || currentOI,
      openInterestUsd: openInterest?.quoteUnits || openInterest?.openInterestValue || currentOI,
      oiHistory,
      oiChangePct,
      openInterestChangePct: oiChangePct
    };
  }

  async fetchDerivatives(symbol, exchangeName = "binance", marketType = 'futures') {
    if (marketType !== 'futures' && marketType !== 'future') {
      return this.buildDerivativesPayload(null, null, []);
    }

    const [funding, openInterest, openInterestHistory] = await Promise.all([
      this.fetchFundingRate(symbol, exchangeName, marketType).catch(() => null),
      this.fetchOpenInterest(symbol, exchangeName, marketType).catch(() => null),
      this.fetchOpenInterestHistory(symbol, exchangeName, marketType, '1h', 6).catch(() => [])
    ]);

    return this.buildDerivativesPayload(funding, openInterest, openInterestHistory);
  }

  async fetchAggressorFlow(symbol, exchangeName = "binance", marketType = 'futures', limit = 500) {
    const normalized = this.normalizeSymbol(symbol, marketType);
    const base = String(normalized || symbol).split('/')[0].replace(':USDT', '');
    if (!['BTC', 'ETH'].includes(base)) {
      return { available: false, reason: 'Order flow real habilitado apenas para BTC/ETH nesta etapa.' };
    }

    try {
      const client = this.getClient(exchangeName, marketType);
      if (!client?.has?.fetchTrades) {
        return { available: false, reason: 'Exchange sem fetchTrades no conector atual.' };
      }

      const trades = await client.fetchTrades(normalized, undefined, limit);
      let buyAggressorVolume = 0;
      let sellAggressorVolume = 0;
      let unknownSideVolume = 0;

      for (const trade of trades || []) {
        const amount = Number(trade.amount || trade.info?.qty || trade.info?.q || 0);
        if (!Number.isFinite(amount) || amount <= 0) continue;

        if (trade.side === 'buy') buyAggressorVolume += amount;
        else if (trade.side === 'sell') sellAggressorVolume += amount;
        else unknownSideVolume += amount;
      }

      const totalKnown = buyAggressorVolume + sellAggressorVolume;
      if (totalKnown <= 0) {
        return {
          available: false,
          reason: 'Trades recentes sem lado agressor confiavel.',
          unknownSideVolume,
        };
      }

      const delta = buyAggressorVolume - sellAggressorVolume;
      return {
        available: true,
        source: `${exchangeName}.fetchTrades`,
        sampleSize: trades.length,
        buyAggressorVolume,
        sellAggressorVolume,
        delta,
        deltaRatio: delta / totalKnown,
        absorptionBias: Math.abs(delta / totalKnown) < 0.08 ? 'balanced_absorption' : delta > 0 ? 'buyer_aggression' : 'seller_aggression',
        updatedAt: Date.now(),
      };
    } catch (error) {
      return { available: false, reason: error.message };
    }
  }

  async fetchTopMovers(exchangeName = "binance", limit = 5) {
    try {
      const client = this.getClient(exchangeName);
    const tickers = await client.fetchTickers();
    const list = Object.values(tickers)
      .filter(t => t.symbol.includes('/USDT'))
      .map(t => ({
          symbol: t.symbol.split('/')[0],
          change: t.percentage,
          price: t.last,
          source: exchangeName,
          volume: t.quoteVolume
        }))
        .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
      
      return list.slice(0, limit);
    } catch (e) {
      return [];
    }
  }

  /**
   * Retorna TODAS as moedas USDT com volume e preço atual
   */
  async fetchMarketOverview(exchangeName = "binance", marketType = "spot") {
    try {
      const client = this.getClient(exchangeName, marketType);
      const tickers = await client.fetchTickers();
      const tickerList = Object.values(tickers);
      if (tickerList.length > 0) {
        logger.info(`[EXCHANGE] ${exchangeName} (${marketType}) retornou ${tickerList.length} tickers. Amostra: ${tickerList.slice(0, 3).map(t => t.symbol).join(', ')}`);
      } else {
        logger.warn(`[EXCHANGE] ${exchangeName} (${marketType}) retornou 0 tickers!`);
      }
      
      const minVolume = 1_000_000; // Filtro de liquidez: Moedas com menos de 1M de volume são ignoradas
      
      const maxVolumeRanked = 600;
      const maxHotMovers = 180;
      const eligible = tickerList
        .filter(t => (t.symbol.includes('/USDT') || t.symbol.endsWith('USDT')) && (t.quoteVolume || 0) >= minVolume)
        .map(t => ({
          symbol: t.symbol,
          base: t.symbol.includes('/') ? t.symbol.split('/')[0] : t.symbol.replace('USDT', ''),
          price: t.last,
          change24h: t.percentage,
          volume24h: t.quoteVolume || 0,
          source: exchangeName
        }));

      const selected = new Map();
      const add = item => {
        const key = `${item.source}:${item.base}`;
        if (!selected.has(key)) selected.set(key, item);
      };

      eligible
        .sort((a, b) => b.volume24h - a.volume24h)
        .slice(0, maxVolumeRanked)
        .forEach(add);

      eligible
        .sort((a, b) => Math.abs(Number(b.change24h || 0)) - Math.abs(Number(a.change24h || 0)))
        .slice(0, maxHotMovers)
        .forEach(add);

      return [...selected.values()].sort((a, b) => b.volume24h - a.volume24h);
    } catch (e) {
      logger.error(`[EXCHANGE] Falha ao buscar overview de ${exchangeName}:`, e.message);
      return [];
    }
  }
}

export const exchange = new ExchangeService();
