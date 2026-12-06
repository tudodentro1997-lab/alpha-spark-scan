import test from 'node:test';
import assert from 'node:assert';
import { exchange } from '../services/exchange.js';
import { Trade } from '../models/Trade.js';
import { Settings } from '../models/Settings.js';
import { binanceExecutor } from '../services/binanceExecutor.js';
import {
  getRMultiple,
  planTradeManagementActions,
  tradeMonitorEngine,
  validateStoredProtection
} from '../services/TradeMonitorEngine.js';
import { planPositionAddOn, positionAddOnEngine } from '../services/positionAddOnEngine.js';

const oldTrade = (overrides = {}) => ({
  symbol: 'XRP/USDT:USDT',
  type: 'LONG',
  side: 'buy',
  entryPrice: 100,
  stopLoss: 90,
  takeProfit: 125,
  amount: 10,
  partialApplied: false,
  monitor: {},
  monitorActionCount: 0,
  timestamp: new Date(Date.now() - 60 * 60 * 1000),
  ...overrides
});

const baseAssessment = (overrides = {}) => ({
  available: true,
  closedCandleOnly: true,
  lowVolNoise: false,
  state: 'Saudavel',
  summary: 'Leitura de teste',
  currentPrice: 105,
  rMultiple: 0.5,
  tradeHealthScore: 62,
  reversalProbability: 30,
  continuationProbability: 45,
  reversalConfirmations: 0,
  structuralConfirmations: 0,
  continuationConfirmations: 0,
  continuationStructuralConfirmations: 0,
  indicatorSnapshot: { atr: 2 },
  ...overrides
});

test('TradeMonitorEngine reconciles missing take profits with the remaining target list', async () => {
  const originalTradeFind = Trade.find;
  const originalSettingsFindOne = Settings.findOne;
  const originalGetClient = binanceExecutor.getClient;
  const originalFetchProtectionOrders = binanceExecutor.fetchProtectionOrders;
  const originalReplaceTakeProfitOrders = binanceExecutor.replaceTakeProfitOrders;
  let replacement = null;

  const trade = {
    ...oldTrade({
      status: 'OPEN',
      mode: 'REAL',
      exchange: 'binance',
      autoManage: true,
      isManual: false,
      takeProfit: 120,
      takeProfit2: null,
      takeProfit3: null,
      orderState: 'PROTECTED_WITH_TP_PENDING',
      tpOrderIds: []
    }),
    save: async function save() { return this; },
    markModified: () => {}
  };

  const client = {
    fetchPositions: async () => [{
      symbol: trade.symbol,
      contracts: 10,
      side: 'long',
      info: { symbol: 'XRPUSDT', positionAmt: '10' }
    }],
    fetchTicker: async () => ({ last: 105 }),
    amountToPrecision: (_symbol, amount) => String(amount)
  };

  try {
    Trade.find = () => ({ sort: async () => [trade] });
    Settings.findOne = async () => ({ value: true });
    binanceExecutor.getClient = () => client;
    binanceExecutor.fetchProtectionOrders = async () => ({
      reliable: true,
      orders: [{ id: 'stop-1', type: 'STOP_MARKET', side: 'sell', triggerPrice: 90, amount: 10, status: 'open', reduceOnly: true }]
    });
    binanceExecutor.replaceTakeProfitOrders = async (...args) => {
      replacement = args;
      return ['tp-1'];
    };

    await tradeMonitorEngine.reconcilePositions();

    assert.ok(replacement);
    assert.strictEqual(replacement[0], trade.symbol);
    assert.strictEqual(replacement[1], trade.side);
    assert.deepStrictEqual(replacement[3], [{ price: 120, pct: 0.5, label: 'TP1' }]);
    assert.deepStrictEqual(trade.tpOrderIds, ['tp-1']);
    assert.strictEqual(trade.orderState, 'PROTECTED');
  } finally {
    Trade.find = originalTradeFind;
    Settings.findOne = originalSettingsFindOne;
    binanceExecutor.getClient = originalGetClient;
    binanceExecutor.fetchProtectionOrders = originalFetchProtectionOrders;
    binanceExecutor.replaceTakeProfitOrders = originalReplaceTakeProfitOrders;
  }
});

