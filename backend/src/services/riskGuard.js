/**
 * ═══════════════════════════════════════════════════════
 *   RISK GUARD — Circuit Breaker & Daily Loss Limit
 *   Protege o capital contra perdas catastróficas.
 *
 *   Features:
 *   - Daily Loss Limit: pausa o bot se perda > X% no dia
 *   - Max Drawdown: alerta se drawdown > Y%
 *   - Consecutive Losses: pausa após N losses seguidos
 *   - Daily Trade Limit: evita overtrading
 *   - Reset automático à meia-noite UTC
 * ═══════════════════════════════════════════════════════
 */

import logger from '../utils/logger.js';
import { telegramService } from './telegramService.js';
import { Trade } from '../models/Trade.js';
import { getEntryTimeRiskBlock } from './operationalRiskPolicy.js';

import { Settings } from '../models/Settings.js';

// ── Configurações (padrão conservador) ────────────────
let CONFIG = {
  DAILY_LOSS_LIMIT_PCT:   3,    // 3% da conta
  WEEKLY_LOSS_LIMIT_PCT:  8,    // 8% da conta por semana
  MAX_DRAWDOWN_PCT:       8,    // 8% acumulado
  MAX_CONSECUTIVE_LOSSES: 3,    // 3 perdas seguidas
  MAX_TRADES_PER_DAY:     5,    // 5 trades/dia
  PAUSE_DURATION_HOURS:   4,    // 4h de pausa após losses
  MIN_SCORE_ENTRY:        75,   // Score mínimo para entrar
  MAX_MARGIN_PCT_PER_TRADE: 10, // Máximo de 10% do saldo por trade
};

/**
 * Carrega as configurações de risco do banco de dados
 */
export async function loadConfig() {
  operationalState.configLoaded = false;
  try {
    const saved = await Settings.findOne({ key: 'risk_config' });
    if (saved && saved.value) {
      CONFIG = { ...CONFIG, ...saved.value };
      logger.info('🛡️ [RISK-GUARD] Configurações de risco carregadas do banco.');
    } else {
      // Fallback para ENV se não houver no banco
      CONFIG.DAILY_LOSS_LIMIT_PCT = parseFloat(process.env.DAILY_LOSS_LIMIT_PCT || '3');
      CONFIG.MAX_CONSECUTIVE_LOSSES = parseInt(process.env.MAX_CONSECUTIVE_LOSSES || '3');
      CONFIG.MAX_TRADES_PER_DAY = parseInt(process.env.MAX_TRADES_PER_DAY || '5');
    }

    // --- HARD LIMITS (Segurança de Produção) ---
    // NUNCA permitir que o sistema perca mais que 10% no dia ou 20% na semana
    CONFIG.DAILY_LOSS_LIMIT_PCT = Math.min(CONFIG.DAILY_LOSS_LIMIT_PCT || 3, 10);
    CONFIG.WEEKLY_LOSS_LIMIT_PCT = Math.min(CONFIG.WEEKLY_LOSS_LIMIT_PCT || 8, 20);
    for (const key of ['DAILY_LOSS_LIMIT_PCT', 'WEEKLY_LOSS_LIMIT_PCT', 'MAX_CONSECUTIVE_LOSSES',
      'MAX_TRADES_PER_DAY', 'PAUSE_DURATION_HOURS', 'MAX_MARGIN_PCT_PER_TRADE']) {
      if (!Number.isFinite(Number(CONFIG[key])) || Number(CONFIG[key]) <= 0) throw new Error('RISK_CONFIG_UNVERIFIED');
    }

    operationalState.configLoaded = true;
    operationalState.lastConfigLoadAt = Date.now();
    operationalState.lastError = null;
  } catch (err) {
    operationalState.lastError = err.message;
    logger.error('❌ [RISK-GUARD] Erro ao carregar config:', err.message);
  }
}

// ── Estado em memória (reset diário) ──────────────────
function getISOWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return `${d.getUTCFullYear()}-W${Math.ceil((((d - yearStart) / 86400000) + 1) / 7)}`;
}

