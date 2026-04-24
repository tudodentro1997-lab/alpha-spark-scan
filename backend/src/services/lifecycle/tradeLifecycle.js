import crypto from 'node:crypto';

/**
 * @typedef {'LONG' | 'SHORT'} TradeDirection
 * @typedef {'WAITING' | 'ACTIVE' | 'PROTECTED' | 'TRAILING' | 'CLOSED'} TradeState
 * @typedef {'structural' | 'trend_fallback'} TpSource
 * 
 * @typedef {Object} TradeLifecycle
 * @property {string} id
 * @property {TradeDirection} direction
 * @property {number} entry
 * @property {number} stopLoss
 * @property {number[]} takeProfits
 * @property {boolean[]} partialsExecuted
 * @property {TradeState} state
 * @property {number} risk
 * @property {number} reward
 * @property {TpSource} tpSource
 * @property {string[]} logs
 * @property {number} createdAt
 * @property {number} updatedAt
 */

export const LIFECYCLE_CONFIG = {
  riskPerTrade: 0.02, // 2%
  breakEvenTrigger: 1.0, // 1R
  trailingTrigger: 2.0, // 2R
  partialLevels: [0.5, 1.5, 3.0], // in R
};

/**
 * Módulo 1 — initTrade
 * Inicializa um trade novo.
 * @param {Object} params
 * @param {TradeDirection} params.direction
 * @param {number} params.entry
 * @param {number} params.stopLoss
 * @param {number[]} params.takeProfits
 * @param {TpSource} params.tpSource
 * @returns {TradeLifecycle}
 */
export function initTrade({ direction, entry, stopLoss, takeProfits, tpSource }) {
  if (!takeProfits || takeProfits.length === 0) {
    throw new Error('takeProfits array cannot be empty');
  }

  const risk = Math.abs(entry - stopLoss);
  if (risk <= 0) {
    throw new Error('Risk must be greater than 0');
  }

  const finalTP = takeProfits[takeProfits.length - 1];
  const reward = Math.abs(finalTP - entry);

  const now = Date.now();

  return {
    id: crypto.randomUUID(),
    direction,
    entry,
    stopLoss,
    takeProfits,
    partialsExecuted: new Array(LIFECYCLE_CONFIG.partialLevels.length).fill(false),
    state: 'WAITING',
    risk,
    reward,
    tpSource,
    logs: [`[${new Date(now).toISOString()}] Trade initialized as WAITING`],
    createdAt: now,
    updatedAt: now
  };
}

/**
 * Helper para clonar e atualizar
 */
const updateState = (trade, updates, logMessage) => {
  const now = Date.now();
  return {
    ...trade,
    ...updates,
    logs: logMessage ? [...trade.logs, `[${new Date(now).toISOString()}] ${logMessage}`] : trade.logs,
    updatedAt: now
  };
};

/**
 * Módulo 2 — activateTrade
 * @param {TradeLifecycle} trade 
 * @param {number} currentPrice 
 * @returns {TradeLifecycle}
 */
export function activateTrade(trade, currentPrice) {
  if (trade.state !== 'WAITING') return trade;

  const isTriggered = 
    trade.direction === 'LONG' ? currentPrice >= trade.entry : currentPrice <= trade.entry;

  if (isTriggered) {
    return updateState(trade, { state: 'ACTIVE' }, `Trade activated at price ${currentPrice}`);
  }

  return trade;
}

/**
 * Módulo 3 — applyBreakEven
 * @param {TradeLifecycle} trade 
 * @param {number} currentPrice 
 * @returns {TradeLifecycle}
 */
export function applyBreakEven(trade, currentPrice) {
  if (trade.state !== 'ACTIVE') return trade;

  const favorableMove = trade.direction === 'LONG'
    ? currentPrice - trade.entry
    : trade.entry - currentPrice;

  if (favorableMove >= trade.risk * LIFECYCLE_CONFIG.breakEvenTrigger) {
    return updateState(
      trade, 
      { state: 'PROTECTED', stopLoss: trade.entry }, 
      `Break-even triggered at ${currentPrice}. SL moved to entry (${trade.entry})`
    );
  }

  return trade;
}

/**
 * Módulo 4 — applyTrailing
 * @param {TradeLifecycle} trade 
 * @param {Object} marketData 
 * @param {number} marketData.currentPrice
 * @param {number} marketData.newHigherLow
 * @param {number} marketData.newLowerHigh
 * @returns {TradeLifecycle}
 */