test('TradeMonitorEngine blocks management on a single unconfirmed indicator', () => {
  const actions = planTradeManagementActions(
    oldTrade(),
    baseAssessment({
      state: 'Alto risco',
      reversalProbability: 78,
      reversalConfirmations: 1,
      structuralConfirmations: 0
    })
  );

  assert.deepStrictEqual(actions, []);
});

test('TradeMonitorEngine tightens stop only after multiple closed-candle confirmations', () => {
  const actions = planTradeManagementActions(
    oldTrade(),
    baseAssessment({
      state: 'Enfraquecendo',
      reversalProbability: 64,
      reversalConfirmations: 3,
      structuralConfirmations: 1,
      currentPrice: 106,
      rMultiple: 0.6,
      indicatorSnapshot: { atr: 2 }
    })
  );

  assert.strictEqual(actions.length, 1);
  assert.strictEqual(actions[0].type, 'MOVE_STOP');
  assert.ok(actions[0].stopPrice > 90);
  assert.ok(actions[0].stopPrice < 105);
});

test('TradeMonitorEngine gives continuation trades room on normal pullback noise', () => {
  const actions = planTradeManagementActions(
    oldTrade({
      type: 'SHORT',
      side: 'sell',
      entryPrice: 100,
      stopLoss: 110,
      tradeContext: {
        tradeType: 'PULLBACK_SHORT',
        managementProfile: 'trend_continuation'
      }
    }),
    baseAssessment({
      state: 'Enfraquecendo',
      currentPrice: 98,
      rMultiple: 0.2,
      reversalProbability: 24,
      reversalConfirmations: 2,
      structuralConfirmations: 1,
      reversalSignals: [
        { key: 'micro_momentum_loss', label: '1m contra', weight: 4 },
        { key: 'ema_loss', label: 'EMA curta contra', weight: 10, structural: true }
      ],
      tradeContext: {
        tradeType: 'PULLBACK_SHORT',
        managementProfile: 'trend_continuation'
      },
      indicatorSnapshot: { atr: 2 }
    })
  );

  assert.deepStrictEqual(actions, []);
});

test('TradeMonitorEngine closes and blocks reentry only on high-confidence reversal', () => {
  const actions = planTradeManagementActions(
    oldTrade(),
    baseAssessment({
      state: 'Reversao provavel',
      reversalProbability: 92,
      reversalConfirmations: 5,
      structuralConfirmations: 2,
      reversalSignals: [
        { key: 'choch', label: 'CHOCH 15m contra', weight: 18, structural: true },
        { key: 'adverse_bos', label: 'BOS contra', weight: 14, structural: true },
        { key: 'vwap_loss', label: 'VWAP perdida', weight: 8, structural: true },
        { key: 'volume_climax', label: 'volume climax', weight: 10 },
        { key: 'micro_momentum_loss', label: '1m contra', weight: 4 }
      ],
      currentPrice: 96,
      rMultiple: -0.4
    })
  );

  assert.strictEqual(actions.length, 1);
  assert.strictEqual(actions[0].type, 'CLOSE_TRADE');
  assert.strictEqual(actions[0].blockReentry, true);
});

test('TradeMonitorEngine does not close a small loss on soft adverse noise', () => {
  const actions = planTradeManagementActions(
    oldTrade(),
    baseAssessment({
      state: 'Reversao provavel',
      reversalProbability: 90,
      reversalConfirmations: 5,
      structuralConfirmations: 2,
      currentPrice: 98,
      rMultiple: -0.2,
      reversalSignals: [
        { key: 'vwap_loss', label: 'VWAP perdida', weight: 8, structural: true },
        { key: 'ema_loss', label: 'EMA curta contra', weight: 10, structural: true },
        { key: 'btc_context', label: 'BTC contra', weight: 6, structural: true },
        { key: 'micro_momentum_loss', label: '1m contra', weight: 4 },
        { key: 'adx_weakening', label: 'ADX enfraquecendo', weight: 6 }
      ]
    })
  );

  assert.deepStrictEqual(actions, []);
});

