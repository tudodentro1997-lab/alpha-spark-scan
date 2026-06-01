import test from 'node:test';
import assert from 'node:assert';
import { exchange } from '../services/exchange.js';
import { binanceExecutor } from '../services/binanceExecutor.js';
import { Trade } from '../models/Trade.js';

function withMockFuturesClient(client, fn) {
  const previous = exchange.binanceFutures;
  exchange.binanceFutures = client;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      exchange.binanceFutures = previous;
    });
}

test('BinanceExecutor resolves closed trade PnL from Binance income events first', async () => {
  const now = Date.now();
  await withMockFuturesClient({
    has: { fetchIncome: true },
    fetchIncome: async () => [
      { symbol: 'XRP/USDT:USDT', amount: -3.25, timestamp: now },
      { symbol: 'BTC/USDT:USDT', amount: 1.1, timestamp: now }
    ]
  }, async () => {
    const result = await binanceExecutor.resolveClosedTradePnl('XRP/USDT:USDT', {
      type: 'LONG',
      timestamp: new Date(now - 1000),
      entryPrice: 1,
      amount: 10
    });

    assert.strictEqual(result.pnl, -3.25);
    assert.strictEqual(result.source, 'BINANCE_INCOME_REALIZED_PNL');
    assert.strictEqual(result.reliable, true);
  });
});

test('BinanceExecutor does not route explicit spot signals through futures executor', async () => {
  const result = await binanceExecutor.executeTrade({
    symbol: 'BTC/USDT',
    signal: 'LONG',
    marketType: 'spot'
  });

  assert.strictEqual(result.success, false);
  assert.strictEqual(result.error, 'SPOT_EXECUTOR_NOT_AVAILABLE');
});

test('BinanceExecutor marks price-estimated PnL as not reliable', async () => {
  const now = Date.now();
  await withMockFuturesClient({
    has: { fetchIncome: false },
    fetchMyTrades: async () => []
  }, async () => {
    const result = await binanceExecutor.resolveClosedTradePnl('XRP/USDT:USDT', {
      type: 'LONG',
      timestamp: new Date(now - 1000),
      entryPrice: 1,
      amount: 10
    }, {
      currentPrice: 1.2,
      amount: 10
    });

    assert.ok(Math.abs(result.pnl - 2) < 1e-9);
    assert.strictEqual(result.source, 'BOT_PRICE_ESTIMATE');
    assert.strictEqual(result.reliable, false);
  });
});

test('BinanceExecutor realigns take-profit orders without canceling stop loss', async () => {
  const cancelled = [];
  const cancelParams = [];
  const openOrderParams = [];
  const created = [];

  await withMockFuturesClient({
    fetchTicker: async () => ({ last: 1.1 }),
    fetchOpenOrders: async (_symbol, _since, _limit, params) => {
      openOrderParams.push(params);
      return [
      { id: 'tp-sell', type: 'TAKE_PROFIT_MARKET', side: 'sell' },
      { id: 'sl-sell', type: 'STOP_MARKET', side: 'sell' },
      { id: 'tp-buy', type: 'TAKE_PROFIT_MARKET', side: 'buy' }
      ];
    },
    cancelOrder: async (id, _symbol, params) => {
      cancelled.push(id);
      cancelParams.push(params);
    },
    amountToPrecision: (_symbol, amount) => String(Number(amount).toFixed(3)),
    priceToPrecision: (_symbol, price) => String(Number(price).toFixed(2)),
    createOrder: async (_symbol, type, side, amount, _price, params) => {
      const id = `new-${created.length + 1}`;
      created.push({ id, type, side, amount, params });
      return { id };
    }
  }, async () => {
    const ids = await binanceExecutor.replaceTakeProfitOrders('XRP/USDT:USDT', 'buy', 10, [
      { price: 1.2, pct: 0.2, label: 'TP1' },
      { price: 1.3, pct: 0.15, label: 'TP2' }
    ]);

    assert.deepStrictEqual(cancelled, ['tp-sell']);
    assert.deepStrictEqual(openOrderParams, [{ trigger: true }]);
    assert.deepStrictEqual(cancelParams, [{ trigger: true }]);
    assert.deepStrictEqual(ids, ['new-1', 'new-2']);
    assert.strictEqual(created[0].side, 'sell');
    assert.strictEqual(created[0].params.reduceOnly, true);
  });
});

