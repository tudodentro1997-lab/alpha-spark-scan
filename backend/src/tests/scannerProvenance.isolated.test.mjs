import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createIsolatedEngine, ISOLATED_OPTIONS } from '../../../tools/quant-lab/isolatedEngine.mjs';
import { collectCryptoDeepData, clearScannerDeepDataCache } from '../services/scanner/scannerDeepDataCollector.js';

test('rotating scanner forwards prefetched and collected identities to official analysis', async () => {
  const path = 'backend/src/services/analysis/index.js';
  const engine = await createIsolatedEngine({ overrides: { [path]: `${fs.readFileSync(path, 'utf8')}\nexport { registerCollectorCandles } from './candleProvenance.js';\n` } });
  const duration = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000 };
  const sourceCode = fs.readFileSync('backend/src/services/scanner/scannerV2.js', 'utf8')
    .replace(/^import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];\s*/gm, '');
  for (const mode of ['verified', 'copy', 'serialized', 'wrong_tf', 'wrong_exchange', 'wrong_market', 'wrong_symbol',
    'open', 'future', 'late', 'stale', 'missing_optional']) {
    clearScannerDeepDataCache();
    let observed = null;
    const errors = [];
    const asset = { base: 'BTC', source: 'binance', volume24h: 2000000, change24h: 0 };
    const exchange = {
      initExchange: async () => true, getActiveExchanges: async () => ['binance'],
      fetchMarketOverview: async () => [asset], normalizeSymbol: () => 'BTC/USDT:USDT', hasMarket: () => true,
      getClient: () => ({ markets: { BTC: {} }, fetchOrderBook: async () => ({ bids: [[99, 1]], asks: [[101, 1]] }) }),
      fetchTicker: async () => ({ last: 120, quoteVolume: 2000000 }),
      fetchOHLCV: async (symbol, tf, _limit, exchangeName, marketType) => {
        if (mode === 'missing_optional' && tf === '1w') return [];
        const ms = duration[tf], end = Math.floor(Date.now() / ms) * ms - (mode === 'stale' && tf === '1h' ? 3 * ms : 0), count = tf === '1w' ? 52 : 206;
        const candles = Array.from({ length: count }, (_, i) => {
          const close = 100 + i / 10 + Math.sin(i / 3);
          return { time: end - (count - i) * ms, openTime: end - (count - i) * ms,
            closeTime: end - (count - i - 1) * ms, isClosed: true, open: close - 0.1,
            high: close + 0.4, low: close - 0.4, close, volume: 10 + i % 5 };
        });
        if ((mode === 'open' || mode === 'future') && tf === '1h') {
          candles.push({ ...candles.at(-1), time: end, openTime: end, closeTime: end + ms, isClosed: mode === 'future' });
        }
        const receivedAt = Date.now();
        engine.registerCollectorCandles(candles, { exchange: mode === 'wrong_exchange' && tf === '1h' ? 'bybit' : exchangeName,
          marketType: mode === 'wrong_market' && tf === '1h' ? 'spot' : marketType,
          symbol: mode === 'wrong_symbol' && tf === '1h' ? 'ETH/USDT:USDT' : symbol,
          timeframe: mode === 'wrong_tf' && tf === '1h' ? '15m' : tf,
          source: 'controlled_fixture', requestedAt: receivedAt - 1, receivedAt: mode === 'late' && tf === '1h' ? receivedAt + 10000 : receivedAt });
        return mode === 'copy' ? [...candles] : mode === 'serialized' ? JSON.parse(JSON.stringify(candles)) : candles;
      },
      fetchDerivatives: async () => ({}), fetchAggressorFlow: async () => ({})
    };
    class RotationEngine { constructor(list) { this.masterList = list; } getNextRotation() { return this.masterList; } }
    const batchSource = fs.readFileSync('backend/src/services/scanner/batchFetch.js', 'utf8')
      .replace(/^import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];\s*/gm, '');
    const batchModule = new vm.SourceTextModule(batchSource, { context: vm.createContext({ exchange,
      logger: { info() {}, warn() {} }, webSocketService: { broadcast() {} }, isManualAnalysisActive: () => false,
      waitForManualAnalysisIdle: async () => {}, setTimeout: (fn, ms) => ms >= 20000 ? null : setTimeout(fn, ms) }) });
    await batchModule.link(() => { throw new Error('UNEXPECTED_IMPORT'); });
    await batchModule.evaluate();
    const globals = {
      process: { env: { NEXUS_PRE_IGNITION_SHADOW_ENABLED: 'false' } }, console, Date, setTimeout, clearTimeout,
      GLOBAL_AUTOSCAN_LIMIT: 100, exchange, RotationEngine, collectCryptoDeepData,
      Settings: { findOne: async ({ key }) => key === 'scan_config' ? { value: { mode: 'GLOBAL', focusedAssets: [] } } : { value: false } },
      logger: { info() {}, warn() {}, error(...args) { errors.push(args.join(' ')); }, debug() {} }, webSocketService: { broadcast() {} },
      isObservationOnly: () => true, isManualAnalysisActive: () => false, waitForManualAnalysisIdle: async () => {},
      getAutoscan5mMode: () => 'off', getAutoscan5mCapabilities: () => ({ queueForExecution: false }),
      getFixedCycleAssets: () => [], evaluateAssetUniverse: () => ({ allowed: true }), tickerPrefilter: () => ({ pass: true }),
      structurePrefilter: () => ({ pass: true, structure: { type: 'fixture' } }),
      batchFetchOHLCV: batchModule.namespace.batchFetchOHLCV,
      ANALYSIS_FETCH_LIMITS: { '5m': 56, '15m': 56, '1h': 206, '4h': 206, '1d': 206 },
      FUTURES_ANALYSIS_TIMEFRAME: '15m', requiresFuturesRadarTrigger: () => true,
      analysisService: { analyzeAsset: async (symbol, data, ex, market, tf) => {
        observed = await engine.analyzeAsset(symbol, { ...data, replayDecisionTime: Date.now() + 100 }, ex, market, tf, ISOLATED_OPTIONS);
        throw new Error('CONTROLLED_STOP_BEFORE_HANDOFF');
      } },
      riskGuard: { getConfig() { throw new Error('CONTROLLED_STOP_AFTER_ANALYSIS'); } },
      androsMetrics: { recordScan() {}, recordScannerCycle() {} }
    };
    const module = new vm.SourceTextModule(sourceCode, { context: vm.createContext(globals) });
    await module.link(() => { throw new Error('UNEXPECTED_IMPORT'); });
    await module.evaluate();
    await assert.rejects(module.namespace.runRotatingScanner({ isolated: true, market: 'futures', executeNexus: false }), /CONTROLLED_STOP_AFTER_ANALYSIS/);
    assert.ok(observed, `deep official analysis must be reached: ${errors.join(' | ')}`);
    assert.equal(observed.inputDataQuality.timeframes['1h'].identityStatus,
      ['copy', 'serialized'].includes(mode) ? 'UNKNOWN' : mode.startsWith('wrong_') ? 'MISMATCH' : 'VERIFIED', mode);
    if (!['verified', 'open', 'missing_optional'].includes(mode)) assert.equal(observed.dataQualityGate.executionAllowed, false, mode);
    if (mode === 'open') assert.equal(observed.inputDataQuality.timeframes['1h'].count, 206);
  }
  clearScannerDeepDataCache();
});
