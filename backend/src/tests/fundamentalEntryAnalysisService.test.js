import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { analyzeFundamentalEntryTimeframes } from '../services/fundamentalEntryAnalysisService.js';

const DAY = 86_400_000;

function candles({ count, timeframeDays, startPrice, step, now, includeOpen = false }) {
  const values = Array.from({ length: count }, (_, index) => {
    const close = startPrice + step * index;
    const timestamp = now - (count - index + 2) * timeframeDays * DAY;
    return [timestamp, close - step * 0.25, close + Math.abs(step) * 0.8 + 1, close - Math.abs(step) * 0.8 - 1, close, 1_000_000 + index * 1000];
  });
  if (includeOpen) values.push([now - timeframeDays * DAY / 2, 999, 1000, 998, 999, 1]);
  return values;
}

describe('fundamentalEntryAnalysisService', () => {
  it('gera plano long somente com diario, semanal e mensal alinhados em candles fechados', () => {
    const now = Date.UTC(2026, 5, 17);
    const result = analyzeFundamentalEntryTimeframes({
      dailyCandles: candles({ count: 140, timeframeDays: 1, startPrice: 100, step: 0.7, now, includeOpen: true }),
      weeklyCandles: candles({ count: 100, timeframeDays: 7, startPrice: 50, step: 1.5, now }),
      monthlyCandles: candles({ count: 60, timeframeDays: 31, startPrice: 20, step: 3, now }),
      currentPrice: 198,
      now,
    });

    assert.equal(result.direction, 'LONG');
    assert.equal(result.timeframes.daily.candles, 140);
    assert.equal(result.plan.entryZone.high < result.currentPrice, true);
    assert.equal(result.plan.stopLoss < result.plan.entryZone.low, true);
    assert.equal(result.plan.takeProfits[0] > result.plan.entryZone.high, true);
  });

  it('gera leitura short com stop acima e alvos abaixo da entrada', () => {
    const now = Date.UTC(2026, 5, 17);
    const result = analyzeFundamentalEntryTimeframes({
      dailyCandles: candles({ count: 140, timeframeDays: 1, startPrice: 300, step: -0.7, now }),
      weeklyCandles: candles({ count: 100, timeframeDays: 7, startPrice: 350, step: -1.5, now }),
      monthlyCandles: candles({ count: 60, timeframeDays: 31, startPrice: 400, step: -3, now }),
      currentPrice: 202,
      now,
    });

    assert.equal(result.direction, 'SHORT');
    assert.equal(result.plan.stopLoss > result.plan.entryZone.high, true);
    assert.equal(result.plan.takeProfits[0] < result.plan.entryZone.low, true);
    assert.match(result.warning, /spot/i);
  });

  it('recusa plano quando os timeframes entram em conflito', () => {
    const now = Date.UTC(2026, 5, 17);
    const result = analyzeFundamentalEntryTimeframes({
      dailyCandles: candles({ count: 140, timeframeDays: 1, startPrice: 100, step: 0.7, now }),
      weeklyCandles: candles({ count: 100, timeframeDays: 7, startPrice: 350, step: -1.5, now }),
      monthlyCandles: candles({ count: 60, timeframeDays: 31, startPrice: 20, step: 3, now }),
      currentPrice: 198,
      now,
    });

    assert.equal(result.direction, 'NO_TRADE');
    assert.equal(result.plan, null);
    assert.equal(result.status, 'WAIT_ALIGNMENT');
  });
});
