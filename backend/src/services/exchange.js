import ccxt from 'ccxt';
import logger from '../utils/logger.js';

/**
 * Serviço de Exchange centralizado usando CCXT
 */
class ExchangeService {
  constructor() {
    this.exchange = new ccxt.binance({
      enableRateLimit: true,
      timeout: 10000, // 10 seconds timeout for CCXT calls
      options: {
        defaultType: 'spot'
      }
    });
    this.marketsLoaded = false;
  }

  /**
   * Inicializa mercados da exchange (obrigatório para validação)
   */
  async initExchange() {
    if (!this.marketsLoaded) {
      try {
        await this.exchange.loadMarkets();
        this.marketsLoaded = true;
        logger.info('✅ [CCXT] Mercados carregados e service pronto.');
      } catch (error) {
        logger.error('❌ [CCXT] Falha ao carregar mercados:', error.message);
        throw error;
      }
    }
  }

  /**
   * Normaliza o símbolo para o padrão da CCXT (ex: BTCUSDT -> BTC/USDT)
   */
  normalizeSymbol(symbol) {
    if (!symbol) return null;
    
    let normalized = symbol.toUpperCase().replace(/\s+/g, '');
    
    // Se já tiver barra, assume que está correto
    if (normalized.includes('/')) return normalized;

    // Lógica para adicionar barra em pares comuns (focada em USDT por enquanto)
    if (normalized.endsWith('USDT')) {
      return normalized.replace('USDT', '/USDT');
    }

    return normalized;
  }

  /**
   * Valida se o símbolo existe na exchange e fornece sugestões
   */
  validateSymbol(symbol) {
    if (!this.exchange.symbols || !this.exchange.symbols.includes(symbol)) {
      logger.warn(`❌ [CCXT] Par inválido solicitado: ${symbol}`);

      // Tentar encontrar uma sugestão baseada no símbolo sem a barra
      const simplified = symbol.replace('/', '');
      const suggestion = this.exchange.symbols.find(s => 
        s.replace('/', '') === simplified
      );

      throw new Error(
        suggestion
          ? `Par inválido. Você quis dizer: ${suggestion}?`
          : `Par não existe na exchange: ${symbol}`
      );
    }
  }

  /**
   * Busca Klines (OHLCV) de forma segura e normalizada
   */
  async fetchOHLCV(symbol, timeframe = '1h', limit = 100) {
    try {
      const candles = await this.exchange.fetchOHLCV(symbol, timeframe, undefined, limit);
      return candles.map(c => ({
        openTime: c[0],
        open: parseFloat(c[1]),
        high: parseFloat(c[2]),
        low: parseFloat(c[3]),
        close: parseFloat(c[4]),
        volume: parseFloat(c[5])
      }));
    } catch (error) {
      logger.error(`[CCXT] Erro ao buscar OHLCV (${symbol}, ${timeframe}):`, error.message);
      return [];
    }
  }

  /**
   * Busca Taxa de Financiamento (Derivativos)
   */
  async fetchFundingRate(symbol) {
    try {
      // Nota: fetchFundingRate geralmente requer mercado de futuros
      if (this.exchange.has['fetchFundingRate']) {
        return await this.exchange.fetchFundingRate(symbol);
      }
      return null;
    } catch (error) {
      // Ignoramos silenciosamente se não disponível ou erro de mercado spot
      return null;
    }
  }
}

export const exchange = new ExchangeService();
export default exchange;
