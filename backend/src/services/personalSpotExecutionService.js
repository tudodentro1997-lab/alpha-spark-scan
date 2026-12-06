import crypto from 'crypto';
import { UserExchangeAccount } from '../models/UserExchangeAccount.js';
import { UserNexusSettings } from '../models/UserNexusSettings.js';
import { Trade } from '../models/Trade.js';
import { BinanceAdapter } from './exchange/BinanceAdapter.js';
import { decryptCredential } from '../utils/credentialVault.js';
import logger from '../utils/logger.js';
import { isObservationOnly, observationOrderRefusal } from './exchange/observationExecutionLock.js';

const EXECUTION_SCOPE = 'PERSONAL_REAL';
const MARKET_TYPE = 'spot';
const MAX_ALLOCATION_PCT = 95;
const MAX_OPEN_TRADES = 1;
const MAX_CONTRACT_AGE_MS = 5 * 60 * 1000;
const activeExecutions = new Set();
const activeMonitors = new Set();

function envTrue(name) {
  return String(process.env[name] || '').trim().toLowerCase() === 'true';
}

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function normalizeSpotSymbol(value) {
  const raw = String(value || '').toUpperCase().trim().replace(/[-_\s]/g, '').replace(':USDT', '');
  if (!raw) return '';
  if (raw.includes('/')) return raw;
  return raw.endsWith('USDT') ? `${raw.slice(0, -4)}/USDT` : `${raw}/USDT`;
}

function allowedSymbols() {
  return new Set(String(process.env.NEXUS_PERSONAL_SPOT_ALLOWED_SYMBOLS || 'BTC/USDT,ETH/USDT,SOL/USDT')
    .split(',').map(normalizeSpotSymbol).filter(Boolean));
}

function allocationPct() {
  const configured = Number(process.env.NEXUS_PERSONAL_SPOT_MAX_ALLOCATION_PCT);
  return Math.min(MAX_ALLOCATION_PCT, Math.max(1, Number.isFinite(configured) ? configured : MAX_ALLOCATION_PCT));
}

function rolloutMode() {
  return String(process.env.NEXUS_PERSONAL_SPOT_ROLLOUT_MODE || 'VALIDATION').trim().toUpperCase() === 'FULL'
    ? 'FULL'
    : 'VALIDATION';
}

function validationOrderCapUsdt() {
  const configured = Number(process.env.NEXUS_PERSONAL_SPOT_VALIDATION_MAX_ORDER_USDT);
  return Math.min(25, Math.max(5, Number.isFinite(configured) ? configured : 10));
}

function normalizedOrderStatus(order) {
  return String(order?.status || order?.info?.status || '').trim().toLowerCase();
}

function orderFilledAmount(order) {
  return positive(order?.filled ?? order?.info?.executedQty) || 0;
}

function orderAveragePrice(order) {
  return positive(order?.average ?? order?.price ?? order?.info?.price ?? order?.info?.avgPrice);
}

function quoteFee(order, quote = 'USDT') {
  const fees = Array.isArray(order?.fees) && order.fees.length > 0
    ? order.fees
    : (order?.fee ? [order.fee] : []);
  return fees.reduce((sum, fee) => String(fee?.currency || '').toUpperCase() === quote
    ? sum + (positive(fee?.cost) || 0)
    : sum, 0);
}

export function getPersonalSpotRolloutConfig() {
  const mode = rolloutMode();
  return {
    mode,
    maxOrderUsdt: mode === 'VALIDATION' ? validationOrderCapUsdt() : null,
    maxAllocationPct: allocationPct(),
    validationTargetTrades: Math.min(5, Math.max(3, Math.round(Number(process.env.NEXUS_PERSONAL_SPOT_VALIDATION_TARGET_TRADES) || 5)))
  };
}

export function calculateSpotSellableAmount({ order, symbol, adapter }) {
  const normalized = normalizeSpotSymbol(symbol);
  const base = normalized.split('/')[0];
  const filled = orderFilledAmount(order);
  const fees = Array.isArray(order?.fees) && order.fees.length > 0
    ? order.fees
    : (order?.fee ? [order.fee] : []);
  const baseFee = fees.reduce((sum, fee) => String(fee?.currency || '').toUpperCase() === base
    ? sum + (positive(fee?.cost) || 0)
    : sum, 0);
  const amount = Number(adapter.ccxt.amountToPrecision(normalized, Math.max(0, filled - baseFee)));
  return { amount, filled, baseFee };
}

