import ccxt from 'ccxt';
import logger from '../utils/logger.js';
import { YahooFinanceAdapter } from './exchange/yahooFinanceAdapter.js';
import { androsMetrics } from './observability/metrics.js';
import { protectObservationClient } from './exchange/observationExecutionLock.js';
import { registerCollectorCandles } from './analysis/candleProvenance.js';

const TRADITIONAL_MARKETS = new Set(['forex', 'stock', 'stocks', 'commodity', 'commodities']);
const isTraditionalMarket = (marketType) => TRADITIONAL_MARKETS.has(String(marketType || '').toLowerCase());
const TIMEFRAME_MS = Object.freeze({
  '1m': 60_000,
  '3m': 3 * 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '30m': 30 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
  '1w': 7 * 24 * 60 * 60_000
});

export function normalizeOhlcvCandle(candle, timeframe, asOfTime = Date.now()) {
  const openTime = Number(candle?.[0]);
  const duration = TIMEFRAME_MS[timeframe];
  const closeTime = Number.isFinite(openTime) && Number.isFinite(duration) ? openTime + duration : null;
  return {
    time: openTime,
    openTime,
    closeTime,
    isClosed: Number.isFinite(closeTime) ? closeTime <= Number(asOfTime) : false,
    open: parseFloat(candle?.[1]),
    high: parseFloat(candle?.[2]),
    low: parseFloat(candle?.[3]),
    close: parseFloat(candle?.[4]),
    volume: parseFloat(candle?.[5])
  };
}

/**
 * Classe para controle de concorrência, Rate Limit RPM e Circuit Breaker para chamadas CCXT
 */
class RequestQueueAndCircuitBreaker {
  constructor() {
    this.requestsInLastMinute = [];
    this.rpmLimit = 800; // Limite prudente de 800 RPM por IP/Exchange para evitar WAF/Rate Limit
    
    // Estado do Circuit Breaker por exchange:tipo (ex: 'binance:spot')
    this.states = {}; // 'CLOSED', 'OPEN', 'HALF_OPEN'
    this.consecutiveFailures = {};
    this.failureThreshold = 5; // 5 falhas consecutivas tripa o circuito
    this.coolDownPeriod = 10000; // 10 segundos de cooldown
    this.lastStateChange = {};
  }

  getCircuitState(exchangeName, marketType) {
    const key = `${exchangeName}:${marketType}`;
    if (!this.states[key]) {
      this.states[key] = 'CLOSED';
      this.consecutiveFailures[key] = 0;
      this.lastStateChange[key] = Date.now();
    }
    
    if (this.states[key] === 'OPEN') {
      if (Date.now() - this.lastStateChange[key] > this.coolDownPeriod) {
        this.states[key] = 'HALF_OPEN';
        this.lastStateChange[key] = Date.now();
        logger.warn(`🔌 [CIRCUIT-BREAKER] Circuito ${key} entrou em HALF_OPEN. Testando conexão com nova requisição...`);
      }
    }
    
    return this.states[key];
  }

  recordSuccess(exchangeName, marketType) {
    const key = `${exchangeName}:${marketType}`;
    this.consecutiveFailures[key] = 0;
    if (this.states[key] === 'HALF_OPEN') {
      this.states[key] = 'CLOSED';
      this.lastStateChange[key] = Date.now();
      logger.info(`🔌 [CIRCUIT-BREAKER] Circuito ${key} totalmente restaurado e reaberto (CLOSED).`);
    }
  }

  recordFailure(exchangeName, marketType, error) {
    const key = `${exchangeName}:${marketType}`;
    if (isAuthCredentialError(error)) {
      logger.warn(`[CIRCUIT-BREAKER] Erro de credencial ignorado para circuit breaker de market data ${key}: ${error.message}`);
      return;
    }
    this.consecutiveFailures[key] = (this.consecutiveFailures[key] || 0) + 1;
    
    const isRateLimit = error.message?.includes('429') || 
                        error.message?.toLowerCase().includes('rate limit') || 
                        error.message?.toLowerCase().includes('ddos') ||
                        error.message?.toLowerCase().includes('too many requests');
                        
    const limitReached = this.consecutiveFailures[key] >= this.failureThreshold || isRateLimit;
    
    if (limitReached && this.states[key] !== 'OPEN') {
      this.states[key] = 'OPEN';
      this.lastStateChange[key] = Date.now();
      logger.error(`🔌 [CIRCUIT-BREAKER] Circuit Breaker disparado para ${key}! Bloqueando chamadas por ${this.coolDownPeriod}ms. Motivo: ${error.message}`);
    }
  }

