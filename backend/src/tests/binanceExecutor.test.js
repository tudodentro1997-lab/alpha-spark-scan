import test from 'node:test';
import assert from 'node:assert';
import { exchange } from '../services/exchange.js';
import { binanceExecutor } from '../services/binanceExecutor.js';
import { Trade } from '../models/Trade.js';
import { Settings } from '../models/Settings.js';
import { BotLog } from '../models/BotLog.js';
import { telegramService } from '../services/telegramService.js';
import { riskGuard } from '../services/riskGuard.js';
import { sessionFilter } from '../services/analysis/sessionFilter.js';

function withMockFuturesClient(client, fn) {
  const previous = exchange.binanceFutures;
  const previousPrivate = exchange.binanceFuturesPrivate;
  const previousNodeEnv = process.env.NODE_ENV;
  exchange.binanceFutures = client;
  // The executor intentionally prefers the private Futures client outside of
  // the registry. Keep both aliases on the same isolated fake in these tests
  // so no public network client can leak into an order-protection assertion.
  exchange.binanceFuturesPrivate = client;
  process.env.NODE_ENV = 'test';
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      exchange.binanceFutures = previous;
      exchange.binanceFuturesPrivate = previousPrivate;
      process.env.NODE_ENV = previousNodeEnv;
    });
}

test('BinanceExecutor preserves the signed direction of discovered short positions', () => {
  assert.strictEqual(binanceExecutor.getPositionContracts({
    contracts: 3119,
    side: 'short',
    info: { positionAmt: '-3119' }
  }), -3119);
  assert.strictEqual(binanceExecutor.getPositionAmount({
    contracts: 3119,
    side: 'short',
    info: { positionAmt: '-3119' }
  }), 3119);
});

test('BinanceExecutor does not confirm an entry from the requested amount alone', async () => {
  const adapter = {
    ccxt: {
      has: { fetchOrder: true },
      fetchOrder: async () => ({ id: 'entry-1', status: 'open', amount: 0.01 }),
      fetchPositions: async () => []
    }
  };

  const result = await binanceExecutor.confirmEntryFill({
    adapter,
    symbol: 'BTC/USDT:USDT',
    side: 'buy',
    order: { success: true, orderId: 'entry-1', amount: 0.01, filled: null },
    requestedAmount: 0.01,
    fallbackPrice: 50000
  });

  assert.strictEqual(result.confirmed, false);
  assert.strictEqual(result.amount, 0);
});

test('BinanceExecutor confirms an ambiguous fill from the signed exchange position', async () => {
  const adapter = {
    ccxt: {
      has: { fetchOrder: false },
      fetchPositions: async () => [{
        symbol: 'BTC/USDT:USDT',
        contracts: 0.01,
        entryPrice: 50100,
        info: { symbol: 'BTCUSDT', positionAmt: '0.01' }
      }]
    }
  };

  const result = await binanceExecutor.confirmEntryFill({
    adapter,
    symbol: 'BTC/USDT:USDT',
    side: 'buy',
    order: { success: true, orderId: 'entry-2', filled: null },
    requestedAmount: 0.01,
    fallbackPrice: 50000
  });

  assert.strictEqual(result.confirmed, true);
  assert.strictEqual(result.amount, 0.01);
  assert.strictEqual(result.price, 50100);
  assert.strictEqual(result.source, 'EXCHANGE_POSITION');
});