test('BinanceExecutor does not create replacement TPs when an old conditional TP cannot be canceled', async () => {
  const created = [];

  await withMockFuturesClient({
    fetchTicker: async () => ({ last: 1.1 }),
    fetchOpenOrders: async () => [
      { id: 'old-tp', type: 'TAKE_PROFIT_MARKET', side: 'sell' }
    ],
    cancelOrder: async () => {
      throw new Error('cancelamento indisponivel');
    },
    amountToPrecision: (_symbol, amount) => String(Number(amount).toFixed(3)),
    createOrder: async (...args) => {
      created.push(args);
      return { id: 'new-tp' };
    }
  }, async () => {
    const ids = await binanceExecutor.replaceTakeProfitOrders('XRP/USDT:USDT', 'buy', 10, [
      { price: 1.2, pct: 1, label: 'TP1' }
    ]);

    assert.strictEqual(ids, null);
    assert.strictEqual(created.length, 0);
  });
});

test('BinanceExecutor does not recreate recorded TPs when the exchange returns no active conditional TP', async () => {
  const created = [];

  await withMockFuturesClient({
    fetchTicker: async () => ({ last: 1.1 }),
    fetchOpenOrders: async () => [],
    amountToPrecision: (_symbol, amount) => String(Number(amount).toFixed(3)),
    createOrder: async (...args) => {
      created.push(args);
      return { id: 'duplicated-tp' };
    }
  }, async () => {
    const ids = await binanceExecutor.replaceTakeProfitOrders('XRP/USDT:USDT', 'buy', 10, [
      { price: 1.2, pct: 1, label: 'TP1' }
    ], 'binance', ['tp-ja-registrado']);

    assert.strictEqual(ids, null);
    assert.strictEqual(created.length, 0);
  });
});

test('BinanceExecutor checks conditional stop orders before creating another stop', async () => {
  const openOrderParams = [];
  const created = [];

  await withMockFuturesClient({
    fetchOpenOrders: async (_symbol, _since, _limit, params) => {
      openOrderParams.push(params);
      return [{ id: 'existing-sl', type: 'STOP_MARKET', side: 'sell', triggerPrice: 0.9 }];
    },
    createOrder: async (...args) => {
      created.push(args);
      return { id: 'new-sl' };
    }
  }, async () => {
    const protectedTrade = await binanceExecutor.ensureStopLoss('XRP/USDT:USDT', 'buy', 0.9, 10);

    assert.strictEqual(protectedTrade, true);
    assert.deepStrictEqual(openOrderParams, [{ trigger: true }]);
    assert.strictEqual(created.length, 0);
  });
});

test('BinanceExecutor resolves scout profile with capped reduced size', () => {
  const profile = binanceExecutor.resolveExecutionProfile({
    rawSignal: 'LONG',
    executionMode: 'SCOUT',
    positionSizeMultiplier: 0.8,
    executionPlan: {
      scoutReady: true,
      scout: { ready: true, sizeMultiplier: 0.3 }
    }
  });

  assert.strictEqual(profile.executionMode, 'SCOUT');
  assert.strictEqual(profile.scoutReady, true);
  assert.strictEqual(profile.positionSizeMultiplier, 0.5);
});

test('BinanceExecutor uses scout min score instead of full profile min for scout entries', () => {
  const minScore = binanceExecutor.resolveProfileMinScore({
    executionMode: 'SCOUT',
    scoutPlan: { minScore: 65 },
    activeProfile: { minScore: 88 }
  });

  assert.strictEqual(minScore, 65);
});

test('BinanceExecutor scores scout from the watcher plan when confidenceScore is suppressed', () => {
  const score = binanceExecutor.resolveSignalScore({
    confidenceScore: 15,
    score100: 15,
    executionPlan: {
      score: 58,
      scoutReady: true,
      executionMode: 'SCOUT'
    }
  }, 'SCOUT');

  assert.strictEqual(score, 58);
});

