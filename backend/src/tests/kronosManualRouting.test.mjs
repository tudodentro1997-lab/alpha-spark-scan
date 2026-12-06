import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { researchReplayRuntime } from '../../scripts/lib/researchReplayRuntime.mjs';
import { buildManualAnalysisCacheKey } from '../utils/cache.js';
import { phase2AnnotateAutoSignalFeed, phase2AnnotateManual, phase2AnnotateSnapshot, phase2ExperimentalResponse } from '../services/phase2ExperimentalResponse.js';

async function runManual(symbol, market = 'spot', chartQuery = null, research = false, route = 'manual', cached = false, authorized = true, cacheSnapshot = null, onServer = null, integration = null) {
  const calls = [];
  const rows = [{ time: 0, open: 1, high: 1, low: 1, close: 1, volume: 1, isClosed: true }];
  const verifiedScreenshot = route === 'screenshot-verified-http' || route === 'screenshot-verified-browser';
  const verifiedRows = tf => {
    const ms = ({ '5m':300000, '15m':900000, '1h':3600000, '4h':14400000, '1d':86400000, '1w':604800000 })[tf] || 60000;
    const end = Math.floor(Date.now() / ms) * ms;
    return Array.from({ length:32 }, (_, i) => ({ openTime:end-(32-i)*ms, closeTime:end-(31-i)*ms,
      open:100, high:101, low:99, close:100, volume:5, isClosed:true }));
  };
  const isolated = { fetchTicker: async (s, ex, m) => { calls.push(['publicTicker', s, ex, m]); return { symbol: s, last: 1 }; },
    fetchOHLCV: async (s, tf, limit, ex, m) => { calls.push(['publicCandles', s, tf, ex, m]); return rows; },
    fetchOrderBook: async () => null };
  const shared = { initExchange: async () => {}, normalizeSymbol: s => s,
    getClient: () => ({ fetchTicker: async s => { calls.push(['sharedTicker', s]); return { symbol: s, last: integration ? 120 : 1,
      ...(integration ? { quoteVolume: 100000, percentage: 0 } : {}) }; } }),
    fetchOHLCV: async (s, tf) => { calls.push(['sharedCandles', s, tf]); return integration ? integration.fetchOHLCV(s, tf) : verifiedScreenshot ? verifiedRows(tf) : rows; },
    fetchDerivatives: async () => ({}), fetchAggressorFlow: async () => ({}) };
  const module = (file, exports) => [`backend/src/${file}.js`, exports];
  const noOp = () => {}, asyncNoop = async () => null, pass = (_req, _res, next) => next();
  const overrides = Object.fromEntries([
    module('services/phase2ExperimentalResponse', Object.fromEntries(Object.entries({ phase2AnnotateAutoSignalFeed, phase2AnnotateManual, phase2AnnotateSnapshot, phase2ExperimentalResponse }).map(([key, fn]) =>
      [key, (...args) => { const last = args.length - 1; args[last] = { ...args[last], env:research ? { ANDROS_PHASE2_RESEARCH:'1', ANDROS_RESEARCH_ISOLATED:'1', NODE_ENV:'test' } : {} }; return fn(...args); }]))),
    module('services/exchange', { exchange: shared }),
    module('services/quant/sharedChartCandles', { sharedChartCandles: async (s, tf, limit, ex, m) => {
      calls.push(['chartCandles', s, tf, ex, m]); return ex === 'binance' ? [] : rows;
    } }),
    module('services/quant/kronosPublicHistory', { kronosPublicHistory: isolated, needsKronosPublicHistory: s => s.includes('/BTC') || s.includes('/USDC') || s.endsWith(':BTC') }),
    module('services/analysis/index', { analyzeAsset: integration?.analyzeAsset || (async (s, data, ex, m, tf) => ({ symbol: s, rawSignal: 'LONG', executionTF: tf, executionBlockers: [], isExecutable: true,
      ...(verifiedScreenshot ? { tradePlan:{ validUntil:Date.now()-1000, entry:{price:100}, stop:{price:90}, targets:[{price:120}] } } : {}),
      scoutReady: true, signalStage: 'EXECUTABLE', opportunityState: 'ENTRY_READY',
      manualEntryVerdict: { direction: 'LONG', entryNow: true, status: 'ENTRY_RELEASED' },
      finalExecutionDecision: { status: 'ENTRY_RELEASED', isExecutable: true, fullAuthorized: true, scoutAuthorized: true } })) }),
    module('services/analysis/marketDataContract', { ANALYSIS_FETCH_LIMITS: { '5m': 56, '15m': 56, '1h': 206, '4h': 206, '1d': 206 },
      normalizeTickerVolume: integration?.normalizeTickerVolume || (() => ({})) }),
    module('services/scanner/marketDataAvailability', { buildUnavailableDerivatives: () => ({ available: false }), markDerivativesAvailable: x => x }),
    module('services/analysis/traditionalTradePlanEngine', { buildTraditionalTradePlan: () => ({}) }),
    module('services/scanner/scannerV2', { runRotatingScanner: async () => ({ results:[{ symbol:'BTC/USDT', rawSignal:'NO_TRADE', finalExecutionDecision:{ status:'BLOCKED' } }] }) }),
    module('services/scanner/automaticScanProfile', { GLOBAL_AUTOSCAN_PROFILE: {} }),
    module('services/scanner/prefilter', { tickerPrefilter: () => ({ pass: false, reason: 'TEST' }), structurePrefilter: () => ({ pass: false }) }),
    module('services/scanner/hybridTrigger', { buildHybridTriggerDecision: () => ({}), detectRegimeMicroTrigger: () => null }),
    module('services/analysis/backtestService', { getBacktestStats: asyncNoop }),
    module('services/signalJournal', { getSignalMetrics: noOp, recordSignal: () => calls.push(['record']) }),
    module('services/analysis/sentimentService', { getSocialSentiment: asyncNoop }),
    module('services/newsService', { newsService: {} }),
    module('services/overviewMoversCache', { createOverviewMoversCache: () => asyncNoop }),
    module('services/fundamentalService', { fundamentalService: { analyze: asyncNoop } }),
    module('services/fundamentalEntryAnalysisService', { fundamentalEntryAnalysisService: {} }),
    module('services/manualAnalysisPipeline', { createSharedLoader: f => f, loadManualSharedEnrichments: async () => ({ warnings: [] }) }),
    module('services/analysisWorkloadCoordinator', { beginManualAnalysis: noOp, endManualAnalysis: noOp }),
    module('services/observability/metrics', { androsMetrics: { recordAnalysis: noOp, recordCache: noOp } }),
    module('services/analysis/assetDnaProfile', { getAssetDnaProfile: asyncNoop }),
    module('services/autoSignalFeedService', { getAutoSignalFeed: async () => route.startsWith('auto-signals') ? ({
      market:'spot', mode:'safe', status:'ACTIVE', intervalMinutes:15, analyzed:1, routeSize:1, universe:1, candidates:1,
      published:1, watching:0, generatedAt:new Date().toISOString(), nextRunAt:new Date(Date.now()+900000).toISOString(), signals:[{
        id:'http-btc', symbol:'BTC/USDT', market:'spot', direction:'LONG', directionLabel:'COMPRA', stage:'ENTRY', readyToTrade:true,
        score:80, setup:'Fixture', timeframe:'15m', entry:100, stopLoss:90, takeProfit1:120, takeProfit2:null, takeProfit3:null,
        riskReward:2, technicalValidUntil:Date.now() + 60_000, invalidation:'fixture', reason:'fixture', detectedAt:'2026-01-01T00:00:00.000Z', ...(cacheSnapshot || {})
    }], watchlist:[], history:[], tiers:{ elite:[], highConfidence:[], aggressiveRadar:[] }
    }) : await asyncNoop() }),
    module('models/User', { User:{ findOne:async () => ({ plano:'pro', autoSignalsEnabled:true, unlockedSignals:integration?.unlockedSignals ?? ['http-btc'], settings:{ activeSegment:'crypto' } }) } }),
    module('config/saasRules', { PLAN_LIMITS:{ PRO:{ maxCoins:10 } } }),
    module('services/nexusRadarHistoryService', { getManualAnalysisRadarContext: asyncNoop }),
    module('services/analysis/macroService', { macroService: {} }),
    module('services/analysis/icoService', { icoService: {} }),
    module('services/ai/aiProvider', { aiProvider: { analyzeChartScreenshot: async () => verifiedScreenshot
      ? ({ available:true, symbol:'BTC/USDT', timeframe:'1h', snapshotId:'image-plan', snapshotTime:'2026-01-01T00:00:00.000Z', decision:'AGUARDAR', bias:'NEUTRO', observations:[], needsConfirmation:[], warnings:[], visibility:{ symbolVisible:true, timeframeVisible:true } })
      : ({ available:true, symbol:'NAO_INFORMADO', snapshotId:'image-no-price', snapshotTime:'2026-01-01T00:00:00.000Z', decision:'AGUARDAR', bias:'NEUTRO', observations:[], needsConfirmation:[], warnings:[], visibility:{} }) } }),
    module('utils/response', { sendSuccess: (res, data) => res.json({ success: true, data }), sendError: (res, error, status) => res.status(status || 500).json({ error: String(error) }) }),
    module('utils/cache', { analysisCache: { get: () => cached ? { symbol:'BTC/USDT', isMultiTimeframe:true,
      analyses:{ '15m':cacheSnapshot || { rawSignal:'NO_TRADE', finalExecutionDecision:{ status:'BLOCKED' } } } } : null, set: noOp }, buildManualAnalysisCacheKey }),
    module('utils/concurrency', { limitConcurrency: async (_limit, items, callback) => Promise.all(items.map(callback)) }),
    module('middlewares/auth', { isAdminUser: () => authorized, requireAuth:pass, requireAdmin:pass }),
    module('middlewares/rateLimiter', { apiLimiter:pass, analysisLimiter:pass }),
    module('middlewares/saasCreditMiddleware', { requireCredits:() => pass }),
    module('middlewares/timeoutMiddleware', { setCustomTimeout:() => pass }),
    module('middlewares/saasGate', { requireSaasFeature:() => pass }),
    module('services/quant/chartSnapshotService', { createChartSnapshotController:() => pass, createChartSnapshotService:() => ({}) }),
    module('services/quant/kronosObserver', { kronosObserver:{}, kronosEnabled:false }),
    module('services/quant/kronosController', { createKronosController:() => ({ create:pass, get:pass }) }),
    module('utils/dbErrorTracker', { getLastDbWriteError: noOp }),
    module('utils/fileTail', { readLastLines: noOp }),
    ['mongoose', { default: { connection: { readyState: 0 } } }],
    ['express', { default:express }]
  ]);
  const runtime = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs: {}, overrides });
  try {
    const { getAnalyze, getAutoSignals, getCandles, getScan, postChartScreenshotAnalysis } = await runtime.import('backend/src/controllers/marketController.js');
    const res = { code: 200, status(code) { this.code = code; return this; }, json(value) { this.body = value; return this; } };
    if (route === 'scan-http' || route === 'screenshot-http' || route === 'screenshot-verified-http' || route === 'manual-http' || route === 'auto-signals-http' || route.endsWith('-browser')) {
      const app = express();
      app.use(express.json());
      app.use((req, _res, next) => { req.user = route.startsWith('auto-signals')
        ? (authorized ? { uid:'fixture-admin', email:'admin@alphaspark.com', isAdmin:true } : { uid:'fixture-viewer', email:'viewer@example.test' })
        : { uid:'fixture-admin' }; next(); });
      app.get('/scan', getScan);
      app.get('/manual', getAnalyze);
      app.get('/auto-signals', getAutoSignals);
      app.post('/screenshot', postChartScreenshotAnalysis);
      if (route.endsWith('-browser')) {
        const { default:marketRouter } = await runtime.import('backend/src/routes/marketRoutes.js');
        app.use('/api/market', marketRouter);
      }
      const server = await new Promise(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
      try {
        const path = route === 'scan-http' ? '/scan' : route === 'manual-http' ? '/manual?symbol=BTC%2FUSDT&market=spot' : route === 'auto-signals-http' ? '/auto-signals?market=spot' : route.startsWith('auto-signals-browser') ? '/api/market/auto-signals?market=spot' : route.endsWith('-browser') ? '/api/market/chart-screenshot' : '/screenshot';
        const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, !route.startsWith('screenshot') ? {} :
          { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ image:'fixture', timeframe:'1h', ...(verifiedScreenshot ? { symbol:'BTC/USDT', market:'spot', exchange:'binance' } : {}) }) });
        res.code = response.status; res.body = await response.json();
        if (onServer) await onServer(server.address().port, res.body);
      } finally { await new Promise(resolve => server.close(resolve)); }
    }
    else if (route === 'scan') await getScan({ user:{ uid:'test-admin' }, query:{ market }, on() {} }, res);
    else if (route === 'screenshot') await postChartScreenshotAnalysis({ user:{ uid:'test-admin' }, body:{ image:'fixture', timeframe:'1h' } }, res);
    else if (chartQuery) await getCandles({ params: { symbol }, query: { market, ...chartQuery } }, res);
    else await getAnalyze({ user: { uid: 'test-admin' }, query: { symbol, market } }, res);
    return { res, calls };
  } finally { runtime.dispose(); }
}