export function classifyPersonalSpotProtection({ stopOrder, takeProfitOrder } = {}) {
  const stopStatus = normalizedOrderStatus(stopOrder);
  const takeProfitStatus = normalizedOrderStatus(takeProfitOrder);
  if (stopStatus === 'closed' && orderFilledAmount(stopOrder) > 0) {
    return { state: 'CLOSED', closeReason: 'STOP_LOSS', exitOrder: stopOrder };
  }
  if (takeProfitStatus === 'closed' && orderFilledAmount(takeProfitOrder) > 0) {
    return { state: 'CLOSED', closeReason: 'TAKE_PROFIT', exitOrder: takeProfitOrder };
  }
  const openStatuses = new Set(['open', 'new', 'partially_filled', 'partially-filled']);
  if (openStatuses.has(stopStatus) && openStatuses.has(takeProfitStatus)) {
    return { state: 'PROTECTED' };
  }
  const inactiveStatuses = new Set(['canceled', 'cancelled', 'expired', 'rejected']);
  if (inactiveStatuses.has(stopStatus) || inactiveStatuses.has(takeProfitStatus)) {
    return { state: 'UNPROTECTED', reason: 'OCO_PROTECTION_DEGRADED' };
  }
  return { state: 'UNKNOWN', reason: 'OCO_STATE_NOT_CONCLUSIVE' };
}

export function evaluatePersonalSpotRiskLimits({ recentTrades = [], equityUsdt, riskConfig = {}, now = Date.now() } = {}) {
  const equity = positive(equityUsdt);
  if (!equity) return { allowed: false, reason: 'PERSONAL_SPOT_EQUITY_UNAVAILABLE' };
  const dayStart = now - 24 * 60 * 60 * 1000;
  const weekStart = now - 7 * 24 * 60 * 60 * 1000;
  const timestampOf = trade => new Date(trade?.timestamp || trade?.closedAt || 0).getTime();
  const dailyTrades = recentTrades.filter(trade => timestampOf(trade) >= dayStart);
  const weeklyTrades = recentTrades.filter(trade => timestampOf(trade) >= weekStart);
  const unreliableClosed = weeklyTrades.some(trade => trade?.status === 'CLOSED' && trade?.pnlReliable === false);
  if (unreliableClosed) return { allowed: false, reason: 'PERSONAL_SPOT_UNRELIABLE_PNL_REQUIRES_REVIEW' };
  const losses = trades => Math.abs(trades.reduce((sum, trade) => sum + Math.min(0, Number(trade?.pnl || 0)), 0));
  const dailyLoss = losses(dailyTrades.filter(trade => trade?.status === 'CLOSED'));
  const weeklyLoss = losses(weeklyTrades.filter(trade => trade?.status === 'CLOSED'));
  const maxTradesPerDay = Math.min(5, Math.max(1, Math.round(Number(riskConfig.maxTradesPerDay) || 5)));
  const maxDailyLoss = equity * (Math.min(5, Math.max(0.5, Number(riskConfig.maxDailyLossPct) || 2)) / 100);
  const maxWeeklyLoss = equity * (Math.min(12, Math.max(1, Number(riskConfig.maxWeeklyLossPct) || 5)) / 100);
  if (dailyTrades.length >= maxTradesPerDay) return { allowed: false, reason: 'PERSONAL_SPOT_DAILY_TRADE_LIMIT', dailyTrades: dailyTrades.length };
  if (dailyLoss >= maxDailyLoss) return { allowed: false, reason: 'PERSONAL_SPOT_DAILY_LOSS_LIMIT', dailyLoss, maxDailyLoss };
  if (weeklyLoss >= maxWeeklyLoss) return { allowed: false, reason: 'PERSONAL_SPOT_WEEKLY_LOSS_LIMIT', weeklyLoss, maxWeeklyLoss };
  return { allowed: true, dailyTrades: dailyTrades.length, dailyLoss, weeklyLoss, maxDailyLoss, maxWeeklyLoss };
}

export function getPersonalSpotExecutionOwnerUid() {
  return String(process.env.NEXUS_PERSONAL_SPOT_OWNER_UID || '').trim();
}

export function isPersonalSpotAutoExecutionEnabled() {
  return envTrue('NEXUS_PERSONAL_SPOT_AUTO_EXECUTION_ENABLED');
}