test('TradeMonitorEngine does not tighten stop on a small losing pullback without structural invalidation', () => {
  const actions = planTradeManagementActions(
    oldTrade(),
    baseAssessment({
      state: 'Enfraquecendo',
      reversalProbability: 62,
      reversalConfirmations: 3,
      structuralConfirmations: 1,
      currentPrice: 99,
      rMultiple: -0.1,
      reversalSignals: [
        { key: 'ema_loss', label: 'EMA curta contra', weight: 10, structural: true },
        { key: 'micro_momentum_loss', label: '1m contra', weight: 4 },
        { key: 'adx_weakening', label: 'ADX enfraquecendo', weight: 6 }
      ],
      indicatorSnapshot: { atr: 2 }
    })
  );

  assert.deepStrictEqual(actions, []);
});

test('TradeMonitorEngine does not over-close protected winners without stronger proof', () => {
  const actions = planTradeManagementActions(
    oldTrade({ partialApplied: true }),
    baseAssessment({
      state: 'Reversao provavel',
      reversalProbability: 88,
      reversalConfirmations: 4,
      structuralConfirmations: 2,
      currentPrice: 114,
      rMultiple: 1.4
    })
  );

  assert.ok(actions.every(action => action.type !== 'CLOSE_TRADE'));
});

test('TradeMonitorEngine keeps continuation runner alive without hard reversal threat', () => {
  const actions = planTradeManagementActions(
    oldTrade({
      type: 'SHORT',
      side: 'sell',
      entryPrice: 100,
      stopLoss: 110,
      partialApplied: true,
      tradeContext: {
        tradeType: 'PULLBACK_SHORT',
        managementProfile: 'trend_continuation'
      }
    }),
    baseAssessment({
      state: 'Reversao provavel',
      currentPrice: 94,
      rMultiple: 1.4,
      reversalProbability: 88,
      reversalConfirmations: 5,
      structuralConfirmations: 2,
      reversalSignals: [
        { key: 'micro_momentum_loss', label: '1m contra', weight: 6 },
        { key: 'ema_loss', label: 'EMA curta contra', weight: 8 }
      ],
      tradeContext: {
        tradeType: 'PULLBACK_SHORT',
        managementProfile: 'trend_continuation'
      },
      indicatorSnapshot: { atr: 2 }
    })
  );

  assert.ok(actions.every(action => action.type !== 'CLOSE_TRADE'));
  assert.ok(actions.every(action => action.type !== 'REDUCE_POSITION'));
});

test('TradeMonitorEngine closes continuation only on hard structural reversal threat', () => {
  const actions = planTradeManagementActions(
    oldTrade({
      type: 'SHORT',
      side: 'sell',
      entryPrice: 100,
      stopLoss: 110,
      tradeContext: {
        tradeType: 'PULLBACK_SHORT',
        managementProfile: 'trend_continuation'
      }
    }),
    baseAssessment({
      state: 'Reversao provavel',
      currentPrice: 104,
      rMultiple: -0.4,
      reversalProbability: 92,
      reversalConfirmations: 5,
      structuralConfirmations: 2,
      reversalSignals: [
        { key: 'choch', label: 'CHOCH 5m contra', weight: 22, structural: true },
        { key: 'adverse_bos', label: 'BOS contra', weight: 24, structural: true }
      ],
      tradeContext: {
        tradeType: 'PULLBACK_SHORT',
        managementProfile: 'trend_continuation'
      },
      indicatorSnapshot: { atr: 2 }
    })
  );

  assert.strictEqual(actions.length, 1);
  assert.strictEqual(actions[0].type, 'CLOSE_TRADE');
});