test('manual controller passes collector evidence to the official engine and blocks copied candles', async () => {
  const fs = await import('node:fs');
  const { createIsolatedEngine, ISOLATED_OPTIONS } = await import('../../../tools/quant-lab/isolatedEngine.mjs');
  const path = 'backend/src/services/analysis/index.js';
  const engine = await createIsolatedEngine({ overrides: { [path]: `${fs.readFileSync(path, 'utf8')}\nexport { registerCollectorCandles } from './candleProvenance.js';\n` } });
  const at = Date.UTC(2026, 9, 15, 18);
  const durations = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000 };
  for (const mode of ['verified', 'copy', 'serialized', 'wrong_tf', 'wrong_exchange', 'wrong_market', 'wrong_symbol',
    'open', 'future', 'late', 'stale', 'missing_optional']) {
    const observed = [];
    const integration = {
      fetchOHLCV: async (symbol, tf) => {
        if (!durations[tf] || mode === 'missing_optional' && tf === '5m') return [];
        const duration = durations[tf], end = Math.floor(at / duration) * duration - (mode === 'stale' && tf === '15m' ? 3 * duration : 0);
        const bars = Array.from({ length: 206 }, (_, i) => {
          const close = 100 + i / 10 + Math.sin(i / 3);
          return { time: end - (206 - i) * duration, openTime: end - (206 - i) * duration,
            closeTime: end - (205 - i) * duration, isClosed: true,
            open: close - 0.1, high: close + 0.4, low: close - 0.4, close, volume: 10 + i % 5 };
        });
        if ((mode === 'open' || mode === 'future') && tf === '15m') {
          bars.push({ ...bars.at(-1), time: end, openTime: end, closeTime: end + duration, isClosed: mode === 'future' });
        }
        engine.registerCollectorCandles(bars, { exchange: mode === 'wrong_exchange' && tf === '15m' ? 'bybit' : 'binance',
          marketType: mode === 'wrong_market' && tf === '15m' ? 'futures' : 'spot',
          symbol: mode === 'wrong_symbol' && tf === '15m' ? 'ETH/USDT' : symbol,
          timeframe: mode === 'wrong_tf' && tf === '15m' ? '1h' : tf,
          source: 'controlled_fixture', requestedAt: at - 1, receivedAt: mode === 'late' && tf === '15m' ? at + 10000 : at });
        return mode === 'copy' ? [...bars] : mode === 'serialized' ? JSON.parse(JSON.stringify(bars)) : bars;
      },
      analyzeAsset: async (symbol, data, exchange, market, tf) => {
        const result = await engine.analyzeAsset(symbol, { ...data, replayDecisionTime: at }, exchange, market, tf, ISOLATED_OPTIONS);
        observed.push({ tf, result }); return result;
      }
    };
    const { res } = await runManual('BTC/USDT', 'spot', null, false, 'manual', false, true, null, null, integration);
    assert.equal(res.code, 200);
    assert.equal(observed.length, 5);
    const { result } = observed.find(entry => entry.tf === '15m');
    assert.equal(result.inputDataQuality.timeframes['15m'].identityStatus,
      ['copy', 'serialized'].includes(mode) ? 'UNKNOWN' : mode.startsWith('wrong_') ? 'MISMATCH' : 'VERIFIED', mode);
    if (!['verified', 'open', 'missing_optional'].includes(mode)) assert.equal(result.dataQualityGate.executionAllowed, false, mode);
    if (mode === 'open') assert.equal(result.inputDataQuality.timeframes['15m'].count, 206);
  }
});

