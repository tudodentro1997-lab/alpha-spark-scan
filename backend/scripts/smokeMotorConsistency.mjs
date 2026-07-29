import crypto from 'node:crypto';
import { analyzeAsset } from '../src/services/analysis/index.js';
import { buildAutoSignalFeedItem } from '../src/services/autoSignalFeedService.js';
import { resolveRadarOperationalDecision } from '../src/services/scanner/radarDecisionContract.js';

process.env.CVD_DISABLE_AUTOSTART = 'true';
const AS_OF_TIME = Date.parse('2026-07-29T12:00:00.000Z');
const TF_MS = { '5m': 300_000, '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000, '1w': 604_800_000 };

function candles(timeframe, count, base) {
  const duration = TF_MS[timeframe];
  const start = AS_OF_TIME - count * duration;
  return Array.from({ length: count }, (_, index) => {
    const openTime = start + index * duration;
    const drift = index * base * 0.00035;
    const wave = Math.sin(index / 7) * base * 0.002;
    const close = base + drift + wave;
    return { openTime, time: openTime, closeTime: openTime + duration, open: close * 0.999, high: close * 1.004, low: close * 0.996, close, volume: 1000 + index * 3 };
  });
}

function snapshot(symbol, marketType, base) {
  return {
    ticker: { lastPrice: base * 1.08, timestamp: AS_OF_TIME, priceChangePercent: 1.2, quoteVolume: 50_000_000 },
    klines5m: candles('5m', 180, base), klines15m: candles('15m', 180, base),
    klines1h: candles('1h', 180, base), klines4h: candles('4h', 180, base),
    klines1d: candles('1d', 180, base), klines1w: candles('1w', 52, base),
    derivatives: marketType === 'futures'
      ? { available: true, source: 'controlled_smoke', fundingRate: 0, openInterest: 0, openInterestUsd: 0, oiChangePct: 0, oiHistory: [], orderFlow: { available: false } }
      : { available: false, unavailableReason: 'SPOT_SMOKE', orderFlow: { available: false } },
    asOfTime: AS_OF_TIME,
    symbol,
  };
}

async function runOnce() {
  const cases = [['BTC/USDT', 'spot', 65_000], ['BTC/USDT', 'futures', 65_000], ['ETH/USDT', 'spot', 3_200], ['ETH/USDT', 'futures', 3_200]];
  const output = [];
  for (const [symbol, marketType, base] of cases) {
    const analysis = await analyzeAsset(symbol, snapshot(symbol, marketType, base), 'binance', marketType, 'multi', {
      skipAI: true, skipAutoLearner: true, backtestMode: true, asOfTime: AS_OF_TIME,
      source: 'motor_consistency_smoke', btcBias: { trend1h: 'bullish', trend4h: 'bullish', change24h: 1, timestamp: AS_OF_TIME },
      skipOrderBookFetch: true,
      orderBookLoader: async () => null,
      assetDnaProfileLoader: async () => null,
    });
    const maxClose = analysis.decisionSnapshot?.maxCandleCloseTime;
    if (maxClose > AS_OF_TIME) throw new Error(`LOOKAHEAD:${symbol}:${marketType}`);
    const central = analysis.decisionSnapshot;
    output.push({
      symbol, marketType, central,
      manualAction: analysis.isExecutable ? 'SHOW_ENTRY_PLAN' : 'SHOW_WAIT_PLAN',
      autoscanAction: analysis.isExecutable ? 'PUBLISH_EXECUTABLE' : 'PUBLISH_WATCHLIST',
      autoSignalAction: buildAutoSignalFeedItem(analysis, { market: marketType, generatedAt: new Date(AS_OF_TIME).toISOString() })?.autoSignalAction || null,
      radarAction: resolveRadarOperationalDecision(analysis),
    });
  }
  return output;
}

const first = await runOnce();
const second = await runOnce();
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const firstHash = hash(first);
const secondHash = hash(second);
if (firstHash !== secondHash) throw new Error(`NON_DETERMINISTIC:${firstHash}:${secondHash}`);
console.log(JSON.stringify({ status: 'PASS', asOfTime: AS_OF_TIME, cases: first.length, firstHash, secondHash }, null, 2));