test('BinanceExecutor treats target-zone RR as soft for scout but keeps structural risk hard', () => {
  assert.strictEqual(binanceExecutor.getHardScoutBlocker(['TARGET_ZONE_RR_TOO_LOW']), null);
  assert.strictEqual(binanceExecutor.getHardScoutBlocker(['STRUCTURAL_STOP_TOO_WIDE']), 'STRUCTURAL_STOP_TOO_WIDE');
});

test('BinanceExecutor builds quick scout targets from stop distance', () => {
  const strategy = binanceExecutor.buildScoutTradeStrategy({
    stopLoss: 98,
    takeProfit: 108
  }, {
    entryPrice: 100,
    stopPrice: 98,
    side: 'buy'
  });

  assert.strictEqual(strategy.scoutTargeting, true);
  assert.ok(Math.abs(strategy.takeProfit - 101.4) < 1e-9);
  assert.ok(Math.abs(strategy.takeProfit2 - 102.4) < 1e-9);
  assert.ok(Math.abs(strategy.takeProfit3 - 103.6) < 1e-9);
});

test('BinanceExecutor keeps original risk after breakeven stop on scout short', () => {
  const risk = binanceExecutor.getStableRiskDistance({
    type: 'SHORT',
    entryPrice: 0.2121764,
    stopLoss: 0.21213396472,
    takeProfit: 0.2086776,
    breakevenApplied: true
  });

  assert.ok(risk > 0.0049);
  assert.ok(risk < 0.0051);
});

test('BinanceExecutor uses lighter TP1 for continuation scouts', () => {
  const strategy = binanceExecutor.resolveManagementStrategy(
    {},
    { tp1_weight: 0.5, tp2_weight: 0.3, tp3_weight: 0.2, partialAtR: 1, breakevenAtR: 0.7 },
    'SCOUT',
    { managementProfile: 'trend_continuation' }
  );

  assert.strictEqual(strategy.tp1_weight, 0.30);
  assert.strictEqual(strategy.tp2_weight, 0.25);
  assert.strictEqual(strategy.tp3_weight, 0.20);
  assert.strictEqual(strategy.partialAtR, 1.0);
  assert.strictEqual(strategy.breakevenAtR, 1.35);
});

test('BinanceExecutor rejects real execution plans without valid SL and TP direction', () => {
  assert.strictEqual(binanceExecutor.validateProtectionPlan({
    side: 'buy',
    entryPrice: 100,
    stopLoss: 0,
    takeProfit: 104
  }).error, 'MISSING_PROTECTIVE_STOP');

  assert.strictEqual(binanceExecutor.validateProtectionPlan({
    side: 'buy',
    entryPrice: 100,
    stopLoss: 102,
    takeProfit: 104
  }).error, 'INVALID_STOP_SIDE');

  assert.strictEqual(binanceExecutor.validateProtectionPlan({
    side: 'sell',
    entryPrice: 100,
    stopLoss: 102,
    takeProfit: 97
  }).valid, true);
});

test('BinanceExecutor blocks real futures execution when physical protection is disabled', () => {
  assert.deepStrictEqual(binanceExecutor.validatePhysicalProtectionRequirement({
    mode: 'REAL',
    marketType: 'futures',
    modifySlTpAuto: false,
    autoManage: true
  }), {
    valid: false,
    error: 'PHYSICAL_PROTECTION_REQUIRED',
    reason: 'Execucao REAL futures bloqueada: modify_sl_tp_auto esta desativado e nao permite SL/TP fisico.'
  });

  assert.strictEqual(binanceExecutor.validatePhysicalProtectionRequirement({
    mode: 'TEST',
    marketType: 'futures',
    modifySlTpAuto: false,
    autoManage: true
  }).valid, true);
});

test('BinanceExecutor builds execution capacity locks isolated by account scope', () => {
  const adminKey = binanceExecutor.getCapacityLockKey({
    mode: 'REAL',
    marketType: 'futures',
    executionScope: 'LEGACY_GLOBAL',
    exchange: 'binance'
  });
  const personalKey = binanceExecutor.getCapacityLockKey({
    mode: 'REAL',
    marketType: 'spot',
    executionScope: 'PERSONAL_REAL',
    exchange: 'binance',
    userId: 'user-1'
  });

  assert.strictEqual(adminKey, 'CAPACITY:REAL:futures:LEGACY_GLOBAL:binance:admin');
  assert.strictEqual(personalKey, 'CAPACITY:REAL:spot:PERSONAL_REAL:binance:user-1');
  assert.notStrictEqual(adminKey, personalKey);
});

