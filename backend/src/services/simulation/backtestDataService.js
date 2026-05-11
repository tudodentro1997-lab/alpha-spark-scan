import { exchange } from '../exchange.js';
import logger from '../../utils/logger.js';
import fs from 'fs';
import path from 'path';

const CACHE_DIR = path.resolve('backtest_cache');

if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR);
}

export class BacktestDataService {
  constructor() {
    this.client = null;
  }

  async init() {
    await exchange.initExchange();
    this.client = exchange.getClient('binance', 'futures');
  }

  /**
   * Fetch historical OHLCV with pagination
   */
  async fetchFullHistory(symbol, timeframe, startTimestamp, endTimestamp) {
    const cacheFile = path.join(CACHE_DIR, `${symbol.replace('/', '_')}_${timeframe}_${startTimestamp}_${endTimestamp}.json`);
    
    if (fs.existsSync(cacheFile)) {
      logger.info(`[BACKTEST-DATA] Loading ${symbol} ${timeframe} from cache.`);
      return JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));
    }

    logger.info(`[BACKTEST-DATA] Fetching full history for ${symbol} ${timeframe}...`);
    let allKlines = [];
    let currentStart = startTimestamp;

    while (currentStart < endTimestamp) {
      try {
        const klines = await this.client.fetchOHLCV(symbol, timeframe, currentStart, 1000);
        if (!klines || klines.length === 0) break;

        const lastCandleTime = klines[klines.length - 1][0];
        allKlines.push(...klines);
        
        if (allKlines.length % 5000 === 0) {
            logger.info(`[BACKTEST-DATA] Progress: ${symbol} ${timeframe} - ${new Date(lastCandleTime).toISOString()}`);
        }

        if (lastCandleTime <= currentStart) break; 
        currentStart = lastCandleTime + 1;

        if (klines.length < 1000) break; // Reached end
        
        await new Promise(resolve => setTimeout(resolve, 50));
      } catch (err) {
        logger.error(`[BACKTEST-DATA] Error fetching ${symbol} ${timeframe}: ${err.message}`);
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }

    const filtered = allKlines.filter(k => k[0] <= endTimestamp);
    const formatted = filtered.map(k => ({
      time: k[0], openTime: k[0], open: k[1], high: k[2], low: k[3], close: k[4], volume: k[5]
    }));

    if (formatted.length > 0) {
      fs.writeFileSync(cacheFile, JSON.stringify(formatted));
    }
    return formatted;
  }

  async fetchFundingHistory(symbol, startTime, endTime) {
    const cacheFile = path.join(CACHE_DIR, `${symbol.replace('/', '_')}_funding_${startTime}_${endTime}.json`);
    if (fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));

    logger.info(`[BACKTEST-DATA] Fetching funding history for ${symbol}...`);
    try {
      const history = await this.client.fetchFundingRateHistory(symbol, startTime, 1000);
      const formatted = history.map(h => ({ time: h.timestamp, rate: h.fundingRate }));
      fs.writeFileSync(cacheFile, JSON.stringify(formatted));
      return formatted;
    } catch (e) {
      logger.warn(`[BACKTEST-DATA] Could not fetch funding history: ${e.message}`);
      return [];
    }
  }

  async fetchOpenInterestHistory(symbol, timeframe, startTime, endTime) {
    const cacheFile = path.join(CACHE_DIR, `${symbol.replace('/', '_')}_oi_${timeframe}_${startTime}_${endTime}.json`);
    if (fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, 'utf-8'));

    logger.info(`[BACKTEST-DATA] Fetching OI history for ${symbol} ${timeframe}...`);
    let allOI = [];
    let currentStart = startTime;

    while (currentStart < endTime) {
        try {
            const history = await this.client.fetchOpenInterestHistory(symbol, timeframe, currentStart, 1000);
            if (!history || history.length === 0) break;

            const lastTime = history[history.length - 1].timestamp;
            allOI.push(...history);

            if (lastTime <= currentStart) break;
            currentStart = lastTime + 1;
            if (history.length < 1000) break;

            await new Promise(resolve => setTimeout(resolve, 50));
        } catch (e) {
            logger.warn(`[BACKTEST-DATA] Error fetching OI: ${e.message}`);
            break;
        }
    }

    const formatted = allOI.map(h => ({
        time: h.timestamp,
        openInterest: h.openInterestAmount,
        openInterestUsd: h.openInterestValue
    }));

    if (formatted.length > 0) {
        fs.writeFileSync(cacheFile, JSON.stringify(formatted));
    }
    return formatted;
  }
}

export const backtestDataService = new BacktestDataService();
