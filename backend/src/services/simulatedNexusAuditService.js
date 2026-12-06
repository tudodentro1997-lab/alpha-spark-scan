import logger from '../utils/logger.js';
import { Settings } from '../models/Settings.js';
import { SimulatedNexusTrade } from '../models/SimulatedNexusTrade.js';
import { NexusDailyAudit } from '../models/NexusDailyAudit.js';
import { exchange } from './exchange.js';
import { buildAutoSignalFeedItem } from './autoSignalFeedService.js';

const SAO_PAULO_TZ = 'America/Sao_Paulo';
const VALID_DECISION_STATUSES = new Set(['PUBLISHED', 'EXECUTABLE']);
const EXCLUDED_STATUSES = new Set(['REJECTED', 'VISUAL_ONLY', 'NO_TRADE', 'EXECUTION_BLOCKED']);
const EXCLUDED_STAGES = new Set(['BLOCKED_OR_REJECTED', 'NEUTRAL']);
const DEFAULT_MONITOR_LIMIT = 80;
const AUDIT_RESET_SETTING_KEY = 'nexus_sim_audit_started_at';
const AUTO_SIGNAL_FEED_SOURCES = new Set([
  'scheduler_boot',
  'scheduler_scan',
  'futures_fast_discovery',
  'public_spot_boot',
  'public_spot_scheduler',
  'scheduler_traditional_boot',
  'scheduler_traditional_scan'
]);
const TRADITIONAL_MARKETS = new Set(['forex', 'stock', 'commodity']);

function isSimulatedNexusAuditEnabled() {
  return String(process.env.NEXUS_SIMULATED_AUDIT_ENABLED || 'true').toLowerCase() !== 'false';
}

function round(value, digits = 4) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Number(number.toFixed(digits));
}

export function normalizeAuditDirection(value) {
  const upper = String(value || '').toUpperCase();
  if (upper.includes('LONG') || upper === 'BUY') return 'LONG';
  if (upper.includes('SHORT') || upper === 'SELL') return 'SHORT';
  return 'NO_TRADE';
}

function positiveNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
  }
  return 0;
}

