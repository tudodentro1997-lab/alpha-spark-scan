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
import { auditClosedTradeStopLoss } from './stopLossAuditService.js';
import { detectLateEntryBlocker } from './analysis/lateEntryBlocker.js';
import { calibrateAssetDna } from './analysis/assetDnaProfile.js';
import { exchangeRegistry } from './exchange/ExchangeRegistry.js';
import { orderReconciliationService } from './exchange/OrderReconciliationService.js';
import { buildFast5mManagementStrategy } from './tradeManagementProfiles.js';


export const PROFILES = {
  CONSERVATIVE: {
    riskMultiplier: 0.5,
    maxLeverage: 5,
    minScore: 80,
    maxConcurrentTrades: 2,
    strategy: {
      breakevenAtR: 0.5,
      partialAtR: 0.8,
      tp1_weight: 0.70,
      tp2_weight: 0.20,
      tp3_weight: 0.10
    }
  },
  MODERATE: {
    riskMultiplier: 1.0,
    maxLeverage: 10,
    minScore: 75,
    maxConcurrentTrades: 3,
    strategy: {
      breakevenAtR: 0.7,
      partialAtR: 1.0,
      tp1_weight: 0.50,
      tp2_weight: 0.30,
      tp3_weight: 0.20
    }
  },
  AGGRESSIVE: {
    riskMultiplier: 1.5,
    maxLeverage: 20,
    minScore: 70,
    maxConcurrentTrades: 5,
    strategy: {
      breakevenAtR: 1.2,
      partialAtR: 1.5,
      tp1_weight: 0.30,
      tp2_weight: 0.40,
      tp3_weight: 0.30
    }
  },
  SNIPER: {
    riskMultiplier: 1.0,
    maxLeverage: 5,
    minScore: 88,
    maxConcurrentTrades: 1,
    strategy: {
      breakevenAtR: 0.6,
      partialAtR: 1.0,
      tp1_weight: 0.60,
      tp2_weight: 0.25,
      tp3_weight: 0.15
    }
  }
};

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
    this.activeLocks = new Set(); // Semáforo de execução em memória por ativo
    this.protectionLocks = new Set();
    this.privateCredentialWarnings = new Map();
  }

  sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  hasPrivateCredentials(exchangeName = 'binance') {
    const name = String(exchangeName || 'binance').toLowerCase().trim();
    const adapter = exchangeRegistry.adapters?.[name];
    return Boolean(adapter?.apiKey && adapter?.secret);
  }

  warnMissingPrivateCredentials(exchangeName = 'binance', context = 'sync') {
    const key = `${String(exchangeName || 'binance').toLowerCase()}:${context}`;
    const now = Date.now();
    const last = this.privateCredentialWarnings.get(key) || 0;
    if (now - last < 5 * 60 * 1000) return;
    this.privateCredentialWarnings.set(key, now);
    logger.warn(`[NEXUS] ${context} privado ignorado em ${exchangeName}: credenciais ausentes ou nao carregadas. Configure API key/secret validas para execucao REAL.`);
  }

  get client() {
    try {
      return this.getAdapter('binance', 'FULL').ccxt;
    } catch (e) {
      return null;
    }
  }

  getClient(exchangeName = 'binance') {
    const name = String(exchangeName || 'binance').toLowerCase().trim();
    try {
      return this.getAdapter(name, 'FULL').ccxt;
    } catch (e) {
      return null;
    }
  }

  getAdapter(exchangeName = 'binance', executionMode = 'FULL') {
    const name = String(exchangeName || 'binance').toLowerCase().trim();
    try {
      return exchangeRegistry.getAdapter(name, executionMode);
    } catch (e) {
      const registryPaperMode = typeof exchangeRegistry.isPaperModeActive === 'function'
        ? exchangeRegistry.isPaperModeActive()
        : process.env.TRADING_MODE !== 'REAL';
      const runningAutomatedTest =
        process.env.NODE_ENV === 'test' ||
        process.env.VITEST === 'true' ||
        process.env.npm_lifecycle_event === 'test';
      const allowFallback = registryPaperMode ||
        runningAutomatedTest ||
        process.env.ALLOW_EXECUTOR_REGISTRY_FALLBACK === 'true';

      if (!allowFallback) {
        logger.error(`[EXECUTOR] Registry falhou para ${name} em modo REAL. Execucao bloqueada para evitar ordem fantasma/mock. Motivo: ${e.message}`);
        throw e;
      }

      // Fallback para testes / compatibilidade retrógrada com mocks
      logger.warn(`[EXECUTOR] Registry falhou para ${name}, usando fallback compativel de mock/paper. Motivo: ${e.message}`);
      
      const client = name === 'binance' ? (exchange.binanceFuturesPrivate || exchange.binanceFutures) : exchange.getClient(name, 'futures');
      
      // Cria um adaptador mock "on-the-fly" que delega para o client mockado
      return {
        exchangeId: name,
        ccxt: client,
        
        normalizeSymbol(symbol) {
          return symbol;
        },
        
        async createMarketOrder(symbol, side, amount, clientOrderId, extraParams = {}) {
          try {
            const params = { ...extraParams };
            if (clientOrderId) {
              if (name === 'bybit' || name === 'okx') params.clientOrderId = clientOrderId;
              else params.newClientOrderId = clientOrderId;
            }
            const order = await client.createOrder(symbol, 'market', side, amount, null, params);
            const filled = Number(order?.filled ?? order?.info?.executedQty);
            const price = Number(order?.average ?? order?.price ?? order?.info?.avgPrice);
            return {
              success: true,
              orderId: order.id,
              filled: Number.isFinite(filled) && filled > 0 ? filled : null,
              price: Number.isFinite(price) && price > 0 ? price : null,
              status: order?.status || order?.info?.status || null,
              raw: order
            };
          } catch (err) {
            return { success: false, error: err.message, reason: err.message };
          }
        },
        
        async createConditionalStopOrder(symbol, side, stopPrice, amount, clientOrderId, isClosePosition) {
          try {
            // Fallback usado pelo caminho admin/futures e pelos testes legados.
            const precisionStop = client.priceToPrecision ? client.priceToPrecision(symbol, stopPrice) : stopPrice;
            const precisionAmount = amount && client.amountToPrecision ? client.amountToPrecision(symbol, amount) : amount;
            const params = {
              stopPrice: precisionStop,
              triggerPrice: precisionStop,
              reduceOnly: true,
              closePosition: isClosePosition === true,
              workingType: 'MARK_PRICE'
            };
            if (clientOrderId) params.newClientOrderId = clientOrderId;
            const order = await client.createOrder(
              symbol,
              'STOP_MARKET',
              side,
              isClosePosition ? null : precisionAmount,
              null,
              params
            );
            return { success: true, orderId: order.id, raw: order };
          } catch (err) {
            return { success: false, error: err.message, reason: err.message };
          }
        },
        
        async createConditionalLimitOrder(symbol, side, price, amount, clientOrderId) {
          try {
            // Fallback usado pelo caminho admin/futures e pelos testes legados.
            const precisionPrice = client.priceToPrecision ? client.priceToPrecision(symbol, price) : price;
            const precisionAmount = client.amountToPrecision ? client.amountToPrecision(symbol, amount) : amount;
            const params = {
              stopPrice: precisionPrice,
              triggerPrice: precisionPrice,
              reduceOnly: true,
              closePosition: false,
              workingType: 'MARK_PRICE'
            };
            if (clientOrderId) params.newClientOrderId = clientOrderId;
            const order = await client.createOrder(symbol, 'TAKE_PROFIT_MARKET', side, precisionAmount, null, params);
            return { success: true, orderId: order.id, raw: order };
          } catch (err) {
            return { success: false, error: err.message, reason: err.message };
          }
        },
        
        async fetchClosedTradePnl(symbol, trade, since, fallbackPrice) {
          try {
            const compact = String(symbol).replace('/', '').replace(':USDT', '');
            let incomeEvents = [];
            if (client.has?.fetchIncome) {
              incomeEvents = await client.fetchIncome(undefined, since, 1000, {
                incomeType: 'REALIZED_PNL',
                symbol: compact
              });
            } else if (client.fapiPrivateGetIncome) {
               const raw = await client.fapiPrivateGetIncome({
                 symbol: compact,
                 incomeType: 'REALIZED_PNL',
                 startTime: since,
                 limit: 1000
               });
               incomeEvents = (raw || []).map(event => ({
                 symbol: compact,
                 amount: Number(event.income),
                 timestamp: Number(event.time)
               }));
            }
            const relevantIncome = incomeEvents.filter(e => {
                const s = String(e.symbol || e.info?.symbol || '').replace('/', '').replace(':USDT', '');
                return s === compact && e.timestamp >= since - 30000;
            });
            if (relevantIncome.length > 0) {
              const pnl = relevantIncome.reduce((sum, e) => sum + e.amount, 0);
              return { pnl, fees: 0, source: 'BINANCE_INCOME_REALIZED_PNL', reliable: true };
            }
            
            // 2. Fallback: fills de trades
            let fills = [];
            if (client.fetchMyTrades) {
              fills = await client.fetchMyTrades(symbol, since, 50);
            }
            if (fills.length > 0) {
              let pnl = 0;
              let fees = 0;
              let usedExchangePnl = false;
              const entryPrice = parseFloat(trade.actualEntryPrice || trade.entryPrice || 0);
              for (const fill of fills) {
                const realized = parseFloat(fill.info?.realizedPnl || fill.info?.realised_pnl);
                const fee = parseFloat(fill.fee?.cost || 0);
                fees += Math.abs(fee);
                if (Number.isFinite(realized)) {
                  pnl += realized;
                  usedExchangePnl = true;
                } else if (entryPrice > 0) {
                  pnl += trade.type === 'LONG'
                    ? (fill.price - entryPrice) * fill.amount
                    : (entryPrice - fill.price) * fill.amount;
                }
              }
              if (!usedExchangePnl && fees > 0) pnl -= fees;
              return { pnl, fees, source: usedExchangePnl ? 'BINANCE_FILLS_REALIZED_PNL' : 'BOT_FILL_RECONSTRUCTION', reliable: usedExchangePnl };
            }
            
            // 3. Fallback de preço
            if (fallbackPrice > 0 && trade.amount > 0) {
              const entryPrice = parseFloat(trade.actualEntryPrice || trade.entryPrice || 0);
              const pnl = trade.type === 'LONG'
                ? (fallbackPrice - entryPrice) * trade.amount
                : (entryPrice - fallbackPrice) * trade.amount;
              return { pnl, fees: 0, source: 'BOT_PRICE_ESTIMATE', reliable: false };
            }
            
            return { pnl: 0, fees: 0, source: 'UNRESOLVED_ZERO', reliable: false };
          } catch (err) {
            return { pnl: 0, fees: 0, source: 'RECONCILIATION_ERROR', reliable: false };
          }
        }
      };
    }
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

  async acquireExecutionLockWithWait(key, {
    ttlMs = 300000,
    timeoutMs = 8000,
    intervalMs = 100
  } = {}) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() <= deadline) {
      if (this.tryAcquireExecutionLock(key, ttlMs)) return true;
      await this.sleep(intervalMs);
    }
    return false;
  }

  getCapacityLockKey({
    mode = 'REAL',
    marketType = 'futures',
    executionScope = 'LEGACY_GLOBAL',
    userId = null,
    exchangeAccountId = null,
    exchange = 'binance'
  } = {}) {
    const normalizedMode = String(mode || 'REAL').toUpperCase();
    const normalizedMarket = String(marketType || 'futures').toLowerCase();
    const normalizedScope = String(executionScope || 'LEGACY_GLOBAL').toUpperCase();
    const accountKey = exchangeAccountId ? String(exchangeAccountId) : (userId ? String(userId) : 'admin');
    const exchangeKey = String(exchange || 'binance').toLowerCase();
    return `CAPACITY:${normalizedMode}:${normalizedMarket}:${normalizedScope}:${exchangeKey}:${accountKey}`;
  }

  validatePhysicalProtectionRequirement({
    mode,
    marketType = 'futures',
    modifySlTpAuto = true,
    autoManage = true,
    allowUnprotectedRealTrade = false
  } = {}) {
    const isRealFutures = String(mode || '').toUpperCase() === 'REAL' &&
      String(marketType || 'futures').toLowerCase() === 'futures';

    if (!isRealFutures || allowUnprotectedRealTrade === true) {
      return { valid: true };
    }

    if (autoManage !== true) {
      return {
        valid: false,
        error: 'PHYSICAL_PROTECTION_REQUIRED',
        reason: 'Execucao REAL futures bloqueada: autoManage=false deixaria a posicao sem SL/TP fisico.'
      };
    }

    if (modifySlTpAuto !== true) {
      return {
        valid: false,
        error: 'PHYSICAL_PROTECTION_REQUIRED',
        reason: 'Execucao REAL futures bloqueada: modify_sl_tp_auto esta desativado e nao permite SL/TP fisico.'
      };
    }

    return { valid: true };
  }

  async verifyFuturesPositionClosed(symbol, exchangeName = 'binance', options = {}) {
    const attempts = Math.max(1, Number(options.attempts || 3));
    const delayMs = Math.max(0, Number(options.delayMs ?? 350));
    let lastError = null;

    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const client = this.getClient(exchangeName);
        if (!client?.fetchPositions) {
          return {
            verified: false,
            closed: false,
            reason: 'POSITION_VERIFICATION_UNAVAILABLE'
          };
        }

        const positions = await client.fetchPositions([symbol]);
        const pos = (positions || []).find(p => this.matchPositionSymbol(p, symbol));
        const remainingAmount = this.getPositionAmount(pos);
        if (!(remainingAmount > 0)) {
          return { verified: true, closed: true, remainingAmount: 0 };
        }

        if (attempt < attempts && delayMs > 0) {
          await this.sleep(delayMs);
        }
      } catch (error) {
        lastError = error;
        if (attempt < attempts && delayMs > 0) {
          await this.sleep(delayMs);
        }
      }
    }

    return {
      verified: Boolean(!lastError),
      closed: false,
      reason: lastError ? lastError.message : 'POSITION_STILL_OPEN_AFTER_EMERGENCY_CLOSE'
    };
  }

  async emergencyCloseUnprotectedPosition({
    adapter,
    symbol,
    side,
    amount,
    clientOrderId,
    exchangeName = 'binance'
  } = {}) {
    const closeSide = side === 'buy' ? 'sell' : 'buy';
    const closeOrderId = `${clientOrderId || this.buildClientOrderId(symbol, side === 'buy' ? 'LONG' : 'SHORT')}_EMG`.slice(0, 36);

    try {
      const closeOrder = await adapter.createMarketOrder(symbol, closeSide, amount, closeOrderId, { reduceOnly: true });
      if (!closeOrder?.success) {
        return {
          success: false,
          closed: false,
          error: closeOrder?.error || 'EMERGENCY_CLOSE_FAILED',
          reason: closeOrder?.reason || 'Falha ao enviar ordem de zeragem emergencial.'
        };
      }

      const verification = await this.verifyFuturesPositionClosed(symbol, exchangeName);
      return {
        success: verification.closed === true,
        closed: verification.closed === true,
        orderId: closeOrder.orderId || closeOrder.id,
        verification,
        error: verification.closed === true ? null : 'EMERGENCY_CLOSE_NOT_CONFIRMED',
        reason: verification.closed === true
          ? 'Posicao zerada e confirmada apos falha de protecao.'
          : (verification.reason || 'Zeragem enviada, mas posicao nao foi confirmada como fechada.')
      };
    } catch (error) {
      return {
        success: false,
        closed: false,
        error: 'EMERGENCY_CLOSE_EXCEPTION',
        reason: error.message
      };
    }
  }

  buildClientOrderId(symbol, signalType, signal = {}) {
    const compact = String(symbol || '')
      .replace(/[^A-Z0-9]/gi, '')
      .slice(0, 12)
      .toUpperCase();
    const side = signalType === 'LONG' ? 'L' : 'S';

    // Se temos um timestamp determinístico do sinal, usamos ele para garantir idempotência absoluta
    const signalTime = signal.timestamp || signal.time || (Array.isArray(signal.klines) && signal.klines.length > 0 ? signal.klines[signal.klines.length - 1][0] : null);
    
    if (signalTime) {
      // Usar o timestamp determinístico do candle em base 36
      const timePart = Number(signalTime).toString(36).toUpperCase();
      return `NX${timePart}${side}${compact}`.slice(0, 36);
    }

    // Fallback para manual ou sinais sem timestamp
    return `NEXUS${Date.now().toString(36).toUpperCase()}${side}${compact}`.slice(0, 36);
  }

  getPositionContracts(position) {
    const signedExchangeAmount = Number(
      position?.info?.positionAmt ??
      position?.info?.position_amt
    );
    if (Number.isFinite(signedExchangeAmount) && signedExchangeAmount !== 0) {
      return signedExchangeAmount;
    }

    const amount = Number(position?.contracts ?? position?.size ?? 0);
    if (!Number.isFinite(amount) || amount === 0) return 0;

    const side = String(position?.side || position?.info?.positionSide || '').toLowerCase();
    if (side === 'short' || side === 'sell') return -Math.abs(amount);
    if (side === 'long' || side === 'buy') return Math.abs(amount);
    return amount;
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

  async confirmEntryFill({ adapter, symbol, side, order, requestedAmount, fallbackPrice }) {
    const client = adapter?.ccxt;
    const orderId = order?.orderId || order?.id || null;
    let lastOrder = order?.raw || order || null;
    const confirmedFilledAmount = candidate => {
      const filled = Number(
        candidate?.filled ??
        candidate?.info?.executedQty ??
        candidate?.info?.cumQty ??
        candidate?.info?.cumExecQty
      );
      return Number.isFinite(filled) && filled > 0 ? filled : 0;
    };

    for (let attempt = 0; attempt < 3; attempt++) {
      const filled = confirmedFilledAmount(lastOrder);
      if (filled > 0) {
        return {
          confirmed: true,
          amount: filled,
          price: this.extractOrderAverage(lastOrder, fallbackPrice),
          source: attempt === 0 ? 'ORDER_RESPONSE' : 'FETCH_ORDER'
        };
      }

      if (orderId && client?.has?.fetchOrder && typeof client.fetchOrder === 'function') {
        try {
          lastOrder = await client.fetchOrder(orderId, symbol);
          const refreshedFill = confirmedFilledAmount(lastOrder);
          if (refreshedFill > 0) {
            return {
              confirmed: true,
              amount: refreshedFill,
              price: this.extractOrderAverage(lastOrder, fallbackPrice),
              source: 'FETCH_ORDER'
            };
          }
        } catch (error) {
          logger.warn(`[EXECUTOR] Fill ${orderId || 'sem-id'} ainda nao confirmado por fetchOrder em ${symbol}: ${error.message}`);
        }
      }

      if (typeof client?.fetchPositions === 'function') {
        try {
          const positions = await client.fetchPositions([symbol]);
          const position = (positions || []).find(candidate => this.matchPositionSymbol(candidate, symbol));
          const signedContracts = this.getPositionContracts(position);
          const directionMatches = side === 'buy' ? signedContracts > 0 : signedContracts < 0;
          if (directionMatches) {
            const positionPrice = Number(position?.entryPrice ?? position?.info?.entryPrice ?? position?.info?.avgPrice);
            return {
              confirmed: true,
              amount: Math.abs(signedContracts),
              price: Number.isFinite(positionPrice) && positionPrice > 0 ? positionPrice : Number(fallbackPrice) || 0,
              source: 'EXCHANGE_POSITION'
            };
          }
        } catch (error) {
          logger.warn(`[EXECUTOR] Fill de ${symbol} ainda nao confirmado por posicao: ${error.message}`);
        }
      }

      if (attempt < 2) await this.sleep(250);
    }

    return {
      confirmed: false,
      amount: 0,
      price: 0,
      source: 'UNCONFIRMED'
    };
  }

  async getOpenPositionAmount(symbol, exchangeName = 'binance') {
    const client = this.getClient(exchangeName);
    try {
      const balance = await client.fetchBalance();
      const baseCurrency = symbol.split('/')[0].replace(':USDT', '');
      const free = Number(balance[baseCurrency]?.free || 0);
      const used = Number(balance[baseCurrency]?.used || 0);
      return free + used;
    } catch (e) {
      logger.error(`[NEXUS] Erro ao consultar saldo Spot de ${symbol}: ${e.message}`);
      return 0;
    }
  }

  async fetchRealizedIncome(symbol, since, exchangeName = 'binance') {
    const client = this.getClient(exchangeName);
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

  async fetchRealizedPnlFromTrades(symbol, trade, since, exchangeName = 'binance') {
    const client = this.getClient(exchangeName);
    const closingSide = trade.type === 'LONG' ? 'sell' : 'buy';
    const startTime = Number.isFinite(Number(since)) ? Number(since) : Date.now() - 24 * 60 * 60 * 1000;
    const entryPrice = Number(trade.actualEntryPrice || trade.entryPrice || 0);
    let trades = [];

    try {
      trades = await client.fetchMyTrades(symbol, startTime, 1000);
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

  async resolveClosedTradePnl(symbol, trade, fallback = {}, exchangeName = 'binance') {
    try {
      const adapter = this.getAdapter(exchangeName, trade.executionMode || 'FULL');
      const fallbackPrice = Number(fallback.currentPrice || 0);
      
      // 🚀 STRATEGY: Two-step PnL lookup window.
      // 1. Try a narrow, fast window of the last 15 minutes (covers 99.9% of live closed trades perfectly without pagination overflow)
      const narrowSince = Date.now() - 15 * 60 * 1000;
      let result = await adapter.fetchClosedTradePnl(symbol, trade, narrowSince, fallbackPrice);
      
      // 2. If narrow search is unresolved, fallback to the full trade lifecycle window (covers offline/restart closures)
      if ((!result || result.pnl === 0 || result.source === 'UNRESOLVED_ZERO') && trade.timestamp) {
        const wideSince = Math.max(0, new Date(trade.timestamp).getTime() - 5 * 60 * 1000);
        logger.info(`[EXECUTOR] PnL de fechamento de ${symbol} nao resolvido na janela estreita. Tentando janela ampla desde ${new Date(wideSince).toISOString()}`);
        const fallbackResult = await adapter.fetchClosedTradePnl(symbol, trade, wideSince, fallbackPrice);
        if (fallbackResult && fallbackResult.source !== 'UNRESOLVED_ZERO') {
          result = fallbackResult;
        }
      }
      
      return {
        pnl: result.pnl,
        fees: result.fees,
        source: result.source,
        reliable: result.reliable
      };
    } catch (error) {
      logger.error(`[EXECUTOR] Falha ao resolver PnL de trade fechado via adapter para ${symbol}: ${error.message}`);
      return { pnl: 0, fees: 0, source: 'ERROR_FALLBACK', reliable: false };
    }
  }

  async fetchProtectionOrders(symbol, exchangeName = 'binance', client = null) {
    const resolvedClient = client || this.getClient(exchangeName);
    if (!resolvedClient?.fetchOpenOrders) {
      return { orders: [], reliable: false, reason: 'Cliente sem consulta de ordens abertas.' };
    }

    try {
      const name = String(exchangeName || 'binance').toLowerCase().trim();
      const params = name === 'binance' ? { trigger: true } : {};
      const orders = await resolvedClient.fetchOpenOrders(symbol, undefined, undefined, params);
      return {
        orders: Array.isArray(orders) ? orders : [],
        reliable: true,
        source: name === 'binance' ? 'BINANCE_ALGO_OPEN_ORDERS' : 'OPEN_ORDERS'
      };
    } catch (error) {
      logger.error(`[NEXUS] Consulta de ordens condicionais falhou em ${symbol}. Nenhum TP/SL sera recriado ate confirmar as ordens existentes: ${error.message}`);
      return { orders: [], reliable: false, reason: error.message };
    }
  }

  async cancelProtectionOrder(orderId, symbol, exchangeName = 'binance', client = null) {
    const resolvedClient = client || this.getClient(exchangeName);
    if (!resolvedClient?.cancelOrder || !orderId) return false;

    try {
      const name = String(exchangeName || 'binance').toLowerCase().trim();
      const params = name === 'binance' ? { trigger: true } : {};
      await resolvedClient.cancelOrder(orderId, symbol, params);
      return true;
    } catch (error) {
      logger.error(`[NEXUS] Nao foi possivel cancelar ordem condicional ${orderId} em ${symbol}: ${error.message}`);
      return false;
    }
  }

  async cancelAllProtectionOrders(symbol, exchangeName = 'binance', client = null) {
    const snapshot = await this.fetchProtectionOrders(symbol, exchangeName, client);
    if (!snapshot.reliable) return false;

    let success = true;
    for (const order of snapshot.orders) {
      const cancelled = await this.cancelProtectionOrder(order.id, symbol, exchangeName, client);
      success = cancelled && success;
    }
    return success;
  }

  async replaceTakeProfitOrders(symbol, side, amount, targets = [], exchangeName = 'binance', knownTpOrderIds = []) {
    const adapter = this.getAdapter(exchangeName, 'FULL');
    const client = adapter.ccxt;
    if (!client || !Number.isFinite(Number(amount)) || Number(amount) <= 0) return [];
    const lockKey = `${String(exchangeName || 'binance').toLowerCase()}:${symbol}:TP`;
    if (this.protectionLocks.has(lockKey)) {
      logger.warn(`[NEXUS] Realinhamento de TPs ignorado em ${symbol}: ja existe uma atualizacao em andamento.`);
      return null;
    }
    this.protectionLocks.add(lockKey);

    const tpSide = side === 'buy' ? 'sell' : 'buy';
    const isTakeProfitOrder = order => {
      if (order.side !== tpSide) return false;
      const type = String(order.type || order.info?.orderType || order.info?.type || '').toUpperCase();
      return type.includes('TAKE_PROFIT');
    };

    try {
      // 🚀 SAFEGUARD INSTITUCIONAL: Buscar preço atual para evitar recriar um TP obsoleto
      const ticker = await client.fetchTicker(symbol).catch(() => null);
      const currentPrice = ticker ? ticker.last : null;
      if (!currentPrice) {
        logger.warn(`[NEXUS] Preço atual indisponível para ${symbol}. Abortando realinhamento de TPs para evitar Market Order acidental.`);
        return null;
      }

      // Pre-filtrar alvos válidos (que ainda não foram ultrapassados pelo preço)
      const validTargets = (targets || []).filter(target => {
        const price = Number(target.price);
        const pct = Number(target.pct);
        if (!(price > 0) || !(pct > 0)) return false;

        // 🚀 SAFEGUARD: Verifica se o alvo ainda faz sentido na direção do trade.
        if (side === 'buy' && price <= currentPrice) {
          logger.info(`[NEXUS] Ignorando recriação do ${target.label} em ${price} pois o preço atual (${currentPrice}) já o ultrapassou.`);
          return false;
        }
        if (side === 'sell' && price >= currentPrice) {
          logger.info(`[NEXUS] Ignorando recriação do ${target.label} em ${price} pois o preço atual (${currentPrice}) já o ultrapassou.`);
          return false;
        }
        return true;
      });

      if (validTargets.length === 0) {
        logger.info(`[NEXUS] Nenhum alvo de TP válido restante para ${symbol}. Cancelando TPs antigos.`);
        const snapshot = await this.fetchProtectionOrders(symbol, exchangeName, client);
        if (!snapshot.reliable) return null;
        for (const order of snapshot.orders.filter(isTakeProfitOrder)) {
          const cancelled = await this.cancelProtectionOrder(order.id, symbol, exchangeName, client);
          if (!cancelled) return null;
        }
        return [];
      }

      // Normalizar pesos dos TPs restantes para que somem 100% da quantidade total
      const totalPct = validTargets.reduce((sum, t) => sum + Number(t.pct), 0);

      const snapshot = await this.fetchProtectionOrders(symbol, exchangeName, client);
      if (!snapshot.reliable) return null;
      const existingTpOrders = snapshot.orders.filter(isTakeProfitOrder);
      if (Array.isArray(knownTpOrderIds) && knownTpOrderIds.length > 0 && existingTpOrders.length === 0) {
        logger.error(`[NEXUS] Alteracao de TP bloqueada em ${symbol}: havia TPs registrados, mas a exchange nao confirmou quais continuam abertos. Revise as ordens para evitar duplicacao.`);
        return null;
      }
      for (const order of existingTpOrders) {
        const cancelled = await this.cancelProtectionOrder(order.id, symbol, exchangeName, client);
        if (!cancelled) {
          logger.error(`[NEXUS] Novo TP bloqueado em ${symbol}: existe TP antigo que nao foi cancelado com confirmacao.`);
          return null;
        }
      }

      const created = [];
      for (const target of validTargets) {
        const price = Number(target.price);
        const originalPct = Number(target.pct);
        const pct = totalPct > 0 ? (originalPct / totalPct) : originalPct;

        const targetAmount = Number(client.amountToPrecision(symbol, Number(amount) * pct));
        if (!(targetAmount > 0)) continue;

        const tpRes = await adapter.createConditionalLimitOrder(symbol, tpSide, price, targetAmount, null);
        if (tpRes?.success && tpRes.orderId) {
          created.push(tpRes.orderId);
          logger.info(`[NEXUS] TP realinhado em ${symbol}: ${target.label || 'TP'} @ ${price} na exchange ${exchangeName} (Lote: ${targetAmount}, Peso Normalizado: ${(pct * 100).toFixed(1)}%)`);
        } else {
          logger.error(`[NEXUS] Falha ao posicionar TP realinhado em ${symbol}: ${tpRes?.reason || tpRes?.error}`);
        }
      }

      return created;
    } catch (error) {
      logger.error(`[NEXUS] Falha ao realinhar TPs de ${symbol} na exchange ${exchangeName}: ${error.message}`);
      return null;
    } finally {
      this.protectionLocks.delete(lockKey);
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

  async initDefaultSettings() {
    try {
      const defaults = [
        { key: 'active_exchanges', value: 'all' },
        { key: 'trading_profile', value: 'MODERATE' },
        { key: 'modify_sl_tp_auto', value: true }
      ];
      for (const d of defaults) {
        const exist = await Settings.findOne({ key: d.key });
        if (!exist) {
          await Settings.create(d);
          logger.info(`[NEXUS] Configuração padrão criada: ${d.key} = ${d.value}`);
        }
      }
    } catch (err) {
      logger.warn(`[NEXUS] Erro ao inicializar configurações padrão no MongoDB: ${err.message}`);
    }
  }

  async init() {
    try {
      if (!exchange.binanceFutures) {
        throw new Error('binanceFutures não inicializado no ExchangeService');
      }
      
      // Inicializar configurações default do MongoDB resilientemente
      await this.initDefaultSettings();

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
      await exchangeRegistry.reloadAllAdapters();
    } catch (e) {
      logger.warn(`[NEXUS] Nao foi possivel recarregar ExchangeRegistry: ${e.message}`);
    }

    try {
      const { aiProvider } = await import('./ai/aiProvider.js');
      aiProvider.reinit();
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
    const calculatedSize = riskUSD / riskPerUnit;
    // Em modo Spot, nao podemos usar alavancagem, entao a posicao maxima
    // e ditada pelo saldo total disponivel: usdtBalance / entry
    const maxSpotSize = entry > 0 ? (usdtBalance / entry) : calculatedSize;
    return Math.min(calculatedSize, maxSpotSize);
  }

  getStableRiskDistance(trade = {}) {
    const entry = Number(trade.actualEntryPrice || trade.entryPrice || 0);
    if (!(entry > 0)) return 0;

    const minRisk = entry * 0.0002;
    const initialRisk = Number(trade.initialRiskDistance || trade.riskUnitPrice || 0);
    if (Number.isFinite(initialRisk) && initialRisk > minRisk) return initialRisk;

    const initialStop = Number(trade.initialStopLoss || 0);
    if (Number.isFinite(initialStop) && initialStop > 0) {
      const distance = Math.abs(entry - initialStop);
      if (distance > minRisk) return distance;
    }

    const currentStop = Number(trade.stopLoss || 0);
    const currentDistance = Number.isFinite(currentStop) && currentStop > 0
      ? Math.abs(entry - currentStop)
      : 0;
    const tp1 = Number(trade.takeProfit || 0);
    const targetDistance = Number.isFinite(tp1) && tp1 > 0 ? Math.abs(entry - tp1) : 0;

    // Scout TP1 is built at 0.7R. If the stop was already moved to breakeven,
    // using the mutable stop would make the monitor think the trade is up huge R.
    if (targetDistance > minRisk && currentDistance > 0 && currentDistance < targetDistance * 0.35) {
      return targetDistance / 0.7;
    }

    if (currentDistance > minRisk) return currentDistance;
    if (targetDistance > minRisk) return targetDistance / 0.7;
    return currentDistance;
  }

  resolveManagementStrategy(signal = {}, activeStrategy = {}, executionMode = 'FULL', tradeContext = null) {
    const profile = String(tradeContext?.managementProfile || signal.tradeContext?.managementProfile || '').toLowerCase();
    const mode = String(executionMode || 'FULL').toUpperCase();
    const base = {
      ...(activeStrategy || {}),
      ...(signal.management || {})
    };

    if (profile === 'fast_5m_scalp') {
      return buildFast5mManagementStrategy(base);
    }

    if (profile === 'trend_continuation') {
      const isScout = mode === 'SCOUT';
      return {
        ...base,
        tp1_weight: isScout ? 0.30 : Math.min(Number(base.tp1_weight || 0.40), 0.40),
        tp2_weight: 0.25,
        tp3_weight: 0.20,
        partialAtR: Math.max(Number(base.partialAtR || 0), isScout ? 1.0 : 1.1),
        breakevenAtR: Math.max(Number(base.breakevenAtR || 0), isScout ? 1.35 : 1.25)
      };
    }

    if (mode !== 'SCOUT') return activeStrategy;

    if (profile === 'reversal') {
      return {
        ...base,
        tp1_weight: 0.50,
        tp2_weight: 0.25,
        tp3_weight: 0.15,
        partialAtR: 0.7,
        breakevenAtR: 0.6
      };
    }

    return {
      ...base,
      tp1_weight: 0.40,
      tp2_weight: 0.25,
      tp3_weight: 0.20,
      partialAtR: 0.8,
      breakevenAtR: 0.7
    };
  }

  /**
   * ✅ FIX: BLINDAGEM DE STOP LOSS — cancelar APENAS a ordem de stop antiga, não os TPs
   */
  async ensureStopLoss(symbol, side, stopPrice, amount, oldStopPrice = null, exchangeName = 'binance') {
    const adapter = this.getAdapter(exchangeName, 'FULL');
    const client = adapter.ccxt;
    let attempts = 0;
    const stopSide = side === 'buy' ? 'sell' : 'buy';
    const isStopOrder = (o) => {
      const type = String(o.type || o.info?.orderType || o.info?.type || '').toUpperCase();
      return type.includes('STOP') &&
        o.side === stopSide &&
        !type.includes('TAKE_PROFIT');
    };
    const getOrderAmount = (order) => {
      const raw = order?.amount ??
        order?.remaining ??
        order?.contracts ??
        order?.info?.origQty ??
        order?.info?.quantity ??
        order?.info?.qty ??
        order?.info?.origSize ??
        0;
      const parsed = Math.abs(parseFloat(raw));
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const isClosePositionStop = (order) => {
      const raw = order?.closePosition ?? order?.info?.closePosition;
      return raw === true || String(raw).toLowerCase() === 'true';
    };
    const stopAmountMatches = (order, desiredAmount) => {
      const amountNumber = Number(desiredAmount);
      if (!(amountNumber > 0)) return true;
      if (isClosePositionStop(order)) return true;
      const orderAmount = getOrderAmount(order);
      if (!(orderAmount > 0)) return false;
      return Math.abs(orderAmount - amountNumber) / amountNumber <= 0.02;
    };

    while (attempts < 5) {
      try {
        const protectionSnapshot = await this.fetchProtectionOrders(symbol, exchangeName, client);
        if (!protectionSnapshot.reliable) return false;
        const openOrders = protectionSnapshot.orders;

        // ✅ FIX: Verifica existência de STOP específico (não TPs)
        const desiredStop = openOrders.find(o => {
          if (!isStopOrder(o)) return false;
          const orderStop = parseFloat(o.triggerPrice || o.stopPrice || o.info?.triggerPrice || o.info?.stopPrice || 0);
          return orderStop > 0 && Math.abs(orderStop - stopPrice) / stopPrice < 0.001;
        });

        // Se o stop desejado já está posicionado com a quantidade correta, podemos apenas remover os obsoletos e retornar true
        if (desiredStop && stopAmountMatches(desiredStop, amount)) {
          const obsoleteStops = openOrders.filter(o => {
            if (!isStopOrder(o) || o.id === desiredStop.id) return false;
            return true;
          });
          for (const obsoleteStop of obsoleteStops) {
            const cancelled = await this.cancelProtectionOrder(obsoleteStop.id, symbol, exchangeName, client);
            if (!cancelled) return false;
          }
          logger.info(`[NEXUS] Stop Loss desejado em ${stopPrice} ja estava ativo para ${symbol}.`);
          return true;
        }

        let stopAmount = Number(amount) > 0 ? Number(amount) : null;
        if (oldStopPrice && !stopAmount) {
          const positions = await client.fetchPositions([symbol]).catch(() => []);
          const pos = positions.find(p =>
            p.symbol === symbol ||
            p.info?.symbol === symbol.replace('/', '')
          );
          const contracts = Math.abs(parseFloat(pos?.contracts || pos?.size || pos?.info?.positionAmt || 0));
          if (Number.isFinite(contracts) && contracts > 0) stopAmount = contracts;
        }

        // Com lote conhecido usamos reduceOnly para confirmar a nova protecao
        // antes de remover a anterior. Close-All fica reservado ao caso sem lote.
        const useClosePosition = !(Number(stopAmount) > 0);

        logger.warn(`[NEXUS] 🛡️ Blindagem: Criando/atualizando Stop Loss para ${symbol} (Tentativa ${attempts + 1})`);
        
        const res = await adapter.createConditionalStopOrder(symbol, stopSide, stopPrice, stopAmount, null, useClosePosition);
        if (!res.success) {
          throw new Error(res.reason || res.error || 'Falha ao criar ordem condicional de stop');
        }

        let verification = null;
        let verifiedDesired = null;
        for (let verificationAttempt = 0; verificationAttempt < 3; verificationAttempt++) {
          if (verificationAttempt > 0) await this.sleep(250);
          verification = await this.fetchProtectionOrders(symbol, exchangeName, client);
          if (!verification.reliable) break;
          verifiedDesired = verification.orders.find(order => {
            if (!isStopOrder(order)) return false;
            const orderStop = parseFloat(order.triggerPrice || order.stopPrice || order.info?.triggerPrice || order.info?.stopPrice || 0);
            return orderStop > 0 &&
              Math.abs(orderStop - stopPrice) / stopPrice < 0.001 &&
              stopAmountMatches(order, stopAmount);
          });
          if (verifiedDesired) break;
        }
        if (!verification.reliable) {
          logger.error(`[NEXUS] Stop enviado em ${symbol}, mas a exchange nao confirmou a lista de protecoes.`);
          return false;
        }
        if (!verifiedDesired) {
          logger.error(`[NEXUS] Stop solicitado em ${symbol}, mas preco/lote nao foram confirmados pela exchange.`);
          return false;
        }

        const obsoleteStops = verification.orders.filter(order => (
          isStopOrder(order) && order.id !== verifiedDesired.id
        ));
        for (const obsoleteStop of obsoleteStops) {
          const cancelled = await this.cancelProtectionOrder(obsoleteStop.id, symbol, exchangeName, client);
          if (!cancelled) {
            logger.error(`[NEXUS] Novo stop esta ativo em ${symbol}, mas o stop obsoleto ${obsoleteStop.id} exige revisao.`);
            return false;
          }
        }

        return true;
      } catch (e) {
        attempts++;
        logger.error(`[NEXUS] Erro na blindagem de SL (${symbol}): ${e.message}`);
        const message = String(e.message || '').toLowerCase();
        if (
          message.includes('-4130') ||
          message.includes('-4045') ||
          message.includes('existing') ||
          message.includes('max stop order limit')
        ) {
          logger.error(`[NEXUS] Novas tentativas de Stop Loss bloqueadas em ${symbol}: a exchange informou ordem existente ou limite atingido. Revise as protecoes abertas.`);
          return false;
        }
        await this.sleep(250); // backoff rápido de 250ms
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
      /HARD_CHOP|RISK_GUARD|NEWS|BAD_SESSION|MAX_CONCURRENT|CORRELATION|STRUCTURAL_STOP_TOO_WIDE|SQUEEZE_IS_WATCHLIST_ONLY|HARD_RANGE/i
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

  resolveProfileMinScore({ executionMode = 'FULL', scoutPlan = null, activeProfile = {} } = {}) {
    const scoutMinScore = Number(scoutPlan?.minScore || riskGuard.getConfig()?.SCOUT_MIN_SCORE || riskGuard.getConfig()?.NEXUS_SCOUT_MIN_SCORE || 62);
    if (String(executionMode).toUpperCase() === 'SCOUT') return scoutMinScore;
    return Number(activeProfile.minScore || PROFILES.MODERATE.minScore);
  }

  resolveSignalScore(signal = {}, executionMode = 'FULL') {
    const mode = String(executionMode || 'FULL').toUpperCase();
    const candidates = [
      signal.score100,
      signal.confidenceScore,
      signal.score,
      signal.executionPlan?.score,
      signal.hybridTrigger?.score,
      signal.scoreObj?.score100,
      signal.scoreObj?.score,
    ]
      .map(Number)
      .filter(value => Number.isFinite(value) && value > 0);

    if (candidates.length === 0) return 100;
    if (mode === 'SCOUT') return Math.max(...candidates);
    return candidates[0];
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

  getExplicitStopLoss(signal = {}) {
    return Number(signal.tradeStrategy?.stopLoss || signal.stopLoss || signal.stop || 0);
  }

  getExplicitTakeProfit(signal = {}) {
    return Number(signal.tradeStrategy?.takeProfit || signal.takeProfit || signal.tp1 || 0);
  }

  validateProtectionPlan({ side, entryPrice, stopLoss, takeProfit } = {}) {
    const entry = Number(entryPrice);
    const stop = Number(stopLoss);
    const tp = Number(takeProfit);
    const orderSide = String(side || '').toLowerCase();

    if (!(entry > 0)) {
      return { valid: false, error: 'INVALID_ENTRY_PRICE', reason: 'Preco de entrada invalido.' };
    }
    if (!(stop > 0)) {
      return { valid: false, error: 'MISSING_PROTECTIVE_STOP', reason: 'Stop loss valido e obrigatorio para operar real.' };
    }
    if (!(tp > 0)) {
      return { valid: false, error: 'MISSING_TAKE_PROFIT', reason: 'Take profit valido e obrigatorio para operar real.' };
    }

    if (orderSide === 'buy' && stop >= entry) {
      return { valid: false, error: 'INVALID_STOP_SIDE', reason: 'Para LONG, o stop precisa ficar abaixo da entrada.' };
    }
    if (orderSide === 'buy' && tp <= entry) {
      return { valid: false, error: 'INVALID_TAKE_PROFIT_SIDE', reason: 'Para LONG, o alvo precisa ficar acima da entrada.' };
    }
    if (orderSide === 'sell' && stop <= entry) {
      return { valid: false, error: 'INVALID_STOP_SIDE', reason: 'Para SHORT, o stop precisa ficar acima da entrada.' };
    }
    if (orderSide === 'sell' && tp >= entry) {
      return { valid: false, error: 'INVALID_TAKE_PROFIT_SIDE', reason: 'Para SHORT, o alvo precisa ficar abaixo da entrada.' };
    }

    return { valid: true, error: null, reason: 'OK' };
  }

  isAutoSignalContract(signal = {}) {
    return signal.strictSignalPlan === true ||
      signal.executionContract?.source === 'auto_signal_feed' ||
      signal.tradeStrategy?.planSource === 'auto_signal_feed';
  }

  getAutoSignalEntryRange(signal = {}) {
    const entry = Number(signal.entryPrice || signal.tradeStrategy?.plannedEntry || signal.tradeStrategy?.entry || signal.executionPlan?.levels?.entry || 0);
    const low = Number(
      signal.entryLow ||
      signal.entryRange?.low ||
      signal.executionContract?.entryLow ||
      signal.executionContract?.entryRange?.low ||
      signal.tradeStrategy?.entryLow ||
      signal.tradeStrategy?.entryRange?.low ||
      signal.executionPlan?.levels?.entryLow ||
      signal.executionPlan?.levels?.entryRange?.low ||
      entry
    );
    const high = Number(
      signal.entryHigh ||
      signal.entryRange?.high ||
      signal.executionContract?.entryHigh ||
      signal.executionContract?.entryRange?.high ||
      signal.tradeStrategy?.entryHigh ||
      signal.tradeStrategy?.entryRange?.high ||
      signal.executionPlan?.levels?.entryHigh ||
      signal.executionPlan?.levels?.entryRange?.high ||
      entry
    );

    if (!(entry > 0)) return { entry: 0, low: 0, high: 0 };
    if (!(low > 0 && high > 0)) return { entry, low: entry, high: entry };
    return {
      entry,
      low: Math.min(low, high),
      high: Math.max(low, high)
    };
  }

  getExecutionReferenceEntry(signal = {}, currentPrice) {
    const range = this.getAutoSignalEntryRange(signal);
    const live = Number(currentPrice);
    if (this.isAutoSignalContract(signal) && live >= range.low && live <= range.high) {
      return live;
    }
    return range.entry || Number(signal.entryPrice || signal.tradeStrategy?.entry || 0);
  }

  validateAutoSignalMarketStillValid(signal = {}, { currentPrice, side } = {}) {
    if (!this.isAutoSignalContract(signal)) {
      return { valid: true, reason: 'NOT_AUTO_SIGNAL_CONTRACT' };
    }

    const entryRange = this.getAutoSignalEntryRange(signal);
    const entry = entryRange.entry;
    const stop = this.getExplicitStopLoss(signal);
    const tp1 = this.getExplicitTakeProfit(signal);
    const live = Number(currentPrice);
    const orderSide = String(side || '').toLowerCase();
    const lockedAt = signal.executionContract?.lockedAt || signal.detectedAt || signal.timestamp || null;
    const lockedTime = lockedAt ? new Date(lockedAt).getTime() : null;
    const maxAgeMs = Number(process.env.AUTO_SIGNAL_EXECUTION_MAX_AGE_MS || 20 * 60 * 1000);

    if (![entry, stop, tp1, live].every(value => Number.isFinite(value) && value > 0)) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_PLAN_INCOMPLETE',
        reason: 'Contrato dos Sinais Automaticos sem entrada, stop, TP1 ou preco atual validos.'
      };
    }

    if (Number.isFinite(lockedTime) && maxAgeMs > 0 && Date.now() - lockedTime > maxAgeMs) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_STALE',
        reason: 'Sinal Automatico antigo demais para executar sem nova confirmacao do mercado.',
        ageMs: Date.now() - lockedTime,
        maxAgeMs
      };
    }

    const isLong = orderSide === 'buy';
    const isShort = orderSide === 'sell';
    if (!isLong && !isShort) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_INVALID_DIRECTION',
        reason: 'Direcao do contrato automatico invalida para execucao.'
      };
    }

    if (isLong && live <= stop) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_INVALIDATED_BY_STOP_ZONE',
        reason: 'O preco atual ja perdeu a zona de stop do Sinal Automatico.'
      };
    }
    if (isShort && live >= stop) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_INVALIDATED_BY_STOP_ZONE',
        reason: 'O preco atual ja rompeu a zona de stop do Sinal Automatico.'
      };
    }
    if (isLong && live >= tp1) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_TARGET_ALREADY_REACHED',
        reason: 'O preco atual ja atingiu o TP1 do Sinal Automatico; entrada atrasada.'
      };
    }
    if (isShort && live <= tp1) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_TARGET_ALREADY_REACHED',
        reason: 'O preco atual ja atingiu o TP1 do Sinal Automatico; entrada atrasada.'
      };
    }

    if (isLong && live < entryRange.low) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_BELOW_ENTRY_ZONE',
        reason: 'O preco atual esta abaixo da zona de entrada do Sinal Automatico; aguardar nova confirmacao.'
      };
    }
    if (isLong && live > entryRange.high) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_ABOVE_ENTRY_ZONE',
        reason: 'O preco atual ja passou da zona de entrada do Sinal Automatico.'
      };
    }
    if (isShort && live > entryRange.high) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_ABOVE_ENTRY_ZONE',
        reason: 'O preco atual esta acima da zona de entrada do Sinal Automatico; aguardar nova confirmacao.'
      };
    }
    if (isShort && live < entryRange.low) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_BELOW_ENTRY_ZONE',
        reason: 'O preco atual ja passou da zona de entrada do Sinal Automatico.'
      };
    }

    const worstEntry = isLong ? entryRange.high : entryRange.low;
    const originalRisk = Math.abs(worstEntry - stop);
    const originalReward = Math.abs(tp1 - worstEntry);
    const liveRisk = Math.abs(live - stop);
    const liveReward = Math.abs(tp1 - live);
    const liveRr = liveRisk > 0 ? liveReward / liveRisk : 0;
    const originalRr = originalRisk > 0 ? originalReward / originalRisk : 0;
    const remainingRewardPct = originalReward > 0 ? liveReward / originalReward : 0;
    const minLiveRr = Number(process.env.AUTO_SIGNAL_MIN_LIVE_RR || 0.8);
    const minRemainingRewardPct = Number(process.env.AUTO_SIGNAL_MIN_REMAINING_REWARD_PCT || 0.35);

    if (!(originalRisk > 0) || !(originalReward > 0) || !(liveRisk > 0) || !(liveReward > 0)) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_GEOMETRY_CHANGED',
        reason: 'A geometria de entrada, stop e alvo do Sinal Automatico nao esta mais valida.'
      };
    }

    if (liveRr < minLiveRr) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_LIVE_RR_TOO_LOW',
        reason: `RR atual ${liveRr.toFixed(2)} ficou abaixo do minimo ${minLiveRr.toFixed(2)} apos o movimento do preco.`,
        liveRr,
        originalRr,
        remainingRewardPct
      };
    }

    if (remainingRewardPct < minRemainingRewardPct) {
      return {
        valid: false,
        error: 'AUTO_SIGNAL_ENTRY_TOO_LATE_AFTER_MOVE',
        reason: `O preco ja consumiu ${(1 - remainingRewardPct).toFixed(2)} do caminho ate o TP1; entrada nao esta mais no ponto original.`,
        liveRr,
        originalRr,
        remainingRewardPct
      };
    }

    return {
      valid: true,
      reason: 'AUTO_SIGNAL_MARKET_STILL_VALID',
      liveRr,
      originalRr,
      remainingRewardPct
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
      isManual: { $ne: true },
      orderState: { $ne: 'EMERGENCY_CANCELLED_NO_PROTECTION' }
    }).sort({ timestamp: -1 });
    const recentClosedScouts = await Trade.find({
      mode,
      executionMode: 'SCOUT',
      status: 'CLOSED',
      pnl: { $ne: null },
      isManual: { $ne: true },
      orderState: { $ne: 'EMERGENCY_CANCELLED_NO_PROTECTION' }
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

    const requestedMarketType = String(signal.marketType || signal.asset?.marketType || options.marketType || 'futures').toLowerCase();
    if (requestedMarketType === 'spot') {
      const reason = 'Executor Futures recebeu um sinal Spot. Execucao real Spot publica ainda exige executor isolado por usuario.';
      logger.warn(`[EXECUTOR] ${reason} Simbolo: ${signal.symbol}`);
      return { success: false, error: 'SPOT_EXECUTOR_NOT_AVAILABLE', reason };
    }
    const marketType = 'futures';
    const symbol = exchange.normalizeSymbol(signal.symbol, 'futures');

    // 🚀 LOCK ATÔMICO INSTITUCIONAL: impede execuções concorrentes do mesmo ativo
    if (this.activeLocks.has(symbol)) {
      logger.warn(`[EXECUTOR] Concorrência bloqueada: execução para ${symbol} já está em andamento.`);
      return { success: false, error: 'EXECUTION_LOCK_ACTIVE', reason: 'Execução em andamento para este ativo.' };
    }
    this.activeLocks.add(symbol);

    try {
      const isManual = options.isManual === true || signal.isManual === true;

    // ── VALIDAÇÃO DE EXCHANGE ATIVA (GENERALIZAÇÃO MULTIEXCHANGE) ──
    const exchangeName = String(signal.exchangeSource || signal.exchange || 'binance').toLowerCase().trim();
    if (!isManual) {
      const activeExchanges = await exchange.getActiveExchanges();
      if (!activeExchanges.includes(exchangeName)) {
        logger.warn(`[NEXUS] 🚫 Execução abortada para ${signal.symbol}: Exchange de origem do sinal (${exchangeName}) não está ativa nas configurações do usuário (${activeExchanges.join(', ')}).`);
        return { success: false, error: 'EXCHANGE_NOT_ACTIVE', reason: `Exchange ${exchangeName} não está ativa.` };
      }
    }

    // ── CARREGAMENTO DO PERFIL DE RISCO ATIVO ──
    const profileSetting = await Settings.findOne({ key: 'trading_profile' }) || { value: 'MODERATE' };
    const profile = String(profileSetting.value || 'MODERATE').toUpperCase().trim();
    const activeProfile = PROFILES[profile] || PROFILES.MODERATE;

    const executionProfile = this.resolveExecutionProfile(signal);
    let { executionMode, positionSizeMultiplier, scoutReady, scoutPlan } = executionProfile;
    if (isManual) {
      executionMode = 'FULL';
      positionSizeMultiplier = 1.0;
    }

    // Entrada SCOUT tem limite proprio; o perfil cheio nao deve matar uma entrada pequena.
    const signalScore = this.resolveSignalScore(signal, executionMode);
    const profileMinScore = this.resolveProfileMinScore({
      executionMode,
      scoutPlan: scoutPlan || signal.executionPlan?.scout || null,
      activeProfile
    });
    if (!isManual && signalScore < profileMinScore) {
      logger.warn(`[NEXUS] Sinal em ${signal.symbol} com score (${signalScore}) abaixo do minimo exigido para ${executionMode} (${profileMinScore}). Perfil: ${profile}.`);
      return {
        success: false,
        error: 'INSUFFICIENT_SCORE_FOR_PROFILE',
        reason: executionMode === 'SCOUT'
          ? `Score ${signalScore} abaixo de ${profileMinScore} para scout.`
          : `Score ${signalScore} abaixo de ${profileMinScore} para o perfil ${profile}.`
      };
    }

    const executionBlockers = signal.executionBlockers || [];
    const hasPureMathematicalTarget = signal.tradeStrategy?.tpSource === 'Mathematical RR 3:1'
      && signal.tradeStrategy?.hasStructuralTarget !== true;
    const scoutAllowsFlexibleTarget = executionMode === 'SCOUT' && (
      scoutPlan?.allowMathematicalTarget === true ||
      String(scoutPlan?.tier || '').toUpperCase() === 'MICRO'
    );
    const hardScoutBlocker = this.getHardScoutBlocker(executionBlockers);
    const fullReady = signal.isExecutable === true &&
      signal.signalStage === 'EXECUTABLE' &&
      !hasPureMathematicalTarget &&
      executionBlockers.length === 0;
    const scoutExecutable = executionMode === 'SCOUT' &&
      scoutReady &&
      (!hasPureMathematicalTarget || scoutAllowsFlexibleTarget) &&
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

    const sourceLabel = isManual ? 'MANUAL' : 'NEXUS';
    logger.info(`[${sourceLabel}] Novo sinal recebido: ${signal.symbol} | ${signal.signal || signal.direction} | Score: ${signalScore}`);

    // ── RISK GUARD: verificar se pode operar ──────────────
    const riskScope = {
      userId: signal.userId || options.userId || null,
      exchangeAccountId: signal.exchangeAccountId || options.exchangeAccountId || null,
      executionScope: signal.executionScope || options.executionScope || 'LEGACY_GLOBAL',
      marketType,
      mode: undefined,
      exchange: exchangeName
    };
    const riskCheck = riskGuard.canTrade(riskScope);
    if (!riskCheck.allowed && !isManual) {
      logger.warn(`[NEXUS] 🚫 Trade bloqueado pelo Risk Guard: ${riskCheck.reason}`);
      return { success: false, error: 'RISK_GUARD_BLOCKED', reason: riskCheck.reason };
    } else if (!riskCheck.allowed && isManual) {
      logger.info(`[MANUAL] Trade manual ignorou bloqueio do Risk Guard: ${riskCheck.reason}`);
    }

    // ── SESSION FILTER: verificar qualidade do horário ────
    const sessionCheck = sessionFilter.isGoodTradingTime({ strict: false });
    logger.info(`[NEXUS] ${sessionCheck.session.emoji} Sessão atual: ${sessionCheck.session.name} (qualidade: ${sessionCheck.session.quality})`);
    if (!sessionCheck.allowed && !isManual) {
      logger.warn(`[NEXUS] ⏰ Horário desfavorável: ${sessionCheck.reason}`);
      return { success: false, error: 'BAD_SESSION', reason: sessionCheck.reason };
    } else if (!sessionCheck.allowed && isManual) {
      logger.info(`[MANUAL] Trade manual ignorou horario desfavoravel: ${sessionCheck.reason}`);
    }

    const isTestMode = await this.getIsTestMode();
    if (isTestMode && !isManual) {
      logger.info('[NEXUS TEST] Trade automatico seguira o pipeline real usando PaperExchangeAdapter. Nenhuma ordem real sera enviada.');
    }

    if (isTestMode && isManual) {
      // --- EXECUÇÃO MANUAL EM MODO SIMULADO ---
      logger.info(`[SIMULAÇÃO MANUAL] Iniciando trade simulado para ${signal.symbol}`);
      try {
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

        // Ajuste pelo perfil de risco
        dynamicRisk = dynamicRisk * activeProfile.riskMultiplier;

        let entryPrice = parseFloat(signal.entryPrice || signal.price);
        if (this.client) {
          const ticker = await this.client.fetchTicker(symbol).catch(() => null);
          if (ticker) entryPrice = ticker.last;
        }
        if (!entryPrice || entryPrice <= 0) {
          return { success: false, error: 'INVALID_ENTRY_PRICE', reason: 'Preço de entrada inválido ou indisponível.' };
        }

        // --- 🛡️ LATE ENTRY BLOCKER NO SIMULADO ---
        if (!isManual) {
          const expectedEntry = Number(signal.entryPrice || signal.tradeStrategy?.entry || signal.entry || 0);
          const stopPriceSignal = parseFloat(signal.stopLoss || signal.tradeStrategy?.stopLoss || (side === 'buy' ? entryPrice * 0.98 : entryPrice * 1.02));
          const signalAtr = Number(signal.atr || signal.tradeStrategy?.atr || 0);
          
          if (expectedEntry > 0) {
            const blockerResult = detectLateEntryBlocker(entryPrice, expectedEntry, stopPriceSignal, signalAtr, signalType);
            if (blockerResult.blocked) {
              logger.warn(`[NEXUS SIMULADO] 🛡️ Late Entry Blocker Ativado em ${symbol}: ${blockerResult.reason} (Slippage: ${blockerResult.slippagePct}%)`);
              return { success: false, error: 'LATE_ENTRY_BLOCKED', reason: blockerResult.reason };
            }
          }
        }

        const stopPriceSignal = parseFloat(signal.stopLoss) || (side === 'buy' ? entryPrice * 0.98 : entryPrice * 1.02);
        const takeProfit = parseFloat(signal.takeProfit || (side === 'buy' ? entryPrice * 1.02 : entryPrice * 0.98));
        const takeProfit2 = parseFloat(signal.takeProfit2 || null);
        const takeProfit3 = parseFloat(signal.takeProfit3 || null);
        const initialRiskDistance = Math.abs(entryPrice - stopPriceSignal);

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

        const clientOrderId = this.buildClientOrderId(symbol, signalType, signal);
        
        await Trade.create({
          userId: signal.userId || options.userId || null,
          exchangeAccountId: signal.exchangeAccountId || options.exchangeAccountId || null,
          executionScope: signal.executionScope || options.executionScope || 'LEGACY_GLOBAL',
          marketType,
          symbol,
          type: signalType,
          side,
          amount: parseFloat(amount),
          requestedAmount: parseFloat(amount),
          entryPrice: entryPrice,
          stopLoss: stopPriceSignal,
          initialStopLoss: stopPriceSignal,
          initialRiskDistance,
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
          exchange: exchangeName,
          monitor: {
            strategy: activeProfile.strategy
          },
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
          visualReplaySvg: signal.visualReplaySvg,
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
    let capacityLockKey = null;
    let pendingTrade = null;
    let entryOrderSubmissionStarted = false;

    try {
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
      riskScope.mode = mode;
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

      if (!isManual) {
        capacityLockKey = this.getCapacityLockKey({
          mode,
          marketType,
          executionScope: riskScope.executionScope,
          userId: riskScope.userId,
          exchangeAccountId: riskScope.exchangeAccountId,
          exchange: exchangeName
        });
        const capacityLockAcquired = await this.acquireExecutionLockWithWait(capacityLockKey, {
          ttlMs: 300000,
          timeoutMs: 30000,
          intervalMs: 100
        });
        if (!capacityLockAcquired) {
          logger.warn(`[EXECUTOR] Fila de execucao ocupada para ${capacityLockKey}. Bloqueando ${symbol} para evitar excesso de posicoes simultaneas.`);
          return {
            success: false,
            error: 'EXECUTION_CAPACITY_LOCK_TIMEOUT',
            reason: 'Outra entrada ainda esta passando pela validacao final. Tente no proximo ciclo.'
          };
        }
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
      const positions = await this.getClient(exchangeName).fetchPositions([symbol]);
      const hasPosition = positions.some(p => this.matchPositionSymbol(p, symbol) && this.getPositionAmount(p) > 0);

      if (hasPosition) {
        logger.warn(`[EXECUTOR] Já existe uma posição aberta para ${symbol}. Ignorando novo sinal.`);
        return { success: false, error: 'ALREADY_OPEN' };
      }

      const openDbTrades = await Trade.find({
        status: { $in: this.getActiveStatuses() },
        mode,
        isManual: { $ne: true }
      });
      const activeNexusPositionsCount = openDbTrades.length;

      // Limite de posições concorrentes pelo Perfil de Risco ativo
      const maxPositions = activeProfile.maxConcurrentTrades;

      if (activeNexusPositionsCount >= maxPositions && !isManual) {
        logger.warn(`[EXECUTOR] Limite de ${maxPositions} trades do Nexus (Perfil: ${profile}) atingido. Ignorando sinal em ${symbol}.`);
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
        isManual: { $ne: true },
        orderState: { $ne: 'EMERGENCY_CANCELLED_NO_PROTECTION' }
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

      const riskConfig = await Settings.findOne({ key: 'risk_config' });
      // Alavancagem configurável capped pela alavancagem máxima do perfil
      let leverage = parseInt(riskConfig?.value?.leverage || process.env.BINANCE_LEVERAGE || '3');
      if (!Number.isFinite(leverage) || leverage <= 0) leverage = 3;
      const leverageCap = activeProfile.maxLeverage;
      if (leverage > leverageCap) {
        logger.warn(`[NEXUS] 🛡️ Alavancagem ${leverage}x excede o limite do perfil ${profile}. Capada em ${leverageCap}x.`);
        leverage = leverageCap;
      }

      // ── MARGIN TYPE: Isolated ou Cross (configurável pelo usuário) ──
      const marginType = String(riskConfig?.value?.marginType || process.env.MARGIN_TYPE || 'ISOLATED').toUpperCase();
      try {
        await this.getClient(exchangeName).setMarginMode(marginType === 'CROSSED' ? 'cross' : 'isolated', symbol);
        logger.info(`[NEXUS] Margem definida como ${marginType} em ${symbol} na exchange ${exchangeName}`);
      } catch (e) {
        // Binance retorna erro se já estiver no modo correto — ignorar silenciosamente
        if (!e.message?.includes('No need to change margin type')) {
          logger.warn(`[NEXUS] Não foi possível definir margem ${marginType} em ${exchangeName}: ${e.message}`);
        }
      }

      try {
        await this.getClient(exchangeName).setLeverage(leverage, symbol);
        logger.info(`[NEXUS] Alavancagem ajustada para ${leverage}x em ${symbol} na exchange ${exchangeName}`);
      } catch (e) {
        logger.warn(`[EXECUTOR] Não foi possível ajustar alavancagem em ${exchangeName}: ${e.message}`);
      }

      const balance = await this.getClient(exchangeName).fetchBalance({ type: 'future' });
      const usdtBalance = balance.total.USDT || 0;
      const availableBalance = balance.free.USDT || 0;

      // Atualizar saldo no Risk Guard
      riskGuard.updateAccountBalance(usdtBalance, riskScope);

      const ticker = await this.getClient(exchangeName).fetchTicker(symbol);
      const entryPrice = ticker.last;

      const autoSignalFreshness = this.validateAutoSignalMarketStillValid(signal, {
        currentPrice: entryPrice,
        side
      });
      if (!autoSignalFreshness.valid && !isManual) {
        logger.warn(`[NEXUS] Execucao bloqueada: Sinal Automatico nao esta mais valido para ${symbol}. ${autoSignalFreshness.reason}`);
        return {
          success: false,
          error: autoSignalFreshness.error || 'AUTO_SIGNAL_MARKET_CHANGED',
          reason: autoSignalFreshness.reason,
          autoSignalFreshness
        };
      }

      // --- 🛡️ SPREAD CHECK: Proteção contra slippage em ativos ilíquidos ---
      if (!isManual) {
        const bidPrice = Number(ticker.bid || 0);
        const askPrice = Number(ticker.ask || 0);
        if (bidPrice > 0 && askPrice > 0 && entryPrice > 0) {
          const spreadPct = ((askPrice - bidPrice) / entryPrice) * 100;
          if (spreadPct > 0.30) {
            logger.warn(`[NEXUS] 🚫 Spread Check BLOQUEOU ${symbol}: Spread ${spreadPct.toFixed(3)}% > 0.30% — risco de slippage inaceitável.`);
            return { success: false, error: 'SPREAD_TOO_WIDE', reason: `Spread bid-ask de ${spreadPct.toFixed(3)}% excede o limite seguro de 0.30%.` };
          }
          if (spreadPct > 0.15 && executionMode === 'FULL') {
            logger.warn(`[NEXUS] ⚠️ Spread Check rebaixou ${symbol} de FULL para SCOUT: Spread ${spreadPct.toFixed(3)}% > 0.15%.`);
            executionMode = 'SCOUT';
            positionSizeMultiplier = Math.min(positionSizeMultiplier, 0.3);
          }
        }
      }

      // --- 🛡️ LATE ENTRY BLOCKER REAL ---
      if (!isManual) {
        const expectedEntry = this.getExecutionReferenceEntry(signal, entryPrice);
        const stopPriceSignal = this.getExplicitStopLoss(signal);
        const signalAtr = Number(signal.atr || signal.tradeStrategy?.atr || 0);
        
        if (expectedEntry > 0 && stopPriceSignal > 0) {
          const blockerResult = detectLateEntryBlocker(entryPrice, expectedEntry, stopPriceSignal, signalAtr, signalType);
          if (blockerResult.blocked) {
            logger.warn(`[NEXUS] 🛡️ Late Entry Blocker Ativado em ${symbol}: ${blockerResult.reason} (Slippage: ${blockerResult.slippagePct}%)`);
            return { success: false, error: 'LATE_ENTRY_BLOCKED', reason: blockerResult.reason };
          }
        }
      }

      // --- 🛡️ SLIPPAGE GUARD DINÂMICO POR SETOR/VOLATILIDADE (P0 UPGRADE) ---
      // Concede tolerância estendida para Meme coins e moedas de alta volatilidade intradiária
      const expectedEntry = this.getExecutionReferenceEntry(signal, entryPrice);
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

      const stopPriceSignal = this.getExplicitStopLoss(signal);
      const strictSignalPlan = signal.strictSignalPlan === true ||
        signal.executionContract?.source === 'auto_signal_feed';
      const tradeStrategyForExecution = executionMode === 'SCOUT' && !strictSignalPlan
        ? this.buildScoutTradeStrategy({ ...(signal.tradeStrategy || {}), stopLoss: stopPriceSignal }, { entryPrice, stopPrice: stopPriceSignal, side })
        : { ...(signal.tradeStrategy || {}), stopLoss: stopPriceSignal };
      if (!(Number(tradeStrategyForExecution.takeProfit) > 0)) {
        const explicitTakeProfit = this.getExplicitTakeProfit(signal);
        if (explicitTakeProfit > 0) tradeStrategyForExecution.takeProfit = explicitTakeProfit;
      }
      const protectionCheck = this.validateProtectionPlan({
        side,
        entryPrice,
        stopLoss: stopPriceSignal,
        takeProfit: tradeStrategyForExecution.takeProfit
      });
      if (!protectionCheck.valid) {
        logger.warn(`[NEXUS] Execucao bloqueada por protecao invalida em ${symbol}: ${protectionCheck.reason}`);
        return { success: false, error: protectionCheck.error, reason: protectionCheck.reason };
      }
      
      // Carregar pesos stateless do perfil de risco
      const managementForExecution = this.resolveManagementStrategy(signal, activeProfile.strategy, executionMode, tradeContext);
      const initialStopLoss = Number(stopPriceSignal);
      const initialRiskDistance = Math.abs(entryPrice - initialStopLoss);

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

      // Multiplica o risco calculado pelo multiplicador do perfil de risco
      dynamicRisk = dynamicRisk * activeProfile.riskMultiplier;
      logger.info(`[NEXUS] 🛡️ Sizing Ajustado pelo Perfil ${profile}: Risco final ${dynamicRisk.toFixed(2)}% (Multiplicador: ${activeProfile.riskMultiplier}x)`);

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
      const book = await this.getClient(exchangeName).fetchOrderBook(symbol, 20);
      const bestAsk = book.asks[0]?.[0];
      const bestBid = book.bids[0]?.[0];

      if (!bestAsk || !bestBid) {
        logger.warn(`[NEXUS] ⚠️ Livro de ofertas vazio para ${symbol} em ${exchangeName}. Cancelando entrada.`);
        return { success: false, error: 'EMPTY_ORDER_BOOK' };
      }

      const spread = ((bestAsk - bestBid) / bestBid) * 100;
      if (spread > 0.3 && !isManual) {
        logger.warn(`[NEXUS] ⚠️ Spread abusivo (${spread.toFixed(2)}%) em ${exchangeName}. Cancelando.`);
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

      let amount = parseFloat(this.getClient(exchangeName).amountToPrecision(symbol, rawAmount));
      let estimatedCost = amount * entryPrice;
      let requiredMargin = estimatedCost / leverage;

      if (!Number.isFinite(amount) || amount <= 0 || estimatedCost < 5) {
        logger.warn(`[EXECUTOR] Lote calculado insuficiente ($${estimatedCost.toFixed(2)}) em ${symbol} na exchange ${exchangeName}.`);
        return { success: false, error: 'LOW_BALANCE' };
      }

      if (requiredMargin > availableBalance) {
        const safetyBuffer = 0.98;
        const affordableAmount = parseFloat(this.getClient(exchangeName).amountToPrecision(symbol, ((availableBalance * leverage) * safetyBuffer) / entryPrice));

        if (!Number.isFinite(affordableAmount) || affordableAmount <= 0) {
          logger.error(`[EXECUTOR] Bloqueio de Margem: $${requiredMargin.toFixed(2)} > disponível $${availableBalance.toFixed(2)}.`);
          return { success: false, error: 'INSUFFICIENT_MARGIN' };
        }

        logger.warn(`[EXECUTOR] Ajuste dinâmico de margem: reduzindo lote de ${amount} para ${affordableAmount} em ${symbol} na exchange ${exchangeName}.`);
        amount = affordableAmount;
        estimatedCost = amount * entryPrice;
        requiredMargin = estimatedCost / leverage;

        if (requiredMargin > availableBalance || estimatedCost < 5) {
          logger.error(`[EXECUTOR] Bloqueio de Margem: $${requiredMargin.toFixed(2)} > disponível $${availableBalance.toFixed(2)}.`);
          return { success: false, error: 'INSUFFICIENT_MARGIN' };
        }
      }

      logger.info(`[EXECUTOR] Preparando envio ${side.toUpperCase()} ${symbol} para ${exchangeName} | Qtd: ${amount} | Risco Dinamico: ${dynamicRisk.toFixed(2)}%`);

      const clientOrderId = this.buildClientOrderId(symbol, signalType, signal);
      
      // Carregar travas de blindagem física de SL/TP
      const modifySetting = await Settings.findOne({ key: 'modify_sl_tp_auto' });
      const modifySlTpAuto = modifySetting ? modifySetting.value !== false : true;
      const physicalProtectionCheck = this.validatePhysicalProtectionRequirement({
        mode,
        marketType,
        modifySlTpAuto,
        autoManage: options.autoManage !== false,
        allowUnprotectedRealTrade: options.allowUnprotectedRealTrade === true
      });
      if (!physicalProtectionCheck.valid) {
        logger.error(`[EXECUTOR] ${physicalProtectionCheck.reason} Simbolo: ${symbol}`);
        return {
          success: false,
          error: physicalProtectionCheck.error,
          reason: physicalProtectionCheck.reason
        };
      }

      const adapter = this.getAdapter(exchangeName, executionMode);
      if (mode === 'REAL' && adapter.isPaper === true) {
        const reason = `Execucao REAL bloqueada: adaptador ${exchangeName} esta em modo simulado/paper.`;
        logger.error(`[EXECUTOR] ${reason}`);
        return {
          success: false,
          error: 'REAL_EXECUTION_ADAPTER_NOT_LIVE',
          reason
        };
      }

      const existingIntent = await Trade.findOne({ clientOrderId }).sort({ timestamp: -1 });
      if (existingIntent) {
        const reason = `Intent de execucao ${clientOrderId} ja existe em ${existingIntent.status}/${existingIntent.orderState}. Reconciliacao obrigatoria antes de repetir.`;
        logger.warn(`[EXECUTOR] ${reason}`);
        return {
          success: false,
          error: 'EXECUTION_INTENT_ALREADY_EXISTS',
          reason,
          tradeId: existingIntent._id || null
        };
      }

      pendingTrade = await Trade.create({
        userId: signal.userId || options.userId || null,
        exchangeAccountId: signal.exchangeAccountId || options.exchangeAccountId || null,
        executionScope: signal.executionScope || options.executionScope || 'LEGACY_GLOBAL',
        marketType,
        symbol,
        type: signalType,
        side,
        amount: parseFloat(amount),
        requestedAmount: parseFloat(amount),
        entryPrice,
        actualEntryPrice: null,
        stopLoss: stopPriceSignal,
        initialStopLoss: stopPriceSignal,
        initialRiskDistance,
        takeProfit: tradeStrategyForExecution.takeProfit,
        takeProfit2: tradeStrategyForExecution.takeProfit2 || null,
        takeProfit3: tradeStrategyForExecution.takeProfit3 || null,
        score: signalScore,
        reason: signal.reason || signal.signalReason || 'Sinal de Elite Nexus',
        tradeContext,
        riskLevel: signal.riskLevel || 'MEDIUM',
        executionMode,
        positionSizeMultiplier,
        scoutPlan: scoutPlan || signal.executionPlan?.scout || null,
        mode,
        status: 'PENDING',
        orderState: 'PENDING_ENTRY',
        clientOrderId,
        executionLockKey,
        isManual,
        autoManage: options.autoManage !== false,
        exchange: exchangeName,
        monitor: { strategy: managementForExecution },
        executionEvents: [{
          type: 'EXECUTION_INTENT_CREATED',
          at: new Date(),
          requestedAmount: parseFloat(amount),
          plannedEntryPrice: entryPrice
        }]
      });

      entryOrderSubmissionStarted = true;
      const order = await adapter.createMarketOrder(symbol, side, amount, clientOrderId);
      if (!order || !order.success) {
        const statusUnknown = order?.ambiguous === true || order?.error === 'EXECUTION_STATUS_UNKNOWN';
        if (statusUnknown) {
          pendingTrade.status = 'PENDING';
          pendingTrade.orderState = 'PENDING_ENTRY';
          pendingTrade.executionEvents.push({
            type: 'ENTRY_ORDER_STATUS_UNKNOWN',
            at: new Date(),
            reason: order?.reason || order?.error || 'A exchange nao confirmou o resultado da ordem.'
          });
          await pendingTrade.save();
          logger.error(`[EXECUTOR] Resultado da entrada em ${symbol} esta indefinido. Intent mantido pendente e nova ordem bloqueada ate reconciliacao.`);
          return {
            success: false,
            error: 'ENTRY_ORDER_STATUS_UNKNOWN',
            reason: order?.reason || 'A exchange nao confirmou se a ordem foi executada.',
            tradeId: pendingTrade._id || null
          };
        }
        pendingTrade.status = 'ERROR';
        pendingTrade.orderState = 'EXECUTION_ERROR';
        pendingTrade.executionEvents.push({
          type: 'ENTRY_ORDER_REJECTED',
          at: new Date(),
          reason: order?.reason || order?.error || 'Erro desconhecido'
        });
        await pendingTrade.save();
        logger.error(`[EXECUTOR] Falha ao enviar ordem a mercado de entrada para ${symbol} na exchange ${exchangeName}: ${order?.reason || order?.error || 'Erro desconhecido'}`);
        return { success: false, error: order?.error || 'ENTRY_ORDER_FAILED', reason: order?.reason || 'Falha ao enviar ordem a mercado' };
      }

      const fill = await this.confirmEntryFill({
        adapter,
        symbol,
        side,
        order,
        requestedAmount: amount,
        fallbackPrice: entryPrice
      });
      if (!fill.confirmed) {
        pendingTrade.status = 'PENDING';
        pendingTrade.orderState = 'PENDING_ENTRY';
        pendingTrade.orderId = order.orderId || order.id || null;
        pendingTrade.executionEvents.push({
          type: 'ENTRY_ORDER_STATUS_UNKNOWN',
          at: new Date(),
          orderId: pendingTrade.orderId,
          reason: 'Ordem aceita, mas quantidade preenchida e posicao ainda nao foram confirmadas.'
        });
        await pendingTrade.save();
        logger.error(`[EXECUTOR] Entrada de ${symbol} aceita sem fill confirmado. Intent mantido pendente; protecao aguardara reconciliacao da posicao.`);
        return {
          success: false,
          error: 'ENTRY_ORDER_STATUS_UNKNOWN',
          reason: 'Ordem aceita, mas o fill ainda nao foi confirmado pela exchange.',
          tradeId: pendingTrade._id || null
        };
      }

      const actualAmount = fill.amount;
      const actualEntryPrice = fill.price;

      pendingTrade.amount = actualAmount;
      pendingTrade.actualEntryAmount = actualAmount;
      pendingTrade.actualEntryPrice = actualEntryPrice;
      pendingTrade.orderId = order.orderId || order.id || null;
      pendingTrade.status = 'OPEN';
      pendingTrade.orderState = 'ENTRY_FILLED';
      pendingTrade.executionEvents.push({
        type: 'ENTRY_FILLED',
        at: new Date(),
        actualAmount,
        actualEntryPrice,
        orderId: pendingTrade.orderId,
        confirmationSource: fill.source
      });
      await pendingTrade.save().catch(saveError => {
        logger.error(`[EXECUTOR] Fill confirmado em ${symbol}, mas a persistencia imediata falhou: ${saveError.message}. A protecao fisica continuara e o reconciliador recuperara o intent.`);
      });
      if (capacityLockKey) {
        this.releaseExecutionLock(capacityLockKey);
        capacityLockKey = null;
      }

      if (modifySlTpAuto && options.autoManage !== false) {
        // ✅ FIX: await obrigatório para garantir SL antes dos TPs
        const slOk = await this.ensureStopLoss(symbol, side, stopPriceSignal, actualAmount, null, exchangeName);
        if (!slOk) {
          logger.error(`[NEXUS] Stop Loss fisico falhou em ${symbol}. Tentando zeragem emergencial e confirmacao na exchange.`);

          const emergencyClose = await this.emergencyCloseUnprotectedPosition({
            adapter,
            symbol,
            side,
            amount: actualAmount,
            clientOrderId,
            exchangeName
          });

          pendingTrade.executionEvents.push({
            type: 'EMERGENCY_CLOSE_ATTEMPTED',
            at: new Date(),
            success: emergencyClose.success,
            closed: emergencyClose.closed,
            reason: emergencyClose.reason,
            orderId: emergencyClose.orderId || null,
            verification: emergencyClose.verification || null
          });

          if (emergencyClose.closed === true) {
            pendingTrade.status = 'CLOSED';
            pendingTrade.orderState = 'EMERGENCY_CANCELLED_NO_PROTECTION';
            pendingTrade.closeReason = 'Falha no Stop Loss fisico. Posicao zerada e confirmada por seguranca.';
          } else {
            pendingTrade.status = 'ERROR';
            pendingTrade.orderState = 'DESYNC_REQUIRES_ATTENTION';
            pendingTrade.closeReason = `Falha no Stop Loss fisico e zeragem emergencial nao confirmada: ${emergencyClose.reason}`;
          }
          pendingTrade.closedAt = new Date();
          pendingTrade.pnlReliable = false;
          pendingTrade.realizedPnlSource = emergencyClose.closed === true
            ? 'EMERGENCY_CLOSE_CONFIRMED'
            : 'EMERGENCY_CLOSE_NOT_CONFIRMED';
          await pendingTrade.save();

          return {
            success: false,
            error: emergencyClose.closed === true ? 'PROTECTION_FAILED_CLOSED' : 'PROTECTION_FAILED_DESYNC',
            reason: emergencyClose.closed === true
              ? 'Stop Loss nao foi posicionado; posicao zerada e confirmada por seguranca.'
              : 'Stop Loss nao foi posicionado e a zeragem emergencial nao foi confirmada. Verifique a exchange imediatamente.',
            emergencyClose
          };
        } else {
          pendingTrade.orderState = 'PROTECTED';
        }

        let tpOrderIds = [];

        // Take Profit em Escada
        if (tradeStrategyForExecution.takeProfit) {
          const tpSide = side === 'buy' ? 'sell' : 'buy';
          const tp1 = tradeStrategyForExecution.takeProfit;
          const tp2 = strictSignalPlan
            ? tradeStrategyForExecution.takeProfit2
            : (tradeStrategyForExecution.takeProfit2 || (side === 'buy' ? tp1 * 1.01 : tp1 * 0.99));
          const tp3 = strictSignalPlan
            ? tradeStrategyForExecution.takeProfit3
            : (tradeStrategyForExecution.takeProfit3 || (side === 'buy' ? tp2 * 1.01 : tp2 * 0.99));
          pendingTrade.takeProfit = tp1;
          pendingTrade.takeProfit2 = Number(tp2) > 0 ? tp2 : null;
          pendingTrade.takeProfit3 = Number(tp3) > 0 ? tp3 : null;

          const mgt = managementForExecution;
          const targets = [
            { price: tp1, pct: mgt.tp1_weight, label: `TP1 (${(mgt.tp1_weight * 100).toFixed(0)}%)` },
            { price: tp2, pct: mgt.tp2_weight, label: `TP2 (${(mgt.tp2_weight * 100).toFixed(0)}%)` },
            { price: tp3, pct: mgt.tp3_weight, label: `TP3 (${(mgt.tp3_weight * 100).toFixed(0)}%)` }
          ].filter(t => Number(t.price) > 0);
          for (const target of targets) {
            try {
              const targetAmount = parseFloat(adapter.ccxt.amountToPrecision(symbol, parseFloat(actualAmount) * target.pct));

              if (parseFloat(targetAmount) <= 0) continue;

              const tpRes = await adapter.createConditionalLimitOrder(symbol, tpSide, target.price, targetAmount, null);
              if (tpRes?.success && tpRes.orderId) {
                tpOrderIds.push(tpRes.orderId);
                logger.info(`[NEXUS] 🎯 Alvo ${target.label} posicionado em ${target.price} na exchange ${exchangeName}`);
              } else {
                logger.error(`[NEXUS] Erro ao colocar ${target.label}: ${tpRes?.reason || tpRes?.error}`);
              }
            } catch (e) {
              logger.error(`[NEXUS] Erro ao colocar ${target.label}: ${e.message}`);
            }
          }
          pendingTrade.tpOrderIds = tpOrderIds;
          if (tpOrderIds.length < targets.length) {
            pendingTrade.orderState = 'PROTECTED_WITH_TP_PENDING';
            pendingTrade.executionEvents.push({
              type: 'TP_PROTECTION_PENDING',
              at: new Date(),
              expectedOrders: targets.length,
              placedOrders: tpOrderIds.length
            });
            logger.warn(`[NEXUS] ${symbol} esta protegido por Stop, mas ${targets.length - tpOrderIds.length} ordem(ns) de TP aguardam reconciliacao.`);
          }
        }
      } else {
        pendingTrade.orderState = 'PROTECTED_VIRTUAL';
        logger.info(`[NEXUS] 🛡️ Trava de modificação automática ativa ou autoManage=false. Blindagem física suspensa. Alvos e Stops monitorados de forma 100% VIRTUAL.`);
        
        // Registrar alvos virtualmente no banco
        if (tradeStrategyForExecution.takeProfit) {
          const tp1 = tradeStrategyForExecution.takeProfit;
          const tp2 = strictSignalPlan
            ? tradeStrategyForExecution.takeProfit2
            : (tradeStrategyForExecution.takeProfit2 || (side === 'buy' ? tp1 * 1.01 : tp1 * 0.99));
          const tp3 = strictSignalPlan
            ? tradeStrategyForExecution.takeProfit3
            : (tradeStrategyForExecution.takeProfit3 || (side === 'buy' ? tp2 * 1.01 : tp2 * 0.99));
          pendingTrade.takeProfit = tp1;
          pendingTrade.takeProfit2 = Number(tp2) > 0 ? tp2 : null;
          pendingTrade.takeProfit3 = Number(tp3) > 0 ? tp3 : null;
        }
      }

      // Salvar no Histórico
      try {
        pendingTrade.lastSyncAt = new Date();
        await pendingTrade.save();
        logger.info(`[${isManual ? 'MANUAL' : 'NEXUS'}] Trade registrado no historico.`);

        // 📢 Notificar Telegram
        await telegramService.notifyTradeOpen({
          symbol,
          type: signalType,
          entry: actualEntryPrice,
          stopLoss: stopPriceSignal,
          takeProfit: tradeStrategyForExecution.takeProfit,
          score: signal.confidenceScore,
          mode,
          visualReplaySvg: signal.visualReplaySvg,
        });

        try {
          const { BotLog } = await import('../models/BotLog.js');
          await BotLog.create({
            type: 'INFO',
            message: isManual
              ? `Ordem manual registrada em ${symbol} (${signalType}). Nao entra nas metricas do Nexus.`
              : `Ordem do Nexus executada em ${symbol} (${signalType}) - Sinal de Elite!`,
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
        const orderStatusUnknown = entryOrderSubmissionStarted && pendingTrade.orderState === 'PENDING_ENTRY';
        pendingTrade.status = orderStatusUnknown ? 'PENDING' : 'ERROR';
        pendingTrade.orderState = orderStatusUnknown ? 'PENDING_ENTRY' : 'EXECUTION_ERROR';
        pendingTrade.executionEvents = [
          ...(pendingTrade.executionEvents || []),
          {
            type: orderStatusUnknown ? 'ENTRY_ORDER_STATUS_UNKNOWN' : 'EXECUTION_ERROR',
            at: new Date(),
            message: error.message
          }
        ].slice(-20);
        await pendingTrade.save().catch(saveError => {
          logger.error(`[EXECUTOR] Erro ao persistir estado de falha/indefinicao do intent: ${saveError.message}`);
        });
      }
      await telegramService.notifyError({ symbol: signal?.symbol, error: error.message });
      return {
        success: false,
        error: pendingTrade?.status === 'PENDING' ? 'ENTRY_ORDER_STATUS_UNKNOWN' : error.message,
        reason: error.message
      };
    } finally {
      // 🚀 LOCK INSTITUCIONAL: Libera o lock APENAS se a execução falhou. 
      // Se teve sucesso, o lock expira sozinho pelo TTL (120s), impedindo que o Radar e o Scanner 
      // abram duas ordens duplicadas no milissegundo de gap antes do banco de dados salvar o Trade.
      if (!pendingTrade || pendingTrade.status === 'ERROR') {
        this.releaseExecutionLock(executionLockKey);
      }
      if (capacityLockKey) {
        this.releaseExecutionLock(capacityLockKey);
      }
    }
    } finally {
      this.activeLocks.delete(symbol);
    }
  }

  /**
   * Sincroniza posições multiexchange do Nexus
   */
  async syncPositions() {
    try {
      const isTestMode = await this.getIsTestMode();
      // 🚀 RISK GUARD FIX: Atualiza o saldo real periodicamente na memória para o Risk Guard nunca ficar "cego"
      if (this.client && (isTestMode || this.hasPrivateCredentials('binance'))) {
        try {
          const balance = await this.client.fetchBalance({ type: 'future' });
          const usdtBalance = balance.total?.USDT || 0;
          if (usdtBalance > 0) riskGuard.updateAccountBalance(usdtBalance);
        } catch (balErr) {
          logger.warn(`[SYNC] Nao foi possivel atualizar saldo para o Risk Guard: ${balErr.message}`);
        }
      } else if (!isTestMode) {
        this.warnMissingPrivateCredentials('binance', 'sync_balance');
      }

      let openTrades = await Trade.find({ status: 'OPEN' });

      // Buscar exchanges ativas para auto-descoberta
      const activeExchanges = await exchange.getActiveExchanges();

      // 🔎 AUTO-DESCOBERTA DE POSIÇÕES MANUAIS NAS EXCHANGES ATIVAS
      for (const exName of activeExchanges) {
        if (!isTestMode && !this.hasPrivateCredentials(exName)) {
          this.warnMissingPrivateCredentials(exName, 'sync_positions');
          continue;
        }
        const client = this.getClient(exName);
        if (client) {
          try {
            const positions = await client.fetchPositions();
            const activePositions = (positions || []).filter(p => this.getPositionAmount(p) > 0);

            for (const pos of activePositions) {
              const symbol = pos.symbol;
              
              // Procura se ja existe um trade em aberto no MongoDB para este simbolo, modo REAL e exchange correta
              const existingTrade = await Trade.findOne({
                symbol: symbol,
                status: 'OPEN',
                mode: 'REAL',
                exchange: exName
              });

              if (!existingTrade) {
                const actualContracts = this.getPositionContracts(pos);
                const contractsAmount = Math.abs(actualContracts);
                const positionSide = actualContracts > 0 ? 'LONG' : 'SHORT';
                const orderSide = positionSide === 'LONG' ? 'buy' : 'sell';
                const entryPrice = parseFloat(pos.entryPrice || pos.info?.entryPrice || pos.info?.entry_price || 0);

                logger.info(`[SYNC] Auto-descoberta: posicao manual/exchange detectada em ${exName} para ${symbol} (${positionSide}) com tamanho ${contractsAmount}. Registrando apenas como monitorada, nao como entrada do Nexus.`);
                
                const newManualTrade = await Trade.create({
                  marketType: 'futures',
                  symbol: symbol,
                  type: positionSide,
                  side: orderSide,
                  amount: contractsAmount,
                  requestedAmount: contractsAmount,
                  entryPrice: entryPrice,
                  actualEntryPrice: entryPrice,
                  stopLoss: 0,
                  takeProfit: 0,
                  reason: `Aberto manualmente na exchange ${exName}`,
                  mode: 'REAL',
                  status: 'OPEN',
                  orderState: 'ENTRY_FILLED',
                  isManual: true,
                  autoManage: false,
                  exchange: exName,
                  clientOrderId: `MANUAL_${Date.now().toString(36).toUpperCase()}`,
                  timestamp: new Date()
                });

                openTrades.push(newManualTrade);
              }
            }
          } catch (posErr) {
            logger.warn(`[SYNC] Nao foi possivel realizar auto-descoberta de posicoes na exchange ${exName}: ${posErr.message}`);
          }
        }
      }

      if (openTrades.length === 0) return;

      // Buscar trava global de modificação de SL/TP
      const modifySetting = await Settings.findOne({ key: 'modify_sl_tp_auto' });
      const modifySlTpAuto = modifySetting ? modifySetting.value !== false : true;

      for (const trade of openTrades) {
        try {
          const exchangeName = trade.exchange || 'binance';
          const client = this.getClient(exchangeName);

          if (trade.mode === 'REAL' && client) {
            if (trade.isManual === true && trade.autoManage !== false) {
              trade.autoManage = false;
              await trade.save();
              logger.info(`[SYNC] ${trade.symbol} e uma posicao manual monitorada. Gestao fisica automatica foi desativada.`);
            }
            const symbol = trade.symbol;
            const positions = await client.fetchPositions([symbol]);
            const pos = positions.find(p => this.matchPositionSymbol(p, symbol));

            const contracts = this.getPositionAmount(pos);

            // Carregar trava de auto-gestão física
            const isAutoManage = trade.autoManage !== false;
            const allowPhysical = modifySlTpAuto && isAutoManage;

            if (contracts === 0) {
              const closeSourceLabel = trade.isManual ? 'MANUAL' : 'NEXUS';
              const closeSourceText = trade.isManual
                ? 'posicao manual/exchange monitorada'
                : 'posicao aberta pelo Nexus';
              logger.info(`[${closeSourceLabel}] Detectado fechamento de ${closeSourceText} em ${exchangeName}: ${symbol}`);

              // ✅ FIX: PnL real via unrealizedPnl ou via histórico de trades
              let realPnl = 0;
              try {
                // Primeiro tenta pegar via posição (unrealized antes de fechar)
                realPnl = parseFloat(pos?.info?.unRealizedProfit || pos?.unrealizedPnl || 0);

                // Se zero, tenta histórico de trades recentes
                if (realPnl === 0) {
                  const recentTrades = await client.fetchMyTrades(symbol, undefined, 10);
                  const closingTrades = recentTrades.filter(t =>
                    t.info?.reduceOnly === true || t.info?.reduce_only === true
                  );
                  if (closingTrades.length > 0) {
                    realPnl = closingTrades.reduce((sum, t) => sum + parseFloat(t.info?.realizedPnl || t.info?.realised_pnl || 0), 0);
                  }
                }
              } catch (pnlErr) {
                logger.warn(`[SYNC] Não foi possível calcular PnL real para ${symbol} em ${exchangeName}: ${pnlErr.message}`);
              }

              const pnlResult = await this.resolveClosedTradePnl(symbol, trade, {}, exchangeName);
              realPnl = pnlResult.pnl;

              trade.status = 'CLOSED';
              trade.orderState = allowPhysical ? 'CLOSED_CONFIRMED' : 'CLOSED_VIRTUAL_CONFIRMED';
              trade.pnl = realPnl;
              trade.feesPaid = pnlResult.fees || 0;
              trade.realizedPnlSource = pnlResult.source;
              trade.pnlReliable = pnlResult.reliable;
              trade.remainingAmount = 0;
              trade.lastSyncAt = new Date();
              trade.closedAt = new Date();
              await trade.save();
              calibrateAssetDna(symbol).catch(e => logger.error(`[DNA] Erro na calibração pós-fechamento: ${e.message}`));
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
              if (realPnl < 0) {
                auditClosedTradeStopLoss(trade, {
                  source: 'binance_executor_sync',
                  exchangeName
                }).catch(error => logger.warn(`[STOP AUDIT] Falha na auditoria pos-stop de ${symbol}: ${error.message}`));
              }
              logger.info(`[${closeSourceLabel}] ${symbol} em ${exchangeName} fechado. PnL Real: $${realPnl.toFixed(4)}`);

              // Reportar ao Risk Guard e notificar Telegram
              const isWin = realPnl >= 0;
              if (pnlResult.source !== 'UNRESOLVED_ZERO' && !trade.isManual) {
                await riskGuard.reportTradeResult(realPnl, isWin, {
                  userId: trade.userId || null,
                  exchangeAccountId: trade.exchangeAccountId || null,
                  executionScope: trade.executionScope || 'LEGACY_GLOBAL',
                  marketType: trade.marketType || 'futures',
                  mode: trade.mode || 'REAL',
                  exchange: trade.exchange || exchangeName
                });
              } else if (trade.isManual) {
                logger.info(`[MANUAL] ${symbol} fechado fora das metricas do Nexus. RiskGuard nao sera atualizado.`);
              } else {
                logger.error(`[NEXUS] PnL de ${symbol} em ${exchangeName} ficou nao resolvido. RiskGuard nao sera atualizado para evitar falso win/loss.`);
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
              const ticker = await client.fetchTicker(trade.symbol);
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

              const risk = this.getStableRiskDistance(trade);
              const move = trade.type === 'LONG'
                ? (currentPrice - trade.entryPrice)
                : (trade.entryPrice - currentPrice);

              // Carregar estratégia stateless
              const strategy = trade.monitor?.strategy || {
                breakevenAtR: 0.7,
                partialAtR: 1.0,
                tp1_weight: 0.50,
                tp2_weight: 0.30,
                tp3_weight: 0.20
              };

              const initialAmount = Math.abs(Number(trade.actualEntryAmount || trade.requestedAmount || 0));
              const hasPhysicalTakeProfits = allowPhysical && Array.isArray(trade.tpOrderIds) && trade.tpOrderIds.length > 0;
              const physicalPartialDetected = hasPhysicalTakeProfits &&
                initialAmount > 0 &&
                contracts > 0 &&
                contracts < initialAmount * 0.98;

              if (physicalPartialDetected && !trade.partialApplied) {
                trade.partialApplied = true;
                trade.amount = contracts;
                trade.remainingAmount = contracts;
                trade.executionEvents = [
                  ...(trade.executionEvents || []),
                  {
                    type: 'PHYSICAL_TP_PARTIAL_DETECTED',
                    at: new Date(),
                    remainingAmount: contracts,
                    initialAmount
                  }
                ].slice(-20);
                logger.info(`[NEXUS] TP fisico detectado em ${trade.symbol}. Parcial marcada sem vender novamente.`);

                const tradeContextType = String(trade.tradeContext?.tradeType || '').toUpperCase();
                const managementProfile = String(trade.tradeContext?.managementProfile || '').toLowerCase();
                const keepStructuralStopAfterPhysicalPartial = managementProfile === 'trend_continuation' ||
                  /CONTINUATION|PULLBACK|REJECTION|BREAKOUT|BREAKDOWN/.test(tradeContextType);
                const isScoutRunner = String(trade.executionMode || '').toUpperCase() === 'SCOUT';

                if (isScoutRunner && keepStructuralStopAfterPhysicalPartial) {
                  trade.monitor = {
                    ...(trade.monitor || {}),
                    strategy,
                    postPartialStopPolicy: 'STRUCTURAL_STOP_UNTIL_BREAKEVEN_TRIGGER',
                    lastProtectionReason: 'TP parcial detectado; stop estrutural mantido para nao cortar continuacao por repique curto.'
                  };
                  trade.executionEvents = [
                    ...(trade.executionEvents || []),
                    {
                      type: 'SCOUT_PARTIAL_STRUCTURAL_STOP_MAINTAINED',
                      at: new Date(),
                      stopLoss: trade.stopLoss
                    }
                  ].slice(-20);
                  logger.info(`[NEXUS] Scout de continuidade ${trade.symbol}: TP parcial detectado; stop estrutural mantido contra repique normal.`);
                } else if (isScoutRunner && !trade.breakevenApplied) {
                  const bePrice = trade.type === 'LONG'
                    ? trade.entryPrice * 1.0002
                    : trade.entryPrice * 0.9998;
                  const oldStop = Number(trade.stopLoss || 0);
                  const improvesStop = trade.type === 'LONG'
                    ? oldStop <= 0 || bePrice > oldStop
                    : oldStop <= 0 || bePrice < oldStop;

                  if (improvesStop) {
                    let beOk = true;
                    if (allowPhysical) {
                      beOk = await this.ensureStopLoss(trade.symbol, trade.side, bePrice, contracts, oldStop || null, exchangeName);
                    } else {
                      logger.info(`[NEXUS] [VIRTUAL BE] Scout com TP parcial detectado; protegendo restante em ${trade.symbol} @ ${bePrice}.`);
                    }

                    if (beOk) {
                      trade.stopLoss = bePrice;
                      trade.breakevenApplied = true;
                      trade.executionEvents = [
                        ...(trade.executionEvents || []),
                        {
                          type: 'SCOUT_PARTIAL_BE_PROTECTED',
                          at: new Date(),
                          stopLoss: bePrice
                        }
                      ].slice(-20);
                      logger.info(`[NEXUS] Scout ${trade.symbol}: TP parcial detectado e restante protegido no breakeven.`);
                    } else {
                      logger.warn(`[NEXUS] Scout ${trade.symbol}: TP parcial detectado, mas nao foi possivel proteger restante no breakeven.`);
                    }
                  }
                }
                await trade.save();
              }

              // ✅ CALIBRAGEM v3.5: Parcial de 50% em R configurado
              if (!trade.partialApplied && risk > 0 && move >= (risk * strategy.partialAtR)) {
                if (hasPhysicalTakeProfits) {
                  logger.info(`[${trade.isManual ? 'MANUAL' : 'NEXUS'}] Parcial automatica ignorada em ${trade.symbol}: TPs fisicos ja fazem a reducao da posicao.`);
                  continue;
                }
                logger.info(`[NEXUS] 💰 ${strategy.partialAtR}R atingido em ${trade.symbol} (${exchangeName}). Executando SCALP PARCIAL de 50%.`);
                try {
                  const initialSize = Math.abs(parseFloat(trade.amount || contracts));
                  const partialAmount = Math.min(contracts, initialSize * 0.5); // 50% do lote inicial, limitado ao saldo aberto
                  const partialSide = trade.type === 'LONG' ? 'sell' : 'buy';

                  if (!Number.isFinite(partialAmount) || partialAmount <= 0) {
                    logger.warn(`[NEXUS] Parcial ignorada em ${trade.symbol}: tamanho inválido (${partialAmount}).`);
                    continue;
                  }

                  if (allowPhysical) {
                    await client.createMarketOrder(trade.symbol, partialSide, partialAmount, { reduceOnly: true });
                  } else {
                    logger.info(`[NEXUS] [VIRTUAL PARTIAL] Reduzindo lote virtualmente para ${trade.symbol} em ${exchangeName} (modify_sl_tp_auto/autoManage inativa).`);
                  }

                  trade.partialApplied = true;
                  trade.amount = contracts - partialAmount;
                  trade.remainingAmount = trade.amount;

                  const tradeContextType = String(trade.tradeContext?.tradeType || '').toUpperCase();
                  const managementProfile = String(trade.tradeContext?.managementProfile || '').toLowerCase();
                  const keepStructuralStopAfterPartial = managementProfile === 'trend_continuation' ||
                    /CONTINUATION|PULLBACK|REJECTION|BREAKOUT|BREAKDOWN/.test(tradeContextType);
                  let postPartialProtection = 'BREAKEVEN_MOVED';

                  if (keepStructuralStopAfterPartial) {
                    postPartialProtection = 'STRUCTURAL_STOP_MAINTAINED';
                    trade.monitor = {
                      ...(trade.monitor || {}),
                      strategy,
                      postPartialStopPolicy: 'STRUCTURAL_STOP_UNTIL_BREAKEVEN_TRIGGER',
                      lastProtectionReason: 'Parcial executada; stop estrutural mantido para nao cortar continuacao por repique curto.'
                    };
                    logger.info(`[NEXUS] Continuidade em ${trade.symbol}: parcial executada, mantendo stop estrutural ate confirmacao maior.`);
                  } else {
                    // Reversoes precisam responder rapido; nesses casos o parcial ja protege no breakeven.
                    const bePrice = trade.type === 'LONG' ? trade.entryPrice * 1.0002 : trade.entryPrice * 0.9998;

                    let beOk = true;
                    if (allowPhysical) {
                      beOk = await this.ensureStopLoss(trade.symbol, trade.side, bePrice, null, trade.stopLoss, exchangeName);
                    } else {
                      logger.info(`[NEXUS] [VIRTUAL BE] Movendo stop loss virtualmente para Breakeven (${bePrice}) em ${trade.symbol}.`);
                    }

                    if (beOk) {
                      trade.stopLoss = bePrice;
                      trade.breakevenApplied = true;
                    }
                  }

                  if (trade.takeProfit || trade.takeProfit2 || trade.takeProfit3) {
                    if (allowPhysical) {
                      const replacementIds = await this.replaceTakeProfitOrders(trade.symbol, trade.side, trade.amount, [
                        { price: trade.takeProfit, pct: strategy.tp1_weight, label: 'TP1 realinhado' },
                        { price: trade.takeProfit2, pct: strategy.tp2_weight, label: 'TP2 realinhado' },
                        { price: trade.takeProfit3, pct: strategy.tp3_weight, label: 'TP3 realinhado' }
                      ], exchangeName, trade.tpOrderIds);
                      if (Array.isArray(replacementIds)) {
                        trade.tpOrderIds = replacementIds;
                      } else {
                        logger.error(`[NEXUS] Parcial em ${trade.symbol} concluida, mas os TPs nao foram substituidos por falta de confirmacao segura.`);
                      }
                    } else {
                      logger.info(`[NEXUS] [VIRTUAL TPs] TPs do trade ${trade.symbol} atualizados virtualmente.`);
                    }
                  }

                  await trade.save();

                  const capturedPnl = (move * partialAmount);
                  await telegramService.notifyPartial({ symbol: trade.symbol, amount: partialAmount, pnl: capturedPnl });
                  logger.info(`[NEXUS] Parcial concluida em ${trade.symbol}. Protecao pos-parcial: ${postPartialProtection}.`);
                } catch (err) {
                  logger.error(`[NEXUS] Falha ao executar Parcial v3.5 em ${exchangeName}: ${err.message}`);
                }
              }

              // ✅ CALIBRAGEM v3.5: Breakeven Antecipado em R configurado
              if (!trade.breakevenApplied && risk > 0 && move >= (risk * strategy.breakevenAtR)) {
                logger.info(`[NEXUS] 🛡️ ${strategy.breakevenAtR}R atingido em ${trade.symbol} (${exchangeName}). Protegendo capital (Breakeven).`);
                try {
                  const bePrice = trade.type === 'LONG' ? trade.entryPrice * 1.0002 : trade.entryPrice * 0.9998;
                  
                  let beOk = true;
                  if (allowPhysical) {
                    beOk = await this.ensureStopLoss(trade.symbol, trade.side, bePrice, null, trade.stopLoss, exchangeName);
                  } else {
                    logger.info(`[NEXUS] [VIRTUAL BE] Movendo stop loss virtualmente para Breakeven (${bePrice}) em ${trade.symbol}.`);
                  }

                  if (beOk) {
                    trade.breakevenApplied = true;
                    trade.stopLoss = bePrice;
                    await trade.save();
                    await telegramService.notifyBreakeven({ symbol: trade.symbol, newStop: bePrice });
                  }
                } catch (beErr) {
                  logger.error(`[NEXUS] Falha ao mover para Breakeven ${strategy.breakevenAtR}R em ${exchangeName}: ${beErr.message}`);
                }
              }

              // ✅ OTIMIZAÇÃO: Chandelier Exit (ATR Trailing Stop) após 2.5R
              if (trade.breakevenApplied && risk > 0 && move > (risk * 2.5)) {
                try {
                  // Buscamos as últimas 15 velas de 15m para calcular a volatilidade exata agora
                  const klines = await client.fetchOHLCV(trade.symbol, '15m', undefined, 20);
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
                    logger.info(`[NEXUS] 👣 ATR Trailing Stop em ${trade.symbol} (${exchangeName}): ${newStop.toFixed(4)} (ATR: ${atr.toFixed(4)})`);
                    
                    let trailOk = true;
                    if (allowPhysical) {
                      trailOk = await this.ensureStopLoss(trade.symbol, trade.side, newStop, null, trade.stopLoss, exchangeName);
                    } else {
                      logger.info(`[NEXUS] [VIRTUAL TRAILING] Trailing Stop movido virtualmente para ${newStop} em ${trade.symbol}.`);
                    }

                    if (trailOk) {
                      trade.stopLoss = newStop;
                      await trade.save();
                    }
                  }
                } catch (e) {
                  logger.error(`[NEXUS] Erro no ATR Trailing Stop para ${trade.symbol} em ${exchangeName}: ${e.message}`);
                }
              }
            }

          } else if (trade.mode === 'TEST') {
            // Simulação — usa cliente se disponível, senão pula
            if (!client) continue;

            const ticker = await client.fetchTicker(trade.symbol).catch(() => null);
            if (!ticker) continue;

            const currentPrice = ticker.last;
            let shouldClose = false;
            let pnl = 0;

            const strategy = trade.monitor?.strategy || {
              breakevenAtR: 0.7,
              partialAtR: 1.0,
              tp1_weight: 0.50,
              tp2_weight: 0.30,
              tp3_weight: 0.20
            };

            if (trade.type === 'LONG') {
              if (trade.takeProfit && currentPrice >= trade.takeProfit) {
                shouldClose = true;
                pnl = (trade.takeProfit - trade.entryPrice) * trade.amount;
              } else if (trade.stopLoss && currentPrice <= trade.stopLoss) {
                shouldClose = true;
                pnl = (trade.stopLoss - trade.entryPrice) * trade.amount;
              }

              if (!trade.breakevenApplied && trade.takeProfit &&
                currentPrice >= (trade.entryPrice + (trade.takeProfit - trade.entryPrice) * strategy.breakevenAtR)) {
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

              if (!trade.breakevenApplied && trade.takeProfit &&
                currentPrice <= (trade.entryPrice - (trade.entryPrice - trade.takeProfit) * strategy.breakevenAtR)) {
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
              calibrateAssetDna(trade.symbol).catch(e => logger.error(`[DNA] Erro na calibração pós-fechamento simulado: ${e.message}`));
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
              if (pnl < 0) {
                auditClosedTradeStopLoss(trade, {
                  source: 'binance_executor_simulated_sync',
                  exchangeName
                }).catch(error => logger.warn(`[STOP AUDIT] Falha na auditoria pos-stop simulada de ${trade.symbol}: ${error.message}`));
              }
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

    if (!this.hasPrivateCredentials('binance')) {
      this.warnMissingPrivateCredentials('binance', 'account_info');
      return {
        success: false,
        mode: 'real',
        error: 'BINANCE_CREDENTIALS_MISSING',
        reason: 'Credenciais Binance ausentes ou nao carregadas. Configure API key/secret validas para consultar saldo e executar ordens reais.'
      };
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
