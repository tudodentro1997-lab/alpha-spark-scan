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

  async initExchange() {
    this.marketsLoaded = true; // Ignoramos preload pesado
  }


  /**
   * Normaliza o símbolo para o padrão da CCXT (ex: BTCUSDT -> BTC/USDT)
   */
  normalizeSymbol(symbol) {
    if (!symbol) return null;
    
    let normalized = symbol.toUpperCase().replace(/\s+/g, '');
    
    // Se já tiver barra, assume que está correto
    if (normalized.includes('/')) return normalized;

    // Se o usuário digitou apenas a moeda base (ex: BTC, SOL, PEPE) e sem a moeda de cotação (USDT/USDC/BUSD)
    if (!normalized.endsWith('USDT') && !normalized.endsWith('USDC') && !normalized.endsWith('BUSD')) {
      // Evita adicionar em coisas muito grandes que provavelmente já são um par exótico válido
      if (normalized.length <= 6) {
        normalized += 'USDT';
      }
    }

    // Lógica para adicionar barra em pares comuns (focada em USDT e USDC)
    if (normalized.endsWith('USDT')) {
      return normalized.replace('USDT', '/USDT');
    }
    if (normalized.endsWith('USDC')) {
      return normalized.replace('USDC', '/USDC');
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