for (const snapshotMode of ['verified', 'copy', 'serialized', 'wrong_tf', 'wrong_exchange', 'wrong_market', 'wrong_symbol',
  'open', 'future', 'late', 'stale', 'missing_optional']) test(`one frozen ${snapshotMode} snapshot reaches manual, scanner, radar watcher and feed without real execution`, async t => {
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const crypto = await import('node:crypto');
  const at = Date.UTC(2026, 10, 30, 12, 5), oldNow = Date.now;
  Date.now = () => at;
  let stored = null, radarHandoff = null, radarAnalysis = null;
  const Settings = { findOne: ({ key }) => key === 'scan_config' ? { value: { mode: 'GLOBAL', focusedAssets: [] } }
    : key === 'bot_active' ? { value: false } : { lean: async () => stored ? { value: structuredClone(stored) } : null },
  findOneAndUpdate: async (_filter, update) => { stored = JSON.parse(JSON.stringify(update.value)); } };
  const safeFs = { existsSync: () => false, mkdirSync() {}, writeFileSync() {} };
  const runtime = researchReplayRuntime({ sourceRoot: process.cwd(), safeFs, realm: 'context', clock: () => at,
    timers: { setTimeout, clearTimeout, setInterval, clearInterval }, overrides: {
      'backend/src/models/Settings.js': { Settings },
      'backend/src/services/nautilus/nautilusTelegramAlerts.js': { notifyExecutableSignalComparison: async () => {} }
    } });
  try {
    const { analyzeAsset } = await runtime.import('backend/src/services/analysis/index.js');
    const { registerCollectorCandles } = await runtime.import('backend/src/services/analysis/candleProvenance.js');
    const { normalizeTickerVolume } = await runtime.import('backend/src/services/analysis/marketDataContract.js');
    const { collectCryptoDeepData, clearScannerDeepDataCache } = await runtime.import('backend/src/services/scanner/scannerDeepDataCollector.js');
    const policy = await runtime.import('backend/src/services/scanner/autoSignalTimeframePolicy.js');
    const feedService = await runtime.import('backend/src/services/autoSignalFeedService.js');
    const frames = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000 };
    const candles = {};
    for (const [tf, ms] of Object.entries(frames)) {
      if (snapshotMode === 'missing_optional' && tf === '1w') { candles[tf] = []; continue; }
      const closeAt = Math.floor(at / ms) * ms - (snapshotMode === 'stale' && tf === '15m' ? 3 * ms : 0), count = tf === '1w' ? 52 : 206;
      const rows = Array.from({ length: count }, (_, i) => {
        const close = 100 + i / 10 + Math.sin(i / 3);
        return { time: closeAt - (count - i) * ms, openTime: closeAt - (count - i) * ms,
          closeTime: closeAt - (count - i - 1) * ms, isClosed: true, open: close - 0.1,
          high: close + 0.4, low: close - 0.4, close, volume: 10 + i % 5 };
      });
      if ((snapshotMode === 'open' || snapshotMode === 'future') && tf === '15m') {
        rows.push({ ...rows.at(-1), time: closeAt, openTime: closeAt, closeTime: closeAt + ms, isClosed: snapshotMode === 'future' });
      }
      const original = registerCollectorCandles(rows, {
        exchange: snapshotMode === 'wrong_exchange' && tf === '15m' ? 'bybit' : 'binance',
        marketType: snapshotMode === 'wrong_market' && tf === '15m' ? 'spot' : 'futures',
        symbol: snapshotMode === 'wrong_symbol' && tf === '15m' ? 'ETH/USDT:USDT' : 'BTC/USDT:USDT',
        timeframe: snapshotMode === 'wrong_tf' && tf === '15m' ? '1h' : tf,
        source: 'controlled_fixture', requestedAt: at - 1, receivedAt: snapshotMode === 'late' && tf === '15m' ? at + 1 : at });
      candles[tf] = snapshotMode === 'copy' ? [...original] : snapshotMode === 'serialized' ? JSON.parse(JSON.stringify(original)) : original;
    }
    const hash = rows => crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
    const expected = Object.fromEntries(Object.entries(candles).map(([tf, rows]) => [tf, hash(rows)]));
    const records = [];
    const evaluate = async (route, symbol, data, exchange, market, tf) => {
      const hashes = Object.fromEntries(Object.keys(frames).map(frame => [frame, hash(data[`klines${frame}`])]));
      const result = await analyzeAsset(symbol, { ...data, replayDecisionTime: at }, exchange, market, tf, {
        backtestMode: true, skipAI: true, skipAutoLearner: true, skipDnaProfile: true, disableNexusAgentsShadow: true,
        btcBias: { trend1h: 'neutral', trend4h: 'neutral', change24h: 0 }
      });
      records.push({ route, tf, hashes, result: JSON.parse(JSON.stringify(result)) });
      return result;
    };
    const exchange = {
      initExchange: async () => true, getActiveExchanges: async () => ['binance'], hasMarket: () => true,
      normalizeSymbol: () => 'BTC/USDT:USDT', fetchMarketOverview: async () => [{ base: 'BTC', source: 'binance', volume24h: 100000, change24h: 0 }],
      fetchTicker: async () => ({ last: 120, quoteVolume: 100000, percentage: 0 }),
      fetchOHLCV: async (_symbol, tf) => candles[tf] || [], fetchDerivatives: async () => ({}), fetchAggressorFlow: async () => ({}),
      getClient: () => ({ markets: { BTC: {} }, fetchOrderBook: async () => null })
    };
    const manual = { fetchOHLCV: exchange.fetchOHLCV, normalizeTickerVolume,
      analyzeAsset: (s, data, ex, market, tf) => evaluate('manual', s, data, ex, market, tf) };
    const manualResult = await runManual('BTC/USDT:USDT', 'futures', null, false, 'manual', false, true, null, null, manual);
    assert.equal(manualResult.res.code, 200);

    clearScannerDeepDataCache();
    const scannerSource = fs.readFileSync('backend/src/services/scanner/scannerV2.js', 'utf8')
      .replace(/^import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];\s*/gm, '');
    const batchSource = fs.readFileSync('backend/src/services/scanner/batchFetch.js', 'utf8')
      .replace(/^import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];\s*/gm, '');
    const quiet = { info() {}, warn() {}, error() {}, debug() {} }, ws = { broadcast() {} };
    const batch = new vm.SourceTextModule(batchSource, { context: vm.createContext({ exchange, logger: quiet, webSocketService: ws,
      isManualAnalysisActive: () => false, waitForManualAnalysisIdle: async () => {},
      setTimeout: (fn, ms) => ms >= 20000 ? null : setTimeout(fn, ms) }) });
    await batch.link(() => { throw Error('UNEXPECTED_IMPORT'); }); await batch.evaluate();
    class RotationEngine { constructor(list) { this.masterList = list; } getNextRotation() { return this.masterList; } }
    const globals = { process: { env: { NEXUS_PRE_IGNITION_SHADOW_ENABLED: 'false' } }, Date, setTimeout, clearTimeout, console,
      GLOBAL_AUTOSCAN_LIMIT: 100, exchange, Settings, RotationEngine, collectCryptoDeepData, logger: quiet, webSocketService: ws,
      isObservationOnly: () => true, isManualAnalysisActive: () => false, waitForManualAnalysisIdle: async () => {},
      getAutoscan5mMode: () => 'off', getAutoscan5mCapabilities: () => ({ analyze: false, queueForExecution: false }),
      getFixedCycleAssets: () => [], evaluateAssetUniverse: () => ({ allowed: true }), tickerPrefilter: () => ({ pass: true }),
      structurePrefilter: () => ({ pass: true, structure: { type: 'fixture' } }), batchFetchOHLCV: batch.namespace.batchFetchOHLCV,
      ANALYSIS_FETCH_LIMITS: { '5m': 56, '15m': 56, '1h': 206, '4h': 206, '1d': 206 },
      FUTURES_ANALYSIS_TIMEFRAME: '15m', requiresFuturesRadarTrigger: () => true,
      prepareAutoscanTimeframeAnalysis: policy.prepareAutoscanTimeframeAnalysis,
      analysisService: { analyzeAsset: (s, data, ex, market, tf) => evaluate('scanner', s, data, ex, market, tf) },
      classifyNexusAlphaRoute: () => null, shouldPublishScannerSetup: () => false, shouldQueueAutoscanAnalysis: () => false,
      radarService: { addToRadar: async analysis => { radarHandoff = analysis; return { tracked: false, reason: 'FIXTURE_ONLY' }; } },
      recordSignal() {}, riskGuard: { getConfig() { throw Error('CONTROLLED_STOP_AFTER_HANDOFF'); } },
      androsMetrics: { recordScannerCycle() {} }
    };
    const scanner = new vm.SourceTextModule(scannerSource, { context: vm.createContext(globals) });
    await scanner.link(() => { throw Error('UNEXPECTED_IMPORT'); }); await scanner.evaluate();
    await assert.rejects(scanner.namespace.runRotatingScanner({ market: 'futures', executeNexus: false }), /CONTROLLED_STOP_AFTER_HANDOFF/);
    assert.ok(radarHandoff, 'scanner must send its unmodified analysis through the mocked Radar boundary');

    clearScannerDeepDataCache();
    const radarSource = fs.readFileSync('backend/src/services/scanner/radarService.js', 'utf8')
      .replace(/^import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];\s*/gm, '');
    const radarGlobals = { Date, setTimeout, clearTimeout, console, process: { env: {} }, exchange, collectCryptoDeepData,
      Radar: { updateOne: async () => ({ modifiedCount: 1 }) }, logger: quiet,
      createRadarObservationQueue: () => ({ schedule() {} }), isFuturesMarket: market => market === 'futures',
      FUTURES_ANALYSIS_TIMEFRAME: '15m', FUTURES_TRIGGER_TIMEFRAME: '5m',
      analyzeAsset: async (s, data, ex, market, tf) => { radarAnalysis = await evaluate('radar', s, data, ex, market, tf); throw Error('CONTROLLED_STOP_BEFORE_EXECUTION'); }
    };
    const radarModule = new vm.SourceTextModule(radarSource, { context: vm.createContext(radarGlobals) });
    await radarModule.link(() => { throw Error('UNEXPECTED_IMPORT'); }); await radarModule.evaluate();
    await new radarModule.namespace.RadarService().processRadarEntry({ _id: 'fixture', symbol: 'BTC/USDT:USDT', marketType: 'futures', data: {} }, 'watcher');
    assert.ok(radarAnalysis, 'Radar watcher must reach the official engine');

    await feedService.publishAutoSignalFeed({ market: 'futures', scanResult: { feedResults: [radarHandoff] }, now: new Date(at) });
    const feed = await feedService.getAutoSignalFeed({ market: 'futures', now: new Date(at) });
    assert.ok(feed.signals.every(item => item.executionPermission === 'NOT_EVALUATED'));
    for (const route of ['manual', 'scanner', 'radar']) {
      const row = records.find(entry => entry.route === route && entry.tf === '15m');
      assert.ok(row, route);
      assert.deepEqual(row.hashes, expected, route);
      assert.equal(row.result.inputDataQuality.timeframes['15m'].identityStatus,
        ['copy', 'serialized'].includes(snapshotMode) ? 'UNKNOWN' : snapshotMode.startsWith('wrong_') ? 'MISMATCH' : 'VERIFIED', route);
      if (!['verified', 'open', 'missing_optional'].includes(snapshotMode)) assert.equal(row.result.dataQualityGate.executionAllowed, false, route);
    }
    const [manualCore, scannerCore, radarCore] = ['manual', 'scanner', 'radar'].map(route => records.find(row => row.route === route && row.tf === '15m').result);
    for (const field of ['rawSignal', 'confidenceScore', 'directionalDecision', 'tradePlan', 'executionBlockers']) {
      assert.deepEqual(scannerCore[field], manualCore[field], `scanner ${field}`);
      assert.deepEqual(radarCore[field], manualCore[field], `radar ${field}`);
    }
    t.diagnostic(JSON.stringify({ snapshotMode, hash15m: expected['15m'], signal: manualCore.rawSignal,
      score: manualCore.confidenceScore, longScore: manualCore.directionalDecision?.longScore,
      shortScore: manualCore.directionalDecision?.shortScore, blockers: manualCore.executionBlockers,
      entry: manualCore.tradePlan?.entry?.price, stop: manualCore.tradePlan?.stop?.price,
      targets: (manualCore.tradePlan?.targets || []).map(target => target.price),
      dataAllowed: manualCore.dataQualityGate?.executionAllowed, feedSignals: feed.signals.length, feedWatchlist: feed.watchlist.length }));
    clearScannerDeepDataCache();
  } finally { Date.now = oldNow; runtime.dispose(); }
});

