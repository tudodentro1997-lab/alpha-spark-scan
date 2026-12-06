// No production import except the pure safety policy. Every IO dependency is mocked.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as safety from '../services/executionSafety.js';
import * as durable from '../services/execution/durableOrderCoordinator.js';
import * as executionDecision from '../services/analysis/executionDecision.js';
import * as operationalRiskPolicy from '../services/operationalRiskPolicy.js';
import { createMockReservationStore } from './nexusExecutionStore.mock.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const output = path.join(root, 'audit_results/andros_lifecycle_2026_10_29/regressions');
const sources = ['backend/src/services/executionSafety.js', 'backend/src/services/binanceExecutor.js', 'backend/src/services/TradeMonitorEngine.js',
  'backend/src/services/exchange/BaseExchangeAdapter.js', 'backend/src/services/exchange/BinanceAdapter.js',
  'backend/src/services/exchange/ExchangeRegistry.js', 'backend/src/services/exchange/PaperExchangeAdapter.js', 'backend/src/services/telegramService.js'];
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
const before = Object.fromEntries(sources.map(file => [file, hash(file)]));
const results = [];
const logger = { info() {}, warn() {}, error() {}, debug() {} };
const forbidden = () => { throw new Error('UNMOCKED_IO_FORBIDDEN'); };
const query = value => ({ sort() { return this; }, limit() { return this; }, catch(reject) { return Promise.resolve(value).catch(reject); }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });
async function load(file, deps) {
  const context = vm.createContext({ Date, console: logger, process: { env: { NODE_ENV: 'test' }, argv: [] }, fetch: forbidden, setTimeout: forbidden, setInterval: forbidden });
  const cache = new Map();
  const linker = spec => {
    if (!(spec in deps)) throw new Error(`UNMOCKED_IMPORT: ${spec}`);
    if (!cache.has(spec)) cache.set(spec, new vm.SyntheticModule(Object.keys(deps[spec]), function () {
      for (const [key, value] of Object.entries(deps[spec])) this.setExport(key, value);
    }, { context }));
    return cache.get(spec);
  };
  const module = new vm.SourceTextModule(fs.readFileSync(path.join(root, file), 'utf8'), { context, identifier: file });
  await module.link(linker);
  await module.evaluate();
  return module.namespace;
}
const position = (amount = 1, extra = {}) => ({ symbol: 'BTC/USDT', contracts: amount, side: 'long', entryPrice: 100, ...extra });
const stop = (extra = {}) => ({ id: 'sl', type: 'STOP_MARKET', side: 'sell', stopPrice: 98, amount: 1, status: 'open', reduceOnly: true, ...extra });
const trade = (extra = {}) => ({ _id: 'trade1', symbol: 'BTC/USDT', type: 'LONG', side: 'buy', mode: 'REAL', marketType: 'futures', status: 'OPEN', amount: 1, entryPrice: 100,
  stopLoss: 98, takeProfit: 104, takeProfit2: 108, takeProfit3: 112, monitor: {}, timestamp: new Date(), markModified() {}, save: async () => {}, ...extra });
async function fixture(options = {}) {
  const events = [], filters = [], outcomes = [], documents = [];
  const reservationStore = options.reservationStore || createMockReservationStore();
  const coordinator = new durable.DurableOrderCoordinator(reservationStore);
  let currentTrade = options.trades?.[0] || null;
  let physicalAmount = options.amount ?? (options.entryPipeline ? 0 : 1);
  let marginMode, leverage;
  const client = { id: 'binance', fetchPositions: async () => [position(physicalAmount)], fetchBalance: async () => ({ total: { USDT: 1000 }, free: { USDT: 1000 } }),
    fetchTicker: async () => ({ last: 100, bid: 99.99, ask: 100.01 }), fetchOpenOrders: async () => [],
    fetchOrder: async id => (await client.fetchOpenOrders()).find(order => order.id === id) || null,
    setMarginMode: async value => { marginMode = value; events.push('account-margin'); },
    setLeverage: async value => { leverage = value; events.push('account-leverage'); },
    fetchMarginMode: async symbol => ({ symbol, marginMode }),
    fetchLeverage: async symbol => ({ symbol, marginMode, longLeverage: leverage, shortLeverage: leverage }),
    fetchOrderBook: async () => ({ bids: [[99.99, 10000]], asks: [[100.01, 10000]] }),
    amountToPrecision: (_symbol, amount) => String(amount), priceToPrecision: (_symbol, price) => String(price),
    has: { cancelAllOrders: true }, cancelAllOrders: async () => events.push('cancel'),
    createMarketOrder: async (_symbol, _side, requested) => {
      events.push('order');
      if (options.timeout) throw new Error('MOCK_TIMEOUT');
      const filled = options.fill ?? requested;
      physicalAmount -= filled;
      return { id: 'exit1', filled, status: options.orderStatus || 'closed' };
    } };
  const Trade = { find: filter => { filters.push(filter); return query((options.trades || []).filter(row => filter.status !== 'CLOSED' || row.status === 'CLOSED')); },
    findOne: filter => {
      filters.push(filter);
      if (!currentTrade && !options.entryPipeline && filter.exchange && filter.symbol && filter.mode === 'REAL') currentTrade = trade();
      return query(filter._id ? currentTrade : (options.existing || (!options.entryPipeline && filter.exchange && filter.symbol && filter.mode === 'REAL' ? currentTrade : null)));
    },
    create: async data => {
      if (options.failTradeCreate) throw new Error('TRADE_CREATE_FAILED');
      documents.push(data); events.push('trade-create');
      currentTrade = { ...data, _id: 'synthetic-entry', markModified() {}, save: async () => { events.push('trade-save'); if (options.failTradeSaveAfterOrder && events.includes('entry-order')) throw new Error('TRADE_SAVE_AFTER_ACCEPT_FAILED'); } };
      return currentTrade;
    } };
  const exchange = { getActiveExchanges: async () => [], getFuturesClient: () => client, normalizeSymbol: symbol => symbol };
  const adapter = { ccxt: client, isPaper: options.paperAdapter === true, normalizeSymbol: symbol => symbol,
    createConditionalStopOrder: async () => { events.push('stop-create'); return { success: true, orderId: 'sl' }; } };
  const n = () => null;
  const common = {
    '../utils/logger.js': { default: logger }, '../models/Trade.js': { Trade },
    // Legacy lifecycle assertions exercise the preserved code only in this IO-denied VM.
    './exchange/observationExecutionLock.js': { isObservationOnly: () => false, observationOrderRefusal: () => ({ success: false, error: 'OBSERVATION_ONLY' }) },
    '../models/Settings.js': { Settings: { findOne: async () => null } }, '../models/BotLog.js': { BotLog: { create: async () => {} } },
    './exchange.js': { exchange }, './executionSafety.js': safety,
    './execution/durableOrderCoordinator.js': durable,
    './analysis/executionDecision.js': executionDecision,
    './execution/executionCoordinator.js': { executionCoordinator: coordinator },
    './telegramService.js': { telegramService: { notifyTradeClose: async () => events.push('notify'), notifyTradeOpen: async () => {}, notifyError: async () => {} } },
    './signalJournal.js': { recordTradeOutcome: value => outcomes.push(value) }, './stopLossAuditService.js': { auditClosedTradeStopLoss: async () => {} },
    './analysis/tradeContextClassifier.js': { classifyTradeContext: n, isTrendContinuationContext: () => false },
  };
  const riskModule = await load('backend/src/services/riskGuard.js', { ...common, './operationalRiskPolicy.js': operationalRiskPolicy });
  const riskGuard = riskModule.riskGuard;
  await riskGuard.loadConfig();
  await riskGuard.initFromDatabase();
  const reportRisk = riskGuard.reportTradeResult.bind(riskGuard);
  riskGuard.reportTradeResult = async (...args) => { events.push('risk'); return reportRisk(...args); };
  common['./riskGuard.js'] = { riskGuard };
  const executorModule = await load(sources[1], { ...common,
    './signalTelegramAlertService.js': { notifyExecutablePlan: n, notifyPlanNotExecuted: n },
    './analysis/sessionFilter.js': { sessionFilter: { isGoodTradingTime: () => ({ allowed: true, session: {} }) } }, './analysis/smartMoney.js': { calculateATR: () => 2 },
    './analysis/lateEntryBlocker.js': { detectLateEntryBlocker: () => ({ blocked: false }) }, './analysis/assetDnaProfile.js': { calibrateAssetDna: n },
    './exchange/ExchangeRegistry.js': { exchangeRegistry: { adapters: {}, getAdapter: () => adapter } },
    './exchange/OrderReconciliationService.js': { orderReconciliationService: {} }, './tradeManagementProfiles.js': { buildFast5mManagementStrategy: n },
  });
  const executor = executorModule.binanceExecutor;
  executor.getClient = () => client; executor.getAdapter = () => adapter; executor.sleep = async () => {};
  executor.getIsTestMode = async () => options.testMode === true; executor.hasPrivateCredentials = () => true;
  executor.replaceTakeProfitOrders = async () => { events.push('replace-tp'); return []; };
  executor.resolveClosedTradePnl = async () => ({ pnl: 1, fees: 0.1, source: 'MOCK', reliable: options.pnlReliable !== false });
  executor.cancelAllProtectionOrders = async () => { events.push('cancel-stops'); return true; };
  executor.cancelProtectionOrder = async id => { events.push(`cancel:${id}`); return true; };
  if (options.entryPipeline) {
    exchange.getActiveExchanges = async () => ['binance'];
    let lastEntry = null, liveStop = null;
    adapter.createMarketOrder = async (_symbol, _side, amount, id) => {
      events.push('entry-order'); physicalAmount = options.entryFilled ?? amount;
      lastEntry = { id: 'entry-order', clientOrderId: id, filled: physicalAmount, average: 100, status: options.entryStatus || 'closed' };
      if (options.entryTimeout) return { success: false, ambiguous: true, error: 'EXECUTION_STATUS_UNKNOWN' };
      return { success: true, orderId: lastEntry.id, filled: physicalAmount, status: lastEntry.status, raw: lastEntry };
    };
    adapter.createConditionalStopOrder = async (_symbol, _side, _price, amount, id) => {
      events.push('stop-create'); liveStop = stop({ clientOrderId: id, amount }); return { success: true, orderId: liveStop.id, raw: liveStop };
    };
    adapter.createConditionalLimitOrder = async () => ({ success: true, orderId: 'fixture-tp' });
    client.fetchOrder = async (id, _symbol, params) => id === 'sl' ? liveStop : (params?.clientOrderId && !options.lookupMissing ? lastEntry : null);
    client.fetchOpenOrders = async () => liveStop ? [liveStop] : [];
  }
  const monitorModule = await load(sources[2], { ...common, './binanceExecutor.js': { binanceExecutor: executor },
    './analysis/indicators.js': { calcADX: n, calcATR: n, calcEMA: n, calcMACD: n, calcRSI: n, calcVWAP: n, calcVolumeMomentum: n },
    './analysis/smartMoney.js': { calculateSqueeze: n, detectDerivativesAndVolume: n, detectLiquidity: n, detectStructure: n },
    './positionAddOnEngine.js': { planPositionAddOn: n, positionAddOnEngine: {} },
  });
  const monitor = monitorModule.tradeMonitorEngine;
  const originalLock = monitor.withPhysicalExitLock.bind(monitor);
  // Bind the synthetic DB document to the argument; do not mock the production lock logic.
  monitor.withPhysicalExitLock = async (value, action) => { currentTrade = value; return originalLock(value, action); };
  return { client, executor, adapter, monitor, events, filters, outcomes, documents, exchange, coordinator, reservationStore, riskGuard, setAmount: value => { physicalAmount = value; } };
}
async function check(name, fn) {
  try { await fn(); results.push({ name, status: 'PASS' }); }
  catch (error) { results.push({ name, status: 'FAIL', error: error.stack }); }
}