function createRiskState() {
  return {
  dailyPnl:         0,
  dailyTrades:      0,
  weeklyPnl:        0,
  weeklyCircuitBroken: false,
  consecutiveLosses: 0,
  circuitBroken:    false,
  pauseUntil:       null,
  lastResetDate:    new Date().toISOString().split('T')[0], // 'YYYY-MM-DD'
  lastResetWeek:    getISOWeek(),
  accountBalance:   0, // atualizado pelo executor
  };
}

let state = createRiskState();
const scopedStates = new Map();

export function getRiskScopeKey(context = {}) {
  const executionScope = String(context.executionScope || 'LEGACY_GLOBAL').toUpperCase();
  const userId = context.userId ? String(context.userId) : null;
  const exchangeAccountId = context.exchangeAccountId ? String(context.exchangeAccountId) : null;
  const marketType = String(context.marketType || 'futures').toLowerCase();
  const mode = String(context.mode || 'REAL').toUpperCase();
  const exchange = String(context.exchange || 'binance').toLowerCase();

  if (executionScope === 'LEGACY_GLOBAL' && !userId && !exchangeAccountId) {
    return 'LEGACY_GLOBAL';
  }

  return [
    executionScope,
    userId || 'anonymous',
    exchangeAccountId || 'default',
    exchange,
    marketType,
    mode
  ].join(':');
}

function getRiskState(context = {}) {
  const scopeKey = getRiskScopeKey(context);
  if (scopeKey === 'LEGACY_GLOBAL') return state;
  if (!scopedStates.has(scopeKey)) scopedStates.set(scopeKey, createRiskState());
  return scopedStates.get(scopeKey);
}

let operationalState = {
  configLoaded: false,
  databaseInitialized: false,
  lastConfigLoadAt: null,
  lastDatabaseInitAt: null,
  lastError: null,
};

// ── Reset diário automático ────────────────────────────
function checkDailyReset(targetState = state) {
  const today = new Date().toISOString().split('T')[0];
  if (today !== targetState.lastResetDate) {
    logger.info(`[RISK-GUARD] 🔄 Novo dia detectado. Resetando contadores diários...`);
    targetState.dailyPnl         = 0;
    targetState.dailyTrades      = 0;
    targetState.consecutiveLosses = 0;
    targetState.circuitBroken    = false;
    targetState.pauseUntil       = null;
    targetState.lastResetDate    = today;
  }
  // Reset semanal
  const currentWeek = getISOWeek();
  if (currentWeek !== targetState.lastResetWeek) {
    logger.info(`[RISK-GUARD] 🔄 Nova semana detectada (${currentWeek}). Resetando PnL semanal...`);
    targetState.weeklyPnl = 0;
    targetState.weeklyCircuitBroken = false;
    targetState.lastResetWeek = currentWeek;
  }
}

// ── API Pública ────────────────────────────────────────

/**
 * Atualiza o saldo da conta (chamado pelo executor após sync)
 */
export function updateAccountBalance(balance, context = {}) {
  const targetState = getRiskState(context);
  targetState.accountBalance = balance;
}

/**
 * Registra o resultado de um trade fechado
 * @param {number} pnl - PnL real em USDT
 * @param {boolean} isWin
 */
export async function reportTradeResult(pnl, isWin, context = {}) {
  const targetState = getRiskState(context);
  checkDailyReset(targetState);

  targetState.dailyPnl += pnl;
  targetState.weeklyPnl += pnl;
  targetState.dailyTrades++;

  if (isWin) {
    targetState.consecutiveLosses = 0; // Resetar contador de perdas seguidas
  } else {
    targetState.consecutiveLosses++;
  }

  logger.info(`[RISK-GUARD] PnL do dia: $${targetState.dailyPnl.toFixed(2)} | PnL semanal: $${targetState.weeklyPnl.toFixed(2)} | Trades: ${targetState.dailyTrades} | Losses seguidos: ${targetState.consecutiveLosses}`);

  await evaluateRisk(targetState);
}

/**
 * Verifica se o bot pode abrir um novo trade
 * @returns {{ allowed: boolean, reason: string }}
 */