test('manual controller adds only a non-operational diagnostic in research', async () => {
  const base = await runManual('BTC/USDT');
  const research = await runManual('BTC/USDT', 'spot', null, true);
  for (const tf of Object.keys(base.res.body.data.analyses)) {
    const original = base.res.body.data.analyses[tf];
    const { experimentalPlanDiagnostic, ...actual } = research.res.body.data.analyses[tf];
    assert.equal(experimentalPlanDiagnostic.operational, false);
    assert.equal(experimentalPlanDiagnostic.executionPermission, 'NOT_EVALUATED');
    assert.equal(experimentalPlanDiagnostic.status, 'INSUFFICIENT_DATA');
    assert.deepEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(original)));
  }
});

test('scanner controller preserves blocked decision and reports no plan', async () => {
  const before = await runManual('BTC/USDT', 'spot', null, false, 'scan');
  const after = await runManual('BTC/USDT', 'spot', null, true, 'scan');
  const { experimentalPlanDiagnostic, ...actual } = after.res.body.data.results[0];
  assert.equal(experimentalPlanDiagnostic.status, 'NO_PLAN');
  assert.equal(experimentalPlanDiagnostic.operational, false);
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(before.res.body.data.results[0])));
});
test('screenshot controller reports insufficient data without granting authority', async () => {
  const result = await runManual('BTC/USDT', 'spot', null, true, 'screenshot');
  assert.equal(result.res.body.data.experimentalPlanDiagnostic.status, 'INSUFFICIENT_DATA');
  assert.equal(result.res.body.data.experimentalPlanDiagnostic.executionPermission, 'NOT_EVALUATED');
});
test('scanner and screenshot HTTP responses carry observational diagnostics only', async () => {
  const scan = await runManual('BTC/USDT', 'spot', null, true, 'scan-http');
  const screenshot = await runManual('BTC/USDT', 'spot', null, true, 'screenshot-http');
  assert.equal(scan.res.code, 200);
  assert.equal(scan.res.body.data.results[0].experimentalPlanDiagnostic.status, 'NO_PLAN');
  assert.equal(screenshot.res.code, 200);
  assert.equal(screenshot.res.body.data.experimentalPlanDiagnostic.status, 'INSUFFICIENT_DATA');
  assert.equal(screenshot.res.body.data.experimentalPlanDiagnostic.operational, false);
});
test('manual HTTP response carries a non-operational timeframe diagnostic', async () => {
  const result = await runManual('BTC/USDT', 'spot', null, true, 'manual-http');
  assert.equal(result.res.code, 200);
  assert.ok(Object.values(result.res.body.data.analyses).every(x => x.experimentalPlanDiagnostic?.operational === false));
});
test('cached manual HTTP response keeps its official decision and adds only a research diagnostic', async () => {
  const original = await runManual('BTC/USDT', 'spot', null, false, 'manual-http', true);
  const observed = await runManual('BTC/USDT', 'spot', null, true, 'manual-http', true);
  const before = original.res.body.data.analyses['15m'];
  const { experimentalPlanDiagnostic, ...after } = observed.res.body.data.analyses['15m'];
  assert.deepEqual(after, before);
  assert.equal(observed.res.body.data.isCached, true);
  assert.equal(experimentalPlanDiagnostic.status, 'NO_PLAN');
  assert.equal(experimentalPlanDiagnostic.operational, false);
});

