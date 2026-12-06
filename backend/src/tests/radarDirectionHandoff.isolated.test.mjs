import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { buildOpportunityId, buildRadarIdentity, buildRadarSnapshotId, buildInitialRadarThesis, normalizeRadarExchange, recoverDuplicateRadarCreate, hasConflictingRadarDirection } from '../services/scanner/radarIdentity.js';
import { attachRadarObservation, buildOfficialRadarDecision } from '../services/scanner/radarDecisionBoundary.js';
import { normalizeRadarDetailList } from '../services/analysis/radarObservationChart.js';

async function createService(existing, duplicateWinner = null, hooks = {}) {
  const writes = [];
  let reads = 0;
  const Radar = { findOne: async () => (++reads === 1 ? existing : duplicateWinner || existing), countDocuments: async () => 0,
    create: async () => { throw Object.assign(new Error('duplicate'), { code: 11000 }); },
    updateOne: async (...args) => { writes.push(args); return { modifiedCount: 1 }; } };
  const empty = () => ({});
  const plan = analysis => ({ direction: analysis.rawSignal, state: 'WATCHING', executionMode: 'WATCH',
    levels: {}, route: {}, routeEvidence: {}, readyToExecute: false, scoutReady: false });
  const frozen = entry => entry?.frozen15mThesis || null;
  const globals = {
    Radar, Trade: {}, logger: { info() {}, warn() {}, error() {} }, analyzeAsset: empty, authorizeTriggeredExecution: empty,
    exchange: { normalizeSymbol: s => s, hasMarket: () => true }, isObservationOnly: () => true,
    binanceExecutor: { executeTrade: () => { throw new Error('EXECUTION_FORBIDDEN'); } }, Settings: {}, riskGuard: { getConfig: () => ({}) },
    buildHybridTriggerDecision: empty, detectRegimeMicroTrigger: empty, buildExecutionWatcherDecision: plan,
    translateDecisionReason: value => value, applyRegimeExecutionPlanToSignal: empty,
    promoteReversalFormationForRadar: x => x, hasActionableRadarThesis: () => false,
    isStaleUnqualifiedRadarEntry: () => false, selectWatcherQueue: () => [],
    buildOpportunityQualityFields: () => ({}), evaluateQualityExecutionGate: () => ({ allowed: false }),
    rankOpportunityQuality: () => ({ score: 80, executionAllowed: true }),
    auditOpportunityProgress: empty, recordSignal: empty, buildAutoSignalExecutionContract: empty,
    recordNexusRadarDetection: empty, buildOpportunityId, buildRadarIdentity, buildRadarSnapshotId,
    buildInitialRadarThesis, normalizeRadarExchange, recoverDuplicateRadarCreate, hasConflictingRadarDirection, attachRadarObservation,
    createRadarObservationChartForAnalysis: () => null, normalizeRadarDetailList,
    buildOfficialRadarDecision, collectCryptoDeepData: empty, refreshRadarShadowSnapshot: data => data,
    persistRadarMovement: empty, persistFreshRadarMovement: empty, persistRadarStageObservation: empty,
    observeRadarTrigger: empty, createRadarObservationQueue: () => ({ schedule() {} }),
    applyFrozen15mThesisToAnalysis: empty, applyFrozen15mThesisToExecutionPlan: empty,
    buildFrozen15mExecutionSignal: empty, buildFrozen15mThesis: ({ analysis }) => ({ direction: analysis.rawSignal }),
    getLatestClosedCandleCloseTime: empty, getFrozen15mThesis: frozen, hasFrozen15mThesis: Boolean,
    FUTURES_ANALYSIS_TIMEFRAME: '15m', FUTURES_TRIGGER_TIMEFRAME: '5m',
    isFutures15m5mShadowOnlyEnabled: () => true, isFuturesMarket: market => market === 'futures',
    buildPullbackReentryShadowSnapshot: empty, recordPullbackReentryShadowSnapshot: empty,
    process: { env: { NEXUS_PULLBACK_REENTRY_SHADOW_ENABLED: 'false' } }, console, Date, setTimeout, clearTimeout
  };
  Object.assign(globals, hooks);
  const source = fs.readFileSync(new URL('../services/scanner/radarService.js', import.meta.url), 'utf8')
    .replace(/^import\s+[\s\S]*?\s+from\s+['"][^'"]+['"];\s*/gm, '');
  const mod = new vm.SourceTextModule(source, { context: vm.createContext(globals) });
  await mod.link(() => { throw new Error('UNEXPECTED_IMPORT'); });
  await mod.evaluate();
  return { service: new mod.namespace.RadarService(), writes };
}

