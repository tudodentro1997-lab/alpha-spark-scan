import YahooFinance from 'yahoo-finance2';
export const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
import logger from '../../utils/logger.js';

export class YahooFinanceAdapter {
  constructor() {
    this.id = 'yahoo';
    this.has = {
      fetchOHLCV: true,
      fetchTicker: true,
      fetchFundingRate: false
    };
    // Símbolos suportados para as varreduras e validações
    this.markets = {
      'EUR/USD': { id: 'EURUSD=X', symbol: 'EUR/USD', base: 'EUR', quote: 'USD', type: 'forex' },
      'GBP/USD': { id: 'GBPUSD=X', symbol: 'GBP/USD', base: 'GBP', quote: 'USD', type: 'forex' },
      'USD/JPY': { id: 'USDJPY=X', symbol: 'USD/JPY', base: 'USD', quote: 'JPY', type: 'forex' },
      'AUD/USD': { id: 'AUDUSD=X', symbol: 'AUD/USD', base: 'AUD', quote: 'USD', type: 'forex' },
      'USD/CAD': { id: 'USDCAD=X', symbol: 'USD/CAD', base: 'USD', quote: 'CAD', type: 'forex' },
      'USD/CHF': { id: 'USDCHF=X', symbol: 'USD/CHF', base: 'USD', quote: 'CHF', type: 'forex' },
      'NZD/USD': { id: 'NZDUSD=X', symbol: 'NZD/USD', base: 'NZD', quote: 'USD', type: 'forex' },
      'EUR/GBP': { id: 'EURGBP=X', symbol: 'EUR/GBP', base: 'EUR', quote: 'GBP', type: 'forex' },
      'EUR/JPY': { id: 'EURJPY=X', symbol: 'EUR/JPY', base: 'EUR', quote: 'JPY', type: 'forex' },
      'GBP/JPY': { id: 'GBPJPY=X', symbol: 'GBP/JPY', base: 'GBP', quote: 'JPY', type: 'forex' },
      'GOLD': { id: 'GC=F', symbol: 'GOLD', base: 'GOLD', quote: 'USD', type: 'commodity' },
      'SILVER': { id: 'SI=F', symbol: 'SILVER', base: 'SILVER', quote: 'USD', type: 'commodity' },
      'OIL': { id: 'CL=F', symbol: 'OIL', base: 'OIL', quote: 'USD', type: 'commodity' },
      'BRENT': { id: 'BZ=F', symbol: 'BRENT', base: 'BRENT', quote: 'USD', type: 'commodity' },
      'AAPL': { id: 'AAPL', symbol: 'AAPL', base: 'AAPL', quote: 'USD', type: 'stock' },
      'MSFT': { id: 'MSFT', symbol: 'MSFT', base: 'MSFT', quote: 'USD', type: 'stock' },
      'GOOG': { id: 'GOOG', symbol: 'GOOG', base: 'GOOG', quote: 'USD', type: 'stock' },
      'AMZN': { id: 'AMZN', symbol: 'AMZN', base: 'AMZN', quote: 'USD', type: 'stock' },
      'TSLA': { id: 'TSLA', symbol: 'TSLA', base: 'TSLA', quote: 'USD', type: 'stock' },
      'NVDA': { id: 'NVDA', symbol: 'NVDA', base: 'NVDA', quote: 'USD', type: 'stock' },
      'META': { id: 'META', symbol: 'META', base: 'META', quote: 'USD', type: 'stock' },
      'NFLX': { id: 'NFLX', symbol: 'NFLX', base: 'NFLX', quote: 'USD', type: 'stock' },
      'PETR4': { id: 'PETR4.SA', symbol: 'PETR4', base: 'PETR4', quote: 'BRL', type: 'stock' },
      'VALE3': { id: 'VALE3.SA', symbol: 'VALE3', base: 'VALE3', quote: 'BRL', type: 'stock' },
      'ITUB4': { id: 'ITUB4.SA', symbol: 'ITUB4', base: 'ITUB4', quote: 'BRL', type: 'stock' },
      'BBDC4': { id: 'BBDC4.SA', symbol: 'BBDC4', base: 'BBDC4', quote: 'BRL', type: 'stock' },
      'ABEV3': { id: 'ABEV3.SA', symbol: 'ABEV3', base: 'ABEV3', quote: 'BRL', type: 'stock' },
      'BBAS3': { id: 'BBAS3.SA', symbol: 'BBAS3', base: 'BBAS3', quote: 'BRL', type: 'stock' }
    };
  }

  // Normaliza o timeframe para o Yahoo Finance
  normalizeTimeframe(tf) {
    switch (tf) {
      case '1m': return '1m';
      case '5m': return '5m';
      case '15m': return '15m';
      case '1h': return '1h';
      case '4h': return '1d'; // O Yahoo não suporta 4h diretamente de forma intradiária limpa, usamos 1d
      case '1d': return '1d';
      case '1w': return '1wk';
      default: return '1d';
    }
  }

