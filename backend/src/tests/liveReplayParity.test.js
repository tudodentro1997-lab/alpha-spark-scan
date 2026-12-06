import test from 'node:test';
import assert from 'node:assert/strict';

import { buildReplayInput, buildUnavailableDerivatives } from '../backtest/replayInputBuilder.js';
import { TF_MS, validateReplayInput } from '../backtest/noLookaheadValidator.js';

function candlesUntil(decisionTime, timeframe, count = 40) {
  const step = TF_MS[timeframe];
  return Array.from({ length: count }, (_, index) => {
    const openTime = decisionTime - (count - index) * step;
    return {
      openTime,
      time: openTime,
      timestamp: openTime,
      open: 100 + index,
      high: 101 + index,
      low: 99 + index,
      close: 100.5 + index,
      volume: 10 + index,
      closeTime: openTime + step - 1
    };
  });
}

test('no-lookahead validator supports production micro and weekly timeframes', () => {
  const decisionTime = Date.UTC(2025, 6, 1);
  const validation = validateReplayInput({
    decisionTime,
    closedByTimeframe: {
      '1m': candlesUntil(decisionTime, '1m', 30),
      '1w': candlesUntil(decisionTime, '1w', 12)
    }
  });

  assert.equal(TF_MS['1m'], 60_000);
  assert.equal(TF_MS['1w'], 604_800_000);
  assert.equal(validation.pass, true);
});

test('replay input uses real 1m and 1w series and never fabricates derivatives', () => {
  const decisionTime = Date.UTC(2025, 6, 1);
  const timeframes = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];
  const market = {
    byTimeframe: Object.fromEntries(timeframes.map(timeframe => [timeframe, candlesUntil(decisionTime, timeframe)]))
  };

  const replay = buildReplayInput(market, decisionTime);

  assert.equal(replay.validation.pass, true);
  assert.equal(replay.input.klines1m.at(-1).replayOpenStub, true);
  assert.equal(replay.input.klines1w.at(-1).replayOpenStub, true);
  assert.notEqual(replay.input.klines1w[0].openTime, replay.input.klines1d[0].openTime);
  assert.deepEqual(replay.input.derivatives, buildUnavailableDerivatives());
  assert.equal(replay.input.derivatives.available, false);
  assert.equal(replay.input.derivatives.orderFlow.available, false);
  assert.equal(replay.input.derivatives.openInterest, null);
});
