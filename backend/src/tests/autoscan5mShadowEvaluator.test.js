import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluateAutoscan5mShadowSnapshot,
  summarizeAutoscan5mOutcomes
} from '../services/scanner/autoscan5mShadowEvaluator.js';

const decisionTime = 1_786_300_000_000;

function snapshot(direction = 'LONG') {
  return {
    snapshotId: 'autoscan5m_test',
    candidate5m: {
      direction,
      entry: 100,
      stopLoss: direction === 'LONG' ? 98 : 102,
      takeProfit: [direction === 'LONG' ? 104 : 96],
      antiRepaint: { candleTimestamp: decisionTime }
    }
  };
}

describe('autoscan5mShadowEvaluator', () => {
  it('ignora candle da decisao e entra somente no candle seguinte', () => {
    const outcome = evaluateAutoscan5mShadowSnapshot(snapshot(), [
      [decisionTime, 100, 106, 97, 105, 10],
      [decisionTime + 300_000, 101, 104.5, 100, 104, 10]
    ]);

    assert.equal(outcome.firstReplayCandleTimestamp, decisionTime + 300_000);
    assert.equal(outcome.replayEntry, 101);
    assert.equal(outcome.status, 'TP1_BEFORE_STOP');
  });

  it('usa stop primeiro quando TP e SL aparecem no mesmo candle', () => {
    const outcome = evaluateAutoscan5mShadowSnapshot(snapshot(), [
      [decisionTime + 300_000, 100, 105, 97, 103, 10]
    ]);

    assert.equal(outcome.sameCandleCollision, true);
    assert.equal(outcome.tp1BeforeStop, false);
    assert.equal(outcome.status, 'STOP_BEFORE_TP1');
    assert.equal(outcome.grossResultR, -1);
  });

  it('calcula MFE, MAE, custos e horizontes para SHORT', () => {
    const outcome = evaluateAutoscan5mShadowSnapshot(snapshot('SHORT'), [
      [decisionTime + 300_000, 100, 101, 98, 99, 10],
      [decisionTime + 1_800_000, 99, 100, 96, 97, 10]
    ], { roundTripCostPct: 0.1, evaluatedAt: '2026-08-09T13:00:00.000Z' });

    assert.equal(outcome.direction, 'SHORT');
    assert.equal(outcome.status, 'TP1_BEFORE_STOP');
    assert.equal(outcome.mfeR, 2);
    assert.equal(outcome.maeR, 0.5);
    assert.equal(outcome.costR, 0.05);
    assert.equal(outcome.horizons['30m'].favorable, true);
  });

  it('nao infla MFE ou MAE com candles posteriores a saida', () => {
    const outcome = evaluateAutoscan5mShadowSnapshot(snapshot(), [
      [decisionTime + 300_000, 100, 104, 99, 103, 10],
      [decisionTime + 600_000, 103, 120, 80, 110, 10]
    ]);

    assert.equal(outcome.status, 'TP1_BEFORE_STOP');
    assert.equal(outcome.mfeR, 2);
    assert.equal(outcome.maeR, 0.5);
  });

  it('resume expectativa, profit factor, drawdown e acerto direcional', () => {
    const summary = summarizeAutoscan5mOutcomes([
      { status: 'TP1_BEFORE_STOP', netResultR: 2, mfeR: 2.2, maeR: 0.4, horizons: { '30m': { favorable: true } } },
      { status: 'STOP_BEFORE_TP1', netResultR: -1, mfeR: 0.3, maeR: 1, horizons: { '30m': { favorable: false } } },
      { status: 'STOP_BEFORE_TP1', netResultR: -1, mfeR: 0.2, maeR: 1, horizons: { '30m': { favorable: false } } }
    ]);

    assert.equal(summary.samples, 3);
    assert.equal(summary.profitFactor, 1);
    assert.equal(summary.expectancyR, 0);
    assert.equal(summary.maxDrawdownR, 2);
    assert.equal(summary.horizonAccuracy['30m'].rate, 33.33);
  });
});