export function getPersonalSpotExecutionReadiness(account = null, userId = null) {
  const ownerUid = getPersonalSpotExecutionOwnerUid();
  const isOwner = Boolean(userId && (!ownerUid || String(userId) === ownerUid));
  const enabled = !isObservationOnly() && isPersonalSpotAutoExecutionEnabled();
  const connected = account?.connectionStatus === 'CONNECTED' && account?.permissionsVerified === true;
  const missing = [];
  if (!enabled) missing.push('NEXUS_PERSONAL_SPOT_AUTO_EXECUTION_ENABLED=true');
  if (userId && !isOwner) missing.push('Conta nao autorizada como dona da execucao pessoal');
  if (!connected) missing.push('Conta Binance Spot conectada com permissoes verificadas');
  return {
    marketType: MARKET_TYPE,
    ready: enabled && isOwner && connected,
    canAnalyze: true,
    canConnectExchange: true,
    canExecuteRealOrders: enabled && isOwner && connected,
    ownerOnly: true,
    ownerPinnedByEnvironment: Boolean(ownerUid),
    allocationPct: allocationPct(),
    rollout: getPersonalSpotRolloutConfig(),
    maxOpenTrades: MAX_OPEN_TRADES,
    allowedSymbols: [...allowedSymbols()],
    reason: enabled
      ? 'Execucao pessoal requer admin autenticado, armamento explicito e contrato de sinal protegido.'
      : 'Execucao pessoal Spot desativada no servidor.',
    missing,
    accountConnected: connected
  };
}

export function validatePersonalSpotSignal(signal = {}, currentPrice = null, now = Date.now()) {
  const contract = signal.executionContract || {};
  const direction = String(signal.direction || signal.signal || signal.rawSignal || '').toUpperCase();
  const marketType = String(signal.marketType || contract.market || '').toLowerCase();
  const symbol = normalizeSpotSymbol(signal.symbol);
  const lockedAt = Date.parse(contract.lockedAt || '');
  const entryLow = positive(signal.entryLow ?? contract.entryLow ?? contract.entryRange?.low);
  const entryHigh = positive(signal.entryHigh ?? contract.entryHigh ?? contract.entryRange?.high);
  const stopLoss = positive(signal.stopLoss ?? contract.stopLoss);
  const takeProfit = positive(signal.takeProfit1 ?? signal.takeProfit ?? contract.takeProfit1);
  const price = positive(currentPrice);

  if (marketType !== MARKET_TYPE) return { allowed: false, reason: 'PERSONAL_SPOT_MARKET_REQUIRED' };
  if (direction !== 'LONG') return { allowed: false, reason: 'PERSONAL_SPOT_LONG_ONLY' };
  if (String(contract.source || '').toLowerCase() !== 'auto_signal_feed') return { allowed: false, reason: 'PERSONAL_SPOT_CONTRACT_REQUIRED' };
  if (!Number.isFinite(lockedAt) || now - lockedAt < 0 || now - lockedAt > MAX_CONTRACT_AGE_MS) return { allowed: false, reason: 'PERSONAL_SPOT_CONTRACT_STALE' };
  if (!allowedSymbols().has(symbol)) return { allowed: false, reason: 'PERSONAL_SPOT_SYMBOL_NOT_ALLOWED' };
  if (!(entryLow && entryHigh && stopLoss && takeProfit && stopLoss < entryLow && entryLow <= entryHigh && entryHigh < takeProfit)) return { allowed: false, reason: 'PERSONAL_SPOT_INVALID_PLAN' };
  if (price && (price < entryLow || price > entryHigh)) return { allowed: false, reason: 'PERSONAL_SPOT_ENTRY_OUT_OF_RANGE' };
  if (price && price >= takeProfit) return { allowed: false, reason: 'PERSONAL_SPOT_TARGET_ALREADY_REACHED' };
  const entryReference = price || entryHigh;
  const stopLossPct = ((entryReference - stopLoss) / entryReference) * 100;
  const maxStopLossPct = Math.min(5, Math.max(0.25, Number(process.env.NEXUS_PERSONAL_SPOT_MAX_STOP_LOSS_PCT) || 3));
  if (stopLossPct > maxStopLossPct) return { allowed: false, reason: 'PERSONAL_SPOT_STOP_TOO_WIDE' };
  return { allowed: true, symbol, direction, entryLow, entryHigh, stopLoss, takeProfit, currentPrice: price, stopLossPct };
}

export function calculatePersonalSpotAmount({ freeUsdt, price, adapter, symbol }) {
  const rollout = getPersonalSpotRolloutConfig();
  const percentageQuote = Number(freeUsdt) * (allocationPct() / 100);
  const usableQuote = rollout.mode === 'VALIDATION'
    ? Math.min(percentageQuote, rollout.maxOrderUsdt)
    : percentageQuote;
  if (!(usableQuote > 0 && Number(price) > 0)) return { allowed: false, reason: 'PERSONAL_SPOT_INSUFFICIENT_BALANCE' };
  const normalized = normalizeSpotSymbol(symbol);
  const amount = Number(adapter.ccxt.amountToPrecision(normalized, usableQuote / Number(price)));
  const market = adapter.ccxt.market(normalized);
  const minAmount = Number(market?.limits?.amount?.min || 0);
  const minCost = Number(market?.limits?.cost?.min || 0);
  if (!(amount > 0) || (minAmount > 0 && amount < minAmount) || (minCost > 0 && amount * Number(price) < minCost)) return { allowed: false, reason: 'PERSONAL_SPOT_ORDER_BELOW_BINANCE_MINIMUM' };
  return { allowed: true, amount, allocatedQuote: usableQuote, allocationPct: allocationPct(), rolloutMode: rollout.mode };
}