test('cached manual HTTP separates candle close and timing price from the plan without an inferred quote', async () => {
  const snapshot = { rawSignal:'LONG', analysisPrice:101, price:1000, tradeStrategy:{ plannedEntry:99 },
    finalExecutionDecision:{ status:'WAIT_TRIGGER', isExecutable:false },
    tradePlan:{ entry:{ price:100, zone:{ bottom:98, top:102 } }, stop:{ price:95 },
      targets:[{ price:110, source:'STRUCTURAL_LIQUIDITY' }] } };
  const base = await runManual('BTC/USDT', 'spot', null, false, 'manual-http', true, true, snapshot);
  const observed = await runManual('BTC/USDT', 'spot', null, true, 'manual-http', true, true, snapshot);
  assert.equal(base.res.code, 200);
  assert.equal(observed.res.code, 200);
  const { experimentalPlanDiagnostic, ...official } = observed.res.body.data.analyses['15m'];
  assert.deepEqual(official, base.res.body.data.analyses['15m']);
  const { priceReferences } = experimentalPlanDiagnostic;
  assert.deepEqual([priceReferences.analysisClose, priceReferences.referenceEntry, priceReferences.plannedEntry, priceReferences.currentQuote],
    [101, 100, 99, null]);
  assert.equal(priceReferences.conservativeEntry, 102);
  assert.equal(experimentalPlanDiagnostic.executionPermission, 'NOT_EVALUATED');
});

for (const scenario of [
  { name:'LONG', direction:'LONG', stop:90, target:120, expected:'INSUFFICIENT_DATA' },
  { name:'SHORT', direction:'SHORT', stop:110, target:80, expected:'INSUFFICIENT_DATA' },
  { name:'NO_TRADE', direction:'NO_TRADE', expected:'NO_PLAN' },
  { name:'MISSING', direction:'LONG', expected:'INSUFFICIENT_DATA' },
  { name:'EXPIRED', direction:'LONG', stop:90, target:120, expiry:1, expected:'EXPIRED' },
]) {
  test(`cached manual HTTP preserves ${scenario.name} snapshot and non-operational research result`, async () => {
    const snapshot = { snapshotId:`manual-${scenario.name}`, rawSignal:scenario.direction, score:72,
      finalExecutionDecision:{ status:'BLOCKED', isExecutable:false },
      ...(scenario.stop ? { tradePlan:{ validUntil:scenario.expiry ?? Date.now() + 60000,
        entry:{ price:100 }, stop:{ price:scenario.stop }, targets:[{ price:scenario.target }] } } : {}) };
    const base = await runManual('BTC/USDT', 'spot', null, false, 'manual-http', true, true, snapshot);
    const observed = await runManual('BTC/USDT', 'spot', null, true, 'manual-http', true, true, snapshot);
    assert.equal(base.res.code, 200);
    assert.equal(observed.res.code, 200);
    const { experimentalPlanDiagnostic, ...official } = observed.res.body.data.analyses['15m'];
    assert.deepEqual(official, base.res.body.data.analyses['15m']);
    assert.equal(official.snapshotId, `manual-${scenario.name}`);
    assert.equal(experimentalPlanDiagnostic.status, scenario.expected);
    assert.equal(experimentalPlanDiagnostic.operational, false);
    assert.equal(experimentalPlanDiagnostic.executionPermission, 'NOT_EVALUATED');
  });
}

