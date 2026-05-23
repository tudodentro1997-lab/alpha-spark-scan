import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { analyzeAsset } from '../analysis/index.js';
import { buildExecutionWatcherDecision } from '../scanner/executionWatcher.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../../../..');
const CACHE_DIR = path.join(ROOT, 'audit_results', 'real_history_cache');
const OUTPUT_DIR = path.join(ROOT, 'audit_results', 'real_market_power');

const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', '1000PEPEUSDT', 'WIFUSDT', 'AAVEUSDT'];
const WARMUP_CANDLES = 5 * 24 * 60; // 5 days of 1m
const TF_MS = {
  '1m': 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
};

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function loadMarket(symbol) {
  const file = path.join(CACHE_DIR, `${symbol}_1m.json.gz`);
  if (!fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file);
  const data = JSON.parse(zlib.gunzipSync(raw));
  return data;
}

function aggregateCandles(klines1m, tfMs) {
  const out = [];
  if (klines1m.length === 0) return out;
  
  let currentOpenTime = Math.floor(klines1m[0].timestamp / tfMs) * tfMs;
  let candle = {
    timestamp: currentOpenTime,
    open: klines1m[0].open,
    high: klines1m[0].high,
    low: klines1m[0].low,
    close: klines1m[0].close,
    volume: klines1m[0].volume
  };
  
  for (let i = 1; i < klines1m.length; i++) {
    const k = klines1m[i];
    const binTime = Math.floor(k.timestamp / tfMs) * tfMs;
    if (binTime === currentOpenTime) {
      candle.high = Math.max(candle.high, k.high);
      candle.low = Math.min(candle.low, k.low);
      candle.close = k.close;
      candle.volume += k.volume;
    } else {
      out.push(candle);
      currentOpenTime = binTime;
      candle = {
        timestamp: currentOpenTime,
        open: k.open,
        high: k.high,
        low: k.low,
        close: k.close,
        volume: k.volume
      };
    }
  }
  out.push(candle);
  return out;
}

function sliceToTime(klines, timeMs) {
  return klines.filter(k => k.timestamp <= timeMs);
}

function calcMockDerivatives(klines1m, time) {
  const oneMinute = klines1m.slice(-1440); // last 24h
  const last = klines1m.at(-1) || { volume: 0 };
  const volume = oneMinute.reduce((sum, c) => sum + c.volume, 0);
  const delta = oneMinute.reduce((sum, c) => sum + c.volume * (c.close > c.open ? 0.6 : -0.6), 0); // Fake delta
  
  const fakeOi = 1_000_000 + volume * 10;
  return {
    fundingRate: 0.01,
    openInterest: fakeOi,
    openInterestUsd: fakeOi,
    oiHistory: [fakeOi * 0.9, fakeOi * 0.95, fakeOi],
    oiChangePct: 10,
    orderFlow: {
      available: true,
      delta,
      volume,
      deltaRatio: volume ? delta / volume : 0,
      imbalance: 0.2,
    },
  };
}