export function applyTrailing(trade, { currentPrice, newHigherLow, newLowerHigh }) {
  if (trade.state !== 'PROTECTED' && trade.state !== 'TRAILING') return trade;

  // Só podemos aplicar trailing se o preço estiver a favor o suficiente
  const favorableMove = trade.direction === 'LONG'
    ? currentPrice - trade.entry
    : trade.entry - currentPrice;

  // Pode requerer um gatilho de ativação, mas o prompt não bloqueou, 
  // assumindo que se temos newHigherLow e estamos na direção, aplicamos se for melhor.

  if (trade.direction === 'LONG' && newHigherLow && newHigherLow > trade.stopLoss) {
    return updateState(
      trade,
      { state: 'TRAILING', stopLoss: newHigherLow },
      `Trailing SL moved up to ${newHigherLow}`
    );
  }

  if (trade.direction === 'SHORT' && newLowerHigh && newLowerHigh < trade.stopLoss) {
    // Para short, o SL diminui (desce) a favor do trade. Ex: entry 100, SL era 105. novo SL 102. (102 < 105) -> válido
    // Atenção: se SL era 100 (breakeven), e newLowerHigh é 95, move pra 95.
    // Mas note que no caso do SHORT, se o SL inicial era 0, algo está errado, mas validamos risk > 0.
    // Se o stop for 0 (inexistente), `trade.stopLoss` lidará.
    return updateState(
      trade,
      { state: 'TRAILING', stopLoss: newLowerHigh },
      `Trailing SL moved down to ${newLowerHigh}`
    );
  }

  return trade;
}

/**
 * Módulo 5 — handlePartials
 * @param {TradeLifecycle} trade 
 * @param {number} currentPrice 
 * @returns {TradeLifecycle}
 */
export function handlePartials(trade, currentPrice) {
  if (trade.state === 'WAITING' || trade.state === 'CLOSED') return trade;

  let newTrade = trade;

  for (let i = 0; i < LIFECYCLE_CONFIG.partialLevels.length; i++) {
    if (newTrade.partialsExecuted[i] === false) {
      const target = newTrade.direction === 'LONG'
        ? newTrade.entry + (newTrade.risk * LIFECYCLE_CONFIG.partialLevels[i])
        : newTrade.entry - (newTrade.risk * LIFECYCLE_CONFIG.partialLevels[i]);

      const hit = newTrade.direction === 'LONG' ? currentPrice >= target : currentPrice <= target;

      if (hit) {
        const updatedPartials = [...newTrade.partialsExecuted];
        updatedPartials[i] = true;
        
        newTrade = updateState(
          newTrade,
          { partialsExecuted: updatedPartials },
          `Partial hit at ${currentPrice} for level ${LIFECYCLE_CONFIG.partialLevels[i]}R`
        );
      }
    }
  }

  return newTrade;
}

/**
 * Módulo 6 — checkExit
 * @param {TradeLifecycle} trade 
 * @param {number} currentPrice 
 * @returns {TradeLifecycle}
 */
export function checkExit(trade, currentPrice) {
  if (trade.state === 'WAITING' || trade.state === 'CLOSED') return trade;

  // Stop Loss (Dinâmico ou Fixo)
  const stopped = trade.direction === 'LONG'
    ? currentPrice <= trade.stopLoss
    : currentPrice >= trade.stopLoss;

  if (stopped) {
    return updateState(
      trade,
      { state: 'CLOSED' },
      `Stop Loss atingido em ${currentPrice}`
    );
  }

  // Take Profit final (último da lista)
  const finalTP = trade.takeProfits[trade.takeProfits.length - 1];
  const tpHit = trade.direction === 'LONG'
    ? currentPrice >= finalTP
    : currentPrice <= finalTP;

  if (tpHit) {
    return updateState(
      trade,
      { state: 'CLOSED' },
      `Take Profit final atingido em ${currentPrice}`
    );
  }

  return trade;
}

/**
 * Loop Principal
 * @param {TradeLifecycle} trade 
 * @param {Object} marketData 
 * @param {number} marketData.currentPrice
 * @param {number} [marketData.newHigherLow]
 * @param {number} [marketData.newLowerHigh]
 * @returns {TradeLifecycle}
 */
export function updateTrade(trade, marketData) {
  if (trade.state === 'CLOSED') return trade;

  const currentPrice = marketData.currentPrice;

  let currentTrade = trade;
  currentTrade = activateTrade(currentTrade, currentPrice);
  currentTrade = applyBreakEven(currentTrade, currentPrice);
  currentTrade = applyTrailing(currentTrade, marketData);
  currentTrade = handlePartials(currentTrade, currentPrice);
  currentTrade = checkExit(currentTrade, currentPrice);

  return currentTrade;
}