export function canTrade(context = {}) {
  if (!operationalState.configLoaded || !operationalState.databaseInitialized || operationalState.lastError) {
    return { allowed: false, reason: 'Estado de risco nao confirmado.', code: 'RISK_STATE_UNVERIFIED' };
  }
  // Global REAL recovery does not restore a separate Gate Testnet account ledger.
  if (['gate', 'gateio'].includes(String(context.exchange || '').toLowerCase().trim()) &&
      String(context.mode || '').toUpperCase().trim() === 'TEST') {
    return { allowed: false, reason: 'Historico de risco da conta Gate demo ainda nao reconciliado.', code: 'GATE_DEMO_RISK_NOT_RECOVERED' };
  }
  const targetState = getRiskState(context);
  checkDailyReset(targetState);

  // 1. Circuit breaker diário ativado
  if (targetState.circuitBroken) {
    return { allowed: false, reason: `Circuit breaker DIARIO ativo. PnL do dia: $${targetState.dailyPnl.toFixed(2)}` };
  }

  // 1b. Circuit breaker semanal ativado
  if (targetState.weeklyCircuitBroken) {
    return { allowed: false, reason: `Circuit breaker SEMANAL ativo. PnL da semana: $${targetState.weeklyPnl.toFixed(2)}` };
  }

  // 2. Em pausa por losses consecutivos
  if (targetState.pauseUntil && Date.now() < targetState.pauseUntil) {
    const resumeTime = new Date(targetState.pauseUntil).toLocaleTimeString('pt-BR');
    return { allowed: false, reason: `⏸️ Pausa ativa até ${resumeTime} (${CONFIG.MAX_CONSECUTIVE_LOSSES} losses seguidos)` };
  } else if (targetState.pauseUntil && Date.now() >= targetState.pauseUntil) {
    targetState.pauseUntil = null; // Pausa expirou
    logger.info('[RISK-GUARD] ✅ Pausa encerrada. Bot retomando operações.');
  }

  // 3. Limite diário de trades
  if (targetState.dailyTrades >= CONFIG.MAX_TRADES_PER_DAY) {
    return { allowed: false, reason: `📊 Limite diário de ${CONFIG.MAX_TRADES_PER_DAY} trades atingido.` };
  }

  // 4. Filtro Horário de Risco (Bloqueia entradas diretas em horas sistematicamente perdedoras de produção)
  if (process.env.NODE_ENV !== 'test') {
    const timeBlock = getEntryTimeRiskBlock();
    if (timeBlock) return { allowed: false, reason: timeBlock.reason, code: timeBlock.code };
  }

  return { allowed: true, reason: 'OK' };
}

/**
 * Avalia o risco e ativa circuit breakers conforme necessário
 */
