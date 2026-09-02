import logger from '../../utils/logger.js';

let yahooClientPromise = null;

async function getYahooClient() {
  if (!yahooClientPromise) {
    yahooClientPromise = import('yahoo-finance2')
      .then(module => {
        const YahooFinance = module.default || module.YahooFinance;
        return new YahooFinance({ suppressNotices: ['yahooSurvey'] });
      })
      .catch(error => {
        yahooClientPromise = null;
        throw new Error(`YAHOO_FINANCE_UNAVAILABLE: ${error.message}`);
      });
  }
  return yahooClientPromise;
}

// Mutable facade keeps tests and optional traditional-market adapters isolated.
// Crypto/Futures startup no longer depends on yahoo-finance2 being installed.
export const yahooFinance = {
  quote: async (...args) => (await getYahooClient()).quote(...args),
  chart: async (...args) => (await getYahooClient()).chart(...args)
};

const TRANSIENT_ERROR = /fetch failed|429|rate limit|too many requests|timeout|socket|network/i;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function aggregateHourlyCandles(candles, hours = 4) {
  const aggregated = [];
  let bucket = [];

  const flush = () => {
    if (bucket.length === 0) return;
    aggregated.push([
      bucket[0][0],
      bucket[0][1],
      Math.max(...bucket.map(candle => candle[2])),
      Math.min(...bucket.map(candle => candle[3])),
      bucket[bucket.length - 1][4],
      bucket.reduce((sum, candle) => sum + Number(candle[5] || 0), 0)
    ]);
    bucket = [];
  };

  for (const candle of candles) {
    const previous = bucket[bucket.length - 1];
    const sessionGap = previous && candle[0] - previous[0] > 2 * 60 * 60 * 1000;
    if (sessionGap || bucket.length >= hours) flush();
    bucket.push(candle);
  }
  flush();
  return aggregated;
}