function clientOrderId(prefix, symbol) {
  const compact = String(symbol).replace(/[^A-Z0-9]/gi, '').slice(0, 10);
  return `${prefix}${compact}${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`.slice(0, 32);
}

export async function armPersonalSpotExecution(userId) {
  if (isObservationOnly()) return observationOrderRefusal();
  const account = await UserExchangeAccount.findOne({ userId, exchangeId: 'binance' });
  if (!getPersonalSpotExecutionReadiness(account, userId).ready) {
    const error = new Error('A execucao Spot pessoal ainda nao esta pronta para armamento.');
    error.code = 'PERSONAL_SPOT_NOT_READY';
    throw error;
  }
  return UserNexusSettings.findOneAndUpdate({ userId }, { $set: { enabled: true, mode: 'AUTO', realExecutionEnabled: true } }, { new: true, upsert: true, setDefaultsOnInsert: true });
}

async function resolveArmedPersonalSpotOwnerUid({ includeOpenTrades = false } = {}) {
  const pinnedOwner = getPersonalSpotExecutionOwnerUid();
  if (pinnedOwner) return pinnedOwner;
  const armed = await UserNexusSettings.find({ enabled: true, mode: 'AUTO', realExecutionEnabled: true })
    .select('userId')
    .limit(2)
    .lean();
  if (armed.length === 1) return String(armed[0].userId);
  if (!includeOpenTrades) return null;
  const openOwners = await Trade.distinct('userId', {
    executionScope: EXECUTION_SCOPE,
    marketType: MARKET_TYPE,
    status: { $in: ['OPEN', 'PENDING'] }
  });
  return openOwners.length === 1 ? String(openOwners[0]) : null;
}

export async function disarmPersonalSpotExecution(userId) {
  return UserNexusSettings.findOneAndUpdate({ userId }, { $set: { enabled: false, mode: 'PAPER', realExecutionEnabled: false } }, { new: true, upsert: true, setDefaultsOnInsert: true });
}