test('BinanceExecutor capacity lock refuses concurrent final execution window', async () => {
  const key = 'CAPACITY:TEST:futures:LEGACY_GLOBAL:binance:admin';
  binanceExecutor.releaseExecutionLock(key);
  assert.strictEqual(binanceExecutor.tryAcquireExecutionLock(key, 5000), true);

  try {
    const acquired = await binanceExecutor.acquireExecutionLockWithWait(key, {
      ttlMs: 5000,
      timeoutMs: 2,
      intervalMs: 1
    });
    assert.strictEqual(acquired, false);
  } finally {
    binanceExecutor.releaseExecutionLock(key);
  }

  assert.strictEqual(binanceExecutor.tryAcquireExecutionLock(key, 5000), true);
  binanceExecutor.releaseExecutionLock(key);
});

test('BinanceExecutor emergency close only succeeds after exchange position is confirmed closed', async () => {
  const originalGetClient = binanceExecutor.getClient;
  const originalSleep = binanceExecutor.sleep;
  const closeOrders = [];

  try {
    binanceExecutor.sleep = async () => {};
    binanceExecutor.getClient = () => ({
      fetchPositions: async () => []
    });

    const result = await binanceExecutor.emergencyCloseUnprotectedPosition({
      adapter: {
        createMarketOrder: async (...args) => {
          closeOrders.push(args);
          return { success: true, orderId: 'emergency-close' };
        }
      },
      symbol: 'XRP/USDT:USDT',
      side: 'buy',
      amount: 10,
      clientOrderId: 'NXTEST',
      exchangeName: 'binance'
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(result.closed, true);
    assert.strictEqual(closeOrders[0][1], 'sell');
  } finally {
    binanceExecutor.getClient = originalGetClient;
    binanceExecutor.sleep = originalSleep;
  }
});

test('BinanceExecutor delays breakeven for full continuation trades', () => {
  const strategy = binanceExecutor.resolveManagementStrategy(
    {},
    { tp1_weight: 0.5, tp2_weight: 0.3, tp3_weight: 0.2, partialAtR: 1, breakevenAtR: 0.7 },
    'FULL',
    { managementProfile: 'trend_continuation' }
  );

  assert.strictEqual(strategy.tp1_weight, 0.40);
  assert.strictEqual(strategy.tp2_weight, 0.25);
  assert.strictEqual(strategy.tp3_weight, 0.20);
  assert.strictEqual(strategy.partialAtR, 1.1);
  assert.strictEqual(strategy.breakevenAtR, 1.25);
});

test('BinanceExecutor counts stopped scouts for daily limits and loss pause', async () => {
  const originalFind = Trade.find;
  const queries = [];
  try {
    Trade.find = (query) => {
      queries.push(query);
      return {
        sort: () => query.status === 'CLOSED'
          ? {
              limit: async () => [
                { symbol: 'A/USDT:USDT', pnl: -1, closeReason: 'Stop Loss atingido', closedAt: new Date() },
                { symbol: 'B/USDT:USDT', pnl: -1, closeReason: 'Stop Loss atingido', closedAt: new Date() }
              ]
            }
          : Promise.resolve([
              { symbol: 'A/USDT:USDT', closeReason: 'Stop Loss atingido' },
              { symbol: 'B/USDT:USDT', closeReason: 'Stop Loss atingido' }
            ])
      };
    };

    const status = await binanceExecutor.getScoutDailyStatus({ mode: 'REAL' });
    assert.strictEqual(status.todayCount, 2);
    assert.strictEqual(status.twoRecentScoutLosses, true);
    assert.strictEqual(queries.some(query => Object.prototype.hasOwnProperty.call(query, 'closeReason')), false);
  } finally {
    Trade.find = originalFind;
  }
});
