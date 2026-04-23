import ccxt from 'ccxt';
import logger from '../utils/logger.js';

/**
 * Serviço de Exchange centralizado usando CCXT
 */
class ExchangeService {
  constructor() {
    // Configuração de Proxy (Opcional, para contornar bloqueios regionais como em Oregon/EUA)
    const proxyUrl = process.env.PROXY_URL;
    const commonConfig = {
      enableRateLimit: true,
      timeout: 15000, // Aumentado para lidar com latência de proxy
      options: { defaultType: 'spot' }
    };

    if (proxyUrl) {
      commonConfig.proxy = proxyUrl;
      logger.info(`🌐 [ENGINE] Usando Proxy para conexões: ${proxyUrl.split('@')[1] || proxyUrl}`);
    }

    // 1. Configuração da Binance Spot
    const binanceSpotConfig = { ...commonConfig };
    if (process.env.BINANCE_API_KEY) {
      binanceSpotConfig.apiKey = process.env.BINANCE_API_KEY;
      binanceSpotConfig.secret = process.env.BINANCE_API_SECRET;
    }
    this.binanceSpot = new ccxt.binance(binanceSpotConfig);

    // 2. Configuração da Binance Futures
    const binanceFuturesConfig = { 
      ...commonConfig, 
      options: { defaultType: 'future' } 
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
      options: { defaultType: 'swap' } // Bybit utiliza 'swap' ou 'future' dependendo do contrato
    };
    if (process.env.BYBIT_API_KEY) {
      bybitFuturesConfig.apiKey = process.env.BYBIT_API_KEY;
      bybitFuturesConfig.secret = process.env.BYBIT_API_SECRET;
    }
    this.bybitFutures = new ccxt.bybit(bybitFuturesConfig);

    // Alias legado (apontando para spot por padrão)
    this.binance = this.binanceSpot;
    this.bybit = this.bybitSpot;
    this.exchange = this.binanceSpot; 
    this.marketsLoaded = false;
  }

  // Seletor de motor aprimorado
  getClient(exchangeName = "binance", marketType = 'spot') {
    const name = exchangeName.toLowerCase();
    if (name === "bybit") {
      return marketType === 'futures' ? this.bybitFutures : this.bybitSpot;
    }
    return marketType === 'futures' ? this.binanceFutures : this.binanceSpot;
  }

  /**
   * Inicialização Resiliente:
   * Isola as corretoras para que um bloqueio de IP na Bybit não trave a Binance.
   */
  async initExchange() {
    if (this.marketsLoaded) return;
    
    logger.info('🔄 [ENGINE] Iniciando conexão com as exchanges (Spot & Futures)...');
    
    // Tentar carregar cada mercado individualmente para evitar falhas em cascata
    const results = await Promise.allSettled([
      this.binanceSpot.loadMarkets(),
      this.binanceFutures.loadMarkets(),
      this.bybitSpot.loadMarkets(),
      this.bybitFutures.loadMarkets()
    ]);

    const bSpotOk = results[0].status === 'fulfilled';
    const bFutOk = results[1].status === 'fulfilled';
    const bySpotOk = results[2].status === 'fulfilled';
    const byFutOk = results[3].status === 'fulfilled';

    if (bSpotOk) logger.info('✅ [ENGINE] Binance Spot: OK.');
    if (bFutOk) logger.info('✅ [ENGINE] Binance Futures: OK.');
    if (bySpotOk) logger.info('✅ [ENGINE] ByBit Spot: OK.');
    if (byFutOk) logger.info('✅ [ENGINE] ByBit Futures: OK.');

    if (!bSpotOk && !bFutOk && !bySpotOk && !byFutOk) {
      logger.error('❌ [ENGINE] Nenhuma conexão de exchange foi estabelecida!');
    }

    this.marketsLoaded = true;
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
    const hasQuote = quotes.some(q => normalized.endsWith(q));
    
    if (!normalized.includes('/') && !hasQuote) {
      normalized = `${normalized}/USDT`;
    }

    // 4. Se o usuário digitou colado (ex: BTCUSDT -> BTC/USDT)
    if (!normalized.includes('/')) {
      for (const q of quotes) {
        if (normalized.endsWith(q)) {
          normalized = normalized.replace(new RegExp(`${q}$`), `/${q}`);
          break;
        }
      }
    }

    // 5. Ajuste fino para Futuros (Padrão CCXT Unificado para Swaps)
    if (marketType === 'futures' && !normalized.includes(':')) {
      const parts = normalized.split('/');
      const base = parts[0];
      const quote = parts[1] || 'USDT';
      return `${base}/${quote}:${quote}`;
    }

    return normalized;
  }

  validateSymbol(symbol) {
    if (!symbol) throw new Error("Símbolo inválido");
  }

  async fetchOHLCV(symbol, timeframe = '1h', limit = 100, exchangeName = "binance", marketType = 'spot') {
    try {
      const client = this.getClient(exchangeName, marketType);
      const candles = await client.fetchOHLCV(symbol, timeframe, undefined, limit);
      return candles.map(c => ({
        openTime: c[0],
        open: parseFloat(c[1]),
        high: parseFloat(c[2]),
        low: parseFloat(c[3]),
        close: parseFloat(c[4]),
        volume: parseFloat(c[5])
      }));
    } catch (error) {
      logger.error(`[CCXT] Erro ao buscar OHLCV (${symbol}, ${timeframe}, ${exchangeName}):`, error.message);
      return [];
    }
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

  async fetchTopMovers(exchangeName = "binance", limit = 5) {
    try {
      const client = this.getClient(exchangeName);
      const tickers = await client.fetchTickers();
      const list = Object.values(tickers)
        .filter(t => t.symbol.endsWith('/USDT'))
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
      return Object.values(tickers)
        .filter(t => t.symbol.endsWith('/USDT'))
        .map(t => ({
          symbol: t.symbol,
          base: t.symbol.split('/')[0],
          price: t.last,
          change24h: t.percentage,
          volume24h: t.quoteVolume || 0,
          source: exchangeName
        }));
    } catch (e) {
      logger.error(`[EXCHANGE] Falha ao buscar overview de ${exchangeName}:`, e.message);
      return [];
    }
  }
}

export const exchange = new ExchangeService();