for (const status of ['canceled', 'closed', 'expired', 'rejected', 'canceling', undefined, 'unknown']) {
  await check(`inactive stop ${status} cannot protect`, () => assert.equal(safety.isActiveStopOrder(stop({ status }), 'sell'), false));
}
await check('active ordinary and algo reduce-only stops protect', () => {
  assert(safety.isActiveStopOrder(stop(), 'sell'));
  assert(safety.isActiveStopOrder(stop({ type: 'market', info: { orderType: 'STOP_MARKET', algoStatus: 'NEW' } }), 'sell'));
});
await check('contradictory status, wrong side, nonreducing and wrong hedge stop rejected', () => {
  for (const extra of [{ info: { status: 'CANCELED' } }, { side: 'buy' }, { reduceOnly: false }, { info: { positionSide: 'SHORT' } }]) assert.equal(safety.isActiveStopOrder(stop(extra), 'sell'), false);
});
for (const positions of [null, {}, [position('NaN')], [{ symbol: 'BTC/USDT' }], [null]]) {
  await check(`invalid positions ${JSON.stringify(positions)} remain unknown`, () => assert.equal(safety.readPositionSnapshot(positions, 'BTC/USDT').reliable, false));
}
await check('hedge zero LONG cannot hide active SHORT', async () => {
  const f = await fixture(); f.client.fetchPositions = async () => [position(0), position(2, { side: 'short' })];
  const result = await f.executor.verifyFuturesPositionClosed('BTC/USDT', 'binance', { attempts: 1 });
  assert.equal(result.closed, false);
});
await check('null exchange response cannot confirm emergency flat', async () => {
  const f = await fixture(); f.client.fetchPositions = async () => null;
  assert.equal((await f.executor.verifyFuturesPositionClosed('BTC/USDT', 'binance', { attempts: 1 })).verified, false);
});
await check('empty validated position list confirms flat', async () => {
  const f = await fixture(); f.client.fetchPositions = async () => [];
  assert.equal((await f.executor.verifyFuturesPositionClosed('BTC/USDT')).closed, true);
});
await check('canceled stop by ID does not remove old protection', async () => {
  const f = await fixture(); f.client.fetchOrder = async () => stop({ status: 'canceled' });
  f.client.fetchOpenOrders = async () => [stop({ id: 'old', stopPrice: 97 })];
  f.executor.cancelProtectionOrder = async () => { f.events.push('cancel-old'); return true; };
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1, 97), false);
  assert(!f.events.includes('cancel-old'));
});
await check('new active stop confirmed before old cancellation', async () => {
  const f = await fixture({ trades: [trade({ stopOrderId: 'old' })] });
  f.client.fetchOrder = async id => id === 'old' ? stop({ id: 'old', stopPrice: 97 }) : stop();
  f.client.fetchOpenOrders = async () => [stop({ id: 'old', stopPrice: 97 })];
  f.executor.cancelProtectionOrder = async () => { f.events.push('cancel-old'); return true; };
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1, 97), true);
  assert(f.events.indexOf('stop-create') < f.events.indexOf('cancel-old'));
});
await check('malformed and 429 protection queries fail without mutation', async () => {
  const f = await fixture();
  for (const reader of [async () => null, async () => { throw new Error('429'); }]) {
    f.client.fetchOpenOrders = reader;
    assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1), false);
  }
  assert.equal(f.events.length, 0);
});
await check('zero exit fill preserves stops and OPEN lifecycle', async () => {
  const f = await fixture({ fill: 0 }); const t = trade();
  assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), false);
  assert.equal(t.status, 'OPEN'); assert(!f.events.includes('cancel')); assert.equal(f.outcomes.length, 0);
});
await check('partial close uses actual residual without closing or canceling', async () => {
  const f = await fixture({ fill: 0.4 }); const t = trade();
  assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), false);
  assert.equal(t.amount, 0.6); assert.equal(t.status, 'OPEN'); assert(!f.events.includes('cancel-stops'));
});
await check('full fill but residual position cannot declare CLOSED', async () => {
  const f = await fixture(); f.client.createMarketOrder = async () => ({ id: 'exit', filled: 1, status: 'closed' }); const t = trade();
  assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), false);
  assert(t.monitor.physicalExit); assert.equal(t.status, 'OPEN'); assert(!f.events.includes('cancel-stops'));
});
await check('confirmed flat closes once and only then cancels protection', async () => {
  const f = await fixture(); const t = trade({ stopOrderId: 'sl', save: async () => f.events.push('save') });
  f.client.fetchOrder = async id => stop({ id });
  assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), true);
  assert.equal(t.status, 'CLOSED'); assert.equal(t.remainingAmount, 0);
  assert(f.events.indexOf('save') < f.events.indexOf('order')); assert(f.events.indexOf('order') < f.events.indexOf('cancel:sl'));
  assert(!f.events.includes('cancel') && !f.events.includes('cancel-stops'));
  assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), false); assert.equal(f.outcomes.length, 1);
});
await check('exit Mongo intent failure prevents order', async () => {
  const f = await fixture(); const t = trade({ save: async () => { throw new Error('MONGO_DOWN'); } });
  await assert.rejects(f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST')); assert(!f.events.includes('order'));
});
await check('ambiguous timeout remains durable and never resends', async () => {
  const f = await fixture({ timeout: true }); const t = trade();
  await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST');
  assert.equal(t.monitor.physicalExit.state, 'UNKNOWN');
  await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST');
  assert.equal(f.events.filter(event => event === 'order').length, 1); assert(!f.events.includes('cancel'));
});
await check('two concurrent monitor close calls submit only once', async () => {
  const f = await fixture(); const t = trade();
  const results = await Promise.all([f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST')]);
  assert.equal(results.filter(Boolean).length, 1); assert.equal(f.events.filter(event => event === 'order').length, 1);
});
await check('partial defensive fill uses actual quantity', async () => {
  const f = await fixture({ fill: 0.1 }); const t = trade();
  assert.equal(await f.monitor.reducePosition(t, 0.25, 'TEST'), true); assert.equal(t.amount, 0.9); assert(t.partialApplied);
});
await check('REAL virtual close and partial never fabricate outcomes', async () => {
  const f = await fixture(); const t = trade();
  assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST', true, true), false);
  assert.equal(await f.monitor.reducePosition(t, 0.25, 'TEST', true), false);
  assert.equal(t.status, 'OPEN'); assert.equal(t.amount, 1); assert.equal(f.events.length, 0);
});
await check('TEST close without exit evidence never records a fabricated close', async () => {
  const f = await fixture(); const t = trade({ mode: 'TEST' });
  assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), false);
  assert.equal(t.status, 'OPEN'); assert.equal(t.pnlReliable, false); assert(!f.events.includes('order'));
});
await check('unreliable REAL PnL does not update journal or RiskGuard', async () => {
  const f = await fixture({ pnlReliable: false }); await f.monitor.closeTrade(trade(), { currentPrice: 101 }, 'TEST');
  assert.equal(f.outcomes.length, 0); assert(!f.events.includes('risk'));
});
await check('pending position is not rediscovered as manual', async () => {
  const f = await fixture({ existing: trade({ status: 'PENDING' }) }); f.exchange.getActiveExchanges = async () => ['binance'];
  await f.executor.syncPositions(); assert.equal(f.documents.length, 0);
  const discovery = f.filters.find(filter => filter.exchange === 'binance');
  assert(discovery.$or.some(clause => clause.status.$in?.includes('PENDING')));
});
await check('ERROR exposure included in recovery, generic errors excluded by policy', () => {
  const t = trade({ status: 'ERROR', orderState: 'DESYNC_REQUIRES_ATTENTION' });
  assert(safety.needsExposureRecovery(t)); assert(!safety.needsExposureRecovery(trade({ status: 'ERROR', orderState: 'EXECUTION_ERROR' })));
  assert(safety.activeExposureFilter().$or.some(clause => clause.orderState === 'DESYNC_REQUIRES_ATTENTION'));
});
await check('ERROR position with confirmed stop returns OPEN', async () => {
  const t = trade({ status: 'ERROR', orderState: 'DESYNC_REQUIRES_ATTENTION', closedAt: new Date() });
  const f = await fixture({ trades: [t] }); f.client.fetchOpenOrders = async () => [stop()];
  await f.monitor.reconcilePositions(); assert.equal(t.status, 'OPEN'); assert.equal(t.closedAt, null); assert.equal(t.actualEntryPrice, 100);
});
await check('ERROR position without confirmed stop remains recoverable ERROR', async () => {
  const t = trade({ status: 'ERROR', orderState: 'DESYNC_REQUIRES_ATTENTION' }); const f = await fixture({ trades: [t] });
  f.executor.ensureStopLoss = async () => false;
  await f.monitor.reconcilePositions(); assert.equal(t.status, 'ERROR'); assert.equal(t.orderState, 'DESYNC_REQUIRES_ATTENTION');
});
await check('ERROR flat snapshot alone does not confirm closure or invent a result', async () => {
  const t = trade({ status: 'ERROR', orderState: 'DESYNC_REQUIRES_ATTENTION' }); const f = await fixture({ trades: [t], amount: 0 });
  await f.monitor.reconcilePositions(); assert.equal(t.status, 'ERROR'); assert.equal(t.orderState, 'DESYNC_REQUIRES_ATTENTION'); assert.equal(f.outcomes.length, 0);
});
await check('opposite direction and hedge positions cannot submit exits', async () => {
  for (const extra of [{ side: 'short' }, { hedged: true }, { info: { positionSide: 'LONG' } }]) {
    const f = await fixture(); f.client.fetchPositions = async () => [position(1, extra)];
    assert.equal(await f.monitor.closeTrade(trade(), { currentPrice: 101 }, 'TEST'), false); assert(!f.events.includes('order'));
  }
});
await check('personal account cannot use global client to close', async () => {
  const f = await fixture(); await f.monitor.closeTrade(trade({ executionScope: 'PERSONAL_REAL', exchangeAccountId: 'other' }), { currentPrice: 101 }, 'TEST');
  assert(!f.events.includes('order'));
});
await check('accepted exit followed by Mongo failure preserves intent and stops', async () => {
  const f = await fixture(); let saves = 0;
  const t = trade({ save: async () => { if (++saves === 3) throw new Error('MONGO_AFTER_ACCEPT'); } });
  await assert.rejects(f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'));
  assert(t.monitor.physicalExit); assert.equal(t.status, 'OPEN'); assert(!f.events.includes('cancel-stops')); assert.equal(f.outcomes.length, 0);
});
await check('restart queries pending exit ID rather than sending another order', async () => {
  const f = await fixture({ amount: 0 });
  const t = trade({ monitor: { physicalExit: { kind: 'CLOSE', beforeAmount: 1, requestedAmount: 1, orderId: 'known' } } });
  f.client.fetchOrder = async id => { assert.equal(id, 'known'); return { id, status: 'closed', filled: 1 }; };
  assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), true); assert(!f.events.includes('order'));
});
await check('pending open exit stays blocked without blind retry', async () => {
  const f = await fixture(); const t = trade({ monitor: { physicalExit: { kind: 'CLOSE', beforeAmount: 1, requestedAmount: 1, orderId: 'known' } } });
  f.client.fetchOrder = async () => ({ status: 'open', filled: 0.5 });
  assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), false); assert(t.monitor.physicalExit); assert(!f.events.includes('order'));
});
await check('position timeout after exit never cancels protection', async () => {
  const f = await fixture(); let calls = 0; const reader = f.client.fetchPositions;
  f.client.fetchPositions = async () => { if (++calls > 2) throw new Error('READ_TIMEOUT'); return reader(); };
  const t = trade(); await assert.rejects(f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'));
  assert(t.monitor.physicalExit); assert(!f.events.includes('cancel-stops')); assert.equal(t.status, 'OPEN');
});
await check('post-exit null position response leaves lifecycle unresolved', async () => {
  const f = await fixture(); let calls = 0; const reader = f.client.fetchPositions;
  f.client.fetchPositions = async () => ++calls > 2 ? null : reader();
  const t = trade(); assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), false);
  assert(t.monitor.physicalExit); assert(!f.events.includes('cancel-stops'));
});
await check('SHORT uses buy reduce-only and verifies flat', async () => {
  const f = await fixture(); let remaining = 1;
  f.client.fetchPositions = async () => [position(remaining, { side: 'short' })];
  f.client.createMarketOrder = async (_symbol, side, amount, params) => {
    assert.equal(side, 'buy'); assert.equal(params.reduceOnly, true); remaining = 0; return { id: 'short-exit', filled: amount, status: 'closed' };
  };
  const t = trade({ type: 'SHORT', side: 'sell' }); assert.equal(await f.monitor.closeTrade(t, { currentPrice: 99 }, 'TEST'), true);
});
await check('zero defensive fill does not fabricate partial or replace TPs', async () => {
  const f = await fixture({ fill: 0 }); const t = trade();
  assert.equal(await f.monitor.reducePosition(t, 0.25, 'TEST'), false); assert(!t.partialApplied); assert(!f.events.includes('replace-tp'));
});
await check('restart settles actual partial without a second submission', async () => {
  const f = await fixture({ amount: 0.9 }); const t = trade({ monitor: { physicalExit: { kind: 'REDUCE', beforeAmount: 1, requestedAmount: 0.25, orderId: 'partial' } } });
  f.client.fetchOrder = async () => ({ id: 'partial', status: 'canceled', filled: 0.1 });
  const result = await f.monitor.executePhysicalReduction(t, f.client, 0.25, 'REDUCE');
  assert.equal(result.confirmed, true); assert.equal(t.amount, 0.9); assert(t.partialApplied); assert(!f.events.includes('order'));
});
await check('partially consumed stop cannot cover full desired quantity', async () => {
  const f = await fixture(); f.client.fetchOpenOrders = async () => [stop({ remaining: 0.2 })];
  f.client.fetchOrder = async () => stop({ remaining: 0.2 });
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1), false);
});
await check('fresh canceled ID overrides stale open-list copy', async () => {
  const f = await fixture(); let reads = 0;
  f.client.fetchOpenOrders = async () => ++reads === 1 ? [] : [stop()];
  f.client.fetchOrder = async () => stop({ status: 'canceled' });
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1), false);
});
await check('ERROR with malformed stop quantity cannot be promoted', async () => {
  const t = trade({ status: 'ERROR', orderState: 'DESYNC_REQUIRES_ATTENTION' }); const f = await fixture({ trades: [t] });
  f.client.fetchOpenOrders = async () => [stop({ amount: 'invalid' })];
  await f.monitor.reconcilePositions(); assert.equal(t.status, 'ERROR');
});
await check('stop movement without quantity must verify current exposure', async () => {
  const f = await fixture(); f.client.fetchPositions = async () => null;
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, null, 97), false); assert.equal(f.events.length, 0);
});
await check('pending recovery cannot promote without confirmed stop', async () => {
  const t = trade({ status: 'PENDING', orderState: 'PENDING_ENTRY' }); const f = await fixture({ trades: [t] }); f.executor.ensureStopLoss = async () => false;
  await f.monitor.reconcilePositions(); assert.equal(t.status, 'PENDING');
});
await check('unresolved exits suppress adaptive monitor and ticker sync', async () => {
  const t = trade({ monitor: { physicalExit: { kind: 'CLOSE', state: 'UNKNOWN' } } }); const f = await fixture({ trades: [t] });
  const result = await f.monitor.monitorTrade(t); assert.equal(result.reason, 'EXPOSURE_RECONCILIATION_REQUIRED');
  await f.executor.syncPositions(); assert.equal(f.events.length, 0);
});
await check('pending discovery searches canonical Futures symbol aliases', async () => {
  const f = await fixture(); f.client.fetchPositions = async () => [position(1, { symbol: 'BTC/USDT:USDT' })];
  f.exchange.getActiveExchanges = async () => ['binance'];
  const original = f.executor.syncPositions;
  // Validate the actual discovery query, not a mocked unconditional match.
  const dependency = f.filters;
  await original.call(f.executor);
  const filter = dependency.find(value => value.exchange === 'binance');
  assert(filter.symbol.$in.includes('BTC/USDT')); assert(filter.symbol.$in.includes('BTC/USDT:USDT'));
});
await check('ambiguous partial stops the remaining planned actions', async () => {
  const f = await fixture({ timeout: true }); let moves = 0;
  f.monitor.moveStop = async () => { moves++; return true; };
  const actions = [{ type: 'REDUCE_POSITION', pct: 0.25, reason: 'TEST' }, { type: 'MOVE_STOP', stopPrice: 99, reason: 'TEST' }];
  const executed = await f.monitor.executeActions(trade(), { currentPrice: 101 }, actions);
  assert.equal(executed.length, 0); assert.equal(moves, 0);
});
await check('position query returning only another asset cannot prove flat', async () => {
  const f = await fixture(); f.client.fetchPositions = async () => [position(1, { symbol: 'ETH/USDT' })];
  assert.equal((await f.executor.verifyFuturesPositionClosed('BTC/USDT', 'binance', { attempts: 1 })).verified, false);
});
await check('malformed order rows cannot authorize protection mutations', async () => {
  const f = await fixture();
  for (const orders of [[null], [{}]]) {
    f.client.fetchOpenOrders = async () => orders;
    assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1), false);
  }
  assert.equal(f.events.length, 0);
});
await check('TP reconciliation rejects incomplete legacy snapshot and accepts validated stop and position', async () => {
  const t = trade({ amount: 10, takeProfit: 120, takeProfit2: null, takeProfit3: null, tpOrderIds: [] });
  const f = await fixture({ trades: [t], amount: 10 });
  let replacement = null;
  f.executor.replaceTakeProfitOrders = async (...args) => { replacement = args; return ['tp-1']; };
  f.client.fetchPositions = async () => [{ symbol: t.symbol, contracts: 10, info: { symbol: 'BTCUSDT', positionAmt: '10' } }];
  f.executor.fetchProtectionOrders = async () => ({ reliable: true, orders: [{ id: 'stop-1', type: 'STOP_MARKET', side: 'sell', triggerPrice: 98, amount: 10 }] });
  await f.monitor.reconcilePositions(); assert.equal(replacement, null);
  f.client.fetchPositions = async () => [position(10)];
  f.executor.fetchProtectionOrders = async () => ({ reliable: true, orders: [stop({ amount: 10 })] });
  f.client.fetchOrder = async () => stop({ amount: 10 });
  await f.monitor.reconcilePositions();
  assert.ok(replacement); assert.equal(replacement[0], t.symbol); assert.equal(replacement[1], t.side);
  assert.equal(JSON.stringify(replacement[3].map(({price,pct,label}) => [price,pct,label])), JSON.stringify([[120,0.5,'TP1']]));
  assert.deepEqual(t.tpOrderIds, ['tp-1']); assert.equal(t.orderState, 'PROTECTED');
});
const entrySignal = () => {
  const tradePlan = executionDecision.buildTradePlanContract({ signal: 'LONG', plan: { entry: 100, stopLoss: 98, takeProfit1: 106, hasStructuralTP: true } });
  const dataQualityGate = { executionAllowed: true };
  const finalExecutionDecision = executionDecision.buildFinalExecutionDecision({ dataQuality: dataQualityGate, directionalDecision: { signal: 'LONG' }, tradePlan, score: 85, requiredMinScore: 85 });
  return ({ symbol: 'BTC/USDT', marketType: 'futures', exchangeSource: 'binance', signal: 'LONG', rawSignal: 'LONG',
  signalId: 'synthetic-automatic-signal', timestamp: '2026-10-05T10:00:00Z', signalStage: 'EXECUTABLE', isExecutable: true,
  executionMode: 'FULL', score100: 85, confidenceScore: 85, entryPrice: 100, stopLoss: 98, takeProfit: 106,
  tradeStrategy: { entry: 100, stopLoss: 98, takeProfit: 106 }, executionBlockers: [], tradePlan, dataQualityGate, finalExecutionDecision,
  inputDataQuality: { requiredTimeframes: ['15m'], timeframes: { '15m': { lastClosedAt: Date.now() - 1000 } } } });
};
await check('automatic entry without candle freshness evidence never reaches an order', async () => {
  const f = await fixture({ entryPipeline: true });
  const signal = entrySignal();
  delete signal.inputDataQuality;
  const result = await f.executor.executeTrade(signal);
  assert.equal(result.error, 'SIGNAL_NOT_EXECUTABLE');
  assert.equal(result.reason, 'DATA_FRESHNESS_UNVERIFIABLE');
  assert(!f.events.includes('entry-order'));
});
await check('real risk guard denies entry at daily trade limit', async () => {
  const f = await fixture({ entryPipeline: true });
  for (let n = 0; n < 5; n++) await f.riskGuard.reportTradeResult(1, true);
  const result = await f.executor.executeTrade(entrySignal());
  assert.equal(result.error, 'RISK_GUARD_BLOCKED'); assert(!f.events.includes('entry-order'));
});
await check('automatic Futures persists trade and reservation before entry then confirms stop', async () => {
  const f = await fixture({ entryPipeline: true });
  const result = await f.executor.executeTrade(entrySignal());
  assert.equal(result.success, true, JSON.stringify(result)); assert.equal(result.orderId, 'entry-order');
  assert(f.events.indexOf('trade-create') < f.events.indexOf('entry-order'));
  assert(f.events.indexOf('entry-order') < f.events.indexOf('stop-create'));
  assert([...f.reservationStore.records.values()].some(row => row.kind === 'ENTRY' && row.state === 'ACKNOWLEDGED'));
});
await check('automatic entry with Mongo Trade.create failure sends no order', async () => {
  const f = await fixture({ entryPipeline: true, failTradeCreate: true });
  const result = await f.executor.executeTrade(entrySignal()); assert.equal(result.success, false); assert.equal(result.error, 'TRADE_CREATE_FAILED');
  assert(!f.events.includes('entry-order')); assert(!f.events.includes('stop-create'));
});
await check('Mongo save after accepted entry does not skip stop installation', async () => {
  const f = await fixture({ entryPipeline: true, failTradeSaveAfterOrder: true });
  await f.executor.executeTrade(entrySignal()); assert(f.events.includes('entry-order')); assert(f.events.includes('stop-create'));
});
await check('accepted entry timeout recovered by client ID is protected without resend', async () => {
  const f = await fixture({ entryPipeline: true, entryTimeout: true });
  const result = await f.executor.executeTrade(entrySignal());
  assert.equal(result.success, true, JSON.stringify(result)); assert.equal(f.events.filter(row => row === 'entry-order').length, 1); assert(f.events.includes('stop-create'));
});
await check('unknown entry timeout retains account claim and pending trade', async () => {
  const f = await fixture({ entryPipeline: true, entryTimeout: true, lookupMissing: true });
  const result = await f.executor.executeTrade(entrySignal());
  assert.equal(result.error, 'ENTRY_ORDER_STATUS_UNKNOWN'); assert(!f.events.includes('stop-create'));
  assert([...f.reservationStore.records.values()].some(row => row.recordType === 'LOCK' && row.state === 'HELD'));
});
await check('automatic zero fill cannot declare success or fabricate protection', async () => {
  const f = await fixture({ entryPipeline: true, entryFilled: 0 });
  const result = await f.executor.executeTrade(entrySignal()); assert.equal(result.error, 'ENTRY_ORDER_STATUS_UNKNOWN'); assert(!f.events.includes('stop-create')); assert(f.events.includes('entry-order'));
});
await check('partial fill protection uses actual filled quantity', async () => {
  const f = await fixture({ entryPipeline: true, entryFilled: 0.4 });
  const result = await f.executor.executeTrade(entrySignal()); assert.equal(result.success, true, JSON.stringify(result));
  const reservations = [...f.reservationStore.records.values()]; assert(reservations.some(row => row.kind === 'STOP'));
  const active = await f.client.fetchOpenOrders(); assert.equal(active[0].amount, 0.4);
});
await check('nonterminal partial entry retains account claim for further fills', async () => {
  const f = await fixture({ entryPipeline: true, entryFilled: 0.4, entryStatus: 'open' });
  const result = await f.executor.executeTrade(entrySignal()); assert.equal(result.error, 'ENTRY_ORDER_FILL_PENDING');
  assert([...f.reservationStore.records.values()].some(row => row.recordType === 'LOCK' && row.state === 'HELD'));
  assert.equal(f.documents[0].monitor.entryPending, true);
});
await check('two independent executor instances share the persistent account guard', async () => {
  const reservationStore = createMockReservationStore();
  const first = await fixture({ entryPipeline: true, reservationStore }), second = await fixture({ entryPipeline: true, reservationStore });
  const results = await Promise.all([first.executor.executeTrade({ ...entrySignal(), userId: 'synthetic-admin-A' }), second.executor.executeTrade({ ...entrySignal(), userId: 'synthetic-admin-B' })]);
  assert.equal(results.filter(value => value?.success).length, 1);
  assert(results.some(value => value?.error === 'DURABLE_EXECUTION_LOCK_ACTIVE'));
  assert.equal([...first.events, ...second.events].filter(row => row === 'entry-order').length, 1);
});
await check('two independent monitors cannot close and reduce concurrently', async () => {
  const reservationStore = createMockReservationStore();
  const first = await fixture({ reservationStore }), second = await fixture({ reservationStore });
  await Promise.all([first.monitor.closeTrade(trade(), { currentPrice: 101 }, 'TEST'), second.monitor.reducePosition(trade(), 0.25, 'TEST')]);
  assert.equal([...first.events, ...second.events].filter(row => row === 'order').length, 1);
});
await check('personal Futures account never uses the global executor client', async () => {
  const f = await fixture({ entryPipeline: true });
  const result = await f.executor.executeTrade({ ...entrySignal(), executionScope: 'PERSONAL_REAL', exchangeAccountId: 'synthetic-account' });
  assert.equal(result.error, 'PERSONAL_ACCOUNT_REQUIRES_ISOLATED_EXECUTOR'); assert.equal(f.events.length, 0); assert.equal(f.reservationStore.records.size, 0);
});
await check('automatic TEST refuses a live adapter before any account mutation', async () => {
  const f = await fixture({ entryPipeline: true, testMode: true });
  const result = await f.executor.executeTrade(entrySignal());
  assert.equal(result.error, 'TEST_EXECUTION_ADAPTER_NOT_PAPER'); assert.equal(f.events.length, 0); assert.equal(f.reservationStore.records.size, 0);
});
await check('automatic TEST uses paper without durable REAL claims', async () => {
  const f = await fixture({ entryPipeline: true, testMode: true, paperAdapter: true });
  const result = await f.executor.executeTrade(entrySignal()); assert.equal(result.success, true, JSON.stringify(result));
  assert.equal(f.reservationStore.records.size, 0); assert.equal(f.documents[0].mode, 'TEST');
});
await check('an old flat pending entry stays recoverable until terminal order is known', async () => {
  const reservationStore = createMockReservationStore(), coordinator = new durable.DurableOrderCoordinator(reservationStore);
  const lock = await coordinator.acquire(durable.executionScopeKey(), 'entry-account');
  const t = trade({ status: 'PENDING', orderState: 'PENDING_ENTRY', clientOrderId: 'synthetic-id', timestamp: new Date(0), monitor: { entryReservation: lock, entryPending: true } });
  const f = await fixture({ trades: [t], amount: 0, reservationStore });
  await f.monitor.reconcilePositions(); assert.equal(t.status, 'PENDING');
  assert.equal(await coordinator.acquire(durable.executionScopeKey(), 'entry-account'), null);
});
await check('terminal empty entry releases its reservation without inventing PnL', async () => {
  const reservationStore = createMockReservationStore(), coordinator = new durable.DurableOrderCoordinator(reservationStore);
  const lock = await coordinator.acquire(durable.executionScopeKey(), 'entry-account');
  const t = trade({ status: 'PENDING', orderState: 'PENDING_ENTRY', clientOrderId: 'synthetic-id', monitor: { entryReservation: lock, entryPending: true } });
  const f = await fixture({ trades: [t], amount: 0, reservationStore });
  f.client.fetchOrder = async () => ({ id: 'synthetic-order', clientOrderId: 'synthetic-id', status: 'canceled', filled: 0 });
  await f.monitor.reconcilePositions(); assert.equal(t.status, 'ERROR'); assert.equal(t.pnlReliable, false); assert.equal(f.outcomes.length, 0);
  assert(await coordinator.acquire(durable.executionScopeKey(), 'entry-account'));
});
await check('missing fill in terminal response cannot release a pending entry', async () => {
  const lock = { _id: 'synthetic-lock', owner: 'synthetic-owner' };
  const t = trade({ status: 'PENDING', orderState: 'PENDING_ENTRY', clientOrderId: 'synthetic-id', monitor: { entryReservation: lock, entryPending: true } });
  const f = await fixture({ trades: [t], amount: 0 });
  f.client.fetchOrder = async () => ({ id: 'synthetic-order', clientOrderId: 'synthetic-id', status: 'closed' });
  await f.monitor.reconcilePositions(); assert.equal(t.status, 'PENDING');
});
await check('a second monitor instance recovers timeout by client ID without another exit', async () => {
  const reservationStore = createMockReservationStore();
  const first = await fixture({ reservationStore, timeout: true }); const original = trade();
  await first.monitor.closeTrade(original, { currentPrice: 101 }, 'TEST');
  const pending = original.monitor.physicalExit;
  assert(pending.clientOrderId); assert([...reservationStore.records.values()].some(row => row.state === 'RECOVERY'));
  const restartedTrade = trade({ monitor: structuredClone(original.monitor) });
  const second = await fixture({ reservationStore, amount: 0 });
  second.client.fetchOrder = async (_id, _symbol, params) => ({ id: 'recovered-exit', clientOrderId: params.clientOrderId, status: 'closed', filled: 1 });
  assert.equal(await second.monitor.closeTrade(restartedTrade, { currentPrice: 101 }, 'TEST'), true);
  assert.equal(first.events.filter(row => row === 'order').length, 1); assert(!second.events.includes('order'));
});
await check('reservation backend unavailable blocks entry before order', async () => {
  const f = await fixture({ entryPipeline: true }); f.reservationStore.failCreate = true;
  assert.equal((await f.executor.executeTrade(entrySignal())).success, false); assert(!f.events.includes('entry-order'));
});
await check('stop timeout never creates a second physical stop', async () => {
  const f = await fixture(); let sends = 0;
  f.adapter.createConditionalStopOrder = async () => { sends++; throw new Error('MOCK_STOP_TIMEOUT'); };
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1), false);
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1), false); assert.equal(sends, 1);
});
await check('known stop quantity still rejects a flat physical position', async () => {
  const f = await fixture({ amount: 0 });
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1), false); assert.equal(f.events.length, 0);
});
await check('stale provided context cannot install stop after trade closed', async () => {
  const f = await fixture({ trades: [trade({ status: 'CLOSED' })] });
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1, null, 'binance', trade()), false); assert.equal(f.events.length, 0);
});
await check('stop uses current exposure after quantity grows beyond initial fill', async () => {
  const f = await fixture({ amount: 0.7 }); let requested;
  f.adapter.createConditionalStopOrder = async (_symbol, _side, _price, amount) => { requested = amount; return { success: true, orderId: 'sl' }; };
  f.client.fetchOrder = async () => stop({ amount: 0.7 });
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 0.4), true); assert.equal(requested, 0.7);
});
await check('stop rejects opposite-direction exposure despite known quantity', async () => {
  const f = await fixture(); f.client.fetchPositions = async () => [position(1, { side: 'short' })];
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1), false); assert.equal(f.events.length, 0);
});
await check('two instances share one stop and exit lane', async () => {
  const reservationStore = createMockReservationStore(), t = trade();
  const first = await fixture({ reservationStore, trades: [t] }), second = await fixture({ reservationStore, trades: [t] });
  let started, resume;
  const ready = new Promise(resolve => { started = resolve; });
  const wait = new Promise(resolve => { resume = resolve; });
  first.adapter.createConditionalStopOrder = async () => { started(); await wait; return { success: true, orderId: 'sl' }; };
  first.client.fetchOrder = async () => stop();
  const installing = first.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1, null, 'binance', t);
  await ready;
  assert.equal(await second.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), false); assert(!second.events.includes('order'));
  resume(); assert.equal(await installing, true);
});
await check('pending entry blocks monitor close while fills are unresolved', async () => {
  const t = trade({ monitor: { entryPending: true } }), f = await fixture({ trades: [t] });
  assert.equal(await f.monitor.closeTrade(t, { currentPrice: 101 }, 'TEST'), false); assert.equal(f.events.length, 0);
});
await check('recoverable exit intent prevents stop mutation by another instance', async () => {
  const reservationStore = createMockReservationStore(), coordinator = new durable.DurableOrderCoordinator(reservationStore);
  const t = trade({ monitor: { physicalExit: { kind: 'CLOSE', state: 'UNKNOWN', clientOrderId: 'synthetic-exit' } } });
  const lock = await coordinator.acquire(durable.executionScopeKey(t), 'position:trade1'); await coordinator.park(lock);
  const f = await fixture({ trades: [t], reservationStore });
  assert.equal(await f.executor.ensureStopLoss('BTC/USDT', 'buy', 98, 1, null, 'binance', t), false); assert.equal(f.events.length, 0);
  assert.equal(t.monitor.physicalExit.state, 'UNKNOWN');
});
await check('legacy emergency without entry ID still returns a structured adapter result', async () => {
  const f = await fixture(); let clientId;
  f.adapter.createMarketOrder = async (_symbol, side, _amount, id, params) => { clientId = id; assert.equal(side, 'sell'); assert.equal(params.reduceOnly, true); return { success: false, error: 'MOCK_REJECTED' }; };
  const result = await f.executor.emergencyCloseUnprotectedPosition({ adapter: f.adapter, symbol: 'BTC/USDT', side: 'buy', amount: 1 });
  assert.equal(result.error, 'MOCK_REJECTED'); assert(clientId.startsWith('NX') && clientId.endsWith('_EMG'));
});
await check('emergency flat cannot release account when original stop remains uncertain', async () => {
  const f = await fixture({ entryPipeline: true }); const original = f.adapter.createMarketOrder;
  f.adapter.createMarketOrder = async (...args) => {
    if (args[4]?.reduceOnly) { f.setAmount(0); return { success: true, orderId: 'mock-emergency', filled: args[2], raw: { id: 'mock-emergency', status: 'closed', filled: args[2] } }; }
    return original(...args);
  };
  f.adapter.createConditionalStopOrder = async () => { throw new Error('MOCK_STOP_UNKNOWN'); };
  const result = await f.executor.executeTrade(entrySignal()); assert.equal(result.error, 'PROTECTION_FAILED_CLOSED');
  assert.equal([...f.reservationStore.records.values()].filter(row => row.recordType === 'LOCK' && row.state === 'HELD').length, 2);
});
await check('terminal flat entry cannot release account while stop outcome is unknown', async () => {
  const reservationStore = createMockReservationStore(), coordinator = new durable.DurableOrderCoordinator(reservationStore);
  const scope = durable.executionScopeKey(), lock = await coordinator.acquire(scope, 'entry-account');
  await coordinator.acquire(scope, 'position:trade1');
  const t = trade({ status: 'PENDING', orderState: 'PENDING_ENTRY', clientOrderId: 'synthetic-id', monitor: { entryReservation: lock, entryPending: true } });
  const f = await fixture({ trades: [t], amount: 0, reservationStore });
  f.client.fetchOrder = async () => ({ id: 'synthetic-order', clientOrderId: 'synthetic-id', status: 'closed', filled: 1 });
  await f.monitor.reconcilePositions(); assert.equal(t.status, 'PENDING'); assert.equal(t.monitor.entryPending, true);
  assert.equal(await coordinator.acquire(scope, 'entry-account'), null);
});
await check('Bybit production adapter preserves zero partial and missing fill', async () => {
  for (const filled of [0, 0.3, undefined]) {
    class Base {
      constructor() { this.ccxt = { amountToPrecision: (_symbol, amount) => amount, createOrder: async () => ({ id: 'bybit-fixture', filled, average: 100, status: 'closed' }) }; }
      normalizeSymbol(symbol) { return symbol; }
      handleCcxtError(error) { throw error; }
    }
    const module = await load('backend/src/services/exchange/BybitAdapter.js', { './BaseExchangeAdapter.js': { BaseExchangeAdapter: Base }, '../../utils/logger.js': { default: logger } });
    const result = await new module.BybitAdapter('synthetic', 'synthetic').createMarketOrder('BTC/USDT:USDT', 'buy', 1, 'synthetic-id');
    assert.equal(result.filled, filled === undefined ? null : filled);
  }
});
const loadPaper = () => load('backend/src/services/exchange/PaperExchangeAdapter.js', { '../../utils/logger.js': { default: logger } });
const publicOnlyAdapter = (exchangeId = 'binance', price = 100) => ({
  exchangeId, apiKey: 'synthetic', normalizeSymbol: symbol => symbol,
  getPrice: async () => ({ price }),
  ccxt: { fetchPositions: forbidden, fetchBalance: forbidden, fetchOrder: forbidden, cancelOrder: forbidden, createOrder: forbidden }
});
const pnlOrder = async (fills, overrides = {}) => {
  const { BinanceAdapter } = await load('backend/src/services/exchange/BinanceAdapter.js', {
    '../../utils/logger.js': { default: logger },
    './BaseExchangeAdapter.js': { BaseExchangeAdapter: class {
      constructor() { this.ccxt = { has: { fetchIncome: true }, fetchIncome: forbidden }; }
      normalizeSymbol(symbol) { return symbol; }
      async fetchMyTradesNormalized(symbol, since, params) {
        assert.equal(symbol, 'BTC/USDT:USDT');
        assert.equal(since, undefined);
        assert.equal(params.orderId, 'exit');
        return fills;
      }
    } }
  });
  return new BinanceAdapter(null, null).fetchClosedTradePnl('BTC/USDT:USDT', {
    type: 'LONG', amount: 1, entryPrice: 100, exitOrderId: 'exit', ...overrides
  }, 1, 0);
};
const realizedFill = (extra = {}) => ({ id: 'fill-1', orderId: 'exit', symbol: 'BTC/USDT:USDT', side: 'sell', amount: 1,
  raw: { info: { realizedPnl: '3', commission: '0.1', commissionAsset: 'USDT' } }, ...extra });
