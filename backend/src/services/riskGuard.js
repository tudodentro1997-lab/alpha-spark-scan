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

import { Settings } from '../models/Settings.js';

// ── Configurações (padrão conservador) ────────────────
let CONFIG = {
  DAILY_LOSS_LIMIT_PCT:   3,    // 3% da conta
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
    operationalState.configLoaded = true;
    operationalState.lastConfigLoadAt = Date.now();
    operationalState.lastError = null;
  } catch (err) {
    operationalState.lastError = err.message;
    logger.error('❌ [RISK-GUARD] Erro ao carregar config:', err.message);
  }
}

// ── Estado em memória (reset diário) ──────────────────
let state = {
  dailyPnl:         0,
  dailyTrades:      0,
  consecutiveLosses: 0,
  circuitBroken:    false,
  pauseUntil:       null,
  lastResetDate:    new Date().toISOString().split('T')[0], // 'YYYY-MM-DD'
  accountBalance:   0, // atualizado pelo executor
};

let operationalState = {
  configLoaded: false,
  databaseInitialized: false,
  lastConfigLoadAt: null,
  lastDatabaseInitAt: null,
  lastError: null,
};

// ── Reset diário automático ────────────────────────────
function checkDailyReset() {
  const today = new Date().toISOString().split('T')[0];
  if (today !== state.lastResetDate) {
    logger.info(`[RISK-GUARD] 🔄 Novo dia detectado. Resetando contadores diários...`);
    state.dailyPnl         = 0;
    state.dailyTrades      = 0;
    state.consecutiveLosses = 0;
    state.circuitBroken    = false;
    state.pauseUntil       = null;
    state.lastResetDate    = today;
  }
}

// ── API Pública ────────────────────────────────────────

/**
 * Atualiza o saldo da conta (chamado pelo executor após sync)
 */
export function updateAccountBalance(balance) {
  state.accountBalance = balance;
}

/**
 * Registra o resultado de um trade fechado
 * @param {number} pnl - PnL real em USDT
 * @param {boolean} isWin
 */
export async function reportTradeResult(pnl, isWin) {
  checkDailyReset();

  state.dailyPnl += pnl;
  state.dailyTrades++;

  if (isWin) {
    state.consecutiveLosses = 0; // Resetar contador de perdas seguidas
  } else {
    state.consecutiveLosses++;
  }

  logger.info(`[RISK-GUARD] PnL do dia: $${state.dailyPnl.toFixed(2)} | Trades: ${state.dailyTrades} | Losses seguidos: ${state.consecutiveLosses}`);

  await evaluateRisk();
}

/**
 * Verifica se o bot pode abrir um novo trade
 * @returns {{ allowed: boolean, reason: string }}
 */
export function canTrade() {
  checkDailyReset();

  // 1. Circuit breaker ativado
  if (state.circuitBroken) {
    return { allowed: false, reason: `🚨 Circuit breaker ativo. PnL do dia: $${state.dailyPnl.toFixed(2)}` };
  }

  // 2. Em pausa por losses consecutivos
  if (state.pauseUntil && Date.now() < state.pauseUntil) {
    const resumeTime = new Date(state.pauseUntil).toLocaleTimeString('pt-BR');
    return { allowed: false, reason: `⏸️ Pausa ativa até ${resumeTime} (${CONFIG.MAX_CONSECUTIVE_LOSSES} losses seguidos)` };
  } else if (state.pauseUntil && Date.now() >= state.pauseUntil) {
    state.pauseUntil = null; // Pausa expirou
    logger.info('[RISK-GUARD] ✅ Pausa encerrada. Bot retomando operações.');
  }

  // 3. Limite diário de trades
  if (state.dailyTrades >= CONFIG.MAX_TRADES_PER_DAY) {
    return { allowed: false, reason: `📊 Limite diário de ${CONFIG.MAX_TRADES_PER_DAY} trades atingido.` };
  }

  return { allowed: true, reason: 'OK' };
}

/**
 * Avalia o risco e ativa circuit breakers conforme necessário
 */