export async function executePersonalSpotSignal({ userId, signal, source = 'scheduler' } = {}) {
  if (isObservationOnly()) return observationOrderRefusal();
  const ownerUid = getPersonalSpotExecutionOwnerUid();
  if (!isPersonalSpotAutoExecutionEnabled() || (ownerUid && String(userId) !== ownerUid)) return { skipped: true, reason: 'PERSONAL_SPOT_EXECUTION_DISABLED' };
  if (activeExecutions.has(userId)) return { skipped: true, reason: 'PERSONAL_SPOT_EXECUTION_IN_PROGRESS' };
  activeExecutions.add(userId);
  let recoveryAdapter = null;
  let recoveryTrade = null;
  let recoveryAmount = 0;
  try {
    const [settings, account, activeTrades] = await Promise.all([
      UserNexusSettings.findOne({ userId }),
      UserExchangeAccount.findOne({ userId, exchangeId: 'binance' }).select('+encryptedApiKey +encryptedSecret'),
      Trade.countDocuments({ userId, executionScope: EXECUTION_SCOPE, marketType: MARKET_TYPE, status: { $in: ['PENDING', 'OPEN'] } })
    ]);
    if (!(settings?.enabled && settings.mode === 'AUTO' && settings.realExecutionEnabled)) return { skipped: true, reason: 'PERSONAL_SPOT_NOT_ARMED' };
    if (activeTrades >= MAX_OPEN_TRADES) return { skipped: true, reason: 'PERSONAL_SPOT_MAX_OPEN_TRADES' };
    if (!(account?.hasCredentials && account?.isActive && account.connectionStatus === 'CONNECTED' && account.permissionsVerified && account.encryptedApiKey && account.encryptedSecret)) return { skipped: true, reason: 'PERSONAL_SPOT_ACCOUNT_NOT_READY' };

    const adapter = new BinanceAdapter(decryptCredential(account.encryptedApiKey), decryptCredential(account.encryptedSecret), { marketType: MARKET_TYPE });
    recoveryAdapter = adapter;
    await adapter.initialize();
    const symbol = normalizeSpotSymbol(signal?.symbol);
    const ticker = await adapter.ccxt.fetchTicker(symbol);
    const currentPrice = positive(ticker?.last ?? ticker?.close);
    const validation = validatePersonalSpotSignal(signal, currentPrice);
    if (!validation.allowed) return { skipped: true, reason: validation.reason };
    const existing = await Trade.findOne({ userId, exchangeAccountId: account._id, executionScope: EXECUTION_SCOPE, marketType: MARKET_TYPE, symbol, status: { $in: ['PENDING', 'OPEN'] } });
    if (existing) return { skipped: true, reason: 'PERSONAL_SPOT_SYMBOL_ALREADY_OPEN', tradeId: existing._id };

    const balance = await adapter.ccxt.fetchBalance();
    const recentTrades = await Trade.find({
      userId,
      executionScope: EXECUTION_SCOPE,
      marketType: MARKET_TYPE,
      timestamp: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }
    }).select('status pnl pnlReliable timestamp closedAt').lean();
    const riskCheck = evaluatePersonalSpotRiskLimits({
      recentTrades,
      equityUsdt: Number(balance?.total?.USDT || balance?.free?.USDT || 0),
      riskConfig: settings.riskConfig
    });
    if (!riskCheck.allowed) return { skipped: true, reason: riskCheck.reason };
    const sizing = calculatePersonalSpotAmount({ freeUsdt: Number(balance?.free?.USDT || 0), price: currentPrice, adapter, symbol });
    if (!sizing.allowed) return { skipped: true, reason: sizing.reason };

    const entryClientOrderId = clientOrderId('psb', symbol);
    const trade = await Trade.create({
      userId, exchangeAccountId: account._id, executionScope: EXECUTION_SCOPE, marketType: MARKET_TYPE, exchange: 'binance', symbol,
      type: 'LONG', side: 'buy', amount: sizing.amount, requestedAmount: sizing.amount, remainingAmount: sizing.amount, entryPrice: currentPrice,
      stopLoss: validation.stopLoss, initialStopLoss: validation.stopLoss, takeProfit: validation.takeProfit,
      score: Number(signal.confidenceScore || signal.score || 0), reason: `Personal Spot ${source}: ${signal.executionContract?.feedId || symbol}`,
      tradeContext: { source, contract: signal.executionContract, allocationPct: sizing.allocationPct }, mode: 'REAL', autoManage: false,
      status: 'PENDING', orderState: 'PENDING_ENTRY', clientOrderId: entryClientOrderId,
      executionEvents: [{ at: new Date(), type: 'ENTRY_SUBMITTED', source }]
    });
    recoveryTrade = trade;
    const entry = await adapter.createMarketOrder(symbol, 'buy', sizing.amount, entryClientOrderId);
    if (!entry?.success || !(Number(entry.filled) > 0)) {
      trade.status = 'ERROR'; trade.orderState = 'EXECUTION_ERROR';
      trade.executionEvents.push({ at: new Date(), type: 'ENTRY_FAILED', reason: entry?.error || 'NO_CONFIRMED_FILL' });
      await trade.save();
      return { success: false, reason: 'PERSONAL_SPOT_ENTRY_FAILED', tradeId: trade._id };
    }
    const filledPrice = positive(entry.price) || currentPrice;
    const sellable = calculateSpotSellableAmount({ order: entry.raw || entry, symbol, adapter });
    const filledAmount = sellable.amount;
    if (!(filledAmount > 0)) {
      trade.status = 'ERROR'; trade.orderState = 'DESYNC_REQUIRES_ATTENTION'; trade.orderId = entry.orderId || null;
      trade.executionEvents.push({ at: new Date(), type: 'ENTRY_FILL_NOT_SELLABLE', filled: sellable.filled, baseFee: sellable.baseFee });
      await trade.save();
      await disarmPersonalSpotExecution(userId);
      return { success: false, reason: 'PERSONAL_SPOT_ENTRY_AMOUNT_UNPROTECTED', tradeId: trade._id };
    }
    recoveryAmount = filledAmount;
    trade.orderId = entry.orderId || null;
    trade.actualEntryAmount = filledAmount;
    trade.actualEntryPrice = filledPrice;
    trade.remainingAmount = filledAmount;
    trade.orderState = 'ENTRY_FILLED';
    trade.executionEvents.push({ at: new Date(), type: 'ENTRY_FILL_CONFIRMED', amount: filledAmount, price: filledPrice, baseFee: sellable.baseFee });
    await trade.save();
    const stopLimitPrice = Number((validation.stopLoss * 0.998).toFixed(12));
    const oco = await adapter.createSpotOcoSellOrder(symbol, filledAmount, { takeProfitPrice: validation.takeProfit, stopPrice: validation.stopLoss, stopLimitPrice, clientOrderId: clientOrderId('pso', symbol) });
    if (!oco?.success) {
      const protectionCancelled = await adapter.cancelOrdersBySymbol(symbol).catch(() => false);
      const emergency = await adapter.createMarketOrder(symbol, 'sell', filledAmount, clientOrderId('pse', symbol));
      const emergencyConfirmed = emergency?.success === true && Number(emergency.filled) > 0;
      trade.executionEvents.push({ at: new Date(), type: 'OCO_FAILED_EMERGENCY_SELL', ocoError: oco?.error || 'UNKNOWN', protectionCancelled, emergencySuccess: emergencyConfirmed });
      await disarmPersonalSpotExecution(userId);
      recoveryAmount = 0;
      if (protectionCancelled && emergencyConfirmed) {
        await finalizePersonalSpotTrade(trade, emergency.raw || emergency, 'OCO_FAILED_EMERGENCY_SELL');
      } else {
        trade.status = 'OPEN';
        trade.orderState = 'DESYNC_REQUIRES_ATTENTION';
        trade.remainingAmount = emergencyConfirmed ? 0 : filledAmount;
        trade.pnlReliable = false;
        trade.monitor = { ...(trade.monitor || {}), desyncReason: 'OCO_OR_EMERGENCY_EXIT_UNCONFIRMED', desyncAt: new Date() };
        await trade.save();
      }
      logger.error(`[PERSONAL-SPOT] OCO falhou para ${symbol}; venda de emergencia solicitada. trade=${trade._id}`);
      return { success: false, reason: 'PERSONAL_SPOT_PROTECTION_FAILED', tradeId: trade._id, emergencySellConfirmed: emergencyConfirmed, protectionCancelled };
    }
    trade.status = 'OPEN'; trade.orderState = 'PROTECTED'; trade.orderId = entry.orderId || null; trade.actualEntryAmount = filledAmount; trade.actualEntryPrice = filledPrice; trade.remainingAmount = filledAmount;
    trade.stopOrderId = oco.stopOrderId; trade.tpOrderIds = [oco.takeProfitOrderId];
    trade.monitor = { protectionType: 'BINANCE_SPOT_OCO', orderListId: oco.orderListId || null, createdAt: new Date() };
    trade.executionEvents.push({ at: new Date(), type: 'SPOT_OCO_PROTECTED', orderListId: oco.orderListId || null });
    await trade.save();
    recoveryAmount = 0;
    logger.info(`[PERSONAL-SPOT] Ordem pessoal protegida aberta para ${symbol}. trade=${trade._id}`);
    return { success: true, tradeId: trade._id, symbol, amount: filledAmount, entryPrice: filledPrice };
  } catch (error) {
    logger.error(`[PERSONAL-SPOT] Falha de execucao pessoal: ${error.message}`);
    if (recoveryAdapter && recoveryTrade && recoveryAmount > 0) {
      try {
        const recovered = await emergencyCloseUnprotectedTrade(recoveryTrade, recoveryAdapter, 'EXECUTION_EXCEPTION_AFTER_FILL');
        await disarmPersonalSpotExecution(userId);
        return { success: false, reason: 'PERSONAL_SPOT_RECOVERED_AFTER_EXCEPTION', recovery: recovered };
      } catch (recoveryError) {
        logger.error(`[PERSONAL-SPOT] Recuperacao apos fill tambem falhou: ${recoveryError.message}`);
        await markPersonalSpotDesync(recoveryTrade, 'EXECUTION_AND_RECOVERY_FAILED').catch(() => null);
      }
    }
    return { success: false, reason: 'PERSONAL_SPOT_EXECUTION_ERROR' };
  } finally {
    activeExecutions.delete(userId);
  }
}

