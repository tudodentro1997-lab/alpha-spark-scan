import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateAndrosIntelligentOutcome,
  selectAndrosFutureCandles
} from '../services/androsIntelligent/androsIntelligentBrain.js';
import { buildAndrosMovementTimeline } from '../services/androsIntelligent/androsIntelligentTimeline.js';
import { createAndrosIntelligentLocalModel } from '../services/androsIntelligent/androsIntelligentLocalStore.js';

test('SQLite local aplica defaults de observacao sem depender do Mongoose', async () => {
  const model = createAndrosIntelligentLocalModel('test_history_defaults', {
    defaults: { status: 'open', phase: 'during', outcomeId: null }
  });
  await model.deleteMany({});
  const created = await model.create({ _id: 'observation-defaults', eventType: 'pullback_trend_up' });
  assert.equal(created.status, 'open');
  assert.equal(created.phase, 'during');
  assert.equal(created.outcomeId, null);
  assert.equal((await model.find({ status: 'open' }).lean()).length, 1);
  await model.deleteMany({});
});

test('SQLite local preserva sort e limit com filtro indexado', async () => {
  const model = createAndrosIntelligentLocalModel('test_history_query_pushdown');
  await model.deleteMany({});
  await model.insertMany(Array.from({ length: 40 }, (_, index) => ({
    _id: `query-${index}`,
    status: index % 2 ? 'closed' : 'open',
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, index))
  })));

  const rows = await model.find({ status: 'open' }).sort({ createdAt: -1 }).limit(3).lean();
  assert.deepEqual(rows.map(item => item._id), ['query-38', 'query-36', 'query-34']);
  assert.equal((await model.findById('query-18').lean())._id, 'query-18');
  assert.equal(await model.countDocuments({ createdAt: { $gte: new Date(Date.UTC(2026, 0, 1, 0, 30)) } }), 10);
  await model.deleteMany({});
});

test('SQLite local exclui intervalo temporal sem alterar registros recentes', async () => {
  const model = createAndrosIntelligentLocalModel('test_history_range_delete');
  await model.deleteMany({});
  await model.create({ _id: 'old', updatedAt: new Date('2026-01-01T00:00:00Z') });
  await model.create({ _id: 'new', updatedAt: new Date('2026-01-02T00:00:00Z') });

  const result = await model.deleteMany({ updatedAt: { $lt: new Date('2026-01-01T12:00:00Z') } });
  assert.equal(result.deletedCount, 1);
  assert.equal(await model.countDocuments({}), 1);
  assert.equal((await model.findOne({}).lean())._id, 'new');
  await model.deleteMany({});
});

test('selecao futura inclui o primeiro candle fechado apos a ancora', () => {
  const anchorOpen = Date.parse('2026-07-28T10:00:00Z');
  const observation = {
    timestamp: new Date('2026-07-28T10:16:00Z'),
    primaryTimeframe: '15m',
    anchorCandleOpenTime: new Date(anchorOpen),
    anchorCandleCloseTime: new Date(anchorOpen + 15 * 60_000)
  };
  const candles = [0, 15, 30, 45].map(offset => ({
    openTime: anchorOpen + offset * 60_000,
    closeTime: anchorOpen + (offset + 15) * 60_000,
    isClosed: true,
    open: 100,
    high: 101,
    low: 99,
    close: 100
  }));
  const future = selectAndrosFutureCandles(observation, candles);
  assert.equal(future[0].openTime, anchorOpen + 15 * 60_000);
});

test('outcome aguarda os cinco candles completos antes de rotular', () => {
  const observation = {
    eventType: 'pullback_trend_up',
    expectedDirection: 'up',
    market: 'crypto',
    primaryTimeframe: '15m',
    price: 100
  };
  const candle = index => ({
    openTime: index * 15 * 60_000,
    closeTime: (index + 1) * 15 * 60_000,
    high: 100.5,
    low: 99.9,
    close: 100.4
  });
  assert.equal(evaluateAndrosIntelligentOutcome(observation, [candle(0), candle(1)], { afterCandles: 5 }), null);
  const outcome = evaluateAndrosIntelligentOutcome(observation, [0, 1, 2, 3, 4].map(candle), { afterCandles: 5 });
  assert.equal(outcome.evaluatedAfterCandles, 5);
  assert.equal(outcome.evaluatedAfterMinutes, 75);
  assert.equal(outcome.outcomePolicyVersion, 'MARKET_THRESHOLD_5_CLOSED_CANDLES_V2');
});

test('timeline permanece pendente antes de T+240 e nao deve alimentar aprendizado', () => {
  const anchor = new Date();
  const observation = {
    _id: 'obs-pending',
    market: 'crypto',
    symbol: 'BTC/USDT',
    primaryTimeframe: '15m',
    eventType: 'pullback_trend_up',
    expectedDirection: 'up',
    timestamp: anchor,
    price: 100
  };
  const outcome = { _id: 'outcome-pending', confirmed: true, movePct: 1 };
  const timeline = buildAndrosMovementTimeline({ observation, outcome, snapshots: [] });
  assert.equal(timeline.status, 'pending_future');
  assert.equal(timeline.requiredWindows, 8);
  assert.equal(timeline.learningAppliedAt, null);
});
