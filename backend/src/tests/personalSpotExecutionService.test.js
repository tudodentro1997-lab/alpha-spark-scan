import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  calculatePersonalSpotAmount,
  calculateSpotSellableAmount,
  classifyPersonalSpotProtection,
  evaluatePersonalSpotRiskLimits,
  isPersonalSpotAutoExecutionEnabled,
  reconcilePersonalSpotTrade,
  validatePersonalSpotSignal
} from '../services/personalSpotExecutionService.js';

const originalEnv = { ...process.env };

function validSignal(overrides = {}) {
  return {
    symbol: 'BTC/USDT',
    marketType: 'spot',
    direction: 'LONG',
    entryLow: 99,
    entryHigh: 101,
    stopLoss: 98,
    takeProfit1: 104,
    executionContract: {
      source: 'auto_signal_feed',
      lockedAt: new Date().toISOString(),
      market: 'spot',
      entryLow: 99,
      entryHigh: 101,
      stopLoss: 98,
      takeProfit1: 104
    },
    ...overrides
  };
}

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) delete process.env[key];
  }
  Object.assign(process.env, originalEnv);
});

describe('personalSpotExecutionService', () => {
  it('remains disabled without the explicit server flag and owner UID', () => {
    delete process.env.NEXUS_PERSONAL_SPOT_AUTO_EXECUTION_ENABLED;
    delete process.env.NEXUS_PERSONAL_SPOT_OWNER_UID;
    assert.equal(isPersonalSpotAutoExecutionEnabled(), false);
  });

  it('allows an authenticated admin to claim ownership when no UID is pinned in env', () => {
    process.env.NEXUS_PERSONAL_SPOT_AUTO_EXECUTION_ENABLED = 'true';
    delete process.env.NEXUS_PERSONAL_SPOT_OWNER_UID;
    assert.equal(isPersonalSpotAutoExecutionEnabled(), true);
  });

  it('accepts only a fresh protected Spot LONG contract', () => {
    const result = validatePersonalSpotSignal(validSignal(), 100);
    assert.equal(result.allowed, true);
    assert.equal(result.symbol, 'BTC/USDT');
  });

  it('blocks SHORT even when the rest of the plan is valid', () => {
    const result = validatePersonalSpotSignal(validSignal({ direction: 'SHORT' }), 100);
    assert.deepEqual(result, { allowed: false, reason: 'PERSONAL_SPOT_LONG_ONLY' });
  });

  it('blocks a price that has already left the entry zone instead of chasing', () => {
    const result = validatePersonalSpotSignal(validSignal(), 102);
    assert.deepEqual(result, { allowed: false, reason: 'PERSONAL_SPOT_ENTRY_OUT_OF_RANGE' });
  });

  it('blocks stale signal contracts', () => {
    const result = validatePersonalSpotSignal(validSignal({ executionContract: { ...validSignal().executionContract, lockedAt: new Date(Date.now() - 6 * 60 * 1000).toISOString() } }), 100);
    assert.deepEqual(result, { allowed: false, reason: 'PERSONAL_SPOT_CONTRACT_STALE' });
  });

  it('caps validation orders at 10 USDT and honors exchange precision', () => {
    const adapter = {
      ccxt: {
        amountToPrecision: (_symbol, amount) => Number(amount).toFixed(3),
        market: () => ({ limits: { amount: { min: 0.001 }, cost: { min: 5 } } })
      }
    };
    const result = calculatePersonalSpotAmount({ freeUsdt: 50, price: 100, adapter, symbol: 'BTC/USDT' });
    assert.equal(result.allowed, true);
    assert.equal(result.allocatedQuote, 10);
    assert.equal(result.amount, 0.1);
    assert.equal(result.allocationPct, 95);
    assert.equal(result.rolloutMode, 'VALIDATION');
  });

  it('uses at most 95 percent only after explicit FULL promotion', () => {
    process.env.NEXUS_PERSONAL_SPOT_ROLLOUT_MODE = 'FULL';
    const adapter = {
      ccxt: {
        amountToPrecision: (_symbol, amount) => Number(amount).toFixed(3),
        market: () => ({ limits: { amount: { min: 0.001 }, cost: { min: 5 } } })
      }
    };
    const result = calculatePersonalSpotAmount({ freeUsdt: 50, price: 100, adapter, symbol: 'BTC/USDT' });
    assert.equal(result.allocatedQuote, 47.5);
    assert.equal(result.amount, 0.475);
    assert.equal(result.rolloutMode, 'FULL');
  });

  it('subtracts a base-asset fee before protecting the bought amount', () => {
    const adapter = { ccxt: { amountToPrecision: (_symbol, amount) => Number(amount).toFixed(6) } };
    const result = calculateSpotSellableAmount({
      symbol: 'BTC/USDT',
      adapter,
      order: { filled: 0.001, fee: { currency: 'BTC', cost: 0.000001 } }
    });
    assert.equal(result.amount, 0.000999);
    assert.equal(result.baseFee, 0.000001);
  });

  it('classifies TP and stop fills without treating score as an exit', () => {
    assert.equal(classifyPersonalSpotProtection({
      stopOrder: { status: 'open' },
      takeProfitOrder: { status: 'closed', filled: 0.1 }
    }).closeReason, 'TAKE_PROFIT');
    assert.equal(classifyPersonalSpotProtection({
      stopOrder: { status: 'closed', filled: 0.1 },
      takeProfitOrder: { status: 'canceled' }
    }).closeReason, 'STOP_LOSS');
  });

  it('reconciles a protected OCO without creating another order', async () => {
    const trade = {
      _id: 'trade-1', userId: 'owner-1', symbol: 'BTC/USDT', stopOrderId: 'stop-1', tpOrderIds: ['tp-1'],
      amount: 0.1, actualEntryAmount: 0.1, remainingAmount: 0.1, executionEvents: [], monitor: {},
      save: async () => trade
    };
    let marketOrders = 0;
    const adapter = {
      ccxt: {
        fetchOrder: async id => ({ id, status: 'open' }),
        fetchBalance: async () => ({ total: { BTC: 0.1 } })
      },
      createMarketOrder: async () => { marketOrders += 1; }
    };
    const result = await reconcilePersonalSpotTrade(trade, adapter);
    assert.equal(result.state, 'PROTECTED');
    assert.equal(trade.orderState, 'PROTECTED');
    assert.equal(marketOrders, 0);
  });

  it('closes the local trade when Binance confirms the OCO take profit fill', async () => {
    const trade = {
      _id: 'trade-2', userId: 'owner-1', symbol: 'BTC/USDT', stopOrderId: 'stop-1', tpOrderIds: ['tp-1'],
      amount: 0.1, actualEntryAmount: 0.1, actualEntryPrice: 100, remainingAmount: 0.1,
      feesPaid: 0, executionEvents: [], monitor: {}, save: async () => trade
    };
    const adapter = {
      ccxt: {
        fetchOrder: async id => id === 'tp-1'
          ? { id, status: 'closed', filled: 0.1, average: 104, fee: { currency: 'USDT', cost: 0.01 } }
          : { id, status: 'canceled' }
      }
    };
    const result = await reconcilePersonalSpotTrade(trade, adapter);
    assert.equal(result.state, 'CLOSED');
    assert.equal(trade.status, 'CLOSED');
    assert.equal(trade.closeReason, 'TAKE_PROFIT');
    assert.equal(Number(trade.pnl.toFixed(2)), 0.39);
    assert.equal(trade.pnlReliable, true);
  });

  it('sells immediately when both OCO legs become inactive', async () => {
    const trade = {
      _id: 'trade-3', userId: 'owner-1', symbol: 'BTC/USDT', stopOrderId: 'stop-1', tpOrderIds: ['tp-1'],
      amount: 0.1, actualEntryAmount: 0.1, actualEntryPrice: 100, remainingAmount: 0.1,
      feesPaid: 0, executionEvents: [], monitor: {}, save: async () => trade
    };
    let cancelled = false;
    const adapter = {
      ccxt: {
        fetchOrder: async id => ({ id, status: 'canceled' }),
        fetchBalance: async () => ({ total: { BTC: 0.1 } }),
        amountToPrecision: (_symbol, amount) => String(amount)
      },
      cancelOrdersBySymbol: async () => { cancelled = true; return true; },
      createMarketOrder: async () => ({
        success: true, filled: 0.1, price: 99,
        raw: { id: 'exit-1', status: 'closed', filled: 0.1, average: 99 }
      })
    };
    const result = await reconcilePersonalSpotTrade(trade, adapter);
    assert.equal(cancelled, true);
    assert.equal(result.state, 'CLOSED');
    assert.equal(trade.closeReason, 'EMERGENCY_UNPROTECTED_EXIT');
  });

  it('recovers an entry fill persisted before OCO confirmation', async () => {
    const trade = {
      _id: 'trade-4', userId: 'owner-1', symbol: 'BTC/USDT', stopOrderId: null, tpOrderIds: [], status: 'PENDING',
      amount: 0.1, actualEntryAmount: 0.1, actualEntryPrice: 100, remainingAmount: 0.1,
      feesPaid: 0, executionEvents: [], monitor: {}, save: async () => trade
    };
    const adapter = {
      ccxt: {
        fetchBalance: async () => ({ total: { BTC: 0.1 } }),
        amountToPrecision: (_symbol, amount) => String(amount)
      },
      cancelOrdersBySymbol: async () => true,
      createMarketOrder: async () => ({
        success: true, filled: 0.1, price: 99.5,
        raw: { id: 'recovery-exit', status: 'closed', filled: 0.1, average: 99.5 }
      })
    };
    const result = await reconcilePersonalSpotTrade(trade, adapter);
    assert.equal(result.state, 'CLOSED');
    assert.equal(trade.status, 'CLOSED');
    assert.equal(trade.closeReason, 'EMERGENCY_UNPROTECTED_EXIT');
  });

  it('blocks new entries after the configured rolling daily loss', () => {
    const now = Date.now();
    const result = evaluatePersonalSpotRiskLimits({
      equityUsdt: 50,
      now,
      riskConfig: { maxDailyLossPct: 2, maxWeeklyLossPct: 5, maxTradesPerDay: 5 },
      recentTrades: [
        { status: 'CLOSED', pnl: -1, pnlReliable: true, timestamp: new Date(now - 60_000) }
      ]
    });
    assert.equal(result.allowed, false);
    assert.equal(result.reason, 'PERSONAL_SPOT_DAILY_LOSS_LIMIT');
  });

  it('blocks promotion when a closed result has unreliable PnL', () => {
    const result = evaluatePersonalSpotRiskLimits({
      equityUsdt: 50,
      riskConfig: { maxDailyLossPct: 2, maxWeeklyLossPct: 5, maxTradesPerDay: 5 },
      recentTrades: [
        { status: 'CLOSED', pnl: 0, pnlReliable: false, timestamp: new Date() }
      ]
    });
    assert.equal(result.allowed, false);
    assert.equal(result.reason, 'PERSONAL_SPOT_UNRELIABLE_PNL_REQUIRES_REVIEW');
  });
});