async function runBacktest() {
  ensureDir(OUTPUT_DIR);
  console.log('--- ALPHA SPARK REAL MARKET BACKTESTER ---');
  
  const markets = {};
  for (const symbol of SYMBOLS) {
    const raw = loadMarket(symbol);
    if (!raw) {
      console.warn(`[WARN] Missing cache for ${symbol}`);
      continue;
    }
    console.log(`Loaded ${symbol}: ${raw.length} 1m candles`);
    markets[symbol] = {
      '1m': raw,
      '5m': aggregateCandles(raw, TF_MS['5m']),
      '15m': aggregateCandles(raw, TF_MS['15m']),
      '1h': aggregateCandles(raw, TF_MS['1h']),
      '4h': aggregateCandles(raw, TF_MS['4h']),
      '1d': aggregateCandles(raw, TF_MS['1d']),
    };
  }

  const btcMarket = markets['BTCUSDT'];
  if (!btcMarket) throw new Error("BTCUSDT must be present to calculate bias");

  const records = [];
  const startIdx = WARMUP_CANDLES;
  const btcRaw = btcMarket['1m'];
  
  if (btcRaw.length <= startIdx) {
    console.error("Not enough candles for warmup.");
    return;
  }
  
  // We will sample opportunities every 1 hour
  // We'll jump by 1h (60 minutes)
  const JUMP = 60;
  
  for (const symbol of Object.keys(markets)) {
    const market = markets[symbol];
    const raw = market['1m'];
    console.log(`\nAnalyzing ${symbol}...`);
    
    let execState = null;
    let entryIndex = -1;

    for (let i = startIdx; i < raw.length; i += JUMP) {
      const timeMs = raw[i].timestamp;
      
      const btcBias = { trend1d: 'bullish', trend4h: 'bullish', trend1h: 'bullish' }; // Simplified for now
      
      const last = raw[i];
      const first24h = raw[Math.max(0, i - 1440)];
      const ticker = {
        lastPrice: last.close,
        last: last.close,
        priceChangePercent: first24h ? ((last.close - first24h.close) / first24h.close) * 100 : 0,
        quoteVolume: raw.slice(Math.max(0, i - 1440), i).reduce((sum, c) => sum + c.volume * c.close, 0),
      };

      const klines5m = sliceToTime(market['5m'], timeMs);
      const klines15m = sliceToTime(market['15m'], timeMs);
      const klines1h = sliceToTime(market['1h'], timeMs);
      const klines4h = sliceToTime(market['4h'], timeMs);
      const klines1d = sliceToTime(market['1d'], timeMs);
      
      const derivatives = calcMockDerivatives(raw.slice(Math.max(0, i - 1440), i), timeMs);

      const input = { ticker, klines5m, klines15m, klines1h, klines4h, klines1d, derivatives, btcBias };
      try {
        const aiResult = await analyzeAsset(symbol, input, 'binance', 'futures', '1h', {
          skipAI: true,
          skipDnaProfile: true,
          backtestMode: true,
          operationalMode: 'HUNTER_STANDARD',
        });
        
        const decision = buildExecutionWatcherDecision({
          symbol,
          aiResult,
          options: {
            mode: 'TEST',
            operationalMode: 'HUNTER_STANDARD',
            useMicroScout: true
          }
        });
        
        if (decision.executable) {
          console.log(`✅ [${symbol}] EXECUTE ${aiResult.signal} @ ${new Date(timeMs).toISOString()} (Score: ${aiResult.score})`);
          
          // Let's see outcome after 2 days max
          const future = raw.slice(i, i + (48 * 60));
          let maxFavorable = 0;
          let maxAdverse = 0;
          let tpHit = false;
          let slHit = false;
          
          for (const fut of future) {
            if (aiResult.signal === 'LONG') {
              if (fut.low <= aiResult.stopLoss && !tpHit) slHit = true;
              if (fut.high >= aiResult.targets[0].price && !slHit) tpHit = true;
            } else {
              if (fut.high >= aiResult.stopLoss && !tpHit) slHit = true;
              if (fut.low <= aiResult.targets[0].price && !slHit) tpHit = true;
            }
            if (slHit || tpHit) break;
          }
          
          let resultR = 0;
          if (tpHit) resultR = 1.0; // Assume 1R min for TP1
          if (slHit) resultR = -1.0;
          
          records.push({
            symbol, time: timeMs, date: new Date(timeMs).toISOString(),
            signal: aiResult.signal, score: aiResult.score,
            tpHit, slHit, resultR
          });
        } else if (aiResult.signal !== 'NEUTRAL') {
          console.log(`❌ [${symbol}] Blocked ${aiResult.signal} @ ${new Date(timeMs).toISOString()}: ${decision.blockReason} (Score: ${aiResult.score})`);
        }
      } catch (err) {
        console.error("Error analyzing", err.message);
      }
    }
  }

  // Summary
  const executed = records.length;
  const wins = records.filter(r => r.tpHit).length;
  const losses = records.filter(r => r.slHit).length;
  const netR = records.reduce((s, r) => s + r.resultR, 0);
  const winRate = executed > 0 ? (wins / (wins+losses)) * 100 : 0;
  
  const report = `
# Real Market Backtest (Binance 30 days)
- Executed: ${executed}
- Wins: ${wins}
- Losses: ${losses}
- Win Rate: ${winRate.toFixed(1)}%
- Net R: ${netR.toFixed(2)}
  `;
  
  console.log(report);
  fs.writeFileSync(path.join(OUTPUT_DIR, `real_market_backtest_${new Date().toISOString().replace(/:/g,'-')}.md`), report);
}

runBacktest().catch(console.error);
