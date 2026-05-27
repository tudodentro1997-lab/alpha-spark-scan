import fetch from 'node-fetch';
import * as indicators  from './backend/src/services/analysis/indicators.js';
import * as smartMoney  from './backend/src/services/analysis/smartMoney.js';
import { detectReversal } from './backend/src/services/analysis/reversalDetector.js';
import { getMultiTFReversalConfluence } from './backend/src/services/analysis/multiTFConfluence.js';
import { institutionalConfluence } from './backend/src/services/analysis/institutionalConfluence.js';
import { institutionalShortConfluence } from './backend/src/services/analysis/institutionalShortConfluence.js';
import { detectPatterns as detectChartPatterns } from './backend/src/services/analysis/patternEngine.js';

const BINANCE_BASE = 'https://api.binance.com/api/v3/klines';
const WARMUP = 200;

async function fetchKlines(symbol, limit = 400) {
  const url = `${BINANCE_BASE}?symbol=${symbol}&interval=1h&limit=${limit}`;
  const res = await fetch(url);
  const data = await res.json();
  return data.map(d => ({
    time: d[0],
    open: parseFloat(d[1]),
    high: parseFloat(d[2]),
    low: parseFloat(d[3]),
    close: parseFloat(d[4]),
    volume: parseFloat(d[5]),
  }));
}

function resample(candles1h, n) {
  const result = [];
  for (let i = 0; i + n <= candles1h.length; i += n) {
    const slice = candles1h.slice(i, i + n);
    result.push({
      time: slice[0].time,
      open: slice[0].open,
      high: Math.max(...slice.map(c => c.high)),
      low: Math.min(...slice.map(c => c.low)),
      close: slice[slice.length-1].close,
      volume: slice.reduce((s,c) => s+c.volume, 0),
    });
  }
  return result;
}

async function test() {
  const candles = await fetchKlines('BTCUSDT', 300);
  console.log(`Fetched ${candles.length} candles.`);

  const closed = candles.slice(0, -1);
  const closed4h = resample(closed, 4);
  const closed1d = resample(closed, 24);

  const closes = closed.map(k => k.close);
  const rsiLast = indicators.calcRSI(closes);
  const adxData = indicators.calcADX(closed);
  const macdData = indicators.calcMACD(closes);
  const rsiArr = indicators.calcRSI(closes, 14, true);
  const macdArrs = indicators.calcMACD(closes, true);
  const atrArr = indicators.calcATR(closed, 14, true);
  const obvData = indicators.calcOBV(closed);
  const bbArrs = indicators.calcBollingerBands(closes, 20, true);
  const atrLast = indicators.calcATR(closed, 14, false);

  const stage1_1h = smartMoney.detectStructure(closed, '1h');
  const stage1_4h = smartMoney.detectStructure(closed4h, '4h');
  const stage1_1d = smartMoney.detectStructure(closed1d, '1d');

  const currentPrice = closed[closed.length-1].close;
  const FALLBACK_S2 = (p, m=1.05) => ({
    liquidityZones: [], stopHuntDetected: false,
    nearestLiquidityAbove: p*m, nearestLiquidityBelow: p*(2-m),
  });

  const stage2_1h = smartMoney.detectLiquidity(closed) || FALLBACK_S2(currentPrice, 1.02);
  const stage2_4h = smartMoney.detectLiquidity(closed4h) || FALLBACK_S2(currentPrice, 1.05);
  const stage2_1d = smartMoney.detectLiquidity(closed1d) || FALLBACK_S2(currentPrice, 1.10);

  const stage3 = smartMoney.detectSmartMoneyZones(closed) || { orderBlocks:[], fairValueGaps:[] };
  const tickerMock = { lastPrice: currentPrice, quoteVolume: 0, priceChangePercent: 0, high: 0, low: 0 };
  const stage4 = smartMoney.detectDerivativesAndVolume(closed, tickerMock, null);
  const stage5 = { patterns: detectChartPatterns(closed, stage1_1h, '1h') };

  const stage6 = detectReversal([], [], closed, closed4h, {
    rsi: rsiArr,
    macdHistogram: macdArrs?.histogram,
    atr: atrArr,
    obv: obvData?.values,
    stochRsi: null,
    bollingerBands: bbArrs,
  });

  const htfBias = { stage1_4h, stage1_1d };
  const mtfConfluence = getMultiTFReversalConfluence([], [], closed, closed4h, closed1d);

  const inst = institutionalConfluence({
    candles: closed,
    oiData: [],
    rsiArray: rsiArr,
    volumeArray: closed.map(c => c.volume)
  });

  const instShort = institutionalShortConfluence({
    candles: closed,
    oiData: [],
    rsiArray: rsiArr,
    volumeArray: closed.map(c => c.volume)
  });

  const stages = { 
    stage1: stage1_1h, stage1_4h, stage1_1d, 
    stage2: stage2_1h, stage3, stage4, stage5, stage6, 
    institutional: inst, 
    institutionalShort: instShort,
    adx: adxData 
  };

  const score = smartMoney.calculateFinalScore(stages, closed, htfBias, macdData, mtfConfluence);
  const aiResult = smartMoney.getAiSignal(
    closed, stage2_1h, stage2_4h, stage2_1d,
    score, stages, '1h', macdData
  );

  console.log("aiResult:", JSON.stringify(aiResult, null, 2));
}

test().catch(console.error);
