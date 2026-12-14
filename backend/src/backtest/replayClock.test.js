import assert from 'node:assert/strict';
import test from 'node:test';
import { driveReplayClock, buildReplayClockTimeline, normalizeReplayClocks } from './replayClock.js';
import { TradeSimulator } from './tradeSimulator.js';

const FIVE = 5 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

function candle(open, high, low, close) {
  return { open, high, low, close, volume: 100 };
}

test('processes every 5m tick exactly once while decisions run on 1h', async () => {
  const seen = [];
  const decisions = [];
  const result = await driveReplayClock({
    startTime: 0,
    endTime: HOUR,
    executionTimeframe: '5m',
    decisionTimeframe: '1h',
    analysisTargetTimeframe: '1h',
    onExecution: timestamp => seen.push(timestamp),
    onDecision: timestamp => decisions.push(timestamp)
  });

  assert.equal(result.executionTicks, 12);
  assert.equal(new Set(seen).size, 12);
  assert.deepEqual(decisions, [HOUR]);
});

test('decisionSampleStep never suppresses execution candles', () => {
  const clock = buildReplayClockTimeline({
    startTime: 0,
    endTime: HOUR,
    executionTimeframe: '5m',
    decisionTimeframe: '15m',
    analysisTargetTimeframe: '15m',
    decisionSampleStep: 2
  });
  assert.equal(clock.timeline.length, 12);
  assert.deepEqual(clock.timeline.filter(tick => tick.shouldAnalyze).map(tick => tick.timestamp), [15 * 60 * 1000, 45 * 60 * 1000]);
});

test('an open trade reaches target on an intermediate 5m candle', async () => {
  const simulator = new TradeSimulator({ feeRate: 0, defaultSlippage: 0, maxTradesPerDay: 20 });
  simulator.openTrade({
    timestamp: 0,
    symbol: 'BTC/USDT',
    side: 'LONG',
    entry: 100,
    stopLoss: 95,
    takeProfits: [105],
    managementStrategy: { tp1_weight: 1, tp2_weight: 0, tp3_weight: 0 }
  });
  const candles = new Map([
    [FIVE, candle(100, 102, 99, 101)],
    [FIVE * 2, candle(101, 106, 100, 105)],
    [FIVE * 3, candle(105, 105, 103, 104)]
  ]);
  await driveReplayClock({
    startTime: 0,
    endTime: FIVE * 3,
    executionTimeframe: '5m',
    decisionTimeframe: '15m',
    analysisTargetTimeframe: '15m',
    onExecution: timestamp => simulator.onCandle('BTC/USDT', candles.get(timestamp), timestamp)
  });
  assert.equal(simulator.closedTrades.length, 1);
  assert.equal(simulator.closedTrades[0].exitTimestamp, FIVE * 2);
  assert.equal(simulator.closedTrades[0].closeReason, 'TP1');
});

test('same frozen plan has the same outcome for 5m, 15m and 1h decision clocks', async () => {
  const run = async decisionTimeframe => {
    const simulator = new TradeSimulator({ feeRate: 0, defaultSlippage: 0, maxTradesPerDay: 20 });
    simulator.openTrade({ timestamp: 0, symbol: 'ETH/USDT', side: 'SHORT', entry: 100, stopLoss: 104, takeProfits: [96], managementStrategy: { tp1_weight: 1 } });
    await driveReplayClock({
      startTime: 0,
      endTime: HOUR,
      executionTimeframe: '5m',
      decisionTimeframe,
      analysisTargetTimeframe: decisionTimeframe,
      onExecution: timestamp => simulator.onCandle(
        'ETH/USDT',
        timestamp === FIVE * 4 ? candle(99, 100, 95, 96) : candle(100, 101, 98, 99),
        timestamp
      )
    });
    return simulator.closedTrades.map(trade => ({ reason: trade.closeReason, timestamp: trade.exitTimestamp, resultR: trade.resultR }));
  };
  assert.deepEqual(await run('5m'), await run('15m'));
  assert.deepEqual(await run('15m'), await run('1h'));
});

test('rejects declared and actual target timeframe divergence', () => {
  assert.throws(
    () => normalizeReplayClocks({ decisionTimeframe: '1h', analysisTargetTimeframe: '15m' }),
    /REPLAY_DECLARED_TIMEFRAME_MISMATCH/
  );
});

test('same candle TP and SL remains conservative and open position can remain at replay end', () => {
  const simulator = new TradeSimulator({ feeRate: 0, defaultSlippage: 0, maxTradesPerDay: 20 });
  simulator.openTrade({ timestamp: 0, symbol: 'SOL/USDT', side: 'LONG', entry: 100, stopLoss: 95, takeProfits: [105], managementStrategy: { tp1_weight: 1 } });
  simulator.onCandle('SOL/USDT', candle(100, 106, 94, 100), FIVE);
  assert.equal(simulator.closedTrades[0].closeReason, 'SL_CONSERVADOR_MESMO_CANDLE');

  simulator.openTrade({ timestamp: FIVE * 2, symbol: 'BTC/USDT', side: 'LONG', entry: 100, stopLoss: 90, takeProfits: [120] });
  simulator.onCandle('BTC/USDT', candle(100, 102, 98, 101), FIVE * 3);
  assert.equal(simulator.openTrades.length, 1);
  simulator.closeAllOpen({ 'BTC/USDT': 101 }, FIVE * 2, 'MARCA_A_MERCADO_NO_FIM');
  assert.equal(simulator.openTrades.length, 1);
});
