import { exchange } from './exchange.js';
import logger from '../utils/logger.js';
import { Trade } from '../models/Trade.js';
import { riskGuard } from './riskGuard.js';
import { telegramService } from './telegramService.js';
import { sessionFilter } from './analysis/sessionFilter.js';
import { Settings } from '../models/Settings.js';
import { calculateATR } from './analysis/smartMoney.js';
import { classifyTradeContext } from './analysis/tradeContextClassifier.js';
import { recordTradeOutcome } from './signalJournal.js';

/**
 * ═══════════════════════════════════════════════════════
 *   NEXUS — BINANCE EXECUTION ENGINE (v2.3 - Patched)
 *   Responsável por converter sinais em ordens REAIS.
 * ═══════════════════════════════════════════════════════
 */

class BinanceExecutor {
  constructor() {
    // ✅ FIX: Não guardamos referência direta — usamos getter dinâmico
    this.activeMonitors = new Map();
    this.executionLocks = new Map();
  }

  sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  // ✅ FIX: Getter dinâmico — sempre aponta para o cliente atual, mesmo após refreshClients()
  get client() {
    return exchange.binanceFutures;
  }

  getActiveStatuses() {
    return ['PENDING', 'OPEN'];
  }

  getExecutionLockKey(symbol, signalType, mode) {
    return `${mode}:${symbol}:${signalType}`;
  }

  tryAcquireExecutionLock(key, ttlMs = 120000) {
    const now = Date.now();
    const expiresAt = this.executionLocks.get(key);
    if (expiresAt && expiresAt > now) return false;
    this.executionLocks.set(key, now + ttlMs);
    return true;
  }

  releaseExecutionLock(key) {
    if (key) this.executionLocks.delete(key);
  }

  buildClientOrderId(symbol, signalType) {
    const compact = String(symbol || '')
      .replace(/[^A-Z0-9]/gi, '')
      .slice(0, 12)
      .toUpperCase();
    const side = signalType === 'LONG' ? 'L' : 'S';
    return `NEXUS${Date.now().toString(36).toUpperCase()}${side}${compact}`.slice(0, 36);
  }

  getPositionContracts(position) {
    const amount = Number(position?.contracts ?? position?.size ?? position?.info?.positionAmt ?? 0);
    return Number.isFinite(amount) ? amount : 0;
  }

  getPositionAmount(position) {
    return Math.abs(this.getPositionContracts(position));
  }

  matchPositionSymbol(position, symbol) {
    const compact = String(symbol).replace('/', '').replace(':USDT', '');
    return position?.symbol === symbol ||
      position?.info?.symbol === compact ||
      position?.info?.symbol === compact.replace(':USDT', '');
  }

  extractOrderAmount(order, fallback) {
    const amount = Number(order?.filled ?? order?.amount ?? order?.info?.executedQty ?? order?.info?.origQty ?? fallback);
    return Number.isFinite(amount) && amount > 0 ? amount : Number(fallback) || 0;
  }

  extractOrderAverage(order, fallback) {
    const price = Number(order?.average ?? order?.price ?? order?.info?.avgPrice ?? order?.info?.price ?? fallback);
    return Number.isFinite(price) && price > 0 ? price : Number(fallback) || 0;
  }

  async fetchFreshOrder(symbol, orderId) {
    if (!orderId || !this.client?.has?.fetchOrder) return null;
    try {
      return await this.client.fetchOrder(orderId, symbol);
    } catch (error) {
      logger.warn(`[NEXUS] Nao foi possivel reconciliar ordem ${orderId} em ${symbol}: ${error.message}`);
      return null;
    }
  }

  async getOpenPositionAmount(symbol) {
    const positions = await this.client.fetchPositions([symbol]).catch(() => []);
    const position = (positions || []).find(p => this.matchPositionSymbol(p, symbol));
    return this.getPositionAmount(position);
  }

  async fetchRealizedIncome(symbol, since) {
    const client = this.client;
    const compact = String(symbol).replace('/', '').replace(':USDT', '');
    const startTime = Number.isFinite(Number(since)) ? Number(since) : Date.now() - 24 * 60 * 60 * 1000;
    let incomeEvents = [];

    try {
      if (client?.has?.fetchIncome) {
        incomeEvents = await client.fetchIncome(undefined, startTime, 1000, {
          incomeType: 'REALIZED_PNL',
          symbol: compact,
          startTime
        });
      } else if (client?.fapiPrivateGetIncome) {
        const raw = await client.fapiPrivateGetIncome({
          symbol: compact,
          incomeType: 'REALIZED_PNL',
          startTime,
          limit: 1000
        });
        incomeEvents = (raw || []).map(event => ({
          info: event,
          symbol: client.safeSymbol?.(event.symbol, undefined, undefined, 'swap') || exchange.normalizeSymbol(event.symbol, 'futures'),
          amount: Number(event.income),
          timestamp: Number(event.time),
          id: event.tranId || event.tradeId
        }));
      }
    } catch (error) {
      logger.warn(`[NEXUS] Falha ao buscar income REALIZED_PNL de ${symbol}: ${error.message}`);
      return { pnl: 0, source: null, events: [] };
    }

    const relevant = (incomeEvents || []).filter(event => {
      const eventSymbol = exchange.normalizeSymbol(event.symbol || event.info?.symbol, 'futures');
      const eventCompact = String(eventSymbol || '').replace('/', '').replace(':USDT', '');
      const timestamp = Number(event.timestamp ?? event.info?.time ?? 0);
      const amount = Number(event.amount ?? event.info?.income ?? 0);
      return eventCompact === compact && timestamp >= startTime - 30000 && Number.isFinite(amount);
    });

    const pnl = relevant.reduce((sum, event) => sum + Number(event.amount ?? event.info?.income ?? 0), 0);
    return { pnl, source: relevant.length ? 'BINANCE_INCOME_REALIZED_PNL' : null, events: relevant };
  }

  async fetchRealizedPnlFromTrades(symbol, trade, since) {
    const closingSide = trade.type === 'LONG' ? 'sell' : 'buy';
    const startTime = Number.isFinite(Number(since)) ? Number(since) : Date.now() - 24 * 60 * 60 * 1000;
    const entryPrice = Number(trade.actualEntryPrice || trade.entryPrice || 0);
    let trades = [];

    try {
      trades = await this.client.fetchMyTrades(symbol, startTime, 1000);
    } catch (error) {
      logger.warn(`[NEXUS] Falha ao buscar fills de ${symbol}: ${error.message}`);
      return { pnl: 0, fees: 0, source: null, fills: [] };
    }

    const fills = (trades || []).filter(fill => {
      const timestamp = Number(fill.timestamp ?? fill.info?.time ?? 0);
      const realized = Number(fill.info?.realizedPnl ?? fill.info?.realised_pnl ?? 0);
      const reduceOnly = fill.info?.reduceOnly === true || fill.info?.reduce_only === true || fill.info?.reduceOnly === 'true';
      return timestamp >= startTime - 30000 && (fill.side === closingSide || reduceOnly || realized !== 0);
    });

    let pnl = 0;
    let fees = 0;
    let usedExchangePnl = false;

    for (const fill of fills) {
      const realized = Number(fill.info?.realizedPnl ?? fill.info?.realised_pnl);
      const fee = Number(fill.fee?.cost ?? fill.info?.commission ?? 0);
      if (Number.isFinite(fee)) fees += Math.abs(fee);
      if (Number.isFinite(realized)) {
        pnl += realized;
        usedExchangePnl = true;
        continue;
      }

      const price = Number(fill.price ?? fill.info?.price ?? 0);
      const amount = Number(fill.amount ?? fill.info?.qty ?? 0);
      if (entryPrice > 0 && price > 0 && amount > 0) {
        pnl += trade.type === 'LONG'
          ? (price - entryPrice) * amount
          : (entryPrice - price) * amount;
      }
    }

    if (fees > 0 && !usedExchangePnl) pnl -= fees;
    return { pnl, fees, source: fills.length ? (usedExchangePnl ? 'BINANCE_FILLS_REALIZED_PNL' : 'BOT_FILL_RECONSTRUCTION') : null, fills };
  }

  async resolveClosedTradePnl(symbol, trade, fallback = {}) {
    const since = Math.max(0, new Date(trade.timestamp || Date.now()).getTime() - 5 * 60 * 1000);
    const income = await this.fetchRealizedIncome(symbol, since);
    if (income.source) {
      return { pnl: income.pnl, fees: 0, source: income.source, reliable: true };
    }

    const fills = await this.fetchRealizedPnlFromTrades(symbol, trade, since);
    if (fills.source) {
      return { pnl: fills.pnl, fees: fills.fees, source: fills.source, reliable: fills.source !== 'BOT_FILL_RECONSTRUCTION' };
    }

    const fallbackPrice = Number(fallback.currentPrice);
    const amount = Number(fallback.amount ?? trade.amount ?? 0);
    const entry = Number(trade.actualEntryPrice || trade.entryPrice || 0);
    if (fallbackPrice > 0 && amount > 0 && entry > 0) {
      const pnl = trade.type === 'LONG'
        ? (fallbackPrice - entry) * amount
        : (entry - fallbackPrice) * amount;
      return { pnl, fees: 0, source: 'BOT_PRICE_ESTIMATE', reliable: false };
    }

    return { pnl: 0, fees: 0, source: 'UNRESOLVED_ZERO', reliable: false };
  }