test('radar watcher forwards collector provenance to the official engine before any handoff', async () => {
  const { createIsolatedEngine, ISOLATED_OPTIONS } = await import('../../../tools/quant-lab/isolatedEngine.mjs');
  const { collectCryptoDeepData, clearScannerDeepDataCache } = await import('../services/scanner/scannerDeepDataCollector.js');
  const path = 'backend/src/services/analysis/index.js';
  const engine = await createIsolatedEngine({ overrides: { [path]: `${fs.readFileSync(path, 'utf8')}\nexport { registerCollectorCandles } from './candleProvenance.js';\n` } });
  const durations = { '5m': 300000, '15m': 900000, '1h': 3600000, '4h': 14400000, '1d': 86400000, '1w': 604800000 };
  for (const mode of ['verified', 'copy', 'serialized', 'wrong_tf', 'wrong_exchange', 'wrong_market', 'wrong_symbol',
    'open', 'future', 'late', 'stale', 'missing_optional']) {
    clearScannerDeepDataCache();
    let observed = null;
    const exchange = {
      normalizeSymbol: s => s, hasMarket: () => true,
      fetchTicker: async () => ({ last: 120, quoteVolume: 100000 }),
      fetchOHLCV: async (symbol, tf, _limit, source, marketType) => {
        if (mode === 'missing_optional' && tf === '1w') return [];
        const duration = durations[tf], end = Math.floor(Date.now() / duration) * duration - (mode === 'stale' && tf === '15m' ? 3 * duration : 0), count = tf === '1w' ? 52 : 206;
        const bars = Array.from({ length: count }, (_, i) => {
          const close = 100 + i / 10 + Math.sin(i / 3);
          return { time: end - (count - i) * duration, openTime: end - (count - i) * duration,
            closeTime: end - (count - i - 1) * duration, isClosed: true,
            open: close - 0.1, high: close + 0.4, low: close - 0.4, close, volume: 10 + i % 5 };
        });
        if ((mode === 'open' || mode === 'future') && tf === '15m') {
          bars.push({ ...bars.at(-1), time: end, openTime: end, closeTime: end + duration, isClosed: mode === 'future' });
        }
        const receivedAt = Date.now();
        engine.registerCollectorCandles(bars, { exchange: mode === 'wrong_exchange' && tf === '15m' ? 'bybit' : source,
          marketType: mode === 'wrong_market' && tf === '15m' ? 'spot' : marketType,
          symbol: mode === 'wrong_symbol' && tf === '15m' ? 'ETH/USDT' : symbol,
          timeframe: mode === 'wrong_tf' && tf === '15m' ? '1h' : tf,
          source: 'controlled_fixture', requestedAt: receivedAt - 1, receivedAt: mode === 'late' && tf === '15m' ? receivedAt + 10000 : receivedAt });
        return mode === 'copy' ? [...bars] : mode === 'serialized' ? JSON.parse(JSON.stringify(bars)) : bars;
      },
      fetchDerivatives: async () => ({}), fetchAggressorFlow: async () => ({}),
      getClient: () => ({ fetchOrderBook: async () => ({ bids: [[99, 1]], asks: [[101, 1]] }) })
    };
    const { service } = await createService(null, null, { exchange, collectCryptoDeepData,
      analyzeAsset: async (symbol, data, source, market, tf) => {
        observed = await engine.analyzeAsset(symbol, { ...data, replayDecisionTime: Date.now() + 100 }, source, market, tf, ISOLATED_OPTIONS);
        throw new Error('CONTROLLED_STOP_BEFORE_HANDOFF');
      } });
    await service.processRadarEntry({ _id: 'mock', symbol: 'BTC/USDT', marketType: 'futures', data: {} }, 'watcher');
    assert.ok(observed, 'official analysis should be reached');
    assert.equal(observed.inputDataQuality.timeframes['15m'].identityStatus,
      ['copy', 'serialized'].includes(mode) ? 'UNKNOWN' : mode.startsWith('wrong_') ? 'MISMATCH' : 'VERIFIED', mode);
    if (!['verified', 'open', 'missing_optional'].includes(mode)) assert.equal(observed.dataQualityGate.executionAllowed, false, mode);
    if (mode === 'open') assert.equal(observed.inputDataQuality.timeframes['15m'].count, 206);
  }
  clearScannerDeepDataCache();
});

