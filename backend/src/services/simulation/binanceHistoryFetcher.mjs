import fs from 'fs';
import path from 'path';
import axios from 'axios';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../../../..');
const CACHE_DIR = path.join(ROOT, 'audit_results', 'real_history_cache');

const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', '1000PEPEUSDT', 'WIFUSDT', 'AAVEUSDT'];
const INTERVAL = '1m';
const LIMIT = 1000;
const DAYS = 30;
const END_TIME = Date.now();
const START_TIME = END_TIME - (DAYS * 24 * 60 * 60 * 1000);

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

async function fetchKlines(symbol, startTime, endTime) {
  const url = `https://fapi.binance.com/fapi/v1/klines`;
  try {
    const response = await axios.get(url, {
      params: {
        symbol,
        interval: INTERVAL,
        limit: LIMIT,
        startTime,
        endTime
      },
      timeout: 10000
    });
    return response.data;
  } catch (error) {
    console.error(`[ERROR] Failed to fetch ${symbol} at ${new Date(startTime).toISOString()}: ${error.message}`);
    if (error.response) {
      console.error(error.response.data);
    }
    return null;
  }
}

async function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function downloadSymbol(symbol) {
  const cFile = path.join(CACHE_DIR, `${symbol}_${INTERVAL}.json.gz`);
  if (fs.existsSync(cFile)) {
    console.log(`Cache exists for ${symbol}, skipping download.`);
    return;
  }
  
  console.log(`\n--- Starting download for ${symbol} ---`);
  let currentStart = START_TIME;
  let allKlines = [];
  
  while (currentStart < END_TIME) {
    // Determine max end time for this chunk (1000 minutes = 1000 * 60 * 1000 ms)
    let currentEnd = currentStart + (LIMIT * 60 * 1000) - 1;
    if (currentEnd > END_TIME) currentEnd = END_TIME;

    console.log(`Fetching ${symbol}: ${new Date(currentStart).toISOString()} -> ${new Date(currentEnd).toISOString()}`);
    
    const klines = await fetchKlines(symbol, currentStart, currentEnd);
    if (!klines || klines.length === 0) {
      console.log(`No more data or error. Stopping chunk loop.`);
      // Move currentStart forward to avoid infinite loop on error
      currentStart += (LIMIT * 60 * 1000);
      await delay(500);
      continue;
    }
    
    allKlines.push(...klines);
    
    // Update currentStart to the open time of the last candle + 1 minute
    const lastCandleTime = klines[klines.length - 1][0];
    currentStart = lastCandleTime + 60000;
    
    await delay(200); // polite rate limiting
  }

  // Format into OHLCV objects
  const formatted = allKlines.map(k => ({
    timestamp: k[0],
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
    closeTime: k[6],
    quoteAssetVolume: parseFloat(k[7]),
    trades: k[8],
    takerBuyBaseVolume: parseFloat(k[9]),
    takerBuyQuoteVolume: parseFloat(k[10])
  }));

  // Sort and deduplicate by timestamp
  const unique = [];
  const seen = new Set();
  formatted.sort((a, b) => a.timestamp - b.timestamp).forEach(k => {
    if (!seen.has(k.timestamp)) {
      seen.add(k.timestamp);
      unique.push(k);
    }
  });

  console.log(`Completed ${symbol}. Total candles: ${unique.length}`);
  
  const cacheFile = path.join(CACHE_DIR, `${symbol}_${INTERVAL}.json.gz`);
  const compressed = zlib.gzipSync(JSON.stringify(unique));
  fs.writeFileSync(cacheFile, compressed);
  console.log(`Saved to ${cacheFile}`);
}

async function main() {
  ensureDir(CACHE_DIR);
  console.log(`Downloading last ${DAYS} days of 1m OHLCV data from Binance Futures...`);
  
  for (const symbol of SYMBOLS) {
    await downloadSymbol(symbol);
  }
  
  console.log(`\n✅ All symbols downloaded and cached successfully.`);
}

main().catch(console.error);
