import logger from '../utils/logger.js';
import { binanceExecutor } from './binanceExecutor.js';
import { isTrendContinuationContext } from './analysis/tradeContextClassifier.js';
import { isObservationOnly } from './exchange/observationExecutionLock.js';

const DEFAULT_ADD_ON_CONFIG = {
  enabled: true,
  maxLayers: 2,
  firstLayerMultiplier: 0.30,
  secondLayerMultiplier: 0.45,
  maxTotalMultiplier: 1.0,
  minSecondsBetweenAddOns: 4 * 60,
  minRForFirst: 0.35,
  maxRForFirst: 1.25,
  minRForSecond: 0.75,
  maxRForSecond: 1.9,
  minContinuationProbabilityFirst: 72,
  minContinuationProbabilitySecond: 78,
  minContinuationConfirmationsFirst: 3,
  minContinuationConfirmationsSecond: 4,
  minStructuralConfirmations: 1,
  maxReversalProbability: 44,
  maxRiskBudgetMultiplier: 1.05
};

function numberOr(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function mergeConfig(config = {}) {
  return {
    ...DEFAULT_ADD_ON_CONFIG,
    ...(config.addOn || {}),
    ...(config.positionAddOn || {})
  };
}

function normalizeType(value = '') {
  return String(value || '').toUpperCase();
}

function normalizeMarketType(value = 'futures') {
  return String(value || 'futures').toLowerCase() === 'spot' ? 'spot' : 'futures';
}

function getExistingLayers(trade = {}) {
  const layers = trade.monitor?.addOns?.layers;
  return Array.isArray(layers) ? layers : [];
}

function getInitialRiskDistance(trade = {}) {
  const entry = numberOr(trade.actualEntryPrice || trade.entryPrice);
  const initialRisk = numberOr(trade.initialRiskDistance || trade.riskUnitPrice);
  if (entry > 0 && initialRisk > entry * 0.0002) return initialRisk;

  const initialStop = numberOr(trade.initialStopLoss);
  if (entry > 0 && initialStop > 0) return Math.abs(entry - initialStop);

  const stop = numberOr(trade.stopLoss);
  if (entry > 0 && stop > 0) return Math.abs(entry - stop);
  return 0;
}

function getDirectionalRisk(type, entry, stop) {
  if (type === 'LONG') return Math.max(0, entry - stop);
  if (type === 'SHORT') return Math.max(0, stop - entry);
  return 0;
}

function getCurrentMultiplier(trade = {}) {
  const multiplier = numberOr(trade.positionSizeMultiplier, 1);
  return clamp(multiplier > 0 ? multiplier : 1, 0.05, 1.5);
}

function getFullSizeAmount(trade = {}) {
  const amount = numberOr(trade.amount || trade.remainingAmount);
  const multiplier = getCurrentMultiplier(trade);
  if (!(amount > 0) || !(multiplier > 0)) return 0;
  return amount / multiplier;
}

function buildRiskSnapshot(trade = {}, addMultiplier = 0, fillPrice = 0) {
  const type = normalizeType(trade.type);
  const currentAmount = numberOr(trade.amount || trade.remainingAmount);
  const currentEntry = numberOr(trade.actualEntryPrice || trade.entryPrice);
  const stop = numberOr(trade.stopLoss);
  const fullAmount = getFullSizeAmount(trade);
  const addAmount = fullAmount * addMultiplier;
  const totalAmount = currentAmount + addAmount;
  const averageEntry = totalAmount > 0
    ? ((currentEntry * currentAmount) + (fillPrice * addAmount)) / totalAmount
    : currentEntry;

  const initialRiskDistance = getInitialRiskDistance(trade);
  const fullRiskBudget = initialRiskDistance * fullAmount;
  const totalRisk = getDirectionalRisk(type, averageEntry, stop) * totalAmount;

  return {
    currentAmount,
    currentEntry,
    stop,
    fullAmount,
    addAmount,
    totalAmount,
    averageEntry,
    initialRiskDistance,
    fullRiskBudget,
    totalRisk
  };
}

function getAddOnBlocker(trade = {}, assessment = {}, config = DEFAULT_ADD_ON_CONFIG) {
  const type = normalizeType(trade.type);
  const marketType = normalizeMarketType(trade.marketType || trade.tradeContext?.marketType);

  if (!config.enabled) return 'ADD_ON_DISABLED';
  if (normalizeType(trade.executionMode) !== 'SCOUT') return 'ONLY_SCOUT_CAN_ADD';
  if (trade.isManual === true || trade.source === 'manual_api') return 'MANUAL_TRADE_BLOCK';
  if (trade.autoManage === false) return 'AUTO_MANAGE_DISABLED';
  if (normalizeType(trade.status || 'OPEN') !== 'OPEN') return 'TRADE_NOT_OPEN';
  if (marketType === 'spot' && type === 'SHORT') return 'SPOT_SHORT_BLOCK';
  if (trade.partialApplied || trade.monitor?.adaptivePartialApplied) return 'PARTIAL_ALREADY_APPLIED';
  if (!assessment.closedCandleOnly) return 'OPEN_CANDLE_BLOCK';
  if (assessment.lowVolNoise) return 'LOW_VOLATILITY_NOISE';
  if (!isTrendContinuationContext(assessment.tradeContext || trade.tradeContext)) return 'NOT_CONTINUATION_CONTEXT';
  if (numberOr(assessment.reversalProbability) > config.maxReversalProbability) return 'REVERSAL_RISK_TOO_HIGH';
  if (String(assessment.state || '').toLowerCase().includes('risco')) return 'TRADE_HEALTH_WEAK';
  if (String(assessment.state || '').toLowerCase().includes('reversao')) return 'REVERSAL_STATE';

  const layers = getExistingLayers(trade);
  if (layers.length >= config.maxLayers) return 'MAX_ADD_ON_LAYERS';

  const lastLayerAt = layers.length ? new Date(layers[layers.length - 1].at || 0).getTime() : 0;
  if (lastLayerAt && Date.now() - lastLayerAt < config.minSecondsBetweenAddOns * 1000) {
    return 'ADD_ON_COOLDOWN';
  }

  const currentAmount = numberOr(trade.amount || trade.remainingAmount);
  const currentEntry = numberOr(trade.actualEntryPrice || trade.entryPrice);
  const stop = numberOr(trade.stopLoss);
  if (!(currentAmount > 0) || !(currentEntry > 0) || !(stop > 0)) return 'MISSING_POSITION_DATA';

  return null;
}

export function planPositionAddOn(trade = {}, assessment = {}, configInput = {}) {
  const config = mergeConfig(configInput);
  const blocker = getAddOnBlocker(trade, assessment, config);
  if (blocker) return { ready: false, blocker };

  const layers = getExistingLayers(trade);
  const layerIndex = layers.length;
  const rMultiple = numberOr(assessment.rMultiple);
  const continuationProbability = numberOr(assessment.continuationProbability);
  const continuationConfirmations = numberOr(assessment.continuationConfirmations);
  const structuralConfirmations = numberOr(assessment.continuationStructuralConfirmations);

  if (layerIndex === 0) {
    if (rMultiple < config.minRForFirst) return { ready: false, blocker: 'FIRST_ADD_ON_WAITING_PROFIT' };
    if (rMultiple > config.maxRForFirst) return { ready: false, blocker: 'FIRST_ADD_ON_TOO_LATE' };
    if (continuationProbability < config.minContinuationProbabilityFirst) return { ready: false, blocker: 'CONTINUATION_PROBABILITY_LOW' };
    if (continuationConfirmations < config.minContinuationConfirmationsFirst) return { ready: false, blocker: 'CONTINUATION_CONFIRMATIONS_LOW' };
  } else {
    if (rMultiple < config.minRForSecond) return { ready: false, blocker: 'SECOND_ADD_ON_WAITING_PROFIT' };
    if (rMultiple > config.maxRForSecond) return { ready: false, blocker: 'SECOND_ADD_ON_TOO_LATE' };
    if (continuationProbability < config.minContinuationProbabilitySecond) return { ready: false, blocker: 'CONTINUATION_PROBABILITY_LOW' };
    if (continuationConfirmations < config.minContinuationConfirmationsSecond) return { ready: false, blocker: 'CONTINUATION_CONFIRMATIONS_LOW' };
  }

  if (structuralConfirmations < config.minStructuralConfirmations) {
    return { ready: false, blocker: 'NO_STRUCTURAL_CONFIRMATION' };
  }

  const currentMultiplier = getCurrentMultiplier(trade);
  const requestedMultiplier = layerIndex === 0
    ? config.firstLayerMultiplier
    : config.secondLayerMultiplier;
  const addMultiplier = clamp(
    Math.min(requestedMultiplier, config.maxTotalMultiplier - currentMultiplier),
    0,
    requestedMultiplier
  );
  if (!(addMultiplier > 0.01)) return { ready: false, blocker: 'FULL_SIZE_ALREADY_REACHED' };

  const fillPrice = numberOr(assessment.currentPrice || trade.actualEntryPrice || trade.entryPrice);
  const risk = buildRiskSnapshot(trade, addMultiplier, fillPrice);
  if (!(risk.addAmount > 0) || !(risk.fullRiskBudget > 0)) return { ready: false, blocker: 'INVALID_ADD_ON_SIZE' };
  if (risk.totalRisk > risk.fullRiskBudget * config.maxRiskBudgetMultiplier) {
    return {
      ready: false,
      blocker: 'RISK_BUDGET_EXCEEDED',
      risk
    };
  }

  return {
    ready: true,
    layer: layerIndex + 1,
    addMultiplier,
    newPositionSizeMultiplier: clamp(currentMultiplier + addMultiplier, 0.05, config.maxTotalMultiplier),
    addAmount: risk.addAmount,
    expectedTotalAmount: risk.totalAmount,
    expectedAverageEntry: risk.averageEntry,
    referencePrice: fillPrice,
    reason: layerIndex === 0
      ? 'Scout confirmou continuacao: adicionar primeira camada controlada.'
      : 'Continuacao validada apos avanco/reteste: adicionar camada final controlada.',
    risk
  };
}

class PositionAddOnEngine {
  constructor() {
    this.locks = new Set();
  }

  buildClientOrderId(symbol, layer) {
    const compact = String(symbol || 'SYMBOL').replace(/[^A-Z0-9]/gi, '').slice(0, 16).toUpperCase();
    return `NXSADD_${compact}_${layer}_${Date.now()}`.slice(0, 36);
  }

  async rollbackAddedAmount(trade, addAmount, exchangeName) {
    if (isObservationOnly()) return false;
    try {
      const adapter = binanceExecutor.getAdapter(exchangeName, trade.executionMode || 'SCOUT');
      const amount = Number(adapter.ccxt.amountToPrecision(trade.symbol, addAmount));
      if (!(amount > 0)) return false;
      const side = normalizeType(trade.type) === 'LONG' ? 'sell' : 'buy';
      await adapter.ccxt.createMarketOrder(trade.symbol, side, amount, { reduceOnly: true });
      logger.warn(`[ADD-ON] Rollback executado em ${trade.symbol}: camada adicional reduzida por falha de protecao.`);
      return true;
    } catch (error) {
      logger.error(`[ADD-ON] Falha no rollback de ${trade.symbol}: ${error.message}`);
      return false;
    }
  }

  async executeAddOn(trade, assessment, plan, { skipPhysical = false } = {}) {
    if (isObservationOnly()) return false;
    if (!plan?.ready) return false;
    const lockKey = `${trade.exchange || 'binance'}:${trade.symbol}:ADD_ON`;
    if (this.locks.has(lockKey)) {
      logger.warn(`[ADD-ON] Ignorado em ${trade.symbol}: ja existe add-on em andamento.`);
      return false;
    }
    this.locks.add(lockKey);

    const exchangeName = trade.exchange || 'binance';
    const type = normalizeType(trade.type);
    const side = trade.side || (type === 'LONG' ? 'buy' : 'sell');
    let fillPrice = numberOr(plan.referencePrice || assessment.currentPrice || trade.actualEntryPrice || trade.entryPrice);
    let addAmount = numberOr(plan.addAmount);

    try {
      if (!(addAmount > 0) || !(fillPrice > 0)) return false;

      if (trade.mode === 'REAL' && skipPhysical) {
        logger.warn(`[ADD-ON] Bloqueado em ${trade.symbol}: modificacao fisica desativada, add-on real nao pode ser virtual.`);
        return false;
      }

      if (trade.mode === 'REAL' && !skipPhysical) {
        const adapter = binanceExecutor.getAdapter(exchangeName, trade.executionMode || 'SCOUT');
        if (adapter?.isPaper === true) {
          logger.error(`[ADD-ON] Execucao REAL bloqueada em ${trade.symbol}: adaptador em paper.`);
          return false;
        }
        addAmount = Number(adapter.ccxt.amountToPrecision(trade.symbol, addAmount));
        if (!(addAmount > 0)) return false;

        const order = await adapter.createMarketOrder(
          trade.symbol,
          side,
          addAmount,
          this.buildClientOrderId(trade.symbol, plan.layer)
        );
        if (!order?.success) {
          logger.error(`[ADD-ON] Falha ao adicionar posicao em ${trade.symbol}: ${order?.reason || order?.error || 'erro desconhecido'}`);
          return false;
        }
        addAmount = numberOr(order.filled, addAmount);
        fillPrice = numberOr(order.price, fillPrice);

        const projected = buildRiskSnapshot(trade, plan.addMultiplier, fillPrice);
        const stopOk = await binanceExecutor.ensureStopLoss(
          trade.symbol,
          side,
          trade.stopLoss,
          projected.totalAmount,
          trade.stopLoss,
          exchangeName
        );
        if (!stopOk) {
          await this.rollbackAddedAmount(trade, addAmount, exchangeName);
          return false;
        }
      }

      const currentAmount = numberOr(trade.amount || trade.remainingAmount);
      const currentEntry = numberOr(trade.actualEntryPrice || trade.entryPrice);
      const totalAmount = currentAmount + addAmount;
      const averageEntry = totalAmount > 0
        ? ((currentEntry * currentAmount) + (fillPrice * addAmount)) / totalAmount
        : currentEntry;

      trade.amount = totalAmount;
      trade.remainingAmount = totalAmount;
      trade.actualEntryAmount = totalAmount;
      trade.actualEntryPrice = averageEntry;
      trade.entryPrice = averageEntry;
      trade.positionSizeMultiplier = plan.newPositionSizeMultiplier;
      trade.executionEvents = [
        ...(trade.executionEvents || []),
        {
          type: 'ADD_ON_FILLED',
          at: new Date(),
          layer: plan.layer,
          addAmount,
          fillPrice,
          newAmount: totalAmount,
          newAverageEntry: averageEntry,
          addMultiplier: plan.addMultiplier,
          newPositionSizeMultiplier: plan.newPositionSizeMultiplier,
          reason: plan.reason
        }
      ];

      const strategy = trade.monitor?.strategy || { tp1_weight: 0.30, tp2_weight: 0.25, tp3_weight: 0.20 };
      if (trade.mode === 'REAL' && !skipPhysical) {
        const replacementIds = await binanceExecutor.replaceTakeProfitOrders(trade.symbol, trade.side || side, totalAmount, [
          { price: trade.takeProfit, pct: strategy.tp1_weight || 0.30, label: 'TP1 realinhado apos add-on' },
          { price: trade.takeProfit2, pct: strategy.tp2_weight || 0.25, label: 'TP2 realinhado apos add-on' },
          { price: trade.takeProfit3, pct: strategy.tp3_weight || 0.20, label: 'TP3 realinhado apos add-on' }
        ], exchangeName, trade.tpOrderIds);
        if (Array.isArray(replacementIds)) {
          trade.tpOrderIds = replacementIds;
        } else {
          trade.orderState = 'ADD_ON_FILLED_TP_REVIEW_REQUIRED';
          logger.error(`[ADD-ON] ${trade.symbol} recebeu add-on, mas os TPs precisam de revisao manual.`);
        }
      }

      trade.monitor = {
        ...(trade.monitor || {}),
        addOns: {
          ...(trade.monitor?.addOns || {}),
          enabled: true,
          lastAddOnAt: new Date(),
          layers: [
            ...getExistingLayers(trade),
            {
              layer: plan.layer,
              at: new Date(),
              addAmount,
              fillPrice,
              addMultiplier: plan.addMultiplier,
              newPositionSizeMultiplier: plan.newPositionSizeMultiplier,
              rMultiple: numberOr(assessment.rMultiple),
              continuationProbability: numberOr(assessment.continuationProbability),
              reason: plan.reason
            }
          ]
        },
        lastAddOnReason: plan.reason
      };
      trade.markModified?.('monitor');
      trade.markModified?.('executionEvents');

      logger.info(`[ADD-ON] ${trade.symbol} camada ${plan.layer} adicionada (${(plan.addMultiplier * 100).toFixed(0)}%). Nova exposicao: ${(plan.newPositionSizeMultiplier * 100).toFixed(0)}%.`);
      return true;
    } finally {
      this.locks.delete(lockKey);
    }
  }
}

export const positionAddOnEngine = new PositionAddOnEngine();
