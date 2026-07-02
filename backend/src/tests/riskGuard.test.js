import test from 'node:test';
import assert from 'node:assert';
import { Trade } from '../models/Trade.js';
import { getRiskStatus, initFromDatabase, canTrade, reportTradeResult } from '../services/riskGuard.js';

test('Risk Guard restores stop-loss trades as real losses after restart', async () => {
  const originalFind = Trade.find;
  const queries = [];
  try {
    Trade.find = (query) => {
      queries.push(query);
      if (query.timestamp && queries.length < 3) {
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
    assert.strictEqual(queries.filter(query => query.timestamp?.$gte instanceof Date).length, 3);
  } finally {
    Trade.find = originalFind;
  }
});

test('Risk Guard blocks trades during toxic hours 11:00-13:00 UTC and 23:00-24:00 UTC', async () => {
  const originalGetUTCHours = Date.prototype.getUTCHours;
  const originalNodeEnv = process.env.NODE_ENV;
  
  try {
    process.env.NODE_ENV = 'production'; // temporarily change env to run clock checks
    
    // Mock getUTCHours to return 11
    Date.prototype.getUTCHours = () => 11;
    const canTradeHour11 = canTrade();
    assert.strictEqual(canTradeHour11.allowed, false);
    assert.match(canTradeHour11.reason, /Bloqueio Horário/);
    
    // Mock getUTCHours to return 12
    Date.prototype.getUTCHours = () => 12;
    const canTradeHour12 = canTrade();
    assert.strictEqual(canTradeHour12.allowed, false);
    assert.match(canTradeHour12.reason, /Bloqueio Horário/);
    
    // Mock getUTCHours to return 23
    Date.prototype.getUTCHours = () => 23;
    const canTradeHour23 = canTrade();
    assert.strictEqual(canTradeHour23.allowed, false);
    assert.match(canTradeHour23.reason, /Bloqueio Horário/);
    
    // Mock getUTCHours to return 15 (safe hour)
    Date.prototype.getUTCHours = () => 15;
    const canTradeHour15 = canTrade();
    // Check that hour 15 does not block due to Time Filter (it might block due to trade limits or pnl, but reason won't be Time Block)
    assert.strictEqual(canTradeHour15.reason.includes('Bloqueio Horário'), false);
  } finally {
    Date.prototype.getUTCHours = originalGetUTCHours; // restore
    process.env.NODE_ENV = originalNodeEnv;
  }
});

test('Risk Guard isolates trade limits by user/account scope', async () => {
  const originalGetUTCHours = Date.prototype.getUTCHours;
  const originalNodeEnv = process.env.NODE_ENV;
  const scopeA = {
    executionScope: 'PERSONAL_REAL',
    userId: 'user-a-risk-scope',
    exchangeAccountId: 'account-a',
    marketType: 'spot',
    mode: 'REAL',
    exchange: 'binance'
  };
  const scopeB = {
    ...scopeA,
    userId: 'user-b-risk-scope',
    exchangeAccountId: 'account-b'
  };

  try {
    process.env.NODE_ENV = 'production';
    Date.prototype.getUTCHours = () => 15;

    for (let i = 0; i < 5; i++) {
      await reportTradeResult(0, true, scopeA);
    }

    assert.strictEqual(canTrade(scopeA).allowed, false);
    assert.match(canTrade(scopeA).reason, /Limite di/);
    assert.strictEqual(canTrade(scopeB).allowed, true);
  } finally {
    Date.prototype.getUTCHours = originalGetUTCHours;
    process.env.NODE_ENV = originalNodeEnv;
  }
});
