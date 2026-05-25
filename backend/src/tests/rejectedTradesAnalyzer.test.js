import test from 'node:test';
import assert from 'node:assert';
import { evaluateRejectedTrades } from '../backtest/rejectedTradesAnalyzer.js';

function candle(openTime, open, high, low, close) {
  return { openTime, open, high, low, close, volume: 1 };
}

test('rejected trades auditor reads replay market candles nested by timeframe', () => {
  const rejected = [{
    timestampMs: 1000,
    symbol: 'BTC/USDT',
    sideCandidate: 'LONG',
    wouldHaveWon: false,
    wouldHaveLost: false,
    wasCorrectBlock: null
  }];
  const markets = {
    'BTC/USDT': {
      byTimeframe: {
        '5m': [
          candle(0, 100, 100.2, 99.8, 100),
          candle(1000, 100, 100.2, 99.8, 100),
          candle(2000, 100, 102, 99.8, 101.5)
        ]
      }
    }
  };

  const result = evaluateRejectedTrades(rejected, markets, { horizonCandles: 2, defaultRiskPct: 0.01 });

  assert.strictEqual(result[0].wouldHaveWon, true);
  assert.strictEqual(result[0].wasCorrectBlock, false);
});
