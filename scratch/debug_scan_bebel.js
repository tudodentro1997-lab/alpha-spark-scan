
import { exchange } from '../backend/src/services/exchange.js';
import * as analysisService from '../backend/src/services/analysis/index.js';
import * as smartMoney from '../backend/src/services/analysis/smartMoney.js';
import logger from '../backend/src/utils/logger.js';
import { Settings } from '../backend/src/models/Settings.js';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config({ path: 'backend/.env' });

async function debugScan() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    await exchange.initExchange();
    const symbols = ['FET/USDT', 'BTC/USDT', 'ETH/USDT', 'SOL/USDT'];
    
    for (const symbol of symbols) {
      console.log(`\n--- Analyzing ${symbol} ---`);
      const klines1h = await exchange.fetchOHLCV(symbol, '1h', 100, 'binance', 'futures');
      const klines4h = await exchange.fetchOHLCV(symbol, '4h', 100, 'binance', 'futures');
      const klines1d = await exchange.fetchOHLCV(symbol, '1d', 100, 'binance', 'futures');
      const ticker = await exchange.getClient('binance', 'futures').fetchTicker(symbol);

      const data = {
        ticker: { lastPrice: ticker.last, priceChangePercent: ticker.percentage },
        klines1h, klines4h, klines1d,
        klines5m: await exchange.fetchOHLCV(symbol, '5m', 50, 'binance', 'futures'),
        klines15m: await exchange.fetchOHLCV(symbol, '15m', 50, 'binance', 'futures'),
      };

      const result = await analysisService.analyzeAsset(symbol, data, 'binance', 'futures', '1h', { skipAI: true });
      
      console.log(`Signal: ${result.signal}`);
      console.log(`Confidence Score: ${result.confidenceScore}`);
      console.log(`Reason: ${result.reason}`);
      if (result.guards.btcRiskOff.blocked) {
        console.log(`BTC GUARD BLOCKED: ${result.guards.btcRiskOff.reason}`);
      }
      
      // Deep dive into score
      const execKlines = klines1h.slice(0, -1);
      const struct = smartMoney.detectStructure(execKlines, '1h');
      console.log(`Structure Trend: ${struct.trend}`);
      console.log(`Last BOS: ${struct.lastBOS ? 'Yes' : 'No'}`);
      console.log(`Last CHoCH: ${struct.lastCHoCH ? 'Yes' : 'No'}`);
    }

    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

debugScan();