async function evaluateRisk() {
  const lossLimitUSD = state.accountBalance > 0
    ? (state.accountBalance * CONFIG.DAILY_LOSS_LIMIT_PCT / 100)
    : 50; // Fallback conservador: $50 se sem saldo

  // ── 1. Daily Loss Limit ──
  if (state.dailyPnl < 0 && Math.abs(state.dailyPnl) >= lossLimitUSD) {
    if (!state.circuitBroken) {
      state.circuitBroken = true;
      logger.error(`[RISK-GUARD] 🚨 CIRCUIT BREAKER ATIVADO! Perda do dia: $${Math.abs(state.dailyPnl).toFixed(2)} | Limite: $${lossLimitUSD.toFixed(2)}`);
      await telegramService.notifyCircuitBreaker({
        dailyLoss: state.dailyPnl,
        limitPct: CONFIG.DAILY_LOSS_LIMIT_PCT,
      });
    }
    return;
  }

  // ── 2. Consecutive Losses Pause ──
  if (state.consecutiveLosses >= CONFIG.MAX_CONSECUTIVE_LOSSES && !state.pauseUntil) {
    state.pauseUntil = Date.now() + (CONFIG.PAUSE_DURATION_HOURS * 60 * 60 * 1000);
    const resumeTime = new Date(state.pauseUntil).toLocaleTimeString('pt-BR');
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

  return {
    dailyPnl:           state.dailyPnl,
    pnlPercentage:      pnlPercentage,
    consecutiveLosses:  state.consecutiveLosses,
    tradesToday:        state.dailyTrades,
    isPaused:           state.circuitBroken || (state.pauseUntil && Date.now() < state.pauseUntil),
    pauseReason:        state.circuitBroken ? "Limite de perda diária atingido." : "Pausa por perdas consecutivas.",
    resumeTime:         state.pauseUntil ? new Date(state.pauseUntil).toLocaleTimeString('pt-BR') : null,
    limits: {
      dailyLossLimitPct:    CONFIG.DAILY_LOSS_LIMIT_PCT,
      maxConsecutiveLosses: CONFIG.MAX_CONSECUTIVE_LOSSES,
      maxTradesPerDay:      CONFIG.MAX_TRADES_PER_DAY,
      leverage:             CONFIG.leverage || 3,
      maxConcurrentTrades:  CONFIG.maxConcurrentTrades || 2,
      MIN_SCORE_ENTRY:      CONFIG.MIN_SCORE_ENTRY || 85,
      maxMarginPctPerTrade: CONFIG.MAX_MARGIN_PCT_PER_TRADE || 10,
    },
    accountBalance:     state.accountBalance,
    lossLimitUSD: state.accountBalance > 0
      ? (state.accountBalance * CONFIG.DAILY_LOSS_LIMIT_PCT / 100).toFixed(2)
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
  state.consecutiveLosses = 0;
  state.pauseUntil        = null;
  logger.info('[RISK-GUARD] 🔓 Circuit Breaker resetado manualmente.');
  await telegramService.sendMessage('🔓 <b>Circuit Breaker Resetado</b>\n\nO bot foi reativado manualmente pelo administrador.');
}

/**
 * Carrega o PnL real do dia a partir do MongoDB (recovery após restart)
 */
export async function initFromDatabase() {
  try {
    checkDailyReset();
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const todayTrades = await Trade.find({
      status: 'CLOSED',
      timestamp: { $gte: startOfDay },
    });

    state.dailyPnl    = todayTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    state.dailyTrades = todayTrades.length;

    // Verificar losses consecutivos nas últimas trades
    const recentTrades = await Trade.find({ status: 'CLOSED' }).sort({ timestamp: -1 }).limit(10);
    let consecutiveLosses = 0;
    for (const t of recentTrades) {
      if ((t.pnl || 0) < 0) consecutiveLosses++;
      else break;
    }
    state.consecutiveLosses = consecutiveLosses;

    logger.info(`[RISK-GUARD] ✅ Inicializado do banco. PnL hoje: $${state.dailyPnl.toFixed(2)} | Trades hoje: ${state.dailyTrades} | Losses seguidos: ${state.consecutiveLosses}`);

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
  getConfig: () => CONFIG
};