async function finalizePersonalSpotTrade(trade, exitOrder, closeReason) {
  const exitPrice = orderAveragePrice(exitOrder);
  const exitAmount = orderFilledAmount(exitOrder) || Number(trade.remainingAmount || trade.actualEntryAmount || trade.amount || 0);
  const entryPrice = positive(trade.actualEntryPrice ?? trade.entryPrice);
  const fee = quoteFee(exitOrder);
  const reliable = Boolean(exitPrice && exitAmount > 0 && entryPrice);
  trade.status = 'CLOSED';
  trade.orderState = 'CLOSED_CONFIRMED';
  trade.remainingAmount = 0;
  trade.closedAt = new Date();
  trade.closeReason = closeReason;
  trade.feesPaid = Number(trade.feesPaid || 0) + fee;
  trade.pnl = reliable ? ((exitPrice - entryPrice) * exitAmount) - fee : 0;
  trade.pnlReliable = reliable;
  trade.realizedPnlSource = reliable ? 'BINANCE_SPOT_OCO_FILL' : 'BINANCE_SPOT_OCO_FILL_INCOMPLETE';
  trade.lastSyncAt = new Date();
  trade.executionEvents.push({
    at: new Date(),
    type: 'SPOT_OCO_CLOSED',
    closeReason,
    exitOrderId: String(exitOrder?.id || exitOrder?.orderId || ''),
    exitPrice,
    exitAmount,
    pnlReliable: reliable
  });
  await trade.save();
  return { success: true, state: 'CLOSED', tradeId: trade._id, closeReason, exitPrice, pnl: trade.pnl, pnlReliable: reliable };
}