export class YahooFinanceAdapter {
  constructor() {
    this.id = 'yahoo';
    this.has = {
      fetchOHLCV: true,
      fetchTicker: true,
      fetchFundingRate: false,
      fetchTrades: false,
      fetchOrderBook: false
    };
    this.maxConcurrentRequests = 2;
    this.activeRequests = 0;
    this.requestQueue = [];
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
      GOLD: { id: 'GC=F', symbol: 'GOLD', base: 'GOLD', quote: 'USD', type: 'commodity' },
      SILVER: { id: 'SI=F', symbol: 'SILVER', base: 'SILVER', quote: 'USD', type: 'commodity' },
      OIL: { id: 'CL=F', symbol: 'OIL', base: 'OIL', quote: 'USD', type: 'commodity' },
      BRENT: { id: 'BZ=F', symbol: 'BRENT', base: 'BRENT', quote: 'USD', type: 'commodity' },
      AAPL: { id: 'AAPL', symbol: 'AAPL', base: 'AAPL', quote: 'USD', type: 'stock' },
      MSFT: { id: 'MSFT', symbol: 'MSFT', base: 'MSFT', quote: 'USD', type: 'stock' },
      GOOG: { id: 'GOOG', symbol: 'GOOG', base: 'GOOG', quote: 'USD', type: 'stock' },
      AMZN: { id: 'AMZN', symbol: 'AMZN', base: 'AMZN', quote: 'USD', type: 'stock' },
      TSLA: { id: 'TSLA', symbol: 'TSLA', base: 'TSLA', quote: 'USD', type: 'stock' },
      NVDA: { id: 'NVDA', symbol: 'NVDA', base: 'NVDA', quote: 'USD', type: 'stock' },
      META: { id: 'META', symbol: 'META', base: 'META', quote: 'USD', type: 'stock' },
      NFLX: { id: 'NFLX', symbol: 'NFLX', base: 'NFLX', quote: 'USD', type: 'stock' },
      PETR4: { id: 'PETR4.SA', symbol: 'PETR4', base: 'PETR4', quote: 'BRL', type: 'stock' },
      VALE3: { id: 'VALE3.SA', symbol: 'VALE3', base: 'VALE3', quote: 'BRL', type: 'stock' },
      ITUB4: { id: 'ITUB4.SA', symbol: 'ITUB4', base: 'ITUB4', quote: 'BRL', type: 'stock' },
      BBDC4: { id: 'BBDC4.SA', symbol: 'BBDC4', base: 'BBDC4', quote: 'BRL', type: 'stock' },
      ABEV3: { id: 'ABEV3.SA', symbol: 'ABEV3', base: 'ABEV3', quote: 'BRL', type: 'stock' },
      BBAS3: { id: 'BBAS3.SA', symbol: 'BBAS3', base: 'BBAS3', quote: 'BRL', type: 'stock' }
    };
  }

  normalizeTimeframe(timeframe) {
    switch (String(timeframe || '').toLowerCase()) {
      case '1m': return '1m';
      case '5m': return '5m';
      case '15m': return '15m';
      case '1h': return '1h';
      case '4h': return '1h';
      case '1d': return '1d';
      case '1w': return '1wk';
      default: return '1d';
    }
  }

  normalizeSymbol(symbol) {
    let clean = String(symbol || '').toUpperCase().replace(/\s+/g, '');
    if (!clean) return clean;

    if (/^[A-Z]{6}=X$/.test(clean) || /^[A-Z0-9.-]+=F$/.test(clean) || clean.endsWith('.SA')) return clean;
    if (clean === 'GOLD' || clean === 'GC=F' || clean === 'XAUUSD') return 'GC=F';
    if (clean === 'SILVER' || clean === 'SI=F' || clean === 'XAGUSD') return 'SI=F';
    if (clean === 'BRENT' || clean === 'BZ=F') return 'BZ=F';
    if (clean === 'WTI' || clean === 'CL=F' || clean === 'OIL') return 'CL=F';
    if (clean === 'NATURAL_GAS' || clean === 'NG=F') return 'NG=F';
    if (clean === 'COPPER' || clean === 'HG=F') return 'HG=F';
    if (clean === 'PLATINUM' || clean === 'PL=F') return 'PL=F';

    if (/^[A-Z]{3}\/[A-Z]{3}$/.test(clean)) clean = clean.replace('/', '');
    const isCryptoQuote = clean.endsWith('USDT') || clean.endsWith('USDC') || clean.endsWith('BUSD');
    if (/^[A-Z]{6}$/.test(clean) && !isCryptoQuote) return `${clean}=X`;

    if (/^[A-Z]{4}[345678]$/.test(clean)) return `${clean}.SA`;
    return clean;
  }

  toDisplaySymbol(symbol) {
    const normalized = this.normalizeSymbol(symbol);
    const known = Object.values(this.markets).find(market => market.id === normalized);
    if (known) return known.symbol;
    if (/^[A-Z]{6}=X$/.test(normalized)) return `${normalized.slice(0, 3)}/${normalized.slice(3, 6)}`;
    if (normalized.endsWith('.SA')) return normalized.slice(0, -3);
    return normalized;
  }

  enqueueRequest(task) {
    return new Promise((resolve, reject) => {
      this.requestQueue.push({ task, resolve, reject });
      this.drainQueue();
    });
  }

  drainQueue() {
    while (this.activeRequests < this.maxConcurrentRequests && this.requestQueue.length > 0) {
      const item = this.requestQueue.shift();
      this.activeRequests += 1;
      this.runWithRetry(item.task)
        .then(item.resolve, item.reject)
        .finally(() => {
          this.activeRequests -= 1;
          this.drainQueue();
        });
    }
  }

  async runWithRetry(task, attempts = 2) {
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        return await task();
      } catch (error) {
        lastError = error;
        if (attempt >= attempts || !TRANSIENT_ERROR.test(String(error?.message || error))) throw error;
        await sleep(250 * attempt);
      }
    }
    throw lastError;
  }

  async fetchQuotes(symbols) {
    const normalized = symbols.map(symbol => this.normalizeSymbol(symbol));
    const result = await this.enqueueRequest(() => yahooFinance.quote(normalized));
    return Array.isArray(result) ? result : [result];
  }

  async fetchOHLCV(symbol, timeframe = '1d', since = undefined, limit = 100) {
    try {
      const requestedTimeframe = String(timeframe || '1d').toLowerCase();
      const interval = this.normalizeTimeframe(requestedTimeframe);
      const yahooSymbol = this.normalizeSymbol(symbol);
      const sourceLimit = requestedTimeframe === '4h' ? limit * 4 + 4 : limit;

      let daysBack = 30;
      if (interval === '1d' || interval === '1wk') daysBack = sourceLimit * 7;
      else if (interval === '1h') daysBack = Math.ceil(sourceLimit / 6) + 10;
      else {
        const minutes = Number.parseInt(interval, 10) || 15;
        daysBack = Math.ceil((sourceLimit * minutes) / 60 / 6) + 7;
      }

      const sinceMs = Number(since);
      const period1 = Number.isFinite(sinceMs) && sinceMs > 0
        ? new Date(Math.max(0, sinceMs - 24 * 60 * 60 * 1000))
        : new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000);

      logger.info(`[YAHOO] Buscando candles para ${yahooSymbol} | Solicitado: ${requestedTimeframe} | Intervalo fonte: ${interval} | Limit: ${limit}`);
      const result = await this.enqueueRequest(() => yahooFinance.chart(yahooSymbol, { period1, interval }));
      if (!result?.quotes?.length) {
        logger.warn(`[YAHOO] Nenhum candle retornado para ${yahooSymbol}`);
        return [];
      }

      let candles = result.quotes
        .filter(q => q.date && [q.open, q.high, q.low, q.close].every(value => value !== null && value !== undefined))
        .map(q => [
          new Date(q.date).getTime(),
          Number(q.open),
          Number(q.high),
          Number(q.low),
          Number(q.close),
          Number(q.volume || 0)
        ])
        .filter(candle => candle.slice(0, 5).every(Number.isFinite))
        .sort((a, b) => a[0] - b[0]);

      if (requestedTimeframe === '4h') candles = aggregateHourlyCandles(candles, 4);
      return candles.slice(-limit);
    } catch (error) {
      logger.error(`[YAHOO] Erro ao buscar candles para ${symbol}: ${error.message}`);
      return [];
    }
  }

  async fetchTicker(symbol) {
    try {
      const yahooSymbol = this.normalizeSymbol(symbol);
      const result = await this.enqueueRequest(() => yahooFinance.quote(yahooSymbol));
      if (!result) throw new Error('Dados do ticker vazios.');

      const last = Number(result.regularMarketPrice || 0) || null;
      const baseVolume = Number(result.regularMarketVolume || 0);
      return {
        symbol: this.toDisplaySymbol(yahooSymbol),
        timestamp: result.regularMarketTime ? new Date(result.regularMarketTime).getTime() : Date.now(),
        datetime: result.regularMarketTime ? new Date(result.regularMarketTime).toISOString() : new Date().toISOString(),
        high: Number(result.regularMarketDayHigh || 0) || null,
        low: Number(result.regularMarketDayLow || 0) || null,
        bid: Number(result.bid || 0) || null,
        ask: Number(result.ask || 0) || null,
        last,
        close: Number(result.regularMarketPreviousClose || 0) || null,
        percentage: Number(result.regularMarketChangePercent || 0),
        volume: baseVolume || null,
        baseVolume: baseVolume || null,
        quoteVolume: baseVolume > 0 && last ? baseVolume * last : null,
        info: result
      };
    } catch (error) {
      logger.error(`[YAHOO] Erro ao buscar ticker para ${symbol}: ${error.message}`);
      throw error;
    }
  }
}