async function evaluateRisk(targetState = state) {
  const lossLimitUSD = targetState.accountBalance > 0
    ? (targetState.accountBalance * CONFIG.DAILY_LOSS_LIMIT_PCT / 100)
    : 50; // Fallback conservador: $50 se sem saldo

  // ── 1. Daily Loss Limit ──
  if (targetState.dailyPnl < 0 && Math.abs(targetState.dailyPnl) >= lossLimitUSD) {
    if (!targetState.circuitBroken) {
      targetState.circuitBroken = true;
      logger.error(`[RISK-GUARD] 🚨 CIRCUIT BREAKER DIÁRIO ATIVADO! Perda do dia: $${Math.abs(targetState.dailyPnl).toFixed(2)} | Limite: $${lossLimitUSD.toFixed(2)}`);
      await telegramService.notifyCircuitBreaker({
        dailyLoss: targetState.dailyPnl,
        limitPct: CONFIG.DAILY_LOSS_LIMIT_PCT,
      });
    }
    return;
  }

  // ── 1b. Weekly Loss Limit ──
  const weeklyLimitUSD = targetState.accountBalance > 0
    ? (targetState.accountBalance * CONFIG.WEEKLY_LOSS_LIMIT_PCT / 100)
    : 100; // Fallback conservador
  if (targetState.weeklyPnl < 0 && Math.abs(targetState.weeklyPnl) >= weeklyLimitUSD) {
    if (!targetState.weeklyCircuitBroken) {
      targetState.weeklyCircuitBroken = true;
      logger.error(`[RISK-GUARD] 🚨 CIRCUIT BREAKER SEMANAL ATIVADO! Perda da semana: $${Math.abs(targetState.weeklyPnl).toFixed(2)} | Limite: $${weeklyLimitUSD.toFixed(2)}`);
      await telegramService.sendMessage(
        `🚨 <b>Circuit Breaker SEMANAL — NEXUS</b>\n\n` +
        `Perda semanal de $${Math.abs(targetState.weeklyPnl).toFixed(2)} atingiu o limite de ${CONFIG.WEEKLY_LOSS_LIMIT_PCT}%.\n` +
        `Bot pausado até a próxima semana ou reset manual.`
      );
    }
    return;
  }

  // ── 2. Consecutive Losses Pause ──
  if (targetState.consecutiveLosses >= CONFIG.MAX_CONSECUTIVE_LOSSES && !targetState.pauseUntil) {
    targetState.pauseUntil = Date.now() + (CONFIG.PAUSE_DURATION_HOURS * 60 * 60 * 1000);
    const resumeTime = new Date(targetState.pauseUntil).toLocaleTimeString('pt-BR');
    logger.warn(`[RISK-GUARD] ⏸️ ${CONFIG.MAX_CONSECUTIVE_LOSSES} losses seguidos. Pausando por ${CONFIG.PAUSE_DURATION_HOURS}h. Retoma às ${resumeTime}`);
    await telegramService.sendMessage(
      `⏸️ <b>Pausa Automática — NEXUS</b>\n\n` +
      `${CONFIG.MAX_CONSECUTIVE_LOSSES} perdas consecutivas detectadas.\n` +
      `Bot pausado por ${CONFIG.PAUSE_DURATION_HOURS} horas para evitar overtrading em mercado desfavorável.\n` +
      `▶️ Retoma às: <b>${resumeTime}</b>`
    );
  }
}

/**
 * Retorna o status atual do Risk Guard (para o dashboard)
 */
export function getRiskStatus() {
  checkDailyReset();
  
  const pnlPercentage = state.accountBalance > 0 
    ? (state.dailyPnl / state.accountBalance) * 100 
    : 0;

  const isPaused = Boolean(state.circuitBroken || state.weeklyCircuitBroken || (state.pauseUntil && Date.now() < state.pauseUntil));
  let pauseReason = 'OK';
  if (state.circuitBroken) pauseReason = 'Limite de perda diária atingido.';
  else if (state.weeklyCircuitBroken) pauseReason = 'Limite de perda semanal atingido.';
  else if (state.pauseUntil && Date.now() < state.pauseUntil) pauseReason = 'Pausa por perdas consecutivas.';

  return {
    dailyPnl:           state.dailyPnl,
    weeklyPnl:          state.weeklyPnl,
    pnlPercentage:      pnlPercentage,
    consecutiveLosses:  state.consecutiveLosses,
    tradesToday:        state.dailyTrades,
    isPaused,
    pauseReason,
    resumeTime:         state.pauseUntil ? new Date(state.pauseUntil).toLocaleTimeString('pt-BR') : null,
    limits: {
      dailyLossLimitPct:    CONFIG.DAILY_LOSS_LIMIT_PCT,
      weeklyLossLimitPct:   CONFIG.WEEKLY_LOSS_LIMIT_PCT,
      maxConsecutiveLosses: CONFIG.MAX_CONSECUTIVE_LOSSES,
      maxTradesPerDay:      CONFIG.MAX_TRADES_PER_DAY,
      leverage:             CONFIG.leverage || 3,
      maxConcurrentTrades:  CONFIG.maxConcurrentTrades || 2,
      MIN_SCORE_ENTRY:      CONFIG.MIN_SCORE_ENTRY || 85,
      maxMarginPctPerTrade: CONFIG.MAX_MARGIN_PCT_PER_TRADE || 10,
      marginType:           CONFIG.marginType || 'ISOLATED',
    },
    accountBalance:     state.accountBalance,
    lossLimitUSD: state.accountBalance > 0
      ? (state.accountBalance * CONFIG.DAILY_LOSS_LIMIT_PCT / 100).toFixed(2)
      : 'N/A',
    weeklyLossLimitUSD: state.accountBalance > 0
      ? (state.accountBalance * CONFIG.WEEKLY_LOSS_LIMIT_PCT / 100).toFixed(2)
      : 'N/A',
  };
}