async function markPersonalSpotDesync(trade, reason) {
  trade.orderState = 'DESYNC_REQUIRES_ATTENTION';
  trade.lastSyncAt = new Date();
  trade.monitor = { ...(trade.monitor || {}), desyncReason: reason, desyncAt: new Date() };
  trade.executionEvents.push({ at: new Date(), type: 'PERSONAL_SPOT_DESYNC', reason });
  await trade.save();
  await disarmPersonalSpotExecution(String(trade.userId));
  return { success: false, state: 'DESYNC', tradeId: trade._id, reason };
}

async function emergencyCloseUnprotectedTrade(trade, adapter, reason) {
  if (isObservationOnly()) return observationOrderRefusal();
  const symbol = normalizeSpotSymbol(trade.symbol);
  await adapter.cancelOrdersBySymbol(symbol).catch(() => false);
  const balance = await adapter.ccxt.fetchBalance();
  const base = symbol.split('/')[0];
  const available = positive(balance?.total?.[base]) || positive(balance?.free?.[base]) || 0;
  const requested = positive(trade.remainingAmount ?? trade.actualEntryAmount ?? trade.amount) || 0;
  const amount = Number(adapter.ccxt.amountToPrecision(symbol, Math.min(available, requested)));
  if (!(amount > 0)) return markPersonalSpotDesync(trade, `${reason}:NO_SELLABLE_BALANCE`);
  const exit = await adapter.createMarketOrder(symbol, 'sell', amount, clientOrderId('psm', symbol));
  if (!exit?.success || !(Number(exit.filled) > 0)) return markPersonalSpotDesync(trade, `${reason}:EMERGENCY_SELL_UNCONFIRMED`);
  trade.executionEvents.push({ at: new Date(), type: 'UNPROTECTED_EMERGENCY_EXIT', reason });
  return finalizePersonalSpotTrade(trade, exit.raw || exit, 'EMERGENCY_UNPROTECTED_EXIT');
}

export async function reconcilePersonalSpotTrade(trade, adapter) {
  if (isObservationOnly()) return observationOrderRefusal();
  const symbol = normalizeSpotSymbol(trade?.symbol);
  const stopOrderId = String(trade?.stopOrderId || '').trim();
  const takeProfitOrderId = String(trade?.tpOrderIds?.[0] || '').trim();
  if (!symbol) return markPersonalSpotDesync(trade, 'SPOT_SYMBOL_MISSING');
  if (!stopOrderId || !takeProfitOrderId) {
    const acquiredAmount = positive(trade?.remainingAmount ?? trade?.actualEntryAmount);
    return acquiredAmount
      ? emergencyCloseUnprotectedTrade(trade, adapter, 'OCO_CHILD_ORDER_IDS_MISSING')
      : markPersonalSpotDesync(trade, 'OCO_CHILD_ORDER_IDS_MISSING');
  }
  if (!adapter?.ccxt?.fetchOrder) return markPersonalSpotDesync(trade, 'EXCHANGE_FETCH_ORDER_UNAVAILABLE');

  let stopOrder;
  let takeProfitOrder;
  try {
    [stopOrder, takeProfitOrder] = await Promise.all([
      adapter.ccxt.fetchOrder(stopOrderId, symbol),
      adapter.ccxt.fetchOrder(takeProfitOrderId, symbol)
    ]);
  } catch (error) {
    trade.lastSyncAt = new Date();
    trade.monitor = {
      ...(trade.monitor || {}),
      consecutiveSyncErrors: Number(trade.monitor?.consecutiveSyncErrors || 0) + 1,
      lastSyncError: String(error?.message || 'FETCH_ORDER_FAILED').slice(0, 240),
      lastSyncErrorAt: new Date()
    };
    await trade.save();
    if (trade.monitor.consecutiveSyncErrors >= 3) {
      await disarmPersonalSpotExecution(String(trade.userId));
      return { success: false, state: 'SYNC_ERROR', tradeId: trade._id, reason: 'THREE_CONSECUTIVE_SYNC_ERRORS' };
    }
    return { success: false, state: 'SYNC_ERROR', tradeId: trade._id, reason: 'FETCH_ORDER_FAILED' };
  }

  const protection = classifyPersonalSpotProtection({ stopOrder, takeProfitOrder });
  if (protection.state === 'CLOSED') return finalizePersonalSpotTrade(trade, protection.exitOrder, protection.closeReason);
  if (protection.state === 'UNPROTECTED') return emergencyCloseUnprotectedTrade(trade, adapter, protection.reason);
  if (protection.state === 'UNKNOWN') {
    trade.lastSyncAt = new Date();
    trade.monitor = { ...(trade.monitor || {}), lastUnknownOcoStateAt: new Date(), lastUnknownOcoReason: protection.reason };
    await trade.save();
    return { success: false, state: 'UNKNOWN', tradeId: trade._id, reason: protection.reason };
  }

  const balance = await adapter.ccxt.fetchBalance();
  const base = symbol.split('/')[0];
  const expected = positive(trade.remainingAmount ?? trade.actualEntryAmount ?? trade.amount) || 0;
  const baseTotal = positive(balance?.total?.[base]) || 0;
  if (expected > 0 && baseTotal < expected * 0.98) return markPersonalSpotDesync(trade, 'BASE_BALANCE_BELOW_PROTECTED_AMOUNT');

  trade.orderState = 'PROTECTED';
  trade.lastSyncAt = new Date();
  trade.monitor = {
    ...(trade.monitor || {}),
    consecutiveSyncErrors: 0,
    lastProtectionCheckAt: new Date(),
    verifiedBaseBalance: baseTotal
  };
  await trade.save();
  return { success: true, state: 'PROTECTED', tradeId: trade._id };
}