export function getAuditDayKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SAO_PAULO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const lookup = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${lookup.year}-${lookup.month}-${lookup.day}`;
}

function scoreBucket(score) {
  const value = Number(score) || 0;
  if (value >= 90) return '90+';
  if (value >= 80) return '80-89';
  if (value >= 70) return '70-79';
  if (value >= 60) return '60-69';
  if (value >= 50) return '50-59';
  return '0-49';
}

function sourceGroupFromRecord(record = {}) {
  const source = String(record.source || '').toLowerCase();
  const mode = String(record.mode || record.analysisMode || '').toLowerCase();
  if (source.includes('manual') || mode.includes('manual')) return 'manual';
  if (source.includes('radar')) return 'radar';
  if (source.includes('execution') || source.includes('executor') || record.executionOutcome) return 'execution';
  if (AUTO_SIGNAL_FEED_SOURCES.has(source)) return 'autoscan';
  return 'other';
}

function isAutoSignalFeedEligibleRecord(record = {}) {
  const source = String(record.source || '').toLowerCase();
  if (!AUTO_SIGNAL_FEED_SOURCES.has(source)) return false;
  const item = buildAutoSignalFeedItem(record, {
    market: record.marketType,
    generatedAt: new Date(Number(record.timestamp || Date.now())).toISOString()
  });
  return Boolean(item?.readyToTrade);
}

function applySourceGroupFilter(filter, sourceGroup) {
  if (sourceGroup === 'autoscan') {
    filter.source = { $in: [...AUTO_SIGNAL_FEED_SOURCES] };
    return filter;
  }
  if (sourceGroup !== 'all') filter.sourceGroup = sourceGroup;
  return filter;
}

function normalizeStrategy(record = {}) {
  const raw = String(record.setupType || record.routeKey || record.route || record.dominantRegime || 'UNCLASSIFIED').toUpperCase();
  if (raw.includes('REVERS')) return 'REVERSAL';
  if (raw.includes('PULLBACK')) return 'PULLBACK';
  if (raw.includes('CONTINU') || raw.includes('TREND')) return 'CONTINUATION';
  if (raw.includes('SQUEEZE') || raw.includes('VCP')) return 'SQUEEZE';
  if (raw.includes('BREAKDOWN')) return 'BREAKDOWN';
  if (raw.includes('BREAKOUT')) return 'BREAKOUT';
  if (raw.includes('RANGE')) return 'RANGE';
  return raw || 'UNCLASSIFIED';
}

function getPrincipalTakeProfit(record = {}) {
  return positiveNumber(record.takeProfit3, record.takeProfit2, record.takeProfit1);
}

export function isEligibleSimulatedNexusSignal(record = {}) {
  const direction = normalizeAuditDirection(record.direction || record.frozenPlan?.direction);
  const decisionStatus = String(record.decisionStatus || '').toUpperCase();
  const opportunityStage = String(record.opportunityStage || record.stage || '').toUpperCase();
  const entry = positiveNumber(record.entry, record.frozenPlan?.entry);
  const stopLoss = positiveNumber(record.stopLoss, record.frozenPlan?.stopLoss);
  const takeProfit = getPrincipalTakeProfit(record);

  if (!record.signalId || direction === 'NO_TRADE') return { eligible: false, reason: 'NO_SIGNAL_ID_OR_DIRECTION' };
  if (EXCLUDED_STATUSES.has(decisionStatus) || EXCLUDED_STAGES.has(opportunityStage)) {
    return { eligible: false, reason: 'BLOCKED_OR_VISUAL_SIGNAL' };
  }
  if (decisionStatus && !VALID_DECISION_STATUSES.has(decisionStatus)) {
    return { eligible: false, reason: 'UNSUPPORTED_DECISION_STATUS' };
  }
  // A published observation or legacy candidate is not an authorized trade.
  if (record.journalEvidence?.version !== 'journal-authority-v2' || record.journalEvidence.signalApproved !== true) {
    return { eligible: false, reason: 'AUTHORIZATION_UNVERIFIED' };
  }
  if (sourceGroupFromRecord(record) === 'autoscan' && !isAutoSignalFeedEligibleRecord(record)) {
    return { eligible: false, reason: 'NOT_IN_AUTO_SIGNAL_FEED' };
  }
  if (!(entry > 0 && stopLoss > 0 && takeProfit > 0)) {
    return { eligible: false, reason: 'MISSING_ENTRY_STOP_OR_TP' };
  }
  if (direction === 'LONG' && !(stopLoss < entry && takeProfit > entry)) {
    return { eligible: false, reason: 'INVALID_LONG_GEOMETRY' };
  }
  if (direction === 'SHORT' && !(stopLoss > entry && takeProfit < entry)) {
    return { eligible: false, reason: 'INVALID_SHORT_GEOMETRY' };
  }
  return { eligible: true, reason: 'OK' };
}

function firstReason(record = {}) {
  const reasons = record.features?.reasons || record.executionWarnings || record.executionBlockers || [];
  if (Array.isArray(reasons) && reasons.length > 0) return String(reasons[0]);
  return record.executionReason || record.rejectionReason || record.setupQuality || '';
}

export async function registerSimulatedTradeFromSignal(record = {}) {
  if (!isSimulatedNexusAuditEnabled()) {
    return { created: false, skipped: true, reason: 'NEXUS_SIMULATED_AUDIT_DISABLED' };
  }

  const check = isEligibleSimulatedNexusSignal(record);
  if (!check.eligible) return { created: false, reason: check.reason };

  const direction = normalizeAuditDirection(record.direction || record.frozenPlan?.direction);
  const openedAt = new Date(Number(record.timestamp || Date.now()));
  const cutoff = await getAuditStartedAt();
  if (cutoff && openedAt < cutoff) {
    return { created: false, reason: 'BEFORE_AUDIT_RESET_CUTOFF' };
  }
  const entryPrice = positiveNumber(record.entry, record.frozenPlan?.entry);
  const stopLoss = positiveNumber(record.stopLoss, record.frozenPlan?.stopLoss);
  const takeProfit1 = positiveNumber(record.takeProfit1, record.frozenPlan?.takeProfit1);
  const takeProfit2 = positiveNumber(record.takeProfit2, record.frozenPlan?.takeProfit2);
  const takeProfit3 = positiveNumber(record.takeProfit3, record.frozenPlan?.takeProfit3);
  const takeProfit = getPrincipalTakeProfit(record);
  const sourceGroup = sourceGroupFromRecord(record);

  const doc = {
    signalId: record.signalId,
    planId: record.planId,
    thesisId: record.thesisId,
    source: record.source || 'unknown',
    sourceGroup,
    marketType: record.marketType || 'unknown',
    symbol: record.symbol,
    direction,
    entryPrice,
    stopLoss,
    takeProfit,
    takeProfit1: takeProfit1 || takeProfit,
    takeProfit2: takeProfit2 || null,
    takeProfit3: takeProfit3 || null,
    signalScore: Number(record.score || 0),
    scoreBucket: scoreBucket(record.score),
    strategyType: normalizeStrategy(record),
    timeframe: record.executionTF || record.frozenPlan?.executionTF || 'unknown',
    signalReason: firstReason(record),
    status: 'OPEN',
    highestPrice: entryPrice,
    lowestPrice: entryPrice,
    lastPrice: entryPrice,
    openedAt,
    dayKey: getAuditDayKey(openedAt),
    rawSignal: {
      id: record.id,
      source: record.source,
      decisionStatus: record.decisionStatus,
      opportunityStage: record.opportunityStage,
      route: record.route,
      routeKey: record.routeKey,
      setupQuality: record.setupQuality,
      riskReward: record.riskReward
    }
  };

  try {
    const existing = await SimulatedNexusTrade.findOne({ signalId: record.signalId });
    if (existing) return { created: false, reason: 'ALREADY_EXISTS', trade: existing };
    const trade = await SimulatedNexusTrade.create(doc);
    logger.info(`[NEXUS SIM AUDIT] Trade simulado aberto: ${trade.symbol} ${trade.direction} entry=${trade.entryPrice} sl=${trade.stopLoss} tp=${trade.takeProfit} source=${trade.sourceGroup}`);
    return { created: true, trade };
  } catch (error) {
    if (error?.code === 11000) return { created: false, reason: 'ALREADY_EXISTS' };
    logger.warn(`[NEXUS SIM AUDIT] Falha ao criar trade simulado: ${error.message}`);
    return { created: false, reason: error.message };
  }
}

export function evaluateTradeOnCandles(tradeLike, candles = []) {
  const direction = normalizeAuditDirection(tradeLike.direction);
  const entry = Number(tradeLike.entryPrice);
  const stop = Number(tradeLike.stopLoss);
  const tp = Number(tradeLike.takeProfit);
  let highest = Number(tradeLike.highestPrice || entry);
  let lowest = Number(tradeLike.lowestPrice || entry);
  let lastPrice = Number(tradeLike.lastPrice || entry);

  for (const candle of candles) {
    const high = Number(candle.high);
    const low = Number(candle.low);
    const close = Number(candle.close);
    if (!Number.isFinite(high) || !Number.isFinite(low)) continue;

    highest = Math.max(highest, high);
    lowest = Math.min(lowest, low);
    lastPrice = Number.isFinite(close) && close > 0 ? close : lastPrice;

    if (direction === 'LONG') {
      const hitStop = low <= stop;
      const hitTp = high >= tp;
      if (hitStop || hitTp) {
        const exitPrice = hitStop ? stop : tp;
        return {
          status: hitStop ? 'FECHADO_STOP' : 'FECHADO_TP',
          closeReason: hitStop ? 'STOP_LOSS_HIT' : 'TAKE_PROFIT_HIT',
          exitPrice,
          highestPrice: highest,
          lowestPrice: lowest,
          lastPrice,
          pnlPercent: ((exitPrice - entry) / entry) * 100
        };
      }
    }

    if (direction === 'SHORT') {
      const hitStop = high >= stop;
      const hitTp = low <= tp;
      if (hitStop || hitTp) {
        const exitPrice = hitStop ? stop : tp;
        return {
          status: hitStop ? 'FECHADO_STOP' : 'FECHADO_TP',
          closeReason: hitStop ? 'STOP_LOSS_HIT' : 'TAKE_PROFIT_HIT',
          exitPrice,
          highestPrice: highest,
          lowestPrice: lowest,
          lastPrice,
          pnlPercent: ((entry - exitPrice) / entry) * 100
        };
      }
    }
  }

  const mfePercent = direction === 'LONG'
    ? ((highest - entry) / entry) * 100
    : ((entry - lowest) / entry) * 100;
  const maePercent = direction === 'LONG'
    ? ((lowest - entry) / entry) * 100
    : ((entry - highest) / entry) * 100;

  return {
    status: 'OPEN',
    highestPrice: highest,
    lowestPrice: lowest,
    lastPrice,
    mfePercent,
    maePercent
  };
}

async function fetchClosedCandlesAfterTrade(trade) {
  const rawMarketType = String(trade.marketType || '').toLowerCase();
  const marketType = ['spot', 'futures', 'forex', 'stock', 'commodity'].includes(rawMarketType)
    ? rawMarketType
    : 'futures';
  const timeframe = ['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'].includes(String(trade.timeframe))
    ? trade.timeframe
    : '5m';
  const normalized = exchange.normalizeSymbol(trade.symbol, marketType);
  const since = Math.max(0, new Date(trade.openedAt).getTime() - 60_000);
  const source = TRADITIONAL_MARKETS.has(marketType) ? 'yahoo' : 'binance';
  const candles = await exchange.fetchOHLCV(normalized, timeframe, DEFAULT_MONITOR_LIMIT, source, marketType, since);
  const openedAtMs = new Date(trade.openedAt).getTime();
  return (candles || []).filter(candle => Number(candle.time || candle.openTime || 0) >= openedAtMs);
}

export async function monitorOpenSimulatedTrades({ limit = 80 } = {}) {
  if (!isSimulatedNexusAuditEnabled()) {
    return { skipped: true, reason: 'NEXUS_SIMULATED_AUDIT_DISABLED' };
  }

  const trades = await SimulatedNexusTrade.find({ status: 'OPEN' }).sort({ openedAt: 1 }).limit(limit);
  let checked = 0;
  let closed = 0;
  let errors = 0;

  for (const trade of trades) {
    try {
      const candles = await fetchClosedCandlesAfterTrade(trade);
      if (!candles.length) continue;
      const result = evaluateTradeOnCandles(trade, candles);
      checked += 1;

      trade.highestPrice = result.highestPrice;
      trade.lowestPrice = result.lowestPrice;
      trade.lastPrice = result.lastPrice;
      trade.lastCheckedAt = new Date();
      trade.mfePercent = round(result.mfePercent ?? (trade.direction === 'LONG'
        ? ((result.highestPrice - trade.entryPrice) / trade.entryPrice) * 100
        : ((trade.entryPrice - result.lowestPrice) / trade.entryPrice) * 100), 6);
      trade.maePercent = round(result.maePercent ?? (trade.direction === 'LONG'
        ? ((result.lowestPrice - trade.entryPrice) / trade.entryPrice) * 100
        : ((trade.entryPrice - result.highestPrice) / trade.entryPrice) * 100), 6);

      if (result.status !== 'OPEN') {
        trade.status = result.status;
        trade.closeReason = result.closeReason;
        trade.exitPrice = result.exitPrice;
        trade.pnlPercent = round(result.pnlPercent, 6);
        trade.closedAt = new Date();
        closed += 1;
        logger.info(`[NEXUS SIM AUDIT] Trade simulado fechado: ${trade.symbol} ${trade.direction} ${trade.status} pnl=${trade.pnlPercent}%`);
      }

      await trade.save();
    } catch (error) {
      errors += 1;
      logger.warn(`[NEXUS SIM AUDIT] Falha ao monitorar ${trade.symbol}: ${error.message}`);
    }
  }

  return { checked, closed, errors, openTrades: trades.length };
}

function aggregateGroup(trades, keyFn) {
  const groups = {};
  for (const trade of trades) {
    const key = keyFn(trade) || 'unknown';
    if (!groups[key]) groups[key] = { total: 0, closed: 0, wins: 0, losses: 0, pnlPercent: 0 };
    const group = groups[key];
    group.total += 1;
    if (trade.status !== 'OPEN') {
      group.closed += 1;
      if (trade.status === 'FECHADO_TP') group.wins += 1;
      if (trade.status === 'FECHADO_STOP') group.losses += 1;
      group.pnlPercent += Number(trade.pnlPercent || 0);
    }
  }

  for (const group of Object.values(groups)) {
    group.winRate = group.closed ? round((group.wins / group.closed) * 100, 2) : 0;
    group.pnlPercent = round(group.pnlPercent, 4);
  }
  return groups;
}

function maxStreak(trades, winStatus) {
  let best = 0;
  let current = 0;
  for (const trade of trades) {
    if (trade.status === winStatus) {
      current += 1;
      best = Math.max(best, current);
    } else if (trade.status !== 'OPEN') {
      current = 0;
    }
  }
  return best;
}

export function buildDailyAuditSummary(trades = [], { date, sourceGroup = 'all' } = {}) {
  const closed = trades.filter(trade => trade.status !== 'OPEN');
  const wins = closed.filter(trade => trade.status === 'FECHADO_TP');
  const losses = closed.filter(trade => trade.status === 'FECHADO_STOP');
  const orderedClosed = [...closed].sort((a, b) => new Date(a.closedAt || a.openedAt) - new Date(b.closedAt || b.openedAt));
  const totalPnlPercent = closed.reduce((sum, trade) => sum + Number(trade.pnlPercent || 0), 0);
  const best = closed.reduce((acc, trade) => Number(trade.pnlPercent || 0) > Number(acc?.pnlPercent ?? -Infinity) ? trade : acc, null);
  const worst = closed.reduce((acc, trade) => Number(trade.pnlPercent || 0) < Number(acc?.pnlPercent ?? Infinity) ? trade : acc, null);

  let cumulative = 0;
  const equityCurve = orderedClosed.map(trade => {
    cumulative += Number(trade.pnlPercent || 0);
    return {
      timestamp: trade.closedAt || trade.openedAt,
      symbol: trade.symbol,
      pnlPercent: round(Number(trade.pnlPercent || 0), 4),
      cumulativePnlPercent: round(cumulative, 4)
    };
  });

  return {
    date,
    sourceGroup,
    totalTrades: trades.length,
    closedTrades: closed.length,
    openTrades: trades.length - closed.length,
    wins: wins.length,
    losses: losses.length,
    winRate: closed.length ? round((wins.length / closed.length) * 100, 2) : 0,
    totalPnlPercent: round(totalPnlPercent, 4),
    bestTrade: best ? `${best.symbol} ${round(best.pnlPercent, 2)}%` : null,
    worstTrade: worst ? `${worst.symbol} ${round(worst.pnlPercent, 2)}%` : null,
    maxWinStreak: maxStreak(orderedClosed, 'FECHADO_TP'),
    maxLossStreak: maxStreak(orderedClosed, 'FECHADO_STOP'),
    byAsset: aggregateGroup(trades, trade => trade.symbol),
    byStrategy: aggregateGroup(trades, trade => trade.strategyType),
    byTimeframe: aggregateGroup(trades, trade => trade.timeframe),
    byScore: aggregateGroup(trades, trade => trade.scoreBucket),
    equityCurve
  };
}

export async function buildAndSaveDailyAudit({ date = getAuditDayKey(), sourceGroup = 'all' } = {}) {
  const filter = { dayKey: date };
  const cutoff = await getAuditStartedAt();
  if (cutoff) filter.openedAt = { $gte: cutoff };
  applySourceGroupFilter(filter, sourceGroup);
  const trades = await SimulatedNexusTrade.find(filter).sort({ openedAt: 1 });
  const summary = buildDailyAuditSummary(trades, { date, sourceGroup });
  return await NexusDailyAudit.findOneAndUpdate(
    { date, sourceGroup },
    { ...summary, generatedAt: new Date() },
    { upsert: true, new: true }
  );
}

export async function runDailySimulatedAuditIfNeeded() {
  if (!isSimulatedNexusAuditEnabled()) {
    return { skipped: true, reason: 'NEXUS_SIMULATED_AUDIT_DISABLED' };
  }

  const today = getAuditDayKey();
  const setting = await Settings.findOne({ key: 'nexus_sim_audit_last_daily_close' });
  const lastClosed = setting?.value;
  if (!lastClosed) {
    await Settings.findOneAndUpdate(
      { key: 'nexus_sim_audit_last_daily_close' },
      { value: today, updatedAt: new Date() },
      { upsert: true }
    );
    return { skipped: true, reason: 'INITIALIZED_DAILY_AUDIT_MARKER' };
  }
  if (lastClosed === today) return { skipped: true, reason: 'ALREADY_CLOSED_TODAY' };

  await Promise.all(['all', 'radar', 'autoscan', 'manual', 'execution', 'other'].map(sourceGroup =>
    buildAndSaveDailyAudit({ date: lastClosed, sourceGroup })
  ));
  await Settings.findOneAndUpdate(
    { key: 'nexus_sim_audit_last_daily_close' },
    { value: today, updatedAt: new Date() },
    { upsert: true }
  );
  logger.info(`[NEXUS SIM AUDIT] Fechamento diario salvo para ${lastClosed}.`);
  return { closed: true, date: lastClosed };
}

export async function getSimulatedAuditDashboard({ sourceGroup = 'all', date = getAuditDayKey(), limit = 100 } = {}) {
  const tradeFilter = { dayKey: date };
  const cutoff = await getAuditStartedAt();
  if (cutoff) tradeFilter.openedAt = { $gte: cutoff };
  applySourceGroupFilter(tradeFilter, sourceGroup);
  const [trades, history] = await Promise.all([
    SimulatedNexusTrade.find(tradeFilter).sort({ openedAt: -1 }).limit(limit).lean(),
    NexusDailyAudit.find(sourceGroup === 'all' ? {} : { sourceGroup }).sort({ date: -1 }).limit(14).lean()
  ]);
  const summary = buildDailyAuditSummary([...trades].reverse(), { date, sourceGroup });
  return {
    date,
    sourceGroup,
    auditStartedAt: cutoff ? cutoff.toISOString() : null,
    current: summary,
    trades,
    history
  };
}

export async function getAuditStartedAt() {
  const setting = await Settings.findOne({ key: AUDIT_RESET_SETTING_KEY }).lean();
  if (!setting?.value) return null;
  const date = new Date(setting.value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function resetSimulatedAuditHistory({ resetAt = new Date() } = {}) {
  const resetDate = resetAt instanceof Date ? resetAt : new Date(resetAt);
  const [trades, daily] = await Promise.all([
    SimulatedNexusTrade.deleteMany({}),
    NexusDailyAudit.deleteMany({})
  ]);
  await Settings.findOneAndUpdate(
    { key: AUDIT_RESET_SETTING_KEY },
    { value: resetDate.toISOString(), updatedAt: new Date() },
    { upsert: true }
  );
  await Settings.findOneAndUpdate(
    { key: 'nexus_sim_audit_last_daily_close' },
    { value: getAuditDayKey(resetDate), updatedAt: new Date() },
    { upsert: true }
  );
  logger.info(`[NEXUS SIM AUDIT] Historico simulado resetado em ${resetDate.toISOString()}. Trades removidos=${trades.deletedCount}, diarios removidos=${daily.deletedCount}`);
  return {
    resetAt: resetDate.toISOString(),
    deletedTrades: trades.deletedCount || 0,
    deletedDailyAudits: daily.deletedCount || 0
  };
}

export const simulatedNexusAuditService = {
  registerSimulatedTradeFromSignal,
  monitorOpenSimulatedTrades,
  runDailySimulatedAuditIfNeeded,
  buildAndSaveDailyAudit,
  getSimulatedAuditDashboard,
  resetSimulatedAuditHistory
};