test('manual browser renders the same cached controller response for five scenarios', { skip:process.env.PHASE2_MANUAL_BROWSER !== '1', timeout:240000 }, async () => {
  const { createServer } = await import('vite');
  const { default:react } = await import('@vitejs/plugin-react-swc');
  const { chromium } = await import('@playwright/test');
  const path = await import('node:path');
  const fs = await import('node:fs/promises');
  const root = process.cwd(), uiRoot = path.join(root, 'audit_results/andros_fase1_validacao_20261108/ui');
  const scenarios = [
    { name:'LONG', direction:'LONG', stop:90, target:120, expected:'INSUFFICIENT_DATA', text:'Dados insuficientes' },
    { name:'SHORT', direction:'SHORT', stop:110, target:80, expected:'INSUFFICIENT_DATA', text:'Dados insuficientes' },
    { name:'NO_TRADE', direction:'NO_TRADE', expected:'NO_PLAN', text:'Sem plano direcional' },
    { name:'MISSING', direction:'LONG', expected:'INSUFFICIENT_DATA', text:'Dados insuficientes' },
    { name:'EXPIRED', direction:'LONG', stop:90, target:120, expiry:1, expected:'EXPIRED', text:'Plano vencido' },
  ];
  const browser = await chromium.launch({ headless:true, args:['--disable-background-networking'] });
  try {
    for (const scenario of scenarios) {
      const snapshot = { snapshotId:`manual-browser-${scenario.name}`, rawSignal:scenario.direction, score:72,
        finalExecutionDecision:{ status:'BLOCKED', isExecutable:false },
        ...(scenario.stop ? { tradePlan:{ validUntil:scenario.expiry ?? Date.now()+60000, entry:{ price:100 },
          stop:{ price:scenario.stop }, targets:[{ price:scenario.target }] } } : {}) };
      await runManual('BTC/USDT', 'spot', null, true, 'manual-http', true, true, snapshot, async (port) => {
        const ui = await createServer({ configFile:false, root:uiRoot, envDir:uiRoot, envPrefix:'ANDROS_ISOLATED_AUDIT_', logLevel:'silent',
          cacheDir:path.join(uiRoot, `manual-phase2-cache-${process.pid}`), plugins:[react()],
          resolve:{ alias:[{ find:'@/context/AuthContext', replacement:path.join(uiRoot, 'auth-fixture.ts') }, { find:'@', replacement:path.join(root, 'src') }] },
          server:{ host:'127.0.0.1', port:0, hmr:false, fs:{ allow:[root] }, proxy:{ '/api/manual':{ target:`http://127.0.0.1:${port}`, rewrite:p => p.replace(/^\/api/, '') } } } });
        try {
          await ui.listen();
          const origin = `http://127.0.0.1:${ui.httpServer.address().port}`;
          for (const width of scenario.name === 'NO_TRADE' ? [390, 1440] : [390]) {
            const context = await browser.newContext({ viewport:{ width, height:844 } });
            try {
              await context.routeWebSocket('**/*', socket => socket.close());
              await context.route('**/*', request => {
                const url = new URL(request.request().url());
                if (url.origin !== origin || (url.pathname.startsWith('/api/') && url.pathname !== '/api/manual')) return request.abort();
                return request.continue();
              });
              const page = await context.newPage();
              const received = page.waitForResponse(r => new URL(r.url()).pathname === '/api/manual' && r.status() === 200);
              await page.goto(`${origin}/manual-phase2.html`, { waitUntil:'domcontentloaded' });
              const response = await received, body = await response.json();
              assert.equal(body.data.analyses['15m'].snapshotId, snapshot.snapshotId);
              assert.equal(body.data.analyses['15m'].experimentalPlanDiagnostic.status, scenario.expected);
              await page.getByTestId('snapshot-id').waitFor();
              assert.equal(await page.getByTestId('snapshot-id').innerText(), snapshot.snapshotId);
              const panel = page.getByRole('region', { name:'Diagnóstico experimental do plano' });
              await panel.waitFor();
              assert.match(await panel.innerText(), new RegExp(scenario.text));
              assert.match(await panel.innerText(), /Nao autoriza entrada/);
              assert.equal(await panel.locator('button').count(), 0);
              await fs.writeFile(`audit_results/andros_fase1_validacao_20261108/manual_phase2_${process.pid}_${scenario.name}_${width}.png`, await page.screenshot({ fullPage:true }), { flag:'wx' });
            } finally { await context.close(); }
          }
        } finally { await ui.close(); }
      });
    }
  } finally { await browser.close(); }
});