export function getOperationalStatus() {
  const tradeCheck = canTrade();
  return {
    configLoaded: operationalState.configLoaded,
    databaseInitialized: operationalState.databaseInitialized,
    ready: operationalState.configLoaded && operationalState.databaseInitialized,
    lastConfigLoadAt: operationalState.lastConfigLoadAt,
    lastDatabaseInitAt: operationalState.lastDatabaseInitAt,
    lastError: operationalState.lastError,
    canTrade: tradeCheck.allowed,
    tradeBlockReason: tradeCheck.reason,
    risk: getRiskStatus()
  };
}

/**
 * Reseta o circuit breaker manualmente (pelo painel admin)
 */
export async function resetCircuitBreaker() {
  state.circuitBroken     = false;
  state.weeklyCircuitBroken = false;
  state.consecutiveLosses = 0;
  state.pauseUntil        = null;
  logger.info('[RISK-GUARD] 🔓 Circuit Breaker (diário + semanal) resetado manualmente.');
  await telegramService.sendMessage('🔓 <b>Circuit Breaker Resetado</b>\n\nO bot foi reativado manualmente pelo administrador (diário + semanal).');
}

/**
 * Carrega o PnL real do dia a partir do MongoDB (recovery após restart)
 */
export async function initFromDatabase() {
  operationalState.databaseInitialized = false;
  try {
    checkDailyReset();
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const recoverable = {
      status: 'CLOSED',
      mode: 'REAL',
      isManual: { $ne: true }
    };
    const todayTrades = await Trade.find({ ...recoverable, closedAt: { $gte: startOfDay } });

    state.dailyPnl    = todayTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    state.dailyTrades = todayTrades.length;

    // Recalcular PnL semanal a partir de segunda-feira UTC às 00:00
    const startOfWeek = new Date();
    const day = startOfWeek.getUTCDay();
    const diff = startOfWeek.getUTCDate() - (day === 0 ? 6 : day - 1);
    startOfWeek.setUTCDate(diff);
    startOfWeek.setUTCHours(0, 0, 0, 0);

    const weeklyTrades = await Trade.find({ ...recoverable, closedAt: { $gte: startOfWeek } });
    if (weeklyTrades.some(trade => trade.pnlReliable !== true || !Number.isFinite(trade.pnl))) {
      throw new Error('RISK_LEDGER_UNRECONCILED');
    }
    state.weeklyPnl = weeklyTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);

    // Verificar losses consecutivos nas últimas trades
    const recentTrades = [...todayTrades].sort((a, b) => new Date(b.closedAt) - new Date(a.closedAt)).slice(0, 10);
    let consecutiveLosses = 0;
    for (const t of recentTrades) {
      if ((t.pnl || 0) < 0) consecutiveLosses++;
      else break;
    }
    state.consecutiveLosses = consecutiveLosses;

    logger.info(`[RISK-GUARD] ✅ Inicializado do banco. PnL hoje: $${state.dailyPnl.toFixed(2)} | PnL semana: $${state.weeklyPnl.toFixed(2)} | Trades hoje: ${state.dailyTrades} | Losses seguidos: ${state.consecutiveLosses}`);

    // Re-avaliar risco (pode reativar circuit breaker se necessário)
    await evaluateRisk();
    operationalState.databaseInitialized = true;
    operationalState.lastDatabaseInitAt = Date.now();
    operationalState.lastError = null;
  } catch (err) {
    operationalState.lastError = err.message;
    logger.warn(`[RISK-GUARD] Falha ao carregar dados do banco: ${err.message}`);
  }
}

export const riskGuard = {
  canTrade,
  updateAccountBalance,
  reportTradeResult,
  getRiskStatus,
  getOperationalStatus,
  resetCircuitBreaker,
  initFromDatabase,
  loadConfig,
  getRiskScopeKey,
  getConfig: () => CONFIG
};
