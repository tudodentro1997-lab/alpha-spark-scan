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

    // 1. Configuração da Binance
    const binanceConfig = { ...commonConfig };
    if (process.env.BINANCE_API_KEY) {
      binanceConfig.apiKey = process.env.BINANCE_API_KEY;
      binanceConfig.secret = process.env.BINANCE_API_SECRET;
    }
    this.binance = new ccxt.binance(binanceConfig);

    // 2. Configuração da ByBit
    const bybitConfig = { ...commonConfig };
    if (process.env.BYBIT_API_KEY) {
      bybitConfig.apiKey = process.env.BYBIT_API_KEY;
      bybitConfig.secret = process.env.BYBIT_API_SECRET;
    }
    this.bybit = new ccxt.bybit(bybitConfig);

    // Alias legado
    this.exchange = this.binance; 
    this.marketsLoaded = false;
  }

  // Seletor de motor
  getClient(exchangeName = "binance") {
    return exchangeName === "bybit" ? this.bybit : this.binance;
  }

  /**
   * Inicialização Resiliente:
   * Isola as corretoras para que um bloqueio de IP na Bybit não trave a Binance.
   */
  async initExchange() {
    if (this.marketsLoaded) return;
    
    logger.info('🔄 [ENGINE] Iniciando conexão com as exchanges...');
    
    // Tentar carregar cada mercado individualmente para evitar falhas em cascata
    const results = await Promise.allSettled([
      this.binance.loadMarkets(),
      this.bybit.loadMarkets()
    ]);

    const binanceOk = results[0].status === 'fulfilled';
    const bybitOk = results[1].status === 'fulfilled';

    if (binanceOk) logger.info('✅ [ENGINE] Binance: Conexão Estabelecida.');
    else logger.warn(`⚠️ [ENGINE] Binance: Falha na conexão (${results[0].reason?.message || 'Erro desconhecido'})`);

    if (bybitOk) logger.info('✅ [ENGINE] ByBit: Conexão Estabelecida.');
    else logger.warn(`⚠️ [ENGINE] ByBit: Falha na conexão (${results[1].reason?.message || 'IP Bloqueado / 403'})`);

    // Consideramos carregado se pelo menos uma funcionar, ou se tentamos ambas.
    // Marcar como carregado evita loops infinitos de retry em caso de bloqueio geográfico.
    this.marketsLoaded = true;
  }

  /**
   * Normaliza o símbolo para o padrão da CCXT (ex: BTCUSDT -> BTC/USDT)
   */
  normalizeSymbol(symbol, marketType = 'spot') {
    if (!symbol) return null;
    
    // 1. Limpeza básica
    let normalized = symbol.toUpperCase().trim().replace(/\s+/g, '');
    
    // 2. Padronização de separadores (BTC-USDT ou BTC_USDT -> BTC/USDT)
    normalized = normalized.replace(/[-_]/g, '/');
    
    // 3. Remover sufixos de rede ou variantes se vierem no nome (ex: BTC:USDT -> BTC/USDT)
    normalized = normalized.split(':')[0];

    // 4. Lógica de par padrão (USDT)
    // Se o usuário digitou apenas "BTC" ou "SOL"
    if (!normalized.includes('/') && !normalized.endsWith('USDT') && !normalized.endsWith('USDC') && !normalized.endsWith('BUSD')) {
      if (normalized.length <= 8) { // Aumentado para suportar nomes mais longos
        normalized += '/USDT';
      }
    }

    // 5. Garantir a barra se esqueceu (ex: BTCUSDT -> BTC/USDT)
    if (normalized.endsWith('USDT') && !normalized.includes('/')) {
      normalized = normalized.replace('USDT', '/USDT');
    }

    // 6. Formatação específica para Futuros (CCXT precisa de :USDT no final para alguns mercados)
    if (marketType === 'futures') {
      if (!normalized.includes(':')) {
        const [base, quote] = normalized.split('/');
        return `${normalized}:${quote || 'USDT'}`;
      }
    }

    return normalized;
  }

  validateSymbol(symbol) {
    if (!symbol) throw new Error("Símbolo inválido");
  }

  async fetchOHLCV(symbol, timeframe = '1h', limit = 100, exchangeName = "binance") {
    try {
      const client = this.getClient(exchangeName);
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

  async fetchFundingRate(symbol, exchangeName = "binance") {
    try {
      const client = this.getClient(exchangeName);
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
  async fetchMarketOverview(exchangeName = "binance") {
    try {
      const client = this.getClient(exchangeName);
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