  async replaceTakeProfitOrders(symbol, side, amount, targets = []) {
    const client = this.client;
    if (!client || !Number.isFinite(Number(amount)) || Number(amount) <= 0) return [];

    const tpSide = side === 'buy' ? 'sell' : 'buy';
    const isTakeProfitOrder = order => {
      const type = String(order.type || order.info?.type || '').toUpperCase();
      return type.includes('TAKE_PROFIT') && order.side === tpSide;
    };

    try {
      // 🚀 SAFEGUARD INSTITUCIONAL: Buscar preço atual para evitar recriar um TP obsoleto
      const ticker = await client.fetchTicker(symbol).catch(() => null);
      const currentPrice = ticker ? ticker.last : null;
      if (!currentPrice) {
        logger.warn(`[NEXUS] Preço atual indisponível para ${symbol}. Abortando realinhamento de TPs para evitar Market Order acidental.`);
        return [];
      }

      const openOrders = await client.fetchOpenOrders(symbol).catch(() => []);
      for (const order of openOrders.filter(isTakeProfitOrder)) {
        await client.cancelOrder(order.id, symbol).catch(error => {
          logger.warn(`[NEXUS] Nao foi possivel cancelar TP antigo ${order.id} em ${symbol}: ${error.message}`);
          return null;
        });
      }

      const created = [];
      for (const target of targets || []) {
        const price = Number(target.price);
        const pct = Number(target.pct);
        if (!(price > 0) || !(pct > 0)) continue;

        // 🚀 SAFEGUARD: Verifica se o alvo ainda faz sentido na direção do trade.
        // Recriar um alvo que já foi ultrapassado gera uma execução a mercado instantânea na Binance, destruindo o trade!
        if (side === 'buy' && price <= currentPrice) {
          logger.info(`[NEXUS] Ignorando recriação do ${target.label} em ${price} pois o preço atual (${currentPrice}) já o ultrapassou.`);
          continue;
        }
        if (side === 'sell' && price >= currentPrice) {
          logger.info(`[NEXUS] Ignorando recriação do ${target.label} em ${price} pois o preço atual (${currentPrice}) já o ultrapassou.`);
          continue;
        }

        const targetAmount = Number(client.amountToPrecision(symbol, Number(amount) * pct));
        if (!(targetAmount > 0)) continue;

        const order = await client.createOrder(symbol, 'TAKE_PROFIT_MARKET', tpSide, targetAmount, null, {
          stopPrice: client.priceToPrecision(symbol, price),
          reduceOnly: true,
          closePosition: false,
          workingType: 'MARK_PRICE'
        });
        if (order?.id) created.push(order.id);
        logger.info(`[NEXUS] TP realinhado em ${symbol}: ${target.label || 'TP'} @ ${price}`);
      }

      return created;
    } catch (error) {
      logger.error(`[NEXUS] Falha ao realinhar TPs de ${symbol}: ${error.message}`);
      return [];
    }
  }

  async getIsTestMode() {
    try {
      const { Settings } = await import('../models/Settings.js');
      const mode = await Settings.findOne({ key: 'trading_mode' });
      return (mode?.value || process.env.TRADING_MODE) !== 'REAL';
    } catch (e) {
      return process.env.TRADING_MODE !== 'REAL';
    }
  }

  async init() {
    try {
      if (!exchange.binanceFutures) {
        throw new Error('binanceFutures não inicializado no ExchangeService');
      }
      const isTestMode = await this.getIsTestMode();
      logger.info(`[NEXUS] Conector unificado inicializado. Modo: ${isTestMode ? 'TESTE' : 'REAL'}`);

      // Inicializar Risk Guard com dados do MongoDB (recovery após restart)
      await riskGuard.initFromDatabase();
    } catch (error) {
      logger.error(`[NEXUS] Falha na unificação do conector: ${error.message}`);
    }
  }

  async reinit() {
    logger.info('[NEXUS] Atualizando credenciais da exchange...');
    exchange.refreshClients();

    try {
      const { geminiService } = await import('./analysis/geminiService.js');
      geminiService.reinit();
    } catch (e) {
      logger.warn(`[NEXUS] Não foi possível reiniciar GeminiService: ${e.message}`);
    }

    await this.init();
  }

  /**
   * CÁLCULO DE LOTE POR RISCO REAL
   */
  calculatePositionSize(usdtBalance, riskPercentage, entry, stop) {
    const riskUSD = usdtBalance * (riskPercentage / 100);
    const riskPerUnit = Math.abs(entry - stop);
    if (riskPerUnit === 0) return 0;
    return riskUSD / riskPerUnit;
  }

  /**
   * ✅ FIX: BLINDAGEM DE STOP LOSS — cancelar APENAS a ordem de stop antiga, não os TPs
   */
  async ensureStopLoss(symbol, side, stopPrice, amount, oldStopPrice = null) {
    let attempts = 0;
    const stopSide = side === 'buy' ? 'sell' : 'buy';
    const precisionStop = this.client.priceToPrecision(symbol, stopPrice);
    const isStopOrder = (o) =>
      (o.type?.includes('STOP') || o.type === 'stop_market') &&
      o.side === stopSide &&
      !o.type?.includes('TAKE_PROFIT');

    while (attempts < 5) {
      try {
        const openOrders = await this.client.fetchOpenOrders(symbol);

        // ✅ FIX: Verifica existência de STOP específico (não TPs)
        const hasStop = openOrders.some(isStopOrder);

        if (hasStop && !oldStopPrice) {
          logger.info(`[NEXUS] ✅ Verificação: Stop Loss já posicionado para ${symbol}`);
          return true;
        }

        let stopAmount = Number(amount) > 0 ? Number(amount) : null;
        if (oldStopPrice && !stopAmount) {
          const positions = await this.client.fetchPositions([symbol]).catch(() => []);
          const pos = positions.find(p =>
            p.symbol === symbol ||
            p.info?.symbol === symbol.replace('/', '')
          );
          const contracts = Math.abs(parseFloat(pos?.contracts || pos?.size || pos?.info?.positionAmt || 0));
          if (Number.isFinite(contracts) && contracts > 0) stopAmount = contracts;
        }

        const useClosePosition = !oldStopPrice || !(Number(stopAmount) > 0);
        const orderAmount = useClosePosition ? null : this.client.amountToPrecision(symbol, stopAmount);
        const stopParams = {
          stopPrice: precisionStop,
          closePosition: useClosePosition,
          workingType: 'MARK_PRICE'
        };
        if (!useClosePosition) {
          stopParams.reduceOnly = true;
          stopParams.closePosition = false;
        }

        logger.warn(`[NEXUS] 🛡️ Blindagem: Criando/atualizando Stop Loss para ${symbol} (Tentativa ${attempts + 1})`);
        const newStopOrder = await this.client.createOrder(symbol, 'STOP_MARKET', stopSide, orderAmount, null, stopParams);

        if (oldStopPrice) {
          const updatedOpenOrders = await this.client.fetchOpenOrders(symbol).catch(() => openOrders);
          const oldStopOrder = updatedOpenOrders.find(o => {
            if (!isStopOrder(o)) return false;
            if (newStopOrder?.id && o.id === newStopOrder.id) return false;
            const orderStop = parseFloat(o.stopPrice || o.info?.stopPrice || 0);
            return orderStop > 0 && Math.abs(orderStop - oldStopPrice) / oldStopPrice < 0.001;
          });
          if (oldStopOrder) {
            await this.client.cancelOrder(oldStopOrder.id, symbol);
            logger.info(`[NEXUS] 🗑️ Stop Loss antigo cancelado somente apos novo SL confirmado (ID: ${oldStopOrder.id})`);
          }
        }
        return true;
      } catch (e) {
        attempts++;
        logger.error(`[NEXUS] Erro na blindagem de SL (${symbol}): ${e.message}`);
        await this.sleep(2000);
      }
    }

    if (oldStopPrice) {
      logger.error(`[NEXUS] 🚨 Falha ao mover Stop Loss de ${symbol}. Mantendo stop antigo ativo; sem fechamento emergencial para evitar cancelamento prematuro.`);
      return false;
    }

    return false;
  }