export async function monitorPersonalSpotOpenTrades() {
  if (isObservationOnly()) return observationOrderRefusal();
  const ownerUid = await resolveArmedPersonalSpotOwnerUid({ includeOpenTrades: true });
  if (!ownerUid) return { skipped: true, reason: 'PERSONAL_SPOT_OWNER_NOT_CONFIGURED' };
  if (activeMonitors.has(ownerUid)) return { skipped: true, reason: 'PERSONAL_SPOT_MONITOR_IN_PROGRESS' };
  activeMonitors.add(ownerUid);
  try {
    const trades = await Trade.find({
      userId: ownerUid,
      executionScope: EXECUTION_SCOPE,
      marketType: MARKET_TYPE,
      status: { $in: ['OPEN', 'PENDING'] }
    }).limit(MAX_OPEN_TRADES);
    if (trades.length === 0) return { success: true, monitored: 0, results: [] };

    const account = await UserExchangeAccount.findOne({ userId: ownerUid, exchangeId: 'binance' }).select('+encryptedApiKey +encryptedSecret');
    if (!(account?.encryptedApiKey && account?.encryptedSecret && account?.connectionStatus === 'CONNECTED')) {
      await disarmPersonalSpotExecution(ownerUid);
      return { success: false, monitored: 0, reason: 'PERSONAL_SPOT_MONITOR_ACCOUNT_NOT_READY' };
    }
    const adapter = new BinanceAdapter(decryptCredential(account.encryptedApiKey), decryptCredential(account.encryptedSecret), { marketType: MARKET_TYPE });
    await adapter.initialize();
    const results = [];
    for (const trade of trades) results.push(await reconcilePersonalSpotTrade(trade, adapter));
    return { success: results.every(result => result.success !== false), monitored: trades.length, results };
  } catch (error) {
    logger.error(`[PERSONAL-SPOT] Falha no monitor pessoal: ${error.message}`);
    return { success: false, reason: 'PERSONAL_SPOT_MONITOR_ERROR' };
  } finally {
    activeMonitors.delete(ownerUid);
  }
}

export async function runPersonalSpotAutoExecution(scanResult = {}, source = 'scheduler') {
  if (isObservationOnly()) return observationOrderRefusal();
  if (!isPersonalSpotAutoExecutionEnabled()) return { skipped: true, reason: 'PERSONAL_SPOT_EXECUTION_DISABLED' };
  const ownerUid = await resolveArmedPersonalSpotOwnerUid();
  if (!ownerUid) return { skipped: true, reason: 'PERSONAL_SPOT_OWNER_NOT_ARMED' };
  const { getAutoSignalExecutableContracts } = await import('./autoSignalFeedService.js');
  const contracts = getAutoSignalExecutableContracts(scanResult?.elite || [], MARKET_TYPE).contracts;
  const candidate = contracts.map(contract => contract.signal).find(signal => validatePersonalSpotSignal(signal).allowed);
  if (!candidate) return { skipped: true, reason: 'PERSONAL_SPOT_NO_ELIGIBLE_SIGNAL' };
  return executePersonalSpotSignal({ userId: ownerUid, signal: candidate, source });
}
