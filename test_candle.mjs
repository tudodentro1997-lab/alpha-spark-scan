import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeAsset } from './backend/src/services/analysis/index.js';

const ROOT = process.cwd();
const CACHE_DIR = path.join(ROOT, 'backtest_cache', 'supreme');

async function testSingleCandle() {
  const asset = 'BTC/USDT';
  const slices = {
    '5m': JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'BTC_USDT_5m.json'))).slice(0, 500),
    '15m': JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'BTC_USDT_15m.json'))).slice(0, 500),
    '1h': JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'BTC_USDT_1h.json'))).slice(0, 100),
    '4h': JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'BTC_USDT_4h.json'))).slice(0, 50),
    '1d': JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'BTC_USDT_1d.json'))).slice(0, 20),
  };

  const lastCandle = slices['15m'][slices['15m'].length - 1];

  const analysisInput = {
    ticker: { lastPrice: lastCandle.close, quoteVolume: lastCandle.volume },
    klines5m: slices['5m'],
    klines15m: slices['15m'],
    klines1h: slices['1h'],
    klines4h: slices['4h'],
    klines1d: slices['1d'],
    derivatives: { openInterest: 0, oiHistory: [] },
    symbol: asset,
  };

  console.log(`[TEST] Enviando para analyzeAsset... Price: ${lastCandle.close}`);
  try {
    const analysis = await analyzeAsset(asset, analysisInput, 'binance', 'futures', '15m', {
      skipAI: true, backtestMode: true, requestedTimeframe: '15m', manualSelectedTimeframe: '15m', source: 'supreme_audit'
    });

    console.log('[TEST] Resultado do Direcional:', analysis.directionalDecision?.signal);
    console.log('[TEST] Score:', analysis.score100 || analysis.confidenceScore);
    console.log('[TEST] Setup:', analysis.setupType || analysis.setup?.name);
    console.log('[TEST] Regime:', analysis.marketRegime?.dominantRegime);
    console.log('[TEST] Erros/Avisos:', analysis.executionBlockers || analysis.warnings);
    
    // Mostra como estao as avaliacoes MTF
    console.log('[TEST] MTF Composite:', analysis.multiTimeframeComposite?.agreement);
  } catch(e) {
    console.error(e);
  }
  process.exit(0);
}

testSingleCandle();