await check('FIN-01 sums only order-scoped fills and treats gross as non-net', async () => {
  const result = await pnlOrder([realizedFill(), realizedFill({ id: 'other', orderId: 'other' })]);
  assert.equal(result.pnl, 3);
  assert.equal(result.fees, 0.1);
  assert.equal(result.source, 'BINANCE_EXIT_FILL_GROSS');
  assert.equal(result.reliable, false);
});
await check('FIN-02 exact zero PnL is a measured gross result', async () => {
  const result = await pnlOrder([realizedFill({ raw: { info: { realizedPnl: '0' } } })]);
  assert.equal(result.pnl, 0);
  assert.equal(result.source, 'BINANCE_EXIT_FILL_GROSS');
});
await check('FIN-03 duplicate fill IDs cannot inflate PnL or fees', async () => {
  const result = await pnlOrder([realizedFill(), realizedFill()]);
  assert.equal(result.pnl, 3);
  assert.equal(result.fees, 0.1);
});
await check('FIN-04 conflict, wrong currency for PnL, identity and blank financial values fail closed', async () => {
  for (const fills of [
    [realizedFill(), realizedFill({ amount: 0.5 })],
    [realizedFill({ raw: { info: { realizedPnl: '' } } })],
    [realizedFill({ symbol: 'ETH/USDT:USDT' })],
    [realizedFill({ side: 'buy' })],
    [realizedFill({ raw: { info: { realizedPnl: '3', marginAsset: 'BTC' } } })]
  ]) assert.equal((await pnlOrder(fills)).source, 'UNRESOLVED_ZERO');
});
await check('FIN-05 partial fills or earlier partial exit do not qualify as trade total', async () => {
  assert.equal((await pnlOrder([realizedFill({ amount: 0.4 })])).source, 'UNRESOLVED_ZERO');
  assert.equal((await pnlOrder([realizedFill()], { actualEntryAmount: 1.5 })).source, 'UNRESOLVED_ZERO');
});
await check('FIN-06 missing exit ID yields unresolved without calling income', async () => {
  assert.equal((await pnlOrder([realizedFill()], { exitOrderId: undefined })).source, 'UNRESOLVED_ZERO');
});
await check('FIN-07 resolves multiple fills of same confirmed close, but not another asset fee', async () => {
  const result = await pnlOrder([
    realizedFill({ amount: 0.4, raw: { info: { realizedPnl: '-1', commission: '0.01', commissionAsset: 'BNB' } } }),
    realizedFill({ id: 'fill-2', amount: 0.6 })
  ], { type: 'SHORT' , exitOrderId: undefined, monitor: { physicalExit: { state: 'CONFIRMED', orderId: 'exit', filled: 1 } } });
  assert.equal(result.source, 'UNRESOLVED_ZERO'); // Both fills use the wrong side for a SHORT.
  const matched = await pnlOrder([
    realizedFill({ side: 'buy', amount: 0.4, raw: { info: { realizedPnl: '-1', commission: '0.01', commissionAsset: 'BNB' } } }),
    realizedFill({ id: 'fill-2', side: 'buy', amount: 0.6 })
  ], { type: 'SHORT', exitOrderId: undefined, monitor: { physicalExit: { state: 'CONFIRMED', orderId: 'exit', filled: 1 } } });
  assert.equal(matched.pnl, 2);
  assert.equal(matched.fees, 0.1);
});
await check('FIN-08 physical exit receipt retains exact ID for accounting', async () => {
  const f = await fixture();
  const t = trade();
  let matched = false;
  f.executor.resolveClosedTradePnl = async (_symbol, doc) => {
    matched = doc.monitor?.physicalExit?.orderId === 'exit1';
    return { pnl: 1, fees: 0, reliable: false, source: 'SYNTHETIC_GROSS' };
  };
  assert.equal(await f.monitor.closeTrade(t, {}, 'fixture'), true);
  assert.equal(matched, true);
  assert.equal(t.monitor.lastPhysicalExit.orderId, 'exit1');
});
await check('FIN-09 Binance sync sends child order ID rather than protective algo ID and saves provenance', async () => {
  const t = trade({ stopOrderId: 'algo-stop', actualEntryAmount: 1 });
  const f = await fixture({ trades: [t], amount: 0 });
  f.client.fetchOrder = async () => stop({ id: 'algo-stop', status: 'closed', filled: 1, average: 98,
    info: { algoId: 'algo-stop', actualOrderId: 'stop-child' } });
  f.executor.resolveClosedTradePnl = async (_symbol, _trade, { exitReceipt }) => {
    assert.equal(exitReceipt.orderId, 'stop-child');
    assert.equal(exitReceipt.average, 98);
    return { pnl: -2, fees: 0, reliable: false, source: 'BINANCE_EXIT_FILL_GROSS' };
  };
  await f.executor.syncPositions();
  assert.equal(t.status, 'CLOSED');
  assert.equal(t.monitor.protectionExitReceipt.orderId, 'stop-child');
  assert.equal(f.events.includes('risk'), false);
  assert.equal(f.outcomes.length, 0);
});
await check('FIN-10 the real Base normalization keeps order ID and requests Binance fills with that ID', async () => {
  let requests = 0;
  class SyntheticClient {
    async fetchMyTrades(symbol, since, limit, params) {
      requests++;
      assert.deepEqual([symbol, since, limit, params.orderId], ['BTC/USDT:USDT', undefined, 1000, '994']);
      return [{ id: '42', order: '994', symbol, side: 'sell', amount: 1, price: 103, fee: { cost: 0.1, currency: 'USDT' },
        info: { symbol: 'BTCUSDT', orderId: 994, id: 42, realizedPnl: '3', qty: '1', positionSide: 'BOTH' } }];
    }
  }
  const { BaseExchangeAdapter } = await load('backend/src/services/exchange/BaseExchangeAdapter.js', {
    ccxt: { default: { binance: SyntheticClient } }, '../../utils/logger.js': { default: logger },
    './observationExecutionLock.js': { protectObservationClient: client => client }
  });
  const { BinanceAdapter } = await load('backend/src/services/exchange/BinanceAdapter.js', {
    './BaseExchangeAdapter.js': { BaseExchangeAdapter }, '../../utils/logger.js': { default: logger }
  });
  const adapter = new BinanceAdapter(null, null);
  const t = { type: 'LONG', amount: 1, entryPrice: 100, exitOrderId: '994' };
  const result = await adapter.fetchClosedTradePnl('BTC/USDT:USDT', t, undefined, 0);
  assert.equal(result.pnl, 3);
  assert.equal(requests, 1);
  assert.equal((await adapter.fetchClosedTradePnl('BTC/USDT:USDT', { ...t, mode: 'TEST' }, undefined, 0)).reliable, false);
  assert.equal(requests, 1);
});
const paperSymbol = 'BTC/USDT:USDT';
await check('PAPER-01 entry and stop reads are independent from private client', async () => {
  const { PaperExchangeAdapter } = await loadPaper();
  const paper = new PaperExchangeAdapter(publicOnlyAdapter());
  const entry = await paper.createMarketOrder(paperSymbol, 'buy', 1, 'paper-entry');
  const stopAck = await paper.createConditionalStopOrder(paperSymbol, 'sell', 98, 1, 'paper-stop');
  assert.equal((await paper.ccxt.fetchOrder(entry.orderId, paperSymbol)).status, 'closed');
  assert.equal((await paper.fetchPosition(paperSymbol)).contracts, 1);
  assert.equal((await paper.ccxt.fetchOrder(stopAck.orderId, paperSymbol)).reduceOnly, true);
  assert.equal((await paper.ccxt.fetchOpenOrders('ETH/USDT:USDT')).length, 0);
});
await check('PAPER-02 concurrent replay does not double entry; conflicting client ID is refused', async () => {
  const { PaperExchangeAdapter } = await loadPaper();
  const paper = new PaperExchangeAdapter(publicOnlyAdapter());
  const results = await Promise.all(Array.from({ length: 2 }, () => paper.createMarketOrder(paperSymbol, 'buy', 1, 'paper-entry')));
  assert.equal(results[0].orderId, results[1].orderId);
  assert.equal((await paper.fetchPosition(paperSymbol)).contracts, 1);
  assert.equal((await paper.createMarketOrder(paperSymbol, 'buy', 2, 'paper-entry')).success, false);
});
await check('PAPER-03 reduce-only cannot invert exposure; residual and old stops are visible', async () => {
  const { PaperExchangeAdapter } = await loadPaper();
  const paper = new PaperExchangeAdapter(publicOnlyAdapter());
  await paper.createMarketOrder(paperSymbol, 'sell', 1, 'short');
  await paper.createConditionalStopOrder(paperSymbol, 'buy', 105, 1, 'short-stop');
  assert.equal((await paper.createMarketOrder(paperSymbol, 'sell', 1, 'wrong-exit', { reduceOnly: true })).success, false);
  const closed = await paper.createMarketOrder(paperSymbol, 'buy', 0.4, 'partial', { reduceOnly: true });
  assert.equal(closed.filled, 0.4);
  assert.equal((await paper.fetchPosition(paperSymbol)).contracts, 0.6);
  assert.equal((await paper.ccxt.fetchOpenOrders(paperSymbol)).length, 1);
  const final = await paper.createMarketOrder(paperSymbol, 'buy', 2, 'closing', { reduceOnly: true });
  assert.equal(final.filled, 0.6);
  assert.equal((await paper.fetchPosition(paperSymbol)).contracts, 0);
  assert.equal((await paper.ccxt.fetchOpenOrders(paperSymbol)).length, 0);
});
await check('PAPER-04 cancels by symbol and never removes last covering stop on an open position', async () => {
  const { PaperExchangeAdapter } = await loadPaper();
  const paper = new PaperExchangeAdapter(publicOnlyAdapter());
  await paper.createMarketOrder(paperSymbol, 'buy', 1, 'entry');
  const initial = await paper.createConditionalStopOrder(paperSymbol, 'sell', 98, 1, 'first');
  await assert.rejects(paper.ccxt.cancelOrder(initial.orderId, 'ETH/USDT:USDT'));
  await assert.rejects(paper.ccxt.cancelOrder(initial.orderId, paperSymbol), /PROTECTION_REQUIRED/);
  const replacement = await paper.createConditionalStopOrder(paperSymbol, 'sell', 99, 1, 'second');
  assert.equal((await paper.ccxt.cancelOrder(initial.orderId, paperSymbol)).status, 'canceled');
  assert.equal((await paper.ccxt.fetchOrder(replacement.orderId, paperSymbol)).status, 'open');
});
await check('PAPER-05 Registry reuses Paper state per exchange without mixing accounts or mode', async () => {
  const { PaperExchangeAdapter } = await loadPaper();
  const { exchangeRegistry } = await load('backend/src/services/exchange/ExchangeRegistry.js', {
    './PaperExchangeAdapter.js': { PaperExchangeAdapter }, './BinanceAdapter.js': { BinanceAdapter: null },
    './BybitAdapter.js': { BybitAdapter: null }, './OkxAdapter.js': { OkxAdapter: null },
    '../../models/Exchange.js': { Exchange: null }, '../../models/Settings.js': { Settings: null },
    '../../utils/encryption.js': { decrypt: forbidden }, '../../utils/logger.js': { default: logger }
  });
  const live = publicOnlyAdapter();
  exchangeRegistry.adapters = { binance: live, bybit: publicOnlyAdapter('bybit') };
  exchangeRegistry.paperMode = true;
  const paper = exchangeRegistry.getAdapter('binance');
  await paper.createMarketOrder(paperSymbol, 'buy', 1, 'entry');
  assert.equal(await exchangeRegistry.getAdapter('binance').fetchPosition(paperSymbol).then(p => p.contracts), 1);
  assert.equal(await exchangeRegistry.getAdapter('bybit').fetchPosition(paperSymbol).then(p => p.contracts), 0);
  exchangeRegistry.paperMode = false;
  assert.equal(exchangeRegistry.getAdapter('binance'), live);
  assert.equal(exchangeRegistry.getAdapter('binance', 'PAPER'), paper);
});
await check('PAPER-06 no position created on invalid price or provider failure', async () => {
  const { PaperExchangeAdapter } = await loadPaper();
  for (const getPrice of [async () => ({ price: -1 }), async () => { throw Error('MOCK_UNAVAILABLE'); }]) {
    const paper = new PaperExchangeAdapter({ ...publicOnlyAdapter(), getPrice });
    assert.equal((await paper.createMarketOrder(paperSymbol, 'buy', 1, 'invalid')).success, false);
    assert.equal((await paper.ccxt.fetchPositions([paperSymbol])).length, 0);
  }
});
await check('PAPER-07 ticker crossing TP cannot report an automatic Paper close with no exit receipt', async () => {
  const t = trade({ mode: 'TEST', orderId: 'PAPER_FIXTURE', takeProfit: 103, pnl: null, isManual: false });
  const f = await fixture({ trades: [t], testMode: true, paperAdapter: true });
  f.client.fetchTicker = async () => ({ last: 104 });
  await f.executor.syncPositions();
  assert.equal(t.status, 'OPEN');
  assert.equal(t.pnl, null);
  assert.equal(f.outcomes.length, 0);
});
const after = Object.fromEntries(sources.map(file => [file, hash(file)]));
await check('isolated tests did not change production source', () => assert.deepEqual(after, before));
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify({ generatedAt: new Date().toISOString(), nodeVersion: process.version,
  testHarnessHash: hash('backend/src/tests/nexusProtectionRecovery.isolated.mjs'), sourceHashes: before, results }, null, 2));
const quoteCsv = value => `"${String(value).replaceAll('"', '""')}"`;
fs.writeFileSync(path.join(output, 'results.csv'), 'name,status\n' + results.map(result => `${quoteCsv(result.name)},${result.status}`).join('\n') + '\n');
for (const result of results) console.log(`${result.status} ${result.name}${result.error ? '\n' + result.error : ''}`);
const failed = results.filter(result => result.status === 'FAIL').length;
console.log(`TOTAL=${results.length} PASS=${results.length - failed} FAIL=${failed}`);
process.exitCode = failed ? 1 : 0;