test('autoscan and screenshot real routes deliver research diagnostics to React', { skip:process.env.PHASE2_CONSUMERS_BROWSER !== '1', timeout:300000 }, async () => {
  const { createServer } = await import('vite');
  const { default:react } = await import('@vitejs/plugin-react-swc');
  const { chromium } = await import('@playwright/test');
  const path = await import('node:path');
  const fs = await import('node:fs/promises');
  const root = process.cwd(), uiRoot = path.join(root, 'audit_results/andros_fase1_validacao_20261108/ui');
  const scenarios = [
    { name:'autoscan-plan', route:'auto-signals-browser', view:'autoscan', enabled:true, id:'http-btc', time:'2026-01-01T00:00:00.000Z', status:'INSUFFICIENT_DATA', text:'Dados insuficientes' },
    { name:'autoscan-missing', route:'auto-signals-browser', view:'autoscan', enabled:true, id:'autoscan-missing', time:'2026-01-01T00:00:00.000Z', status:'INSUFFICIENT_DATA', text:'Dados insuficientes', item:{ id:'autoscan-missing', entry:null, stopLoss:null, takeProfit1:null } },
    { name:'autoscan-off', route:'auto-signals-browser', view:'autoscan', enabled:false, id:'http-btc', time:'2026-01-01T00:00:00.000Z' },
    { name:'image-plan', route:'screenshot-verified-browser', view:'screenshot', enabled:true, id:'image-plan', time:'2026-01-01T00:00:00.000Z', status:'EXPIRED', text:'Plano vencido', verified:true },
    { name:'image-no-price', route:'screenshot-browser', view:'screenshot', enabled:true, id:'image-no-price', time:'2026-01-01T00:00:00.000Z', status:'INSUFFICIENT_DATA', text:'Dados insuficientes' },
    { name:'image-off', route:'screenshot-browser', view:'screenshot', enabled:false, id:'image-no-price', time:'2026-01-01T00:00:00.000Z' },
  ];
  const browser = await chromium.launch({ headless:true, args:['--disable-background-networking', '--disable-gpu', '--no-proxy-server', '--host-resolver-rules=MAP phase2.trycloudflare.com 127.0.0.1'] });
  try {
    for (const scenario of scenarios) {
      await runManual('BTC/USDT', 'spot', null, scenario.enabled, scenario.route, false, true, scenario.item, async (port) => {
        const ui = await createServer({ configFile:false, root:uiRoot, envDir:uiRoot, envPrefix:'ANDROS_ISOLATED_AUDIT_', logLevel:'silent',
          cacheDir:path.join(uiRoot, `consumers-phase2-cache-${process.pid}`), plugins:[react()],
          resolve:{ alias:[{ find:'@/context/AuthContext', replacement:path.join(uiRoot, 'phase2-consumers-auth.ts') },
            { find:'@/lib/firebase', replacement:path.join(uiRoot, 'phase2-firebase-fixture.ts') },
            { find:'@/lib/auth-api', replacement:path.join(uiRoot, 'phase2-consumers-auth-api.ts') }, { find:'@', replacement:path.join(root, 'src') }] },
          server:{ host:'127.0.0.1', allowedHosts:['phase2.trycloudflare.com'], port:0, hmr:false, fs:{ allow:[root] }, proxy:{ '/api':`http://127.0.0.1:${port}` } } });
        try {
          await ui.listen();
          const origin = `http://phase2.trycloudflare.com:${ui.httpServer.address().port}`;
          const context = await browser.newContext({ viewport:{ width:390, height:844 } });
          try {
            const attemptedOrders = [];
            await context.addInitScript(() => {
              localStorage.setItem('auth_token', 'isolated-fixture-token');
              const original = window.fetch.bind(window);
              window.fetch = async (...args) => {
                const response = await original(...args);
                const url = new URL(typeof args[0] === 'string' ? args[0] : args[0] instanceof URL ? args[0].href : args[0].url, location.href);
                if (response.ok && ['/api/market/auto-signals', '/api/market/chart-screenshot'].includes(url.pathname)) {
                  const body = await response.clone().json(), item = body.data?.signals?.[0] || body.data;
                  document.documentElement.dataset.fixtureId = String(item?.snapshotId || item?.id || '');
                  document.documentElement.dataset.fixtureTime = String(item?.snapshotTime || item?.detectedAt || '');
                }
                return response;
              };
            });
            await context.routeWebSocket('**/*', socket => socket.close());
            await context.route('**/*', request => {
              const url = new URL(request.request().url());
              if (/\/execute(?:-manual)?(?:\/|$)|\/orders?(?:\/|$)/i.test(url.pathname)) attemptedOrders.push(url.pathname);
              const allowed = ['/api/market/auto-signals', '/api/market/chart-screenshot'];
              if (url.origin !== origin || (url.pathname.startsWith('/api/') && !allowed.includes(url.pathname))) return request.abort();
              return request.continue();
            });
            const page = await context.newPage(), errors = [];
            page.on('pageerror', error => errors.push(error.message));
            const endpoint = scenario.view === 'autoscan' ? '/api/market/auto-signals' : '/api/market/chart-screenshot';
            const received = page.waitForResponse(r => new URL(r.url()).pathname === endpoint && r.status() === 200, { timeout:30000 });
            await page.goto(`${origin}/phase2-consumers.html?view=${scenario.view}`, { waitUntil:'domcontentloaded' });
            if (scenario.view === 'screenshot') {
              await page.locator('input[type=file]').setInputFiles({ name:'fixture.png', mimeType:'image/png', buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64') });
              await page.getByAltText('Captura do gráfico').waitFor();
              if (scenario.verified) {
                await page.getByPlaceholder('Ativo opcional: BTC, SOL, WIF...').fill('BTC/USDT');
                await page.getByLabel('Corretora do print').selectOption('binance');
                await page.getByLabel('Mercado do print').selectOption('spot');
              }
              await page.getByRole('button', { name:/analisar print/i }).click();
            }
            const response = await received, body = await response.json();
            const item = scenario.view === 'autoscan' ? body.data.signals[0] : body.data;
            assert.equal(item.snapshotId || item.id, scenario.id);
            assert.equal(item.snapshotTime || item.detectedAt, scenario.time);
            await page.waitForFunction(({ id, time }) => document.documentElement.dataset.fixtureId === id && document.documentElement.dataset.fixtureTime === time, { id:scenario.id, time:scenario.time });
            if (scenario.view === 'autoscan') await page.getByText('BTC/USDT', { exact:true }).first().waitFor();
            else await page.getByText('NEUTRO', { exact:true }).first().waitFor();
            const panel = page.getByRole('region', { name:'Diagnóstico experimental do plano' });
            if (scenario.enabled) {
              assert.equal(item.experimentalPlanDiagnostic.status, scenario.status);
              assert.equal(item.experimentalPlanDiagnostic.operational, false);
              assert.equal(item.experimentalPlanDiagnostic.executionPermission, 'NOT_EVALUATED');
              await panel.waitFor();
              assert.match(await panel.innerText(), new RegExp(scenario.text));
              assert.match(await panel.innerText(), /Nao autoriza entrada/);
              assert.equal(await panel.locator('button').count(), 0);
            } else {
              assert.equal(item.experimentalPlanDiagnostic, undefined);
              await page.waitForTimeout(300);
              assert.equal(await panel.count(), 0);
            }
            assert.deepEqual(errors, []);
            assert.deepEqual(attemptedOrders, []);
            await page.evaluate(() => document.fonts.ready);
            await page.waitForTimeout(800);
            if (scenario.enabled) {
              await panel.scrollIntoViewIfNeeded();
              await fs.writeFile(`audit_results/andros_fase1_validacao_20261108/consumers_phase2_${process.pid}_${scenario.name}_panel.png`, await panel.screenshot({ animations:'disabled' }), { flag:'wx' });
            }
            await fs.writeFile(`audit_results/andros_fase1_validacao_20261108/consumers_phase2_${process.pid}_${scenario.name}.png`, await page.screenshot({ fullPage:true, animations:'disabled' }), { flag:'wx' });
          } finally { await context.close(); }
        } finally { await ui.close(); }
      });
    }
  } finally { await browser.close(); }
});
test('screenshot HTTP uses verified closed candles for expired plan without authorization', async () => {
  const result = await runManual('BTC/USDT', 'spot', null, true, 'screenshot-verified-http');
  assert.equal(result.res.code, 200);
  assert.equal(result.res.body.data.apiValidation.available, true);
  assert.equal(result.res.body.data.experimentalPlanDiagnostic.status, 'EXPIRED');
  assert.equal(result.res.body.data.experimentalPlanDiagnostic.executionPermission, 'NOT_EVALUATED');
});
test('auto-signals HTTP includes the observational diagnostic only for admin in research mode', async () => {
  const prices = { entryRange:{ low:98, high:102, source:'technical_zone' } };
  const admin = await runManual('BTC/USDT', 'spot', null, true, 'auto-signals-http', false, true, prices);
  assert.equal(admin.res.code, 200);
  assert.ok(Array.isArray(admin.res.body.data?.signals), JSON.stringify(admin.res.body));
  const diagnostic = admin.res.body.data.signals[0].experimentalPlanDiagnostic;
  assert.equal(diagnostic.status, 'INSUFFICIENT_DATA');
  assert.equal(diagnostic.operational, false);
  assert.equal(diagnostic.executionPermission, 'NOT_EVALUATED');
  assert.deepEqual(diagnostic.priceReferences.entryRange, prices.entryRange);
  assert.equal(diagnostic.priceReferences.conservativeEntry, 102);
  assert.equal(diagnostic.priceReferences.currentQuote, null);
  assert.equal(diagnostic.priceReferences.analysisClose, null);

  const viewer = await runManual('BTC/USDT', 'spot', null, true, 'auto-signals-http', false, false);
  assert.equal(viewer.res.code, 200);
  assert.equal(viewer.res.body.data.signals[0].experimentalPlanDiagnostic, undefined);

  const flagsOff = await runManual('BTC/USDT', 'spot', null, false, 'auto-signals-http');
  assert.equal(flagsOff.res.code, 200);
  assert.equal(flagsOff.res.body.data.signals[0].experimentalPlanDiagnostic, undefined);
});
test('autoscan and screenshot HTTP preserve official fields with research flag off or on', async () => {
  const stable = { technicalValidUntil:4102444800000 };
  const off = await runManual('BTC/USDT', 'spot', null, false, 'auto-signals-http', false, true, stable);
  const on = await runManual('BTC/USDT', 'spot', null, true, 'auto-signals-http', false, true, stable);
  const { experimentalPlanDiagnostic, ...original } = on.res.body.data.signals[0];
  assert.ok(experimentalPlanDiagnostic);
  assert.deepEqual(original, off.res.body.data.signals[0]);

  const imageOff = await runManual('BTC/USDT', 'spot', null, false, 'screenshot-http');
  const imageOn = await runManual('BTC/USDT', 'spot', null, true, 'screenshot-http');
  const { experimentalPlanDiagnostic: imageDiagnostic, ...originalImage } = imageOn.res.body.data;
  assert.equal(imageDiagnostic.status, 'INSUFFICIENT_DATA');
  assert.deepEqual(originalImage, imageOff.res.body.data);
});
test('non-admin HTTP responses do not expose research diagnostics', async () => {
  const scan = await runManual('BTC/USDT', 'spot', null, true, 'scan-http', false, false);
  const screenshot = await runManual('BTC/USDT', 'spot', null, true, 'screenshot-http', false, false);
  const manual = await runManual('BTC/USDT', 'spot', null, true, 'manual-http', false, false);
  assert.equal(scan.res.body.data.results[0].experimentalPlanDiagnostic, undefined);
  assert.equal(screenshot.res.body.data.experimentalPlanDiagnostic, undefined);
  assert.ok(Object.values(manual.res.body.data.analyses).every(x => x.experimentalPlanDiagnostic === undefined));
});

test('locked feed preserves the revalidation warning without exposing plan details', async () => {
  const { res } = await runManual('BTC/USDT', 'spot', null, false, 'auto-signals-http', false, false,
    { readyToTrade: false, revalidationRequired: true, technicalEligibility: 'NOT_CONFIRMED' }, null, { unlockedSignals: [] });
  assert.equal(res.code, 200);
  const item = res.body.data.signals[0];
  assert.equal(item.isLocked, true);
  assert.equal(item.revalidationRequired, true);
  assert.equal(item.entry, null);
  assert.equal(item.stopLoss, null);
  assert.equal(item.takeProfit1, null);
});

test('non-USDT manual analysis uses exact isolated source and not the shared USDT client', async () => {
  const { res, calls } = await runManual('ETH/BTC');
  assert.equal(res.code, 200); assert.equal(res.body.data.symbol, 'ETH/BTC'); assert.equal(res.body.data.exchangeSource, 'binance');
  assert.equal(calls.filter(c => c[0] === 'publicTicker').length, 1);
  assert.equal(calls.filter(c => c[0] === 'publicCandles').length, 7);
  assert.equal(calls.some(c => c[0] === 'sharedTicker' || c[0] === 'sharedCandles'), false);
  assert.ok(calls.filter(c => c[0] === 'publicCandles').every(c => c[1] === 'ETH/BTC'));
  assert.equal(calls.some(c => c[0] === 'record'), false);
  for (const analysis of Object.values(res.body.data.analyses)) {
    assert.equal(analysis.rawSignal, 'LONG');
    assert.equal(analysis.isExecutable, false);
    assert.equal(analysis.scoutReady, false);
    assert.equal(analysis.manualEntryVerdict.entryNow, false);
    assert.equal(analysis.finalExecutionDecision.isExecutable, false);
    assert.equal(analysis.finalExecutionDecision.fullAuthorized, false);
    assert.equal(analysis.finalExecutionDecision.scoutAuthorized, false);
    assert.ok(analysis.executionBlockers.includes('ISOLATED_MARKET_OBSERVATION_ONLY'));
  }
  for (const summary of Object.values(res.body.data.summary)) {
    assert.equal(summary.direction, 'LONG');
    assert.equal(summary.isExecutable, false);
    assert.equal(summary.blocked, true);
    assert.match(summary.displaySignal, /NAO LIBERADA/);
  }
});
test('USDT manual analysis retains the original shared client', async () => {
  const { res, calls } = await runManual('BTC/USDT');
  assert.equal(res.code, 200); assert.equal(calls.some(c => c[0] === 'publicTicker' || c[0] === 'publicCandles'), false);
  assert.equal(calls.filter(c => c[0] === 'sharedCandles').length, 7);
  assert.equal(calls.some(c => c[0] === 'record'), true);
  assert.ok(Object.values(res.body.data.analyses).every(a => a.isExecutable === true));
});
test('manual futures analysis preserves the requested settlement identity', async () => {
  const { res, calls } = await runManual('BTC/USDT:BTC', 'futures');
  assert.equal(res.code, 200); assert.equal(res.body.data.symbol, 'BTC/USDT:BTC');
  assert.ok(calls.filter(c => c[0] === 'publicCandles').every(c => c[1] === 'BTC/USDT:BTC'));
});
test('an explicit standard futures contract is not replaced by another symbol', async () => {
  const { res, calls } = await runManual('BTC/USDT:USDT', 'futures');
  assert.equal(res.code, 200); assert.equal(res.body.data.symbol, 'BTC/USDT:USDT');
  assert.deepEqual(calls.filter(c => c[0] === 'sharedTicker'), [['sharedTicker', 'BTC/USDT:USDT']]);
});
test('spot cannot silently reinterpret a futures settlement as another pair', async () => {
  const { res, calls } = await runManual('BTC/USDT:BTC', 'spot');
  assert.equal(res.code, 400); assert.equal(calls.some(c => c[0].includes('Ticker') || c[0].includes('Candles')), false);
});
test('chart requests only the explicitly selected exchange', async () => {
  const { res, calls } = await runManual('ETH-BTC', 'spot', { exchange: 'bybit', timeframe: '15m' });
  assert.equal(res.code, 200); assert.deepEqual(calls.filter(c => c[0] === 'chartCandles'), [['chartCandles', 'ETH/BTC', '15m', 'bybit', 'spot']]);
});
test('chart does not silently fall back when an explicit exchange is empty', async () => {
  const { calls } = await runManual('ETH-BTC', 'spot', { exchange: 'binance', timeframe: '15m' });
  assert.deepEqual(calls.filter(c => c[0] === 'chartCandles'), [['chartCandles', 'ETH/BTC', '15m', 'binance', 'spot']]);
});
test('chart without an explicit source retains the existing fallback', async () => {
  const { calls } = await runManual('ETH-BTC', 'spot', { timeframe: '15m' });
  assert.deepEqual(calls.filter(c => c[0] === 'chartCandles').map(c => c[3]), ['binance', 'bybit']);
});
