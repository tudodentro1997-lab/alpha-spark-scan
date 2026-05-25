import test from 'node:test';
import assert from 'node:assert';
import { Trade } from '../models/Trade.js';
import { getRiskStatus, initFromDatabase } from '../services/riskGuard.js';

test('Risk Guard restores stop-loss trades as real losses after restart', async () => {
  const originalFind = Trade.find;
  const queries = [];
  try {
    Trade.find = (query) => {
      queries.push(query);
      if (query.timestamp) {
        return Promise.resolve([
          { pnl: -1.2, closeReason: 'Stop Loss atingido' },
          { pnl: -0.8, closeReason: 'Stop Loss atingido' }
        ]);
      }
      return {
        sort: () => ({
          limit: async () => [
            { pnl: -0.8, closeReason: 'Stop Loss atingido' },
            { pnl: -1.2, closeReason: 'Stop Loss atingido' }
          ]
        })
      };
    };

    await initFromDatabase();
    const status = getRiskStatus();
    assert.strictEqual(status.dailyPnl, -2);
    assert.strictEqual(status.tradesToday, 2);
    assert.strictEqual(status.consecutiveLosses, 2);
    assert.strictEqual(queries.some(query => Object.prototype.hasOwnProperty.call(query, 'closeReason')), false);
  } finally {
    Trade.find = originalFind;
  }
});