test('corrida de criacao em direcao oposta nao relata tese como atualizada', async () => {
  const winner = { _id: 'r1', signal: 'LONG', firstDetectedSignal: 'LONG', opportunityId: 'winner' };
  const { service, writes } = await createService(null, winner);
  const result = await service.addToRadar({ symbol: 'BTC/USDT', marketType: 'futures', exchange: 'binance',
    rawSignal: 'SHORT', score100: 80, analysisPrice: 100 });
  assert.equal(result.reason, 'RADAR_DIRECTION_CONFLICT', result.error);
  assert.equal(result.tracked, false);
  assert.equal(writes.length, 0);
});

for (const [before, after] of [['LONG', 'SHORT'], ['SHORT', 'LONG']]) {
  test(`tese ${before} nao deve ser reutilizada para ${after}`, async () => {
    const entry = { _id: 'r1', exchange: 'binance', symbol: 'BTC/USDT', marketType: 'futures',
      signal: before, firstDetectedSignal: before, opportunityId: 'old-opportunity', firstDetectedAt: new Date('2026-01-01'),
      initialThesis: { direction: before }, frozen15mThesis: { direction: before }, data: {} };
    const { service, writes } = await createService(entry);
    const result = await service.addToRadar({ symbol: entry.symbol, marketType: 'futures', exchange: 'binance',
      rawSignal: after, score100: 80, analysisPrice: 100 });
    assert.equal(result.reason, 'RADAR_DIRECTION_CONFLICT');
    assert.equal(result.tracked, false);
    assert.equal(writes.length, 0, 'tese anterior nao pode ser sobrescrita');
  });
}

test('tese alinhada continua atualizavel', async () => {
  const entry = { _id: 'r1', exchange: 'binance', symbol: 'BTC/USDT', marketType: 'futures',
    signal: 'LONG', firstDetectedSignal: 'LONG', opportunityId: 'old-opportunity', firstDetectedAt: new Date('2026-01-01'),
    initialThesis: { direction: 'LONG' }, frozen15mThesis: { direction: 'LONG' }, data: {} };
  const { service, writes } = await createService(entry);
  const result = await service.addToRadar({ symbol: entry.symbol, marketType: 'futures', exchange: 'binance',
    rawSignal: 'LONG', score100: 80, analysisPrice: 100 });
  assert.equal(result.status, 'UPDATED', result.error);
  assert.equal(writes.length, 1);
  assert.equal(result.opportunityId, 'old-opportunity');
  assert.equal(writes[0][1].signal, 'LONG');
});

test('Radar handoff survives non-array chart details without changing its decision', async () => {
  const entry = { _id: 'r1', exchange: 'binance', symbol: 'BTC/USDT', marketType: 'futures',
    signal: 'LONG', firstDetectedSignal: 'LONG', opportunityId: 'old-opportunity', firstDetectedAt: new Date('2026-01-01'),
    initialThesis: { direction: 'LONG' }, frozen15mThesis: { direction: 'LONG' }, data: {} };
  const { service, writes } = await createService(entry, null, { buildExecutionWatcherDecision: analysis => ({
    direction: analysis.rawSignal, state: 'WATCHING', executionMode: 'WATCH', levels: {}, route: {}, routeEvidence: {},
    readyToExecute: false, scoutReady: false, displayReasons: { reason: 'waiting' }, blockers: 'not-ready', reasons: 'waiting' }) });
  const result = await service.addToRadar({ symbol: entry.symbol, marketType: 'futures', exchange: 'binance',
    rawSignal: 'LONG', score100: 80, analysisPrice: 100 });
  assert.equal(result.status, 'UPDATED', result.error);
  assert.equal(writes[0][1].signal, 'LONG');
});

for (const [name, entry, direction, expected] of [
  ['direcao atual contraria', { signal: 'SHORT' }, 'LONG', true],
  ['tese inicial contraria', { signal: 'NO_TRADE', initialThesis: { direction: 'SHORT' } }, 'LONG', true],
  ['tese congelada contraria', { signal: 'LONG', frozen15mThesis: { direction: 'SHORT' } }, 'LONG', true],
  ['tese congelada legada contraria', { data: { frozen15mThesis: { direction: 'SHORT' } } }, 'LONG', true],
  ['dados legados sem direcao', { signal: 'NO_TRADE' }, 'LONG', false],
  ['mesma direcao minuscula', { signal: 'long' }, 'LONG', false],
  ['nova direcao ausente', { signal: 'LONG' }, 'NO_TRADE', false],
  ['spot oposto', { signal: 'SHORT', marketType: 'spot' }, 'LONG', true]
]) test(`deteccao de conflito: ${name}`, () => assert.equal(hasConflictingRadarDirection(entry, direction), expected));