test('BinanceExecutor does not attribute symbol-wide income without an exit receipt', async () => {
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

    assert.strictEqual(result.pnl, 0);
    assert.strictEqual(result.source, 'UNRESOLVED_ZERO');
    assert.strictEqual(result.reliable, false);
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

test('BinanceExecutor keeps auto-signal execution only while the live market still matches the plan', () => {
  const baseSignal = {
    symbol: 'BTC/USDT:USDT',
    signal: 'LONG',
    rawSignal: 'LONG',
    strictSignalPlan: true,
    entryPrice: 100,
    entryLow: 99.5,
    entryHigh: 100.8,
    stopLoss: 98,
    takeProfit: 104,
    executionContract: {
      source: 'auto_signal_feed',
      lockedAt: new Date().toISOString(),
      entryLow: 99.5,
      entryHigh: 100.8
    },
    tradeStrategy: {
      planSource: 'auto_signal_feed',
      plannedEntry: 100,
      stopLoss: 98,
      takeProfit: 104
    }
  };

  const valid = binanceExecutor.validateAutoSignalMarketStillValid(baseSignal, {
    currentPrice: 100.5,
    side: 'buy'
  });
  assert.strictEqual(valid.valid, true);

  const targetAlreadyReached = binanceExecutor.validateAutoSignalMarketStillValid(baseSignal, {
    currentPrice: 104,
    side: 'buy'
  });
  assert.strictEqual(targetAlreadyReached.valid, false);
  assert.strictEqual(targetAlreadyReached.error, 'AUTO_SIGNAL_TARGET_ALREADY_REACHED');

  const poorLiveRr = binanceExecutor.validateAutoSignalMarketStillValid(baseSignal, {
    currentPrice: 102.8,
    side: 'buy'
  });
  assert.strictEqual(poorLiveRr.valid, false);
  assert.strictEqual(poorLiveRr.error, 'AUTO_SIGNAL_ABOVE_ENTRY_ZONE');

  const wideRangePoorRr = binanceExecutor.validateAutoSignalMarketStillValid({
    ...baseSignal,
    entryHigh: 103.5,
    executionContract: {
      ...baseSignal.executionContract,
      entryHigh: 103.5
    }
  }, {
    currentPrice: 102.8,
    side: 'buy'
  });
  assert.strictEqual(wideRangePoorRr.valid, false);
  assert.strictEqual(wideRangePoorRr.error, 'AUTO_SIGNAL_LIVE_RR_TOO_LOW');
});

test('BinanceExecutor validates a stale auto-signal before margin, leverage, or balance calls', async () => {
  const originalFindOne = Trade.findOne;
  const originalFind = Trade.find;
  const originalSettingsFindOne = Settings.findOne;
  const originalGetActiveExchanges = exchange.getActiveExchanges;
  const originalGetClient = binanceExecutor.getClient;
  const originalGetIsTestMode = binanceExecutor.getIsTestMode;
  const originalCheckScoutDailyLimit = binanceExecutor.checkScoutDailyLimit;
  const originalRiskCanTrade = riskGuard.canTrade;
  const originalSessionCheck = sessionFilter.isGoodTradingTime;
  const originalNodeEnv = process.env.NODE_ENV;
  const calls = [];

  try {
    process.env.NODE_ENV = 'test';
    exchange.getActiveExchanges = async () => ['binance'];
    binanceExecutor.getIsTestMode = async () => false;
    binanceExecutor.checkScoutDailyLimit = async () => ({ allowed: true, status: {} });
    riskGuard.canTrade = () => ({ allowed: true });
    sessionFilter.isGoodTradingTime = () => ({ allowed: true, session: { emoji: '✅', name: 'Teste', quality: 'high' } });
    Settings.findOne = async ({ key }) => {
      if (key === 'trading_profile') return { value: 'MODERATE' };
      if (key === 'risk_config') return { value: { leverage: 3, marginType: 'ISOLATED' } };
      return null;
    };
    Trade.findOne = () => ({ sort: async () => null });
    Trade.find = (query = {}) => {
      if (query.status === 'CLOSED') return { sort: () => ({ limit: async () => [] }) };
      return Promise.resolve([]);
    };
    binanceExecutor.getClient = () => ({
      fetchPositions: async () => [],
      fetchTicker: async () => {
        calls.push('TICKER');
        return { last: 101, bid: 100.9, ask: 101.1 };
      },
      setMarginMode: async () => calls.push('MARGIN'),
      setLeverage: async () => calls.push('LEVERAGE'),
      fetchBalance: async () => {
        calls.push('BALANCE');
        return { total: { USDT: 1000 }, free: { USDT: 1000 } };
      }
    });

    const result = await binanceExecutor.executeTrade({
      symbol: 'BTC/USDT:USDT',
      exchange: 'binance',
      marketType: 'futures',
      signal: 'LONG',
      rawSignal: 'LONG',
      confidenceScore: 90,
      isExecutable: true,
      signalStage: 'ENTRY',
      executionMode: 'SCOUT',
      executionPlan: { scoutReady: true, scout: { ready: true, minScore: 1 } },
      strictSignalPlan: true,
      entryPrice: 100,
      entryLow: 99.8,
      entryHigh: 100.2,
      stopLoss: 98,
      takeProfit: 104,
      executionContract: { source: 'auto_signal_feed', lockedAt: new Date().toISOString(), entryLow: 99.8, entryHigh: 100.2 },
      tradeStrategy: { planSource: 'auto_signal_feed', plannedEntry: 100, stopLoss: 98, takeProfit: 104 }
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(result.error, 'AUTO_SIGNAL_ABOVE_ENTRY_ZONE');
    assert.deepStrictEqual(calls, ['TICKER']);
  } finally {
    Trade.findOne = originalFindOne;
    Trade.find = originalFind;
    Settings.findOne = originalSettingsFindOne;
    exchange.getActiveExchanges = originalGetActiveExchanges;
    binanceExecutor.getClient = originalGetClient;
    binanceExecutor.getIsTestMode = originalGetIsTestMode;
    binanceExecutor.checkScoutDailyLimit = originalCheckScoutDailyLimit;
    riskGuard.canTrade = originalRiskCanTrade;
    sessionFilter.isGoodTradingTime = originalSessionCheck;
    process.env.NODE_ENV = originalNodeEnv;
  }
});

test('BinanceExecutor TEST automatic trades use the paper execution pipeline and create a tracked trade', async () => {
  const originalFindOne = Trade.findOne;
  const originalFind = Trade.find;
  const originalCreateTrade = Trade.create;
  const originalSettingsFindOne = Settings.findOne;
  const originalBotLogCreate = BotLog.create;
  const originalNotifyTradeOpen = telegramService.notifyTradeOpen;
  const originalGetActiveExchanges = exchange.getActiveExchanges;
  const originalGetAdapter = binanceExecutor.getAdapter;
  const originalGetClient = binanceExecutor.getClient;
  const originalNodeEnv = process.env.NODE_ENV;

  const paperOrders = [];
  const executionSequence = [];
  let createdTrade = null;

  const paperClient = {
    fetchPositions: async () => [],
    setMarginMode: async () => ({ success: true }),
    setLeverage: async () => ({ success: true }),
    fetchBalance: async () => ({
      total: { USDT: 1000 },
      free: { USDT: 1000 }
    }),
    fetchTicker: async () => ({
      last: 100,
      bid: 99.98,
      ask: 100.02
    }),
    fetchOrderBook: async () => ({
      bids: [[99.98, 10], [99.95, 8]],
      asks: [[100.02, 10], [100.05, 8]]
    }),
    amountToPrecision: (_symbol, amount) => String(Number(amount).toFixed(6)),
    priceToPrecision: (_symbol, price) => String(Number(price).toFixed(4))
  };

  const paperAdapter = {
    isPaper: true,
    exchangeId: 'binance',
    ccxt: paperClient,
    createMarketOrder: async (symbol, side, amount, clientOrderId) => {
      executionSequence.push('ENTRY_ORDER_SENT');
      const order = {
        success: true,
        id: `paper-${paperOrders.length + 1}`,
        orderId: `paper-${paperOrders.length + 1}`,
        symbol,
        side,
        filled: amount,
        price: 100,
        clientOrderId
      };
      paperOrders.push(order);
      return order;
    },
    createConditionalStopOrder: async () => ({ success: true, orderId: 'paper-sl' }),
    createConditionalLimitOrder: async () => ({ success: true, orderId: `paper-tp-${paperOrders.length}` })
  };

  try {
    process.env.NODE_ENV = 'test';
    exchange.getActiveExchanges = async () => ['binance'];
    binanceExecutor.getAdapter = () => paperAdapter;
    binanceExecutor.getClient = () => paperClient;
    Settings.findOne = async ({ key }) => {
      if (key === 'trading_mode') return { value: 'TEST' };
      if (key === 'trading_profile') return { value: 'MODERATE' };
      if (key === 'risk_config') return { value: { leverage: 3, marginType: 'ISOLATED' } };
      if (key === 'risk_per_trade') return { value: '1' };
      if (key === 'modify_sl_tp_auto') return { value: false };
      return null;
    };
    Trade.findOne = () => ({ sort: async () => null });
    Trade.find = (query = {}) => {
      if (query.status && typeof query.status === 'object' && query.status.$in) {
        return Promise.resolve([]);
      }
      return {
        sort: () => ({
          limit: async () => []
        })
      };
    };
    Trade.create = async (doc) => {
      executionSequence.push('EXECUTION_INTENT_PERSISTED');
      createdTrade = {
        ...doc,
        saveCalls: 0,
        save: async function save() {
          this.saveCalls += 1;
          return this;
        }
      };
      return createdTrade;
    };
    BotLog.create = async () => ({ id: 'paper-log' });
    telegramService.notifyTradeOpen = async () => true;

    const result = await binanceExecutor.executeTrade({
      symbol: 'BTC/USDT:USDT',
      exchange: 'binance',
      signal: 'LONG',
      rawSignal: 'LONG',
      isExecutable: true,
      signalStage: 'EXECUTABLE',
      executionBlockers: [],
      confidenceScore: 90,
      score100: 90,
      entryPrice: 100,
      price: 100,
      reason: 'Teste automatico paper',
      tradeStrategy: {
        entry: 100,
        stopLoss: 98,
        takeProfit: 104,
        takeProfit2: 106,
        takeProfit3: 108,
        hasStructuralTarget: true,
        tpSource: 'Structure'
      }
    });

    assert.strictEqual(result.success, true);
    assert.notStrictEqual(result.mode, 'simulation');
    assert.strictEqual(paperOrders.length, 1);
    assert.deepStrictEqual(executionSequence, ['EXECUTION_INTENT_PERSISTED', 'ENTRY_ORDER_SENT']);
    assert.ok(createdTrade);
    assert.strictEqual(createdTrade.mode, 'TEST');
    assert.strictEqual(createdTrade.status, 'OPEN');
    assert.strictEqual(createdTrade.orderState, 'PROTECTED_VIRTUAL');
    assert.strictEqual(createdTrade.isManual, false);
    assert.strictEqual(createdTrade.side, 'buy');
    assert.strictEqual(createdTrade.saveCalls, 2);
    assert.strictEqual(createdTrade.executionEvents[0].type, 'EXECUTION_INTENT_CREATED');
    assert.strictEqual(createdTrade.executionEvents[1].type, 'ENTRY_FILLED');
  } finally {
    Trade.findOne = originalFindOne;
    Trade.find = originalFind;
    Trade.create = originalCreateTrade;
    Settings.findOne = originalSettingsFindOne;
    BotLog.create = originalBotLogCreate;
    telegramService.notifyTradeOpen = originalNotifyTradeOpen;
    exchange.getActiveExchanges = originalGetActiveExchanges;
    binanceExecutor.getAdapter = originalGetAdapter;
    binanceExecutor.getClient = originalGetClient;
    process.env.NODE_ENV = originalNodeEnv;
  }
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
      return [{ id: 'existing-sl', type: 'STOP_MARKET', side: 'sell', triggerPrice: 0.9, amount: 10 }];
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

test('BinanceExecutor rejects a stop with the desired price but the wrong amount', async () => {
  const created = [];
  let fetchCount = 0;

  await withMockFuturesClient({
    fetchOpenOrders: async () => {
      fetchCount += 1;
      return [{ id: 'wrong-size', type: 'STOP_MARKET', side: 'sell', triggerPrice: 0.9, amount: 2 }];
    },
    amountToPrecision: (_symbol, amount) => String(amount),
    priceToPrecision: (_symbol, price) => String(price),
    createOrder: async (...args) => {
      created.push(args);
      return { id: 'requested-stop' };
    }
  }, async () => {
    const protectedTrade = await binanceExecutor.ensureStopLoss('XRP/USDT:USDT', 'buy', 0.9, 10);

    assert.strictEqual(protectedTrade, false);
    assert.strictEqual(created.length, 1);
    assert.ok(fetchCount >= 4);
  });
});

test('BinanceExecutor confirms the new stop before canceling the obsolete stop', async () => {
  const sequence = [];
  let fetchCount = 0;

  await withMockFuturesClient({
    fetchOpenOrders: async () => {
      fetchCount += 1;
      if (fetchCount === 1) {
        return [{ id: 'old-stop', type: 'STOP_MARKET', side: 'sell', triggerPrice: 0.85, amount: 10 }];
      }
      return [
        { id: 'old-stop', type: 'STOP_MARKET', side: 'sell', triggerPrice: 0.85, amount: 10 },
        { id: 'new-stop', type: 'STOP_MARKET', side: 'sell', triggerPrice: 0.9, amount: 10 }
      ];
    },
    amountToPrecision: (_symbol, amount) => String(amount),
    priceToPrecision: (_symbol, price) => String(price),
    createOrder: async () => {
      sequence.push('create-new');
      return { id: 'new-stop' };
    },
    cancelOrder: async id => {
      sequence.push(`cancel-${id}`);
      return { id };
    }
  }, async () => {
    const protectedTrade = await binanceExecutor.ensureStopLoss('XRP/USDT:USDT', 'buy', 0.9, 10, 0.85);

    assert.strictEqual(protectedTrade, true);
    assert.deepStrictEqual(sequence, ['create-new', 'cancel-old-stop']);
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