test('TradeMonitorEngine expands dynamic targets when continuation strengthens', () => {
  const actions = planTradeManagementActions(
    oldTrade({ stopLoss: 98, takeProfit: 112 }),
    baseAssessment({
      state: 'Forte',
      currentPrice: 116,
      continuationProbability: 78,
      continuationConfirmations: 4,
      continuationStructuralConfirmations: 2,
      indicatorSnapshot: { atr: 3 }
    })
  );

  assert.strictEqual(actions.length, 1);
  assert.strictEqual(actions[0].type, 'EXPAND_TARGETS');
  assert.ok(actions[0].targets.takeProfit2 > 112);
  assert.ok(actions[0].targets.takeProfit3 > actions[0].targets.takeProfit2);
});

test('PositionAddOnEngine plans first layer only for confirmed Nexus scout continuation', () => {
  const trade = oldTrade({
    executionMode: 'SCOUT',
    positionSizeMultiplier: 0.25,
    amount: 10,
    entryPrice: 100,
    actualEntryPrice: 100,
    stopLoss: 95,
    initialStopLoss: 95,
    initialRiskDistance: 5,
    tradeContext: {
      tradeType: 'PULLBACK_LONG',
      managementProfile: 'trend_continuation'
    }
  });
  const assessment = baseAssessment({
    state: 'Forte',
    currentPrice: 104,
    rMultiple: 0.8,
    continuationProbability: 82,
    continuationConfirmations: 4,
    continuationStructuralConfirmations: 2,
    tradeContext: trade.tradeContext
  });

  const plan = planPositionAddOn(trade, assessment);

  assert.strictEqual(plan.ready, true);
  assert.strictEqual(plan.layer, 1);
  assert.strictEqual(plan.addMultiplier, 0.30);
  assert.strictEqual(plan.newPositionSizeMultiplier, 0.55);
  assert.ok(plan.addAmount > 0);
});

test('TradeMonitorEngine adds to position instead of only expanding targets for scout continuation', () => {
  const trade = oldTrade({
    executionMode: 'SCOUT',
    positionSizeMultiplier: 0.25,
    amount: 10,
    stopLoss: 95,
    initialStopLoss: 95,
    initialRiskDistance: 5,
    tradeContext: {
      tradeType: 'PULLBACK_LONG',
      managementProfile: 'trend_continuation'
    }
  });

  const actions = planTradeManagementActions(
    trade,
    baseAssessment({
      state: 'Forte',
      currentPrice: 104,
      rMultiple: 0.8,
      continuationProbability: 82,
      continuationConfirmations: 4,
      continuationStructuralConfirmations: 2,
      tradeContext: trade.tradeContext
    })
  );

  assert.strictEqual(actions.length, 1);
  assert.strictEqual(actions[0].type, 'ADD_TO_POSITION');
  assert.strictEqual(actions[0].plan.layer, 1);
});

test('PositionAddOnEngine blocks manual trades and noisy 1m confirmations', () => {
  const trade = oldTrade({
    executionMode: 'SCOUT',
    positionSizeMultiplier: 0.25,
    isManual: true,
    tradeContext: {
      tradeType: 'PULLBACK_LONG',
      managementProfile: 'trend_continuation'
    }
  });
  const assessment = baseAssessment({
    state: 'Forte',
    currentPrice: 104,
    rMultiple: 0.8,
    continuationProbability: 82,
    continuationConfirmations: 4,
    continuationStructuralConfirmations: 2,
    lowVolNoise: true,
    tradeContext: trade.tradeContext
  });

  const manualPlan = planPositionAddOn(trade, { ...assessment, lowVolNoise: false });
  const noisyPlan = planPositionAddOn({ ...trade, isManual: false }, assessment);

  assert.strictEqual(manualPlan.ready, false);
  assert.strictEqual(manualPlan.blocker, 'MANUAL_TRADE_BLOCK');
  assert.strictEqual(noisyPlan.ready, false);
  assert.strictEqual(noisyPlan.blocker, 'LOW_VOLATILITY_NOISE');
});