  clamp(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  getHardScoutBlocker(blockers = []) {
    return blockers.find(blocker =>
      /HARD_CHOP|RISK_GUARD|NEWS|BAD_SESSION|MAX_CONCURRENT|CORRELATION|STRUCTURAL_STOP_TOO_WIDE|TARGET_ZONE_RR_TOO_LOW|SQUEEZE_IS_WATCHLIST_ONLY|HARD_RANGE/i
        .test(String(blocker || ''))
    ) || null;
  }

  resolveExecutionProfile(signal = {}) {
    const executionPlan = signal.executionPlan || {};
    const scoutPlan = signal.scoutPlan || executionPlan.scout || null;
    const requestedMode = String(
      signal.executionMode ||
      executionPlan.executionMode ||
      signal.hybridTrigger?.executionMode ||
      ''
    ).toUpperCase();
    const scoutReady = executionPlan.scoutReady === true ||
      scoutPlan?.ready === true ||
      signal.hybridTrigger?.executionMode === 'SCOUT' ||
      signal.hybridTrigger?.scoutReady === true;
    const executionMode = requestedMode === 'SCOUT' || (scoutReady && requestedMode !== 'FULL')
      ? 'SCOUT'
      : 'FULL';
    const rawMultiplier = Number(
      signal.positionSizeMultiplier ??
      executionPlan.positionSizeMultiplier ??
      scoutPlan?.sizeMultiplier ??
      signal.hybridTrigger?.positionSizeMultiplier ??
      0.3
    );

    return {
      executionMode,
      scoutReady,
      scoutPlan,
      positionSizeMultiplier: executionMode === 'SCOUT'
        ? this.clamp(rawMultiplier, 0.1, 0.5)
        : 1
    };
  }

  buildScoutTradeStrategy(strategy = {}, { entryPrice, stopPrice, side }) {
    const entry = Number(entryPrice);
    const stop = Number(stopPrice);
    const riskDistance = Math.abs(entry - stop);
    if (!(entry > 0) || !(riskDistance > 0)) return { ...strategy };

    const direction = side === 'buy' ? 1 : -1;
    const targetAtR = multiple => entry + (direction * riskDistance * multiple);

    return {
      ...strategy,
      takeProfit: targetAtR(0.7),
      takeProfit2: targetAtR(1.2),
      takeProfit3: targetAtR(1.8),
      scoutTargeting: true,
    };
  }

  getStartOfLocalDay(now = new Date()) {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return start;
  }

  async getScoutDailyStatus({ mode = 'REAL', now = new Date() } = {}) {
    const startOfDay = this.getStartOfLocalDay(now);
    const configuredMax = Number(riskGuard.getConfig()?.MAX_SCOUT_TRADES_PER_DAY || process.env.MAX_SCOUT_TRADES_PER_DAY || 3);
    const maxPerDay = Number.isFinite(configuredMax) && configuredMax > 0 ? Math.max(1, Math.round(configuredMax)) : 3;
    const configuredPauseHours = Number(riskGuard.getConfig()?.SCOUT_LOSS_PAUSE_HOURS || process.env.SCOUT_LOSS_PAUSE_HOURS || 4);
    const lossPauseHours = Number.isFinite(configuredPauseHours) && configuredPauseHours > 0 ? configuredPauseHours : 4;
    const todayScouts = await Trade.find({
      mode,
      executionMode: 'SCOUT',
      timestamp: { $gte: startOfDay },
      isManual: { $ne: true }
    }).sort({ timestamp: -1 });
    const recentClosedScouts = await Trade.find({
      mode,
      executionMode: 'SCOUT',
      status: 'CLOSED',
      pnl: { $ne: null },
      isManual: { $ne: true }
    }).sort({ closedAt: -1, timestamp: -1 }).limit(2);
    const twoRecentScoutLosses = recentClosedScouts.length >= 2 &&
      recentClosedScouts.every(trade => Number(trade.pnl || 0) < 0);
    const lastScoutLossAt = twoRecentScoutLosses
      ? new Date(recentClosedScouts[0].closedAt || recentClosedScouts[0].timestamp)
      : null;
    const scoutLossPauseUntil = lastScoutLossAt
      ? new Date(lastScoutLossAt.getTime() + lossPauseHours * 60 * 60 * 1000)
      : null;
    const scoutLossPauseActive = Boolean(twoRecentScoutLosses && scoutLossPauseUntil && now < scoutLossPauseUntil);

    return {
      maxPerDay,
      todayCount: todayScouts.length,
      remaining: Math.max(0, maxPerDay - todayScouts.length),
      twoRecentScoutLosses,
      scoutLossPauseActive,
      scoutLossPauseUntil,
      scoutLossPauseRemainingMinutes: scoutLossPauseActive
        ? Math.max(1, Math.ceil((scoutLossPauseUntil - now) / 60000))
        : 0,
      recentClosedScouts: recentClosedScouts.map(trade => ({
        symbol: trade.symbol,
        pnl: Number(trade.pnl || 0),
        closedAt: trade.closedAt || trade.timestamp
      }))
    };
  }

  async checkScoutDailyLimit({ mode = 'REAL' } = {}) {
    const status = await this.getScoutDailyStatus({ mode });
    if (status.todayCount >= status.maxPerDay) {
      return {
        allowed: false,
        error: 'SCOUT_DAILY_LIMIT_REACHED',
        reason: `Limite diario de ${status.maxPerDay} scouts atingido.`,
        status
      };
    }
    if (status.scoutLossPauseActive) {
      const resumeAt = status.scoutLossPauseUntil
        ? new Date(status.scoutLossPauseUntil).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : null;
      return {
        allowed: false,
        error: 'SCOUT_PAUSED_AFTER_TWO_LOSSES',
        reason: resumeAt
          ? `Scout pausado ate ${resumeAt} porque os dois ultimos scouts fecharam no prejuizo.`
          : 'Scout pausado temporariamente porque os dois ultimos scouts fecharam no prejuizo.',
        status
      };
    }
    return { allowed: true, status };
  }

  async executeTrade(signal, options = {}) {
    if (!signal || signal.signal === 'NO_TRADE' || signal.rawSignal === 'NO_TRADE') return;

    const isManual = options.isManual === true || signal.isManual === true;
    const executionProfile = this.resolveExecutionProfile(signal);
    let { executionMode, positionSizeMultiplier, scoutReady, scoutPlan } = executionProfile;
    if (isManual) {
      executionMode = 'FULL';
      positionSizeMultiplier = 1.0;
    }

    const executionBlockers = signal.executionBlockers || [];
    const hasPureMathematicalTarget = signal.tradeStrategy?.tpSource === 'Mathematical RR 3:1'
      && signal.tradeStrategy?.hasStructuralTarget !== true;
    const hardScoutBlocker = this.getHardScoutBlocker(executionBlockers);
    const fullReady = signal.isExecutable === true &&
      signal.signalStage === 'EXECUTABLE' &&
      !hasPureMathematicalTarget &&
      executionBlockers.length === 0;
    const scoutExecutable = executionMode === 'SCOUT' &&
      scoutReady &&
      !hasPureMathematicalTarget &&
      !hardScoutBlocker;

    if (!isManual && executionMode === 'FULL' && !fullReady) {
      const reason = executionBlockers[0] || (hasPureMathematicalTarget ? 'MATHEMATICAL_TP_NOT_EXECUTABLE' : 'SIGNAL_NOT_EXECUTABLE');
      logger.warn(`[NEXUS] Sinal bloqueado antes da execucao: ${reason}`);
      return { success: false, error: 'SIGNAL_NOT_EXECUTABLE', reason };
    }

    if (!isManual && executionMode === 'SCOUT' && !scoutExecutable) {
      const reason = hardScoutBlocker || (hasPureMathematicalTarget ? 'MATHEMATICAL_TP_NOT_EXECUTABLE' : 'SCOUT_NOT_READY');
      logger.warn(`[NEXUS] Scout bloqueado antes da execucao: ${reason}`);
      return { success: false, error: 'SCOUT_NOT_READY', reason };
    }

    logger.info(`[NEXUS] 🎯 Novo sinal recebido: ${signal.symbol} | ${signal.signal || signal.direction} | Score: ${signal.confidenceScore || signal.score}`);

    // ── RISK GUARD: verificar se pode operar ──────────────
    const riskCheck = riskGuard.canTrade();
    if (!riskCheck.allowed && !isManual) {
      logger.warn(`[NEXUS] 🚫 Trade bloqueado pelo Risk Guard: ${riskCheck.reason}`);
      return { success: false, error: 'RISK_GUARD_BLOCKED', reason: riskCheck.reason };
    } else if (!riskCheck.allowed && isManual) {
      logger.info(`[NEXUS] ⚠️ Trade manual ignorou bloqueio do Risk Guard: ${riskCheck.reason}`);
    }

    // ── SESSION FILTER: verificar qualidade do horário ────
    const sessionCheck = sessionFilter.isGoodTradingTime({ strict: false });
    logger.info(`[NEXUS] ${sessionCheck.session.emoji} Sessão atual: ${sessionCheck.session.name} (qualidade: ${sessionCheck.session.quality})`);
    if (!sessionCheck.allowed && !isManual) {
      logger.warn(`[NEXUS] ⏰ Horário desfavorável: ${sessionCheck.reason}`);
      return { success: false, error: 'BAD_SESSION', reason: sessionCheck.reason };
    } else if (!sessionCheck.allowed && isManual) {
      logger.info(`[NEXUS] ⚠️ Trade manual ignorou horário desfavorável: ${sessionCheck.reason}`);
    }

    const isTestMode = await this.getIsTestMode();
    if (isTestMode) {
      if (!isManual) {
        logger.info(`[SIMULAÇÃO] Executaria ${signal.signal} em ${signal.symbol} @ ${signal.price}`);
        logger.info(`[SIMULAÇÃO] Stop Loss: ${signal.tradeStrategy?.stopLoss} | TP: ${signal.tradeStrategy?.takeProfit}`);
        return { success: true, mode: 'simulation', executionMode, positionSizeMultiplier };
      }

      // --- EXECUÇÃO MANUAL EM MODO SIMULADO ---
      logger.info(`[SIMULAÇÃO MANUAL] Iniciando trade simulado para ${signal.symbol}`);
      try {
        const symbol = exchange.normalizeSymbol(signal.symbol, 'futures');
        const signalType = (signal.direction || signal.signal || signal.rawSignal || 'LONG').toUpperCase().trim();
        const side = signalType === 'LONG' ? 'buy' : 'sell';

        // Check active TEST trade
        const existingDbTrade = await Trade.findOne({
          symbol,
          mode: 'TEST',
          status: { $in: this.getActiveStatuses() }
        }).sort({ timestamp: -1 });

        if (existingDbTrade) {
          logger.warn(`[EXECUTOR] Já existe trade ativo/pendente simulado no Mongo para ${symbol}. Estado: ${existingDbTrade.status}`);
          return { success: false, error: 'DB_TRADE_ALREADY_ACTIVE', reason: 'Já existe um trade simulado ativo para este símbolo.' };
        }

        // Calculate virtual balance starting from 100.00
        const closedTrades = await Trade.find({ status: 'CLOSED', mode: 'TEST', isManual: { $ne: true } }).sort({ timestamp: 1 });
        let simulatedBalance = 100.00;
        for (const t of closedTrades) {
          simulatedBalance += (t.pnl || 0);
        }
        const usdtBalance = Math.max(10.00, simulatedBalance);

        // Risk Configuration
        const riskSetting = await Settings.findOne({ key: 'risk_per_trade' });
        const userRisk = parseFloat(riskSetting?.value || process.env.RISK_PER_TRADE || '2');
        let dynamicRisk = userRisk;
        const confidenceScore = signal.confidenceScore || signal.score || 100;
        if (confidenceScore >= 92) {
          dynamicRisk = userRisk * 1.5;
        } else if (confidenceScore >= 82) {
          dynamicRisk = userRisk * 1.0;
        } else if (confidenceScore >= 75) {
          dynamicRisk = userRisk * 0.5;
        } else {
          dynamicRisk = userRisk * 0.25;
        }

        let entryPrice = parseFloat(signal.entryPrice || signal.price);
        if (this.client) {
          const ticker = await this.client.fetchTicker(symbol).catch(() => null);
          if (ticker) entryPrice = ticker.last;
        }
        if (!entryPrice || entryPrice <= 0) {
          return { success: false, error: 'INVALID_ENTRY_PRICE', reason: 'Preço de entrada inválido ou indisponível.' };
        }

        const stopPriceSignal = parseFloat(signal.stopLoss) || (side === 'buy' ? entryPrice * 0.98 : entryPrice * 1.02);
        const takeProfit = parseFloat(signal.takeProfit || (side === 'buy' ? entryPrice * 1.02 : entryPrice * 0.98));
        const takeProfit2 = parseFloat(signal.takeProfit2 || null);
        const takeProfit3 = parseFloat(signal.takeProfit3 || null);

        const rawAmount = this.calculatePositionSize(usdtBalance, dynamicRisk, entryPrice, stopPriceSignal);
        let amount = rawAmount;
        if (this.client) {
          try {
            amount = parseFloat(this.client.amountToPrecision(symbol, rawAmount));
          } catch (e) {
            amount = parseFloat(rawAmount.toFixed(4));
          }
        } else {
          amount = parseFloat(rawAmount.toFixed(4));
        }

        if (!Number.isFinite(amount) || amount <= 0) {
          return { success: false, error: 'LOW_BALANCE', reason: 'Saldo simulado insuficiente para calcular lote mínimo.' };
        }

        const clientOrderId = this.buildClientOrderId(symbol, signalType);
        
        await Trade.create({
          symbol,
          type: signalType,
          side,
          amount: parseFloat(amount),
          requestedAmount: parseFloat(amount),
          entryPrice: entryPrice,
          stopLoss: stopPriceSignal,
          takeProfit: takeProfit,
          takeProfit2: takeProfit2,
          takeProfit3: takeProfit3,
          score: confidenceScore,
          reason: signal.reason || 'Execução manual simulada',
          tradeContext: null,
          riskLevel: signal.riskLevel || 'MEDIUM',
          executionMode: 'FULL',
          positionSizeMultiplier: 1.0,
          scoutPlan: null,
          mode: 'TEST',
          status: 'OPEN',
          orderState: 'ENTRY_FILLED',
          clientOrderId,
          executionLockKey: null,
          isManual: isManual,
          autoManage: options.autoManage !== false,
          executionEvents: [{
            type: 'ENTRY_FILLED',
            at: new Date(),
            actualAmount: parseFloat(amount),
            actualEntryPrice: entryPrice
          }]
        });

        logger.info(`[NEXUS] ✅ Trade simulado registrado no histórico para ${symbol}`);

        // Notificar Telegram
        await telegramService.notifyTradeOpen({
          symbol,
          type: signalType,
          entry: entryPrice,
          stopLoss: stopPriceSignal,
          takeProfit: takeProfit,
          score: confidenceScore,
          mode: 'TEST',
        }).catch(() => {});

        return { success: true, orderId: clientOrderId, executionMode: 'FULL', positionSizeMultiplier: 1.0, mode: 'simulation' };
      } catch (err) {
        logger.error(`[SIMULAÇÃO MANUAL] Erro ao criar trade simulado: ${err.message}`);
        return { success: false, error: 'SIMULATION_ERROR', reason: err.message };
      }
    }

    if (!this.client) {
      logger.error('[EXECUTOR] Exchange não inicializada. Verifique as chaves API.');
      return { success: false, error: 'API_MISSING' };
    }

    let executionLockKey = null;
    let pendingTrade = null;

    try {
      const symbol = exchange.normalizeSymbol(signal.symbol, 'futures');
      const signalType = signal.rawSignal || signal.signal;
      const tradeContext = signal.tradeContext || classifyTradeContext({
        signal: signalType,
        reason: signal.reason || signal.signalReason,
        setupType: signal.setupType || signal.rawSetupType,
        marketRegime: signal.marketRegime,
        smartMoneyData: signal.smartMoneyData
      });

      if (signalType !== 'LONG' && signalType !== 'SHORT') {
        logger.warn(`[EXECUTOR] Sinal inválido para execução real: ${signalType}. Cancelando.`);
        return { success: false, error: 'INVALID_SIGNAL_TYPE' };
      }

      const side = signalType === 'LONG' ? 'buy' : 'sell';
      const mode = isTestMode ? 'TEST' : 'REAL';
      if (executionMode === 'SCOUT') {
        const scoutLimit = await this.checkScoutDailyLimit({ mode });
        if (!scoutLimit.allowed) {
          logger.warn(`[NEXUS] Scout bloqueado: ${scoutLimit.reason}`);
          return {
            success: false,
            error: scoutLimit.error,
            reason: scoutLimit.reason,
            scoutDailyStatus: scoutLimit.status
          };
        }
      }
      executionLockKey = this.getExecutionLockKey(symbol, signalType, mode);

      if (!this.tryAcquireExecutionLock(executionLockKey)) {
        logger.warn(`[EXECUTOR] Execucao duplicada bloqueada por lock ativo: ${executionLockKey}`);
        return { success: false, error: 'EXECUTION_LOCK_ACTIVE' };
      }

      const existingDbTrade = await Trade.findOne({
        symbol,
        mode,
        status: { $in: this.getActiveStatuses() }
      }).sort({ timestamp: -1 });

      if (existingDbTrade) {
        logger.warn(`[EXECUTOR] Ja existe trade ativo/pendente no Mongo para ${symbol}. Estado: ${existingDbTrade.status}/${existingDbTrade.orderState || 'N/A'}`);
        return { success: false, error: 'DB_TRADE_ALREADY_ACTIVE' };
      }

      const reentryBlock = await Trade.findOne({
        symbol,
        reentryBlockedUntil: { $gt: new Date() }
      }).sort({ reentryBlockedUntil: -1 });

      if (reentryBlock && !isManual) {
        logger.warn(`[EXECUTOR] Reentrada bloqueada pelo TradeMonitorEngine em ${symbol} ate ${new Date(reentryBlock.reentryBlockedUntil).toLocaleTimeString('pt-BR')}.`);
        return { success: false, error: 'TRADE_MONITOR_REENTRY_BLOCKED', reason: 'Reentrada bloqueada apos reversao provavel.' };
      }

      // ── TRAVAS DE SEGURANÇA ─────────────────────────────────
      const positions = await this.client.fetchPositions([symbol]);
      const hasPosition = positions.some(p => this.matchPositionSymbol(p, symbol) && this.getPositionAmount(p) > 0);

      if (hasPosition) {
        logger.warn(`[EXECUTOR] Já existe uma posição aberta para ${symbol}. Ignorando novo sinal.`);
        return { success: false, error: 'ALREADY_OPEN' };
      }

      const riskConfig = await Settings.findOne({ key: 'risk_config' });
      const maxPositions = parseInt(riskConfig?.value?.maxConcurrentTrades || process.env.MAX_CONCURRENT_TRADES || '3');
      const openDbTrades = await Trade.find({
        status: { $in: this.getActiveStatuses() },
        mode,
        isManual: { $ne: true }
      });
      const activeNexusPositionsCount = openDbTrades.length;

      if (activeNexusPositionsCount >= maxPositions && !isManual) {
        logger.warn(`[EXECUTOR] Limite de ${maxPositions} trades do Nexus atingido. Ignorando sinal em ${symbol}.`);
        return { success: false, error: 'MAX_POSITIONS_REACHED' };
      }

      // ✅ FIX V3.0: Trava de Correlação Direcional (Usando o banco de dados para precisão do lado)
      const sameDirectionCount = openDbTrades.filter(t => t.type === signalType).length;

      // Máximo de 2 posições na mesma direção
      if (sameDirectionCount >= 2 && !isManual) {
        logger.warn(`[EXECUTOR] 🛡️ Trava de Correlação: Já existem ${sameDirectionCount} posições abertas na direção ${signalType}. Ignorando sinal em ${symbol}.`);
        return { success: false, error: 'DIRECTIONAL_LIMIT_REACHED' };
      }

      // ✅ FIX V3.0: Tilt Guard (Pausa por Drawdown Direcional)
      // Checar os últimos 3 trades fechados
      const recentTrades = await Trade.find({
        status: 'CLOSED',
        mode,
        isManual: { $ne: true }
      }).sort({ closedAt: -1 }).limit(3);
      if (recentTrades.length >= 2) {
        // Quantos dos recentes foram LOSS na MESMA direção do sinal atual?
        const lastLossesSameDir = recentTrades.filter(t => t.type === signalType && t.pnl < 0);
        if (lastLossesSameDir.length >= 2) {
          const lastLossTime = lastLossesSameDir[0].closedAt;
          const hoursSinceLastLoss = (new Date() - new Date(lastLossTime)) / (1000 * 60 * 60);

          if (hoursSinceLastLoss < 4 && !isManual) {
            logger.warn(`[EXECUTOR] 🛑 Tilt Guard Ativado: ${lastLossesSameDir.length} stops recentes em ${signalType}. Pausando operações nessa direção por 4h.`);
            return { success: false, error: 'TILT_GUARD_ACTIVE' };
          }
        }
      }

      // Alavancagem configurável (prioridade para a UI) — CAP MÁXIMO: 20x
      let leverage = parseInt(riskConfig?.value?.leverage || process.env.BINANCE_LEVERAGE || '3');
      if (!Number.isFinite(leverage) || leverage <= 0) leverage = 3;
      if (leverage > 20) {
        logger.warn(`[NEXUS] 🛡️ Alavancagem ${leverage}x excede o limite seguro. Capada em 20x.`);
        leverage = 20;
      }

      // ── MARGIN TYPE: Isolated ou Cross (configurável pelo usuário) ──
      const marginType = String(riskConfig?.value?.marginType || process.env.MARGIN_TYPE || 'ISOLATED').toUpperCase();
      try {
        await this.client.setMarginMode(marginType === 'CROSSED' ? 'cross' : 'isolated', symbol);
        logger.info(`[NEXUS] Margem definida como ${marginType} em ${symbol}`);
      } catch (e) {
        // Binance retorna erro se já estiver no modo correto — ignorar silenciosamente
        if (!e.message?.includes('No need to change margin type')) {
          logger.warn(`[NEXUS] Não foi possível definir margem ${marginType}: ${e.message}`);
        }
      }

      try {
        await this.client.setLeverage(leverage, symbol);
        logger.info(`[NEXUS] Alavancagem ajustada para ${leverage}x em ${symbol}`);
      } catch (e) {
        logger.warn(`[EXECUTOR] Não foi possível ajustar alavancagem: ${e.message}`);
      }

      const balance = await this.client.fetchBalance({ type: 'future' });
      const usdtBalance = balance.total.USDT || 0;
      const availableBalance = balance.free.USDT || 0;

      // Atualizar saldo no Risk Guard
      riskGuard.updateAccountBalance(usdtBalance);

      const ticker = await this.client.fetchTicker(symbol);
      const entryPrice = ticker.last;

      // --- 🛡️ SLIPPAGE GUARD DINÂMICO POR SETOR/VOLATILIDADE (P0 UPGRADE) ---
      // Concede tolerância estendida para Meme coins e moedas de alta volatilidade intradiária
      const expectedEntry = Number(signal.entryPrice || signal.tradeStrategy?.entry || 0);
      if (Number.isFinite(expectedEntry) && expectedEntry > 0) {
        const delaySlippage = Math.abs(entryPrice - expectedEntry) / expectedEntry;

        // Identificação limpa de moedas ultra-voláteis
        const isMemeOrVolatile = /BONK|PEPE|WIF|FLOKI|SHIB|DOGE|BOME|PEOPLE|RENDER|FET|SOL|INJ/.test(symbol.toUpperCase());
        const allowedSlippage = isMemeOrVolatile ? 0.0085 : 0.0035; // 0.85% para Memes/Voláteis, 0.35% padrão

        if (delaySlippage > allowedSlippage && !isManual) {
          logger.warn(`[NEXUS] 🛡️ Slippage Guard Ativado: O preço moveu ${(delaySlippage * 100).toFixed(2)}% desde a varredura (Teto permitido: ${(allowedSlippage * 100).toFixed(2)}%). Abortando entrada para evitar compra de topo intradiário.`);
          return { success: false, error: 'LATE_EXECUTION' };
        } else if (delaySlippage > 0.002) {
          logger.info(`[NEXUS] 🛡️ [SLIPPAGE DINÂMICO] Derrapagem de ${(delaySlippage * 100).toFixed(2)}% aceita para a moeda volátil ${symbol} (Teto: ${(allowedSlippage * 100).toFixed(2)}%).`);
        }
      }

      const stopPriceSignal = signal.tradeStrategy?.stopLoss || (side === 'buy' ? entryPrice * 0.98 : entryPrice * 1.02);
      const tradeStrategyForExecution = executionMode === 'SCOUT'
        ? this.buildScoutTradeStrategy(signal.tradeStrategy || {}, { entryPrice, stopPrice: stopPriceSignal, side })
        : { ...(signal.tradeStrategy || {}) };
      const managementForExecution = executionMode === 'SCOUT'
        ? { ...(signal.management || {}), tp1_weight: 0.50, tp2_weight: 0.25, tp3_weight: 0.15, partialAtR: 0.7, breakevenAtR: 0.6 }
        : (signal.management || { partialWeight: 0.5, tp1_weight: 0.20, tp2_weight: 0.15, tp3_weight: 0.15 });

      // BUSCAR CONFIGURAÇÕES DINÂMICAS DO BANCO (UI)
      const riskSetting = await Settings.findOne({ key: 'risk_per_trade' });
      const userRisk = parseFloat(riskSetting?.value || process.env.RISK_PER_TRADE || '2');

      // 🚀 POSITION SIZING DINÂMICO (Kelly Criterion Adaptado)
      // Ajusta a exposição ao risco baseado na probabilidade/força institucional do setup
      let dynamicRisk = userRisk;
      if (signal.confidenceScore >= 92) {
        dynamicRisk = userRisk * 1.5; // Alta convicção: Entra mais pesado (+50%)
        logger.info(`[NEXUS] 📈 Sizing Dinâmico: Risco AUMENTADO para ${dynamicRisk.toFixed(2)}% (Score Extraordinário: ${signal.confidenceScore})`);
      } else if (signal.confidenceScore >= 82) {
        dynamicRisk = userRisk * 1.0; // Convicção normal: Risco padrão
        logger.info(`[NEXUS] ⚖️ Sizing Dinâmico: Risco MANTIDO em ${dynamicRisk.toFixed(2)}% (Score Forte: ${signal.confidenceScore})`);
      } else if (signal.confidenceScore >= 75) {
        dynamicRisk = userRisk * 0.5; // Convicção moderada: Corta o lote pela metade
        logger.info(`[NEXUS] 📉 Sizing Dinâmico: Risco REDUZIDO para ${dynamicRisk.toFixed(2)}% (Score Moderado: ${signal.confidenceScore})`);
      } else {
        dynamicRisk = userRisk * 0.25; // Risco alto: Lote mínimo
        logger.info(`[NEXUS] 🛡️ Sizing Dinâmico: Risco MINIMIZADO para ${dynamicRisk.toFixed(2)}% (Score Arriscado: ${signal.confidenceScore})`);
      }

      if (executionMode === 'SCOUT') {
        dynamicRisk = userRisk * positionSizeMultiplier;
        logger.info(`[NEXUS] SCOUT: risco reduzido para ${dynamicRisk.toFixed(2)}% (${(positionSizeMultiplier * 100).toFixed(0)}% do risco base).`);
      }

      let rawAmount = this.calculatePositionSize(usdtBalance, dynamicRisk, entryPrice, stopPriceSignal);

      // ── TRAVA DE SEGURANÇA: Limite de Margem por Trade ────
      const riskConfigs = riskGuard.getConfig();
      const maxMarginPct = riskConfigs.MAX_MARGIN_PCT_PER_TRADE || 10;
      const maxMarginUSD = usdtBalance * (maxMarginPct / 100);
      const maxNotional = maxMarginUSD * leverage;
      const maxAmountByRiskMargin = maxNotional / entryPrice;

      // Limite absoluto pelo saldo disponível para evitar bloqueio de margem na execução
      const safetyBuffer = 0.98;
      const maxAmountByAvailable = ((availableBalance * leverage) * safetyBuffer) / entryPrice;
      const maxAmountByMargin = Math.max(0, Math.min(maxAmountByRiskMargin, maxAmountByAvailable));

      if (rawAmount > maxAmountByMargin) {
        logger.info(`[NEXUS] 🛡️ Limitador de Margem: Reduzindo lote de ${rawAmount.toFixed(4)} para ${maxAmountByMargin.toFixed(4)} (Máximo ${maxMarginPct}% do saldo e ${Math.round((1 - safetyBuffer) * 100)}% de buffer).`);
        rawAmount = maxAmountByMargin;
      }

      // Verificação de Spread e OBI (Order Book Imbalance) - V5
      const book = await this.client.fetchOrderBook(symbol, 20);
      const bestAsk = book.asks[0]?.[0];
      const bestBid = book.bids[0]?.[0];

      if (!bestAsk || !bestBid) {
        logger.warn(`[NEXUS] ⚠️ Livro de ofertas vazio para ${symbol}. Cancelando entrada.`);
        return { success: false, error: 'EMPTY_ORDER_BOOK' };
      }

      const spread = ((bestAsk - bestBid) / bestBid) * 100;
      if (spread > 0.3 && !isManual) {
        logger.warn(`[NEXUS] ⚠️ Spread abusivo (${spread.toFixed(2)}%). Cancelando.`);
        return { success: false, error: 'HIGH_SPREAD' };
      }

      // --- V5 UPGRADE: OBI (Spoofing Guard) ---
      let bidVol = 0;
      let askVol = 0;
      book.bids.forEach(b => bidVol += b[1]);
      book.asks.forEach(a => askVol += a[1]);

      const totalVol = bidVol + askVol;
      if (totalVol > 0) {
        const bidPct = bidVol / totalVol;
        const askPct = askVol / totalVol;

        if (side === 'buy' && askPct > 0.75 && !isManual) {
          logger.warn(`[NEXUS] 🧱 [OBI GUARD] Parede Vendedora detectada: ${(askPct * 100).toFixed(1)}% do book é ASK. Abortando LONG.`);
          return { success: false, error: 'OBI_TRAP' };
        }
        if (side === 'sell' && bidPct > 0.75 && !isManual) {
          logger.warn(`[NEXUS] 🧱 [OBI GUARD] Parede Compradora detectada: ${(bidPct * 100).toFixed(1)}% do book é BID. Abortando SHORT.`);
          return { success: false, error: 'OBI_TRAP' };
        }
      }

      let amount = parseFloat(this.client.amountToPrecision(symbol, rawAmount));
      let estimatedCost = amount * entryPrice;
      let requiredMargin = estimatedCost / leverage;

      if (!Number.isFinite(amount) || amount <= 0 || estimatedCost < 5) {
        logger.warn(`[EXECUTOR] Lote calculado insuficiente ($${estimatedCost.toFixed(2)}) em ${symbol}.`);
        return { success: false, error: 'LOW_BALANCE' };
      }

      if (requiredMargin > availableBalance) {
        const safetyBuffer = 0.98;
        const affordableAmount = parseFloat(this.client.amountToPrecision(symbol, ((availableBalance * leverage) * safetyBuffer) / entryPrice));

        if (!Number.isFinite(affordableAmount) || affordableAmount <= 0) {
          logger.error(`[EXECUTOR] Bloqueio de Margem: $${requiredMargin.toFixed(2)} > disponível $${availableBalance.toFixed(2)}.`);
          return { success: false, error: 'INSUFFICIENT_MARGIN' };
        }

        logger.warn(`[EXECUTOR] Ajuste dinâmico de margem: reduzindo lote de ${amount} para ${affordableAmount} em ${symbol}.`);
        amount = affordableAmount;
        estimatedCost = amount * entryPrice;
        requiredMargin = estimatedCost / leverage;

        if (requiredMargin > availableBalance || estimatedCost < 5) {
          logger.error(`[EXECUTOR] Bloqueio de Margem: $${requiredMargin.toFixed(2)} > disponível $${availableBalance.toFixed(2)}.`);
          return { success: false, error: 'INSUFFICIENT_MARGIN' };
        }
      }

      logger.info(`[EXECUTOR] 🚀 Enviando ${side.toUpperCase()} ${symbol} | Qtd: ${amount} | Risco Dinâmico: ${dynamicRisk.toFixed(2)}%`);

      const clientOrderId = this.buildClientOrderId(symbol, signalType);
      pendingTrade = await Trade.create({
        symbol,
        type: signalType,
        side,
        amount: parseFloat(amount),
        requestedAmount: parseFloat(amount),
        entryPrice: ticker.last,
        stopLoss: stopPriceSignal,
        takeProfit: tradeStrategyForExecution.takeProfit,
        takeProfit2: tradeStrategyForExecution.takeProfit2,
        takeProfit3: tradeStrategyForExecution.takeProfit3,
        score: signal.confidenceScore,
        reason: tradeContext?.tradeType || signal.reason || 'Sinal institucional SMC',
        tradeContext: tradeContext || null,
        riskLevel: signal.riskLevel,
        executionMode,
        positionSizeMultiplier,
        scoutPlan: scoutPlan || null,
        mode,
        status: 'PENDING',
        orderState: 'PENDING_ENTRY',
        clientOrderId,
        executionLockKey,
        isManual: isManual,
        autoManage: options.autoManage !== false,
        executionEvents: [{
          type: 'PENDING_CREATED',
          at: new Date(),
          requestedAmount: parseFloat(amount),
          expectedEntry: ticker.last
        }]
      });

      // Ordem de Entrada
      const order = await this.client.createOrder(symbol, 'market', side, amount, null, { newClientOrderId: clientOrderId });
      const freshOrder = await this.fetchFreshOrder(symbol, order.id);
      const reconciledOrder = freshOrder || order;
      const positionAmount = await this.getOpenPositionAmount(symbol);
      const actualAmount = positionAmount > 0 ? positionAmount : this.extractOrderAmount(reconciledOrder, amount);
      const actualEntryPrice = this.extractOrderAverage(reconciledOrder, ticker.last);
      pendingTrade.status = 'OPEN';
      pendingTrade.orderState = 'ENTRY_FILLED';
      pendingTrade.orderId = order.id;
      pendingTrade.amount = actualAmount;
      pendingTrade.remainingAmount = actualAmount;
      pendingTrade.actualEntryAmount = actualAmount;
      pendingTrade.entryPrice = actualEntryPrice;
      pendingTrade.actualEntryPrice = actualEntryPrice;
      pendingTrade.executionEvents = [
        ...(pendingTrade.executionEvents || []),
        {
          type: 'ENTRY_FILLED',
          at: new Date(),
          orderId: order.id,
          actualAmount,
          actualEntryPrice
        }
      ];
      logger.info(`[NEXUS] ✅ Posição aberta ID: ${order.id}`);

      // ✅ FIX: await obrigatório para garantir SL antes dos TPs
      const slOk = await this.ensureStopLoss(symbol, side, stopPriceSignal, actualAmount);
      if (!slOk) {
        pendingTrade.orderState = 'PROTECTION_FAILED';
        logger.error(`[NEXUS] 🚨 Stop Loss não foi posicionado para ${symbol}!`);
      }

      if (slOk) pendingTrade.orderState = 'PROTECTED';

      let tpOrderIds = [];

      // Take Profit em Escada
      if (tradeStrategyForExecution.takeProfit) {
        const tpSide = side === 'buy' ? 'sell' : 'buy';
        const tp1 = tradeStrategyForExecution.takeProfit;
        const tp2 = tradeStrategyForExecution.takeProfit2 || (side === 'buy' ? tp1 * 1.01 : tp1 * 0.99);
        const tp3 = tradeStrategyForExecution.takeProfit3 || (side === 'buy' ? tp2 * 1.01 : tp2 * 0.99);
        pendingTrade.takeProfit = tp1;
        pendingTrade.takeProfit2 = tp2;
        pendingTrade.takeProfit3 = tp3;

        const mgt = managementForExecution;
        const targets = [
          { price: tp1, pct: mgt.tp1_weight, label: `TP1 (${(mgt.tp1_weight * 100).toFixed(0)}%)` },
          { price: tp2, pct: mgt.tp2_weight, label: `TP2 (${(mgt.tp2_weight * 100).toFixed(0)}%)` },
          { price: tp3, pct: mgt.tp3_weight, label: `TP3 (${(mgt.tp3_weight * 100).toFixed(0)}%)` }
        ];
        for (const target of targets) {
          try {
            const targetPrice = this.client.priceToPrecision(symbol, target.price);
            const targetAmount = this.client.amountToPrecision(symbol, parseFloat(actualAmount) * target.pct);

            if (parseFloat(targetAmount) <= 0) continue;

            const tpOrder = await this.client.createOrder(symbol, 'TAKE_PROFIT_MARKET', tpSide, targetAmount, null, {
              stopPrice: targetPrice,
              reduceOnly: true,
              closePosition: false, // ✅ FIX: false para TPs parciais
              workingType: 'MARK_PRICE'
            });
            if (tpOrder?.id) tpOrderIds.push(tpOrder.id);
            logger.info(`[NEXUS] 🎯 Alvo ${target.label} posicionado em ${targetPrice}`);
          } catch (e) {
            logger.error(`[NEXUS] Erro ao colocar ${target.label}: ${e.message}`);
          }
        }
        pendingTrade.tpOrderIds = tpOrderIds;
      }

      // Salvar no Histórico
      try {
        pendingTrade.lastSyncAt = new Date();
        await pendingTrade.save();
        logger.info(`[NEXUS] 📊 Trade registrado no histórico.`);

        // 📢 Notificar Telegram
        await telegramService.notifyTradeOpen({
          symbol,
          type: signalType,
          entry: actualEntryPrice,
          stopLoss: stopPriceSignal,
          takeProfit: tradeStrategyForExecution.takeProfit,
          score: signal.confidenceScore,
          mode,
        });

        try {
          const { BotLog } = await import('../models/BotLog.js');
          await BotLog.create({
            type: 'INFO',
            message: `🤖 Ordem executada em ${symbol} (${signalType}) - Sinal de Elite!`,
            timestamp: new Date()
          });
        } catch (logErr) {
          logger.error(`[EXECUTOR] Erro ao salvar log de trade: ${logErr.message}`);
        }
      } catch (dbErr) {
        logger.error(`[EXECUTOR] Erro ao salvar histórico: ${dbErr.message}`);
      }

      return { success: true, orderId: order.id, executionMode, positionSizeMultiplier };
    } catch (error) {
      logger.error(`[EXECUTOR] ERRO NA EXECUÇÃO: ${error.message}`);
      if (pendingTrade) {
        pendingTrade.status = 'ERROR';
        pendingTrade.orderState = 'EXECUTION_ERROR';
        pendingTrade.executionEvents = [
          ...(pendingTrade.executionEvents || []),
          { type: 'EXECUTION_ERROR', at: new Date(), message: error.message }
        ].slice(-20);
        await pendingTrade.save().catch(saveError => {
          logger.error(`[EXECUTOR] Erro ao marcar trade pendente como ERROR: ${saveError.message}`);
        });
      }
      await telegramService.notifyError({ symbol: signal?.symbol, error: error.message });
      return { success: false, error: error.message };
    } finally {
      // 🚀 LOCK INSTITUCIONAL: Libera o lock APENAS se a execução falhou. 
      // Se teve sucesso, o lock expira sozinho pelo TTL (120s), impedindo que o Radar e o Scanner 
      // abram duas ordens duplicadas no milissegundo de gap antes do banco de dados salvar o Trade.
      if (!pendingTrade || pendingTrade.status === 'ERROR') {
        this.releaseExecutionLock(executionLockKey);
      }
    }
  }

  /**
   * ✅ FIX: Sincroniza posições com PnL real correto
   */
  async syncPositions() {
    try {
      // 🚀 RISK GUARD FIX: Atualiza o saldo real periodicamente na memória para o Risk Guard nunca ficar "cego"
      if (this.client) {
        try {
          const balance = await this.client.fetchBalance({ type: 'future' });
          const usdtBalance = balance.total?.USDT || 0;
          if (usdtBalance > 0) riskGuard.updateAccountBalance(usdtBalance);
        } catch (balErr) {
          logger.warn(`[SYNC] Nao foi possivel atualizar saldo para o Risk Guard: ${balErr.message}`);
        }
      }

      let openTrades = await Trade.find({ status: 'OPEN' });

      // 🔎 AUTO-DESCOBERTA DE POSIÇÕES MANUAIS NA BINANCE
      if (this.client) {
        try {
          const positions = await this.client.fetchPositions();
          const activeBinancePositions = (positions || []).filter(p => this.getPositionAmount(p) > 0);

          for (const pos of activeBinancePositions) {
            const symbol = pos.symbol;
            
            // Procura se ja existe um trade em aberto no MongoDB para este simbolo e modo REAL
            const existingTrade = await Trade.findOne({
              symbol: symbol,
              status: 'OPEN',
              mode: 'REAL'
            });

            if (!existingTrade) {
              const actualContracts = this.getPositionContracts(pos);
              const contractsAmount = Math.abs(actualContracts);
              const positionSide = actualContracts > 0 ? 'LONG' : 'SHORT';
              const orderSide = positionSide === 'LONG' ? 'buy' : 'sell';
              const entryPrice = parseFloat(pos.entryPrice || pos.info?.entryPrice || pos.info?.entry_price || 0);

              logger.info(`[SYNC] 🔎 Auto-descoberta: Posição manual real detectada na Binance para ${symbol} (${positionSide}) com tamanho ${contractsAmount}. Importando para o Nexus...`);
              
              const newManualTrade = await Trade.create({
                symbol: symbol,
                type: positionSide,
                side: orderSide,
                amount: contractsAmount,
                requestedAmount: contractsAmount,
                entryPrice: entryPrice,
                actualEntryPrice: entryPrice,
                stopLoss: 0,
                takeProfit: 0,
                reason: 'Aberto manualmente na Binance',
                mode: 'REAL',
                status: 'OPEN',
                orderState: 'ENTRY_FILLED',
                isManual: true,
                autoManage: true,
                clientOrderId: `MANUAL_${Date.now().toString(36).toUpperCase()}`,
                timestamp: new Date()
              });

              openTrades.push(newManualTrade);
            }
          }
        } catch (posErr) {
          logger.warn(`[SYNC] Nao foi possivel realizar auto-descoberta de posicoes na Binance: ${posErr.message}`);
        }
      }

      if (openTrades.length === 0) return;

      for (const trade of openTrades) {
        try {
          if (trade.mode === 'REAL' && this.client) {
            const symbol = trade.symbol;
            const positions = await this.client.fetchPositions([symbol]);
            const pos = positions.find(p => this.matchPositionSymbol(p, symbol));

            const contracts = this.getPositionAmount(pos);

            if (contracts === 0) {
              logger.info(`[NEXUS] Detectado fechamento de posição real: ${symbol}`);

              // ✅ FIX: PnL real via unrealizedPnl ou via histórico de trades
              let realPnl = 0;
              try {
                // Primeiro tenta pegar via posição (unrealized antes de fechar)
                realPnl = parseFloat(pos?.info?.unRealizedProfit || pos?.unrealizedPnl || 0);

                // Se zero, tenta histórico de trades recentes
                if (realPnl === 0) {
                  const recentTrades = await this.client.fetchMyTrades(symbol, undefined, 10);
                  const closingTrades = recentTrades.filter(t =>
                    t.info?.reduceOnly === true || t.info?.reduce_only === true
                  );
                  if (closingTrades.length > 0) {
                    realPnl = closingTrades.reduce((sum, t) => sum + parseFloat(t.info?.realizedPnl || t.info?.realised_pnl || 0), 0);
                  }
                }
              } catch (pnlErr) {
                logger.warn(`[SYNC] Não foi possível calcular PnL real para ${symbol}: ${pnlErr.message}`);
              }

              const pnlResult = await this.resolveClosedTradePnl(symbol, trade);
              realPnl = pnlResult.pnl;

              trade.status = 'CLOSED';
              trade.orderState = 'CLOSED_CONFIRMED';
              trade.pnl = realPnl;
              trade.feesPaid = pnlResult.fees || 0;
              trade.realizedPnlSource = pnlResult.source;
              trade.pnlReliable = pnlResult.reliable;
              trade.remainingAmount = 0;
              trade.lastSyncAt = new Date();
              trade.closedAt = new Date();
              await trade.save();
              recordTradeOutcome({
                symbol,
                direction: trade.type,
                pnl: realPnl,
                outcome: realPnl >= 0 ? 'TP' : 'SL',
                mfe: trade.type === 'LONG'
                  ? ((trade.highestPrice || trade.entryPrice) - trade.entryPrice) * trade.amount
                  : (trade.entryPrice - (trade.lowestPrice || trade.entryPrice)) * trade.amount,
                mae: trade.type === 'LONG'
                  ? ((trade.lowestPrice || trade.entryPrice) - trade.entryPrice) * trade.amount
                  : (trade.entryPrice - (trade.highestPrice || trade.entryPrice)) * trade.amount,
                timeToTargetMs: new Date() - new Date(trade.timestamp || Date.now()),
              });
              logger.info(`[NEXUS] 📊 ${symbol} fechado. PnL Real: $${realPnl.toFixed(4)}`);

              // Reportar ao Risk Guard e notificar Telegram
              const isWin = realPnl >= 0;
              if (pnlResult.source !== 'UNRESOLVED_ZERO' && !trade.isManual) {
                await riskGuard.reportTradeResult(realPnl, isWin);
              } else if (trade.isManual) {
                logger.info(`[NEXUS] Trade manual em ${symbol} fechado. Ignorando report ao RiskGuard.`);
              } else {
                logger.error(`[NEXUS] PnL de ${symbol} ficou nao resolvido. RiskGuard nao sera atualizado para evitar falso win/loss.`);
              }
              await telegramService.notifyTradeClose({
                symbol,
                type: trade.type,
                pnl: realPnl,
                entryPrice: trade.entryPrice,
                closePrice: trade.entryPrice + (trade.type === 'LONG' ? realPnl / trade.amount : -realPnl / trade.amount),
                mode: trade.mode,
              });
            } else {
              // Monitoramento de posição aberta (Trailing + Breakeven)
              const ticker = await this.client.fetchTicker(trade.symbol);
              const currentPrice = ticker.last;
              trade.remainingAmount = contracts;
              trade.amount = contracts;
              trade.lastSyncAt = new Date();

              // 🚀 Atualizar os extremos (Highest/Lowest) para o Trailing Stop Dinâmico
              let highest = trade.highestPrice || trade.entryPrice;
              let lowest = trade.lowestPrice || trade.entryPrice;

              if (currentPrice > highest) {
                highest = currentPrice;
                trade.highestPrice = highest;
              }
              if (currentPrice < lowest) {
                lowest = currentPrice;
                trade.lowestPrice = lowest;
              }

              const risk = Math.abs(trade.entryPrice - trade.stopLoss);
              const move = trade.type === 'LONG'
                ? (currentPrice - trade.entryPrice)
                : (trade.entryPrice - currentPrice);

              // ✅ CALIBRAGEM v3.5: Parcial de 50% em 1.0R (Garante lucro da mão)
              if (trade.autoManage !== false && !trade.partialApplied && move >= (risk * 1.0)) {
                logger.info(`[NEXUS] 💰 1.0R atingido em ${trade.symbol}. Executando SCALP PARCIAL de 50%.`);
                try {
                  const positions = await this.client.fetchPositions([trade.symbol]);
                  const pos = positions.find(p => this.matchPositionSymbol(p, trade.symbol) && this.getPositionAmount(p) > 0);
                  if (pos) {
                    const currentSize = this.getPositionAmount(pos);
                    const initialSize = Math.abs(parseFloat(trade.amount || currentSize));
                    const partialAmount = Math.min(currentSize, initialSize * 0.5); // 50% do lote inicial, limitado ao saldo aberto
                    const partialSide = trade.type === 'LONG' ? 'sell' : 'buy';

                    if (!Number.isFinite(partialAmount) || partialAmount <= 0) {
                      logger.warn(`[NEXUS] Parcial ignorada em ${trade.symbol}: tamanho inválido (${partialAmount}).`);
                      continue;
                    }

                    await this.client.createMarketOrder(trade.symbol, partialSide, partialAmount, { reduceOnly: true });

                    trade.partialApplied = true;
                    trade.amount = currentSize - partialAmount;
                    trade.remainingAmount = trade.amount;

                    // Move para Breakeven imediatamente após o parcial
                    const bePrice = trade.type === 'LONG' ? trade.entryPrice * 1.0002 : trade.entryPrice * 0.9998;
                    const beOk = await this.ensureStopLoss(trade.symbol, trade.side, bePrice, null, trade.stopLoss);
                    if (beOk) {
                      trade.stopLoss = bePrice;
                      trade.breakevenApplied = true;
                    }

                    if (trade.takeProfit || trade.takeProfit2 || trade.takeProfit3) {
                      trade.tpOrderIds = await this.replaceTakeProfitOrders(trade.symbol, trade.side, trade.amount, [
                        { price: trade.takeProfit, pct: 0.20, label: 'TP1 realinhado' },
                        { price: trade.takeProfit2, pct: 0.15, label: 'TP2 realinhado' },
                        { price: trade.takeProfit3, pct: 0.15, label: 'TP3 realinhado' }
                      ]);
                    }

                    await trade.save();

                    const capturedPnl = (move * partialAmount);
                    await telegramService.notifyPartial({ symbol: trade.symbol, amount: partialAmount, pnl: capturedPnl });
                    logger.info(`[NEXUS] 🛡️ Stop movido para Breakeven após Parcial em ${trade.symbol}`);
                  }
                } catch (err) {
                  logger.error(`[NEXUS] Falha ao executar Parcial v3.5: ${err.message}`);
                }
              }

              // ✅ CALIBRAGEM v3.5: Breakeven Antecipado em 0.7R (Proteção antes do TP1)
              if (trade.autoManage !== false && !trade.breakevenApplied && move >= (risk * 0.7)) {
                logger.info(`[NEXUS] 🛡️ 0.7R atingido em ${trade.symbol}. Protegendo capital (Breakeven).`);
                try {
                  const bePrice = trade.type === 'LONG' ? trade.entryPrice * 1.0002 : trade.entryPrice * 0.9998;
                  const beOk = await this.ensureStopLoss(trade.symbol, trade.side, bePrice, null, trade.stopLoss);
                  if (beOk) {
                    trade.breakevenApplied = true;
                    trade.stopLoss = bePrice;
                    await trade.save();
                    await telegramService.notifyBreakeven({ symbol: trade.symbol, newStop: bePrice });
                  }
                } catch (beErr) {
                  logger.error(`[NEXUS] Falha ao mover para Breakeven 0.7R: ${beErr.message}`);
                }
              }

              // ✅ OTIMIZAÇÃO: Chandelier Exit (ATR Trailing Stop) após 2.5R
              if (trade.autoManage !== false && trade.breakevenApplied && move > (risk * 2.5)) {
                try {
                  // Buscamos as últimas 15 velas de 15m para calcular a volatilidade exata agora
                  const klines = await this.client.fetchOHLCV(trade.symbol, '15m', undefined, 20);
                  const atr = calculateATR(klines, 14);

                  // Chandelier Exit: Protege o lucro descontando 2.5x a volatilidade atual do pico máximo
                  let newStop;
                  if (trade.type === 'LONG') {
                    newStop = highest - (atr * 2.5);
                  } else {
                    newStop = lowest + (atr * 2.5);
                  }

                  const shouldUpdate = (trade.type === 'LONG' && newStop > trade.stopLoss) ||
                    (trade.type === 'SHORT' && newStop < trade.stopLoss);

                  if (shouldUpdate) {
                    logger.info(`[NEXUS] 👣 ATR Trailing Stop em ${trade.symbol}: ${newStop.toFixed(4)} (ATR: ${atr.toFixed(4)})`);
                    const trailOk = await this.ensureStopLoss(trade.symbol, trade.side, newStop, null, trade.stopLoss);
                    if (trailOk) {
                      trade.stopLoss = newStop;
                      await trade.save();
                    }
                  }
                } catch (e) {
                  logger.error(`[NEXUS] Erro no ATR Trailing Stop para ${trade.symbol}: ${e.message}`);
                }
              }
            }

          } else if (trade.mode === 'TEST') {
            // Simulação — usa cliente se disponível, senão pula
            if (!this.client) continue;

            const ticker = await this.client.fetchTicker(trade.symbol).catch(() => null);
            if (!ticker) continue;

            const currentPrice = ticker.last;
            let shouldClose = false;
            let pnl = 0;

            if (trade.type === 'LONG') {
              if (trade.takeProfit && currentPrice >= trade.takeProfit) {
                shouldClose = true;
                pnl = (trade.takeProfit - trade.entryPrice) * trade.amount;
              } else if (trade.stopLoss && currentPrice <= trade.stopLoss) {
                shouldClose = true;
                pnl = (trade.stopLoss - trade.entryPrice) * trade.amount;
              }

              if (trade.autoManage !== false && !trade.breakevenApplied && trade.takeProfit &&
                currentPrice >= (trade.entryPrice + (trade.takeProfit - trade.entryPrice) * 0.5)) {
                trade.stopLoss = trade.entryPrice;
                trade.breakevenApplied = true;
                await trade.save();
                logger.info(`[NEXUS] [SIM] 🛡️ Breakeven aplicado em ${trade.symbol}`);
              }
            } else {
              if (trade.takeProfit && currentPrice <= trade.takeProfit) {
                shouldClose = true;
                pnl = (trade.entryPrice - trade.takeProfit) * trade.amount;
              } else if (trade.stopLoss && currentPrice >= trade.stopLoss) {
                shouldClose = true;
                pnl = (trade.entryPrice - trade.stopLoss) * trade.amount;
              }

              if (trade.autoManage !== false && !trade.breakevenApplied && trade.takeProfit &&
                currentPrice <= (trade.entryPrice - (trade.entryPrice - trade.takeProfit) * 0.5)) {
                trade.stopLoss = trade.entryPrice;
                trade.breakevenApplied = true;
                await trade.save();
                logger.info(`[NEXUS] [SIM] 🛡️ Breakeven aplicado em ${trade.symbol}`);
              }
            }

            if (shouldClose) {
              trade.status = 'CLOSED';
              trade.pnl = pnl;
              trade.closedAt = new Date();
              await trade.save();
              recordTradeOutcome({
                symbol: trade.symbol,
                direction: trade.type,
                pnl,
                outcome: pnl >= 0 ? 'TP' : 'SL',
                mfe: trade.type === 'LONG'
                  ? ((trade.highestPrice || currentPrice) - trade.entryPrice) * trade.amount
                  : (trade.entryPrice - (trade.lowestPrice || currentPrice)) * trade.amount,
                mae: trade.type === 'LONG'
                  ? ((trade.lowestPrice || currentPrice) - trade.entryPrice) * trade.amount
                  : (trade.entryPrice - (trade.highestPrice || currentPrice)) * trade.amount,
                timeToTargetMs: new Date() - new Date(trade.timestamp || Date.now()),
              });
              logger.info(`[NEXUS] [SIM] Trade em ${trade.symbol} fechado @ ${currentPrice}. PnL: ${pnl.toFixed(2)}`);
            }
          }
        } catch (innerErr) {
          logger.error(`[SYNC] Erro ao sincronizar ${trade.symbol}: ${innerErr.message}`);
        }
      }
    } catch (err) {
      logger.error(`[SYNC] Erro fatal na sincronização: ${err.message}`);
    }
  }

  async getAccountInfo() {
    const isTestMode = await this.getIsTestMode();
    if (!this.client) {
      return { success: false, mode: 'simulation', reason: 'Exchange não inicializada' };
    }

    if (isTestMode) {
      return { success: false, mode: 'simulation', reason: 'Bot em modo TESTE' };
    }

    try {
      const balance = await this.client.fetchBalance({ type: 'future' });

      const walletBalance = balance.total?.USDT || 0;
      const availableBalance = balance.free?.USDT || 0;

      let finalBalance = walletBalance;
      if (finalBalance === 0 && balance.info && balance.info.assets) {
        const usdtAsset = balance.info.assets.find(a => a.asset === 'USDT');
        if (usdtAsset) {
          finalBalance = parseFloat(usdtAsset.walletBalance || usdtAsset.marginBalance || 0);
        }
      }

      logger.info(`[NEXUS] Saldo real: Wallet=$${finalBalance.toFixed(2)} | Disponível=$${availableBalance.toFixed(2)}`);

      riskGuard.updateAccountBalance(finalBalance);

      return {
        success: true,
        balance: finalBalance,
        available: availableBalance,
        mode: 'real',
        timestamp: Date.now()
      };
    } catch (error) {
      logger.error(`[EXECUTOR] Erro ao buscar info da conta: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
}

export const binanceExecutor = new BinanceExecutor();