  async execute(exchangeName, marketType, fn, operation = 'market_data') {
    const key = `${exchangeName}:${marketType}`;
    const state = this.getCircuitState(exchangeName, marketType);
    const startedAt = Date.now();
    
    if (state === 'OPEN') {
      androsMetrics.recordCircuitOpen({ provider: exchangeName, market: marketType });
      throw new Error(`CIRCUIT_BREAKER_OPEN: Conexões com ${key} estão temporariamente suspensas.`);
    }

    await this.throttle();

    try {
      this.requestsInLastMinute.push(Date.now());
      const result = await fn();
      this.recordSuccess(exchangeName, marketType);
      androsMetrics.recordProvider({ provider: exchangeName, operation, market: marketType, result: 'success', durationMs: Date.now() - startedAt });
      return result;
    } catch (error) {
      this.recordFailure(exchangeName, marketType, error);
      const message = String(error?.message || '').toLowerCase();
      androsMetrics.recordProvider({ provider: exchangeName, operation, market: marketType, result: message.includes('timeout') ? 'timeout' : (message.includes('429') || message.includes('rate limit') ? 'rate_limited' : 'error'), durationMs: Date.now() - startedAt, error, statusCode: error?.status || error?.statusCode });
      throw error;
    }
  }

  async throttle() {
    while (true) {
      const now = Date.now();
      this.requestsInLastMinute = this.requestsInLastMinute.filter(t => now - t < 60000);
      
      if (this.requestsInLastMinute.length < this.rpmLimit) {
        break;
      }
      
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
}

/**
 * Serviço de Exchange centralizado usando CCXT
 */
class ExchangeService {
  constructor() {
    this.marketsLoaded = false;
    this.limiter = new RequestQueueAndCircuitBreaker();
    this.yahooAdapter = new YahooFinanceAdapter();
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
    this.binanceSpot = protectObservationClient(new ccxt.binance(binanceSpotConfig));

    // 2. Configuração da Binance Futures
    const binanceFuturesConfig = { 
      ...commonConfig, 
      options: { defaultType: 'future', fetchMarkets: { types: ['linear'] } } 
    };
    this.binanceFutures = protectObservationClient(new ccxt.binance(binanceFuturesConfig));
    this.binanceSpotPrivate = this.createPrivateBinanceClient('spot', commonConfig);
    this.binanceFuturesPrivate = this.createPrivateBinanceClient('futures', commonConfig);

    // 3. Configuração da ByBit Spot
    const bybitSpotConfig = { ...commonConfig };
    if (process.env.BYBIT_API_KEY) {
      bybitSpotConfig.apiKey = process.env.BYBIT_API_KEY;
      bybitSpotConfig.secret = process.env.BYBIT_API_SECRET;
    }
    this.bybitSpot = protectObservationClient(new ccxt.bybit(bybitSpotConfig));

    // 4. Configuração da ByBit Futures
    const bybitFuturesConfig = { 
      ...commonConfig, 
      options: { defaultType: 'swap' }
    };
    if (process.env.BYBIT_API_KEY) {
      bybitFuturesConfig.apiKey = process.env.BYBIT_API_KEY;
      bybitFuturesConfig.secret = process.env.BYBIT_API_SECRET;
    }
    this.bybitFutures = protectObservationClient(new ccxt.bybit(bybitFuturesConfig));

    // 5. Configuração da OKX Spot
    const okxSpotConfig = {
      ...commonConfig,
      options: { defaultType: 'spot' }
    };
    if (process.env.OKX_API_KEY) {
      okxSpotConfig.apiKey = process.env.OKX_API_KEY;
      okxSpotConfig.secret = process.env.OKX_API_SECRET;
      okxSpotConfig.password = process.env.OKX_API_PASSWORD;
    }
    this.okxSpot = protectObservationClient(new ccxt.okx(okxSpotConfig));

    // 6. Configuração da OKX Futures
    const okxFuturesConfig = {
      ...commonConfig,
      options: { defaultType: 'swap' }
    };
    if (process.env.OKX_API_KEY) {
      okxFuturesConfig.apiKey = process.env.OKX_API_KEY;
      okxFuturesConfig.secret = process.env.OKX_API_SECRET;
      okxFuturesConfig.password = process.env.OKX_API_PASSWORD;
    }
    this.okxFutures = protectObservationClient(new ccxt.okx(okxFuturesConfig));

    // Alias legado
    this.binance = this.binanceSpot;
    this.bybit = this.bybitSpot;
    this.okx = this.okxSpot;
    this.exchange = this.binanceSpot;
    
    // Resetar flag de mercados para forçar recarregamento se chaves mudaram
    this.marketsLoaded = false;
    logger.info('🔄 [ENGINE] Conectores de exchange atualizados com chaves do ambiente.');
  }

  createPrivateBinanceClient(marketType, commonConfig) {
    const isFutures = marketType === 'futures';
    const config = {
      ...commonConfig,
      options: {
        defaultType: isFutures ? 'future' : 'spot',
        fetchMarkets: { types: [isFutures ? 'linear' : 'spot'] }
      }
    };
    if (process.env.BINANCE_API_KEY && process.env.BINANCE_API_SECRET) {
      config.apiKey = process.env.BINANCE_API_KEY;
      config.secret = process.env.BINANCE_API_SECRET;
    }
    return protectObservationClient(new ccxt.binance(config));
  }

  // Seletor de motor aprimorado
  getClient(exchangeName = "binance", marketType = 'spot') {
    const name = exchangeName.toLowerCase();
    const type = (marketType === 'future' || marketType === 'futures') ? 'futures' : marketType;
    
    if (name === 'yahoo' || isTraditionalMarket(marketType)) {
      return this.yahooAdapter;
    }
    
    if (name === "bybit") {
      return type === 'futures' ? this.bybitFutures : this.bybitSpot;
    }
    if (name === "okx") {
      return type === 'futures' ? this.okxFutures : this.okxSpot;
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

      // Só carregar OKX se houver chaves para economizar RAM
      if (process.env.OKX_API_KEY && process.env.OKX_API_SECRET) {
        tasks.push({ name: 'okxSpot', client: this.okxSpot, required: false });
        tasks.push({ name: 'okxFutures', client: this.okxFutures, required: false });
      } else {
        logger.info('ℹ️ [ENGINE] OKX ignorada (sem chaves) para economizar memória.');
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
      
      // Limpeza agressiva em Spot e Futuros para economizar RAM para todas as exchanges carregadas
      const clientsToClean = [
        this.binanceSpot, this.binanceFutures,
        ...(process.env.BYBIT_API_KEY ? [this.bybitSpot, this.bybitFutures] : []),
        ...(process.env.OKX_API_KEY ? [this.okxSpot, this.okxFutures] : [])
      ];

      clientsToClean.forEach(client => {
        if (!client || !client.markets) return;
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
    
    if (isTraditionalMarket(marketType)) {
      return this.yahooAdapter.normalizeSymbol(symbol);
    }
    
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
    if (String(exchangeName).toLowerCase() === 'yahoo' || isTraditionalMarket(marketType)) {
      return true;
    }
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

  async fetchOHLCV(symbol, timeframe = '1h', limit = 100, exchangeName = "binance", marketType = 'spot', since = undefined) {
    const requestedAt = Date.now();
    try {
      return await this.limiter.execute(exchangeName, marketType, async () => {
        const client = this.getClient(exchangeName, marketType);
        const candles = await client.fetchOHLCV(symbol, timeframe, since, limit);
        const asOfTime = Date.now();
        const result = candles.map(c => normalizeOhlcvCandle(c, timeframe, asOfTime));
        const provenance = { requestedAt, receivedAt: asOfTime, exchange: exchangeName, marketType, symbol, timeframe,
          requestedLimit: limit, source: 'exchange.fetchOHLCV' };
        const knownCrypto = ['binance', 'bybit', 'okx'].includes(String(exchangeName).toLowerCase()) &&
          ['spot', 'futures'].includes(marketType);
        if (knownCrypto) registerCollectorCandles(result, provenance);
        else Object.defineProperty(result, 'collection', { enumerable: false, value: Object.freeze(provenance) });
        return result;
      }, 'ohlcv');
    } catch (error) {
      logger.error(`❌ [CCXT] Erro ao buscar OHLCV (${symbol}, ${timeframe}, ${exchangeName}): ${error.message}`);
      return [];
    }
  }

  async fetchTicker(symbol, exchangeName = "binance", marketType = 'spot') {
    return await this.limiter.execute(exchangeName, marketType, async () => {
      const client = this.getClient(exchangeName, marketType);
      const normalized = this.normalizeSymbol(symbol, marketType);
      return await client.fetchTicker(normalized);
    }, 'ticker');
  }

  async fetchFundingRate(symbol, exchangeName = "binance", marketType = 'futures') {
    try {
      return await this.limiter.execute(exchangeName, marketType, async () => {
        const client = this.getClient(exchangeName, marketType);
        if (client.has['fetchFundingRate']) {
          return await client.fetchFundingRate(symbol);
        }
        return null;
      });
    } catch (e) {
      return null;
    }
  }

  async fetchOpenInterest(symbol, exchangeName = "binance", marketType = 'futures') {
    try {
      return await this.limiter.execute(exchangeName, marketType, async () => {
        const client = this.getClient(exchangeName, marketType);
        if (client.has['fetchOpenInterest']) {
          return await client.fetchOpenInterest(symbol);
        }
        return null;
      });
    } catch (e) {
      return null;
    }
  }

  async fetchOpenInterestHistory(symbol, exchangeName = "binance", marketType = 'futures', timeframe = '1h', limit = 6) {
    try {
      return await this.limiter.execute(exchangeName, marketType, async () => {
        const client = this.getClient(exchangeName, marketType);
        if (client.has['fetchOpenInterestHistory']) {
          return await client.fetchOpenInterestHistory(symbol, timeframe, undefined, limit);
        }
        return [];
      });
    } catch (e) {
      return [];
    }
  }

  extractOpenInterestValue(point) {
    if (!point) return null;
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
    return Number.isFinite(numeric) ? numeric : null;
  }

  buildDerivativesPayload(funding, openInterest, openInterestHistory = []) {
    const oiHistory = (Array.isArray(openInterestHistory) ? openInterestHistory : [])
      .map(point => this.extractOpenInterestValue(point))
      .filter(value => Number.isFinite(value) && value > 0);

    const currentFromSnapshot = this.extractOpenInterestValue(openInterest);
    const currentFromHistory = oiHistory[oiHistory.length - 1] ?? null;
    const currentOI = currentFromHistory ?? currentFromSnapshot;
    const prevOI = oiHistory.length >= 5 ? oiHistory[oiHistory.length - 5] : oiHistory[0] ?? null;
    const oiChangePct = Number(prevOI) > 0 && Number(currentOI) > 0
      ? ((currentOI - prevOI) / prevOI) * 100
      : null;
    const fundingRate = funding?.fundingRate == null ? null : Number(funding.fundingRate);
    const openInterestBase = openInterest?.baseUnits ?? openInterest?.openInterestAmount ?? currentOI;
    const openInterestUsd = openInterest?.quoteUnits ?? openInterest?.openInterestValue ?? currentOI;
    const normalizedOpenInterest = openInterestBase == null ? null : Number(openInterestBase);
    const normalizedOpenInterestUsd = openInterestUsd == null ? null : Number(openInterestUsd);
    const available = Number.isFinite(fundingRate) || Number.isFinite(normalizedOpenInterest) ||
      Number.isFinite(normalizedOpenInterestUsd);

    return {
      available,
      fundingRate: Number.isFinite(fundingRate) ? fundingRate : null,
      openInterest: Number.isFinite(normalizedOpenInterest) ? normalizedOpenInterest : null,
      openInterestUsd: Number.isFinite(normalizedOpenInterestUsd) ? normalizedOpenInterestUsd : null,
      oiHistory,
      oiChangePct,
      openInterestChangePct: oiChangePct,
      source: available ? 'exchange_derivatives' : null,
      reason: available ? null : 'DERIVATIVES_SOURCE_RETURNED_NO_DATA'
    };
  }

  async fetchDerivatives(symbol, exchangeName = "binance", marketType = 'futures') {
    const requestedAt = Date.now();
    if (marketType !== 'futures' && marketType !== 'future') {
      return this.buildDerivativesPayload(null, null, []);
    }

    const [funding, openInterest, openInterestHistory] = await Promise.all([
      this.fetchFundingRate(symbol, exchangeName, marketType).catch(() => null),
      this.fetchOpenInterest(symbol, exchangeName, marketType).catch(() => null),
      this.fetchOpenInterestHistory(symbol, exchangeName, marketType, '1h', 6).catch(() => [])
    ]);

    return { ...this.buildDerivativesPayload(funding, openInterest, openInterestHistory), requestedAt, receivedAt: Date.now() };
  }

  async fetchAggressorFlow(symbol, exchangeName = "binance", marketType = 'futures', limit = 500) {
    const normalized = this.normalizeSymbol(symbol, marketType);
    const base = String(normalized || symbol).split('/')[0].replace(':USDT', '');
    if (!['BTC', 'ETH'].includes(base)) {
      return { available: false, reason: 'Order flow real habilitado apenas para BTC/ETH nesta etapa.' };
    }

    try {
      return await this.limiter.execute(exchangeName, marketType, async () => {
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
      });
    } catch (error) {
      return { available: false, reason: error.message };
    }
  }

  async fetchTopMovers(exchangeName = "binance", limit = 5) {
    try {
      return await this.limiter.execute(exchangeName, 'spot', async () => {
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
      });
    } catch (e) {
      return [];
    }
  }

  /**
   * Retorna TODAS as moedas USDT com volume e preço atual
   */
  async fetchMarketOverview(exchangeName = "binance", marketType = "spot") {
    if (String(exchangeName).toLowerCase() === 'yahoo' || isTraditionalMarket(marketType)) {
      const traditionalSymbols = {
        forex: ['EUR/USD', 'GBP/USD', 'USD/JPY', 'AUD/USD', 'USD/CAD', 'USD/CHF', 'NZD/USD', 'EUR/GBP', 'EUR/JPY', 'GBP/JPY'],
        commodity: ['GOLD', 'SILVER', 'OIL', 'BRENT'],
        stock: ['AAPL', 'MSFT', 'GOOG', 'AMZN', 'TSLA', 'NVDA', 'META', 'NFLX', 'PETR4', 'VALE3', 'ITUB4', 'BBDC4', 'ABEV3', 'BBAS3']
      };

      const type = ['stock', 'stocks'].includes(marketType) ? 'stock' : ['commodity', 'commodities'].includes(marketType) ? 'commodity' : 'forex';
      const symbols = traditionalSymbols[type] || traditionalSymbols.forex;

      logger.info(`[EXCHANGE] Yahoo Finance overview solicitado para ${marketType} (${type}). Retornando ${symbols.length} símbolos.`);

      try {
        const quotes = await this.yahooAdapter.fetchQuotes(symbols);
        
        const overview = quotes.map(q => {
          const yahooSym = q.symbol;
          let originalSymbol = symbols.find(s => this.yahooAdapter.normalizeSymbol(s) === yahooSym) || yahooSym;
          const price = Number(q.regularMarketPrice || 0);
          const baseVolume = Number(q.regularMarketVolume || 0);
          const bid = Number(q.bid || 0);
          const ask = Number(q.ask || 0);
          const midpoint = bid > 0 && ask > 0 ? (ask + bid) / 2 : 0;
          const volumeReliable = type === 'stock';

          return {
            symbol: originalSymbol,
            base: originalSymbol,
            price: price || null,
            bid: bid || null,
            ask: ask || null,
            spreadPct: midpoint > 0 && ask >= bid ? ((ask - bid) / midpoint) * 100 : null,
            change24h: Number(q.regularMarketChangePercent || 0),
            volume24h: volumeReliable && price > 0 ? baseVolume * price : baseVolume,
            volumeReliable,
            volumeUnit: volumeReliable ? 'quote_notional_estimate' : 'provider_raw_or_unavailable',
            marketType: type,
            source: 'yahoo',
            timestamp: q.regularMarketTime ? new Date(q.regularMarketTime).getTime() : null
          };
        }).filter(asset => Number.isFinite(asset.price) && asset.price > 0);

        if (overview.length === 0) {
          throw new Error(`Yahoo Finance nao retornou precos validos para ${type}.`);
        }

        return overview;
      } catch (err) {
        logger.error(`[EXCHANGE] Erro ao buscar quotes do Yahoo Finance: ${err.message}`);
        return [];
      }
    }

    try {
      return await this.limiter.execute(exchangeName, marketType, async () => {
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
          .map(t => {
            const bid = Number(t.bid || 0);
            const ask = Number(t.ask || 0);
            const midpoint = bid > 0 && ask > 0 ? (bid + ask) / 2 : 0;
            const spreadPct = midpoint > 0 && ask >= bid
              ? ((ask - bid) / midpoint) * 100
              : null;

            return {
              symbol: t.symbol,
              base: t.symbol.includes('/') ? t.symbol.split('/')[0] : t.symbol.replace('USDT', ''),
              price: t.last,
              bid: bid || null,
              ask: ask || null,
              spreadPct: Number.isFinite(spreadPct) ? spreadPct : null,
              change24h: t.percentage,
              volume24h: t.quoteVolume || 0,
              source: exchangeName
            };
          });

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
      });
    } catch (e) {
      logger.error(`[EXCHANGE] Falha ao buscar overview de ${exchangeName}:`, e.message);
      return [];
    }
  }

  async getActiveExchanges() {
    try {
      const { Settings } = await import('../models/Settings.js');
      const setting = await Settings.findOne({ key: 'active_exchanges' });
      const value = setting ? setting.value : 'all';

      let list = [];
      if (value === 'all' || value === 'todas' || value === 'todos') {
        list = ['binance', 'bybit', 'okx'];
      } else if (Array.isArray(value)) {
        list = value.map(v => String(v).toLowerCase().trim()).filter(Boolean);
      } else if (typeof value === 'string') {
        const val = value.toLowerCase().trim();
        if (val === 'all' || val === 'all_exchanges' || val === 'todas' || val === 'todos') {
          list = ['binance', 'bybit', 'okx'];
        } else if (val.includes(',')) {
          list = val.split(',').map(v => v.toLowerCase().trim()).filter(Boolean);
        } else {
          list = [val];
        }
      } else {
        list = ['binance'];
      }

      // Filtra as exchanges baseando-se em se elas carregaram mercados com sucesso
      // Binance sempre permitida; Bybit e OKX somente se tiverem chaves configuradas e mercados carregados.
      return list.filter(ex => {
        if (ex === 'binance') return true;
        const client = this.getClient(ex, 'spot');
        return client && client.markets && Object.keys(client.markets).length > 0;
      });
    } catch (e) {
      logger.warn(`[EXCHANGE] Erro ao carregar active_exchanges de Settings, assumindo apenas binance (ou configuradas). Erro: ${e.message}`);
      const list = ['binance'];
      if (process.env.BYBIT_API_KEY && process.env.BYBIT_API_SECRET) list.push('bybit');
      if (process.env.OKX_API_KEY && process.env.OKX_API_SECRET) list.push('okx');
      return list;
    }
  }
}

function isAuthCredentialError(error) {
  const message = String(error?.message || '').toLowerCase();
  const code = String(error?.code || error?.constructor?.name || '');
  return code.includes('-2015') ||
    message.includes('"code":-2015') ||
    message.includes('invalid api-key') ||
    message.includes('invalid api key') ||
    message.includes('ip, or permissions') ||
    message.includes('permissions for action');
}

export const exchange = new ExchangeService();