test('PositionAddOnEngine never records virtual add-on for real trades when physical changes are disabled', async () => {
  const trade = oldTrade({
    mode: 'REAL',
    executionMode: 'SCOUT',
    positionSizeMultiplier: 0.25,
    amount: 10,
    entryPrice: 100,
    actualEntryPrice: 100,
    stopLoss: 95,
    initialStopLoss: 95,
    initialRiskDistance: 5,
    tradeContext: {
      tradeType: 'PULLBACK_LONG',
      managementProfile: 'trend_continuation'
    },
    markModified() {}
  });
  const assessment = baseAssessment({
    state: 'Forte',
    currentPrice: 104,
    rMultiple: 0.8,
    continuationProbability: 82,
    continuationConfirmations: 4,
    continuationStructuralConfirmations: 2,
    tradeContext: trade.tradeContext
  });
  const plan = planPositionAddOn(trade, assessment);

  const executed = await positionAddOnEngine.executeAddOn(trade, assessment, plan, { skipPhysical: true });

  assert.strictEqual(executed, false);
  assert.strictEqual(trade.amount, 10);
  assert.strictEqual(trade.positionSizeMultiplier, 0.25);
});

test('TradeMonitorEngine does not inflate R after stop moves to breakeven', () => {
  const r = getRMultiple({
    type: 'SHORT',
    entryPrice: 0.2121764,
    stopLoss: 0.21213396472,
    takeProfit: 0.2086776,
    breakevenApplied: true
  }, 0.2086776);

  assert.ok(r > 0.69);
  assert.ok(r < 0.71);
});

test('TradeMonitorEngine accepts protected stops after breakeven or profit lock', () => {
  assert.strictEqual(validateStoredProtection({
    type: 'LONG',
    entryPrice: 100,
    stopLoss: 101,
    takeProfit: 108
  }), true);

  assert.strictEqual(validateStoredProtection({
    type: 'SHORT',
    entryPrice: 100,
    stopLoss: 99,
    takeProfit: 92
  }), true);

  assert.strictEqual(validateStoredProtection({
    type: 'LONG',
    entryPrice: 100,
    stopLoss: 109,
    takeProfit: 108
  }), false);

  assert.strictEqual(validateStoredProtection({
    type: 'SHORT',
    entryPrice: 100,
    stopLoss: 91,
    takeProfit: 92
  }), false);
});

test('TradeMonitorEngine fetches futures market data for futures trades', async () => {
  const calls = [];
  const originals = {
    normalizeSymbol: exchange.normalizeSymbol,
    fetchTicker: exchange.fetchTicker,
    fetchOHLCV: exchange.fetchOHLCV,
    fetchDerivatives: exchange.fetchDerivatives,
    fetchAggressorFlow: exchange.fetchAggressorFlow
  };

  try {
    exchange.normalizeSymbol = (symbol, marketType) => `${symbol}|${marketType}`;
    exchange.fetchTicker = async (_symbol, _exchangeName, marketType) => {
      calls.push(['ticker', marketType]);
      return { last: 100 };
    };
    exchange.fetchOHLCV = async (_symbol, timeframe, _limit, _exchangeName, marketType) => {
      calls.push(['ohlcv', timeframe, marketType]);
      return [];
    };
    exchange.fetchDerivatives = async (_symbol, _exchangeName, marketType) => {
      calls.push(['derivatives', marketType]);
      return {};
    };
    exchange.fetchAggressorFlow = async (_symbol, _exchangeName, marketType) => {
      calls.push(['flow', marketType]);
      return { available: false };
    };

    const data = await tradeMonitorEngine.fetchMarketData('XRP/USDT:USDT', 'binance', 'futures');

    assert.strictEqual(data.marketType, 'futures');
    assert.ok(calls.length > 0);
    assert.ok(calls.every(call => call[call.length - 1] === 'futures'));
  } finally {
    exchange.normalizeSymbol = originals.normalizeSymbol;
    exchange.fetchTicker = originals.fetchTicker;
    exchange.fetchOHLCV = originals.fetchOHLCV;
    exchange.fetchDerivatives = originals.fetchDerivatives;
    exchange.fetchAggressorFlow = originals.fetchAggressorFlow;
  }
});
