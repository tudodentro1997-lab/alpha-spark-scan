import ccxt from 'ccxt';
import logger from '../utils/logger.js';

/**
 * Serviço de Exchange centralizado usando CCXT
 */
class ExchangeService {
  constructor() {
    // Configuração base da Binance
    this.binance = new ccxt.binance({
      enableRateLimit: true,
      timeout: 10000,
      options: { defaultType: 'spot' }
    });

    // Configuração base da ByBit
    this.bybit = new ccxt.bybit({
      enableRateLimit: true,
      timeout: 10000,
      options: { defaultType: 'spot' }
    });

    // Alias herdado
    this.exchange = this.binance; 
    this.marketsLoaded = false;
  }

  // Seletor de motor
  getClient(exchangeName = "binance") {
    return exchangeName === "bybit" ? this.bybit : this.binance;
  }

  async initExchange() {
    if (this.marketsLoaded) return;
    try {
      logger.info('🔄 [ENGINE] Carregando catálogo de mercados (Binance/Bybit)...');
      await Promise.all([
        this.binance.loadMarkets(),
        this.bybit.loadMarkets()
      ]);
      this.marketsLoaded = true;
      logger.info('✅ [ENGINE] Mercados carregados com sucesso.');
    } catch (e) {
      logger.error(`❌ [ENGINE] Falha ao carregar mercados: ${e.message}`);
    }
  }


  /**
   * Normaliza o símbolo para o padrão da CCXT (ex: BTCUSDT -> BTC/USDT)
   * Se for mercado de futuros, adiciona o sufixo apropriado :USDT
   */
  normalizeSymbol(symbol, marketType = 'spot') {
    if (!symbol) return null;
    
    let normalized = symbol.toUpperCase().replace(/\s+/g, '');
    
    // Remove sufixo manual :USDT caso o usuário tenha digitado sem querer
    normalized = normalized.split(':')[0];

    // Se o usuário digitou apenas a moeda base (ex: BTC, SOL, PEPE, SIREN) sem a moeda de cotação
    if (!normalized.endsWith('USDT') && !normalized.endsWith('USDC') && !normalized.endsWith('BUSD')) {
      if (normalized.length <= 6) {
        normalized += 'USDT';
      }
    }

    // Adiciona barra
    if (normalized.endsWith('USDT') && !normalized.includes('/')) {
      normalized = normalized.replace('USDT', '/USDT');
    } else if (normalized.endsWith('USDC') && !normalized.includes('/')) {
      normalized = normalized.replace('USDC', '/USDC');
    }

    // Formatação Universal CCXT para Linear Perpetual Swap (Futuros) -> BASE/QUOTE:SETTLE
    if (marketType === 'futures' && normalized.endsWith('/USDT')) {
      return `${normalized}:USDT`;
    }

    return normalized;
  }

  validateSymbol(symbol) {
    // Nós vamos deixar a exchange real disparar o erro caso o par não exista.
    // Isso evita o carregamento pesado de 2000+ mercados do CCXT na inicialização.
    if (!symbol) throw new Error("Símbolo inválido");
  }

  /**
   * Busca Klines (OHLCV) de forma segura e normalizada
   */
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

  /**
   * Busca Taxa de Financiamento (Derivativos)
   */
  async fetchFundingRate(symbol, exchangeName = "binance") {
    try {
      const client = this.getClient(exchangeName);
      if (client.has['fetchFundingRate']) {
        return await client.fetchFundingRate(symbol);
      }
      return null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Busca Ativos Mais Voláteis (Top Movers) para Radar Dinâmico
   */
  async fetchTopMovers(exchangeName = "binance", limitValue = 15) {
    try {
      const client = this.getClient(exchangeName);
      const tickers = await client.fetchTickers();
      
      const topSymbols = Object.values(tickers)
        .filter(t => t.symbol && t.symbol.endsWith('/USDT') && !t.symbol.includes('UP/') && !t.symbol.includes('DOWN/'))
        .filter(t => t.quoteVolume && t.quoteVolume > 10000000) // Mais de 10 milhões negociados
        .sort((a, b) => Math.abs(b.percentage || 0) - Math.abs(a.percentage || 0))
        .slice(0, limitValue)
        .map(t => ({ symbol: t.symbol, source: exchangeName }));
        
      return topSymbols;
    } catch (error) {
      logger.error(`[CCXT] Erro ao buscar top movers de ${exchangeName}: ${error.message}`);
      return [];
    }
  }
}

export const exchange = new ExchangeService();
export default exchange;