  async fetchOHLCV(symbol, timeframe = '1d', since = undefined, limit = 100) {
    try {
      const interval = this.normalizeTimeframe(timeframe);
      const yahooSymbol = this.normalizeSymbol(symbol);

      logger.info(`[YAHOO] Buscando candles para ${yahooSymbol} | Intervalo: ${interval} | Limit: ${limit}`);

      // Calcular o período retroativo
      let daysBack = 30;
      if (interval === '1d' || interval === '1wk') {
        daysBack = limit * 7;
      } else if (interval === '1h') {
        daysBack = Math.ceil(limit / 8) + 5; // ~8h por pregão + margem
      } else {
        // Para 1m, 5m, 15m
        const minutes = parseInt(interval) || 15;
        daysBack = Math.ceil((limit * minutes) / 60 / 24) + 3;
      }

      // Yahoo Finance exige datas válidas
      const start = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000);
      
      const queryOptions = {
        period1: start,
        interval: interval
      };

      const result = await yahooFinance.chart(yahooSymbol, queryOptions);
      
      if (!result || !result.quotes || result.quotes.length === 0) {
        logger.warn(`[YAHOO] Nenhum candle retornado para ${yahooSymbol}`);
        return [];
      }

      // Converter para o formato CCXT: [timestamp, open, high, low, close, volume]
      const candles = result.quotes
        .filter(q => q.date && q.open !== null && q.high !== null && q.low !== null && q.close !== null)
        .map(q => [
          new Date(q.date).getTime(),
          parseFloat(q.open),
          parseFloat(q.high),
          parseFloat(q.low),
          parseFloat(q.close),
          parseFloat(q.volume || 0)
        ]);

      return candles.slice(-limit);
    } catch (error) {
      logger.error(`[YAHOO] Erro ao buscar candles para ${symbol}: ${error.message}`);
      return [];
    }
  }

  async fetchTicker(symbol) {
    try {
      const yahooSymbol = this.normalizeSymbol(symbol);
      const result = await yahooFinance.quote(yahooSymbol);
      
      if (!result) throw new Error('Dados do ticker vazios.');

      return {
        symbol: symbol,
        timestamp: result.regularMarketTime ? new Date(result.regularMarketTime).getTime() : Date.now(),
        datetime: result.regularMarketTime ? new Date(result.regularMarketTime).toISOString() : new Date().toISOString(),
        high: result.regularMarketDayHigh || null,
        low: result.regularMarketDayLow || null,
        bid: result.bid || null,
        ask: result.ask || null,
        last: result.regularMarketPrice || null,
        close: result.regularMarketPreviousClose || null,
        volume: result.regularMarketVolume || null
      };
    } catch (error) {
      logger.error(`[YAHOO] Erro ao buscar ticker para ${symbol}: ${error.message}`);
      throw error;
    }
  }

  normalizeSymbol(symbol) {
    let clean = String(symbol).toUpperCase().replace(/\s+/g, '');
    
    // 1. Forex genérico (qualquer par de 6 letras como EUR/USD ou EURUSD -> EURUSD=X)
    if (clean.includes('/') && (clean.length === 7 || clean.length === 8)) {
      clean = clean.replace('/', '');
    }
    const isCryptoQuote = clean.endsWith('USDT') || clean.endsWith('USDC') || clean.endsWith('BUSD');
    if (clean.length === 6 && !isCryptoQuote) {
      return `${clean}=X`;
    }

    // 2. Commodities (ex: GOLD -> GC=F, BRENT -> BZ=F, WTI -> CL=F, SILVER -> SI=F)
    if (clean === 'GOLD' || clean === 'GC=F' || clean === 'XAUUSD') return 'GC=F';
    if (clean === 'BRENT' || clean === 'BZ=F') return 'BZ=F';
    if (clean === 'WTI' || clean === 'CL=F' || clean === 'OIL') return 'CL=F';
    if (clean === 'SILVER' || clean === 'SI=F' || clean === 'XAGUSD') return 'SI=F';
    if (clean === 'NATURAL_GAS' || clean === 'NG=F') return 'NG=F';
    if (clean === 'COPPER' || clean === 'HG=F') return 'HG=F';
    if (clean === 'PLATINUM' || clean === 'PL=F') return 'PL=F';

    // 3. Ações brasileiras (ex: PETR4 -> PETR4.SA, VALE3 -> VALE3.SA)
    const brStockPattern = /^[A-Z]{4}[345678]$/;
    if (brStockPattern.test(clean)) {
      return `${clean}.SA`;
    }

    return clean;
  }
}
