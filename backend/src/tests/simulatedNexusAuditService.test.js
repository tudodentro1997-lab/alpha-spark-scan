import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyAuditSummary,
  evaluateTradeOnCandles,
  isEligibleSimulatedNexusSignal,
  monitorOpenSimulatedTrades,
  registerSimulatedTradeFromSignal,
  runDailySimulatedAuditIfNeeded
} from '../services/simulatedNexusAuditService.js';
import { exchange } from '../services/exchange.js';

function withEnv(name, value, fn) {
  const previous = process.env[name];
  process.env[name] = value;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
}

const authorizedEvidence = { version: 'journal-authority-v2', signalApproved: true };

test('aceita apenas sinal com direcao, entrada, stop e alvo tecnicamente validos', () => {
  const valid = isEligibleSimulatedNexusSignal({
    signalId: 'signal-1',
    direction: 'LONG',
    decisionStatus: 'PUBLISHED',
    journalEvidence: authorizedEvidence,
    entry: 100,
    stopLoss: 95,
    takeProfit1: 110
  });

  const invalid = isEligibleSimulatedNexusSignal({
    signalId: 'signal-2',
    direction: 'LONG',
    decisionStatus: 'PUBLISHED',
    journalEvidence: authorizedEvidence,
    entry: 100,
    stopLoss: 105,
    takeProfit1: 110
  });

  assert.equal(valid.eligible, true);
  assert.equal(invalid.eligible, false);
  assert.equal(invalid.reason, 'INVALID_LONG_GEOMETRY');
});

test('bloqueia rejeicoes e sinais visual-only para nao inflar auditoria', () => {
  const rejected = isEligibleSimulatedNexusSignal({
    signalId: 'signal-3',
    direction: 'SHORT',
    decisionStatus: 'REJECTED',
    entry: 100,
    stopLoss: 105,
    takeProfit1: 90
  });

  assert.equal(rejected.eligible, false);
  assert.equal(rejected.reason, 'BLOCKED_OR_VISUAL_SIGNAL');
});

test('auditoria autoscan aceita somente sinais que poderiam aparecer na aba Sinais automaticos', () => {
  const validFeedSignal = isEligibleSimulatedNexusSignal({
    signalId: 'signal-feed-1',
    source: 'public_spot_scheduler',
    symbol: 'BTC/USDT',
    marketType: 'spot',
    direction: 'LONG',
    signalStage: 'ENTRY',
    decisionStatus: 'PUBLISHED',
    journalEvidence: authorizedEvidence,
    tradePlan: { planExecutionApproved: true, targets: [{ structural: true }] },
    score: 78,
    entry: 100,
    stopLoss: 95,
    takeProfit1: 110,
    takeProfit2: 112,
    takeProfit3: 115
  });

  const setupOnly = isEligibleSimulatedNexusSignal({
    signalId: 'signal-feed-2',
    source: 'public_spot_scheduler',
    symbol: 'ETH/USDT',
    marketType: 'spot',
    direction: 'LONG',
    signalStage: 'SETUP',
    decisionStatus: 'PUBLISHED',
    journalEvidence: authorizedEvidence,
    tradePlan: { planExecutionApproved: true, targets: [{ structural: true }] },
    score: 78,
    entry: 100,
    stopLoss: 95,
    takeProfit1: 110,
    takeProfit2: 112,
    takeProfit3: 115
  });

  const genericScan = isEligibleSimulatedNexusSignal({
    signalId: 'signal-feed-3',
    source: 'websocket_realtime_scan',
    symbol: 'SOL/USDT',
    marketType: 'spot',
    direction: 'LONG',
    signalStage: 'ENTRY',
    decisionStatus: 'PUBLISHED',
    journalEvidence: authorizedEvidence,
    score: 78,
    entry: 100,
    stopLoss: 95,
    takeProfit1: 110,
    takeProfit2: 112,
    takeProfit3: 115
  });

  assert.equal(validFeedSignal.eligible, true, JSON.stringify(validFeedSignal));
  assert.equal(setupOnly.eligible, false);
  assert.equal(setupOnly.reason, 'NOT_IN_AUTO_SIGNAL_FEED');
  assert.equal(genericScan.eligible, true);
});

test('regra conservadora fecha no stop quando TP e stop batem no mesmo candle LONG', () => {
  const result = evaluateTradeOnCandles({
    direction: 'LONG',
    entryPrice: 100,
    stopLoss: 95,
    takeProfit: 110
  }, [
    { high: 112, low: 94, close: 108 }
  ]);

  assert.equal(result.status, 'FECHADO_STOP');
  assert.equal(result.exitPrice, 95);
  assert.equal(Number(result.pnlPercent.toFixed(2)), -5);
});

test('calcula lucro de SHORT quando o preco toca o take profit', () => {
  const result = evaluateTradeOnCandles({
    direction: 'SHORT',
    entryPrice: 100,
    stopLoss: 106,
    takeProfit: 90
  }, [
    { high: 101, low: 89, close: 91 }
  ]);

  assert.equal(result.status, 'FECHADO_TP');
  assert.equal(result.exitPrice, 90);
  assert.equal(Number(result.pnlPercent.toFixed(2)), 10);
});

test('resumo diario consolida win rate, pnl e streaks', () => {
  const summary = buildDailyAuditSummary([
    { symbol: 'BTC/USDT', status: 'FECHADO_TP', pnlPercent: 2, closedAt: '2026-06-23T10:00:00Z', openedAt: '2026-06-23T09:00:00Z', strategyType: 'BREAKOUT', timeframe: '15m', scoreBucket: '80-89' },
    { symbol: 'ETH/USDT', status: 'FECHADO_TP', pnlPercent: 1, closedAt: '2026-06-23T11:00:00Z', openedAt: '2026-06-23T10:00:00Z', strategyType: 'PULLBACK', timeframe: '15m', scoreBucket: '70-79' },
    { symbol: 'SOL/USDT', status: 'FECHADO_STOP', pnlPercent: -1, closedAt: '2026-06-23T12:00:00Z', openedAt: '2026-06-23T11:00:00Z', strategyType: 'REVERSAL', timeframe: '5m', scoreBucket: '60-69' },
    { symbol: 'XRP/USDT', status: 'OPEN', pnlPercent: null, openedAt: '2026-06-23T13:00:00Z', strategyType: 'SQUEEZE', timeframe: '1h', scoreBucket: '80-89' }
  ], { date: '2026-06-23', sourceGroup: 'all' });

  assert.equal(summary.totalTrades, 4);
  assert.equal(summary.closedTrades, 3);
  assert.equal(summary.openTrades, 1);
  assert.equal(summary.wins, 2);
  assert.equal(summary.losses, 1);
  assert.equal(summary.winRate, 66.67);
  assert.equal(summary.totalPnlPercent, 2);
  assert.equal(summary.maxWinStreak, 2);
  assert.equal(summary.maxLossStreak, 1);
});

test('NEXUS_SIMULATED_AUDIT_ENABLED=false impede registerSimulatedTradeFromSignal', async () => {
  await withEnv('NEXUS_SIMULATED_AUDIT_ENABLED', 'false', async () => {
    const result = await registerSimulatedTradeFromSignal({
      signalId: 'disabled-signal',
      direction: 'LONG',
      decisionStatus: 'PUBLISHED',
      entry: 100,
      stopLoss: 95,
      takeProfit1: 110
    });

    assert.deepEqual(result, {
      created: false,
      skipped: true,
      reason: 'NEXUS_SIMULATED_AUDIT_DISABLED'
    });
  });
});

test('NEXUS_SIMULATED_AUDIT_ENABLED=false impede monitorOpenSimulatedTrades', async () => {
  await withEnv('NEXUS_SIMULATED_AUDIT_ENABLED', 'false', async () => {
    const result = await monitorOpenSimulatedTrades({ limit: 1 });

    assert.deepEqual(result, {
      skipped: true,
      reason: 'NEXUS_SIMULATED_AUDIT_DISABLED'
    });
  });
});

test('monitorOpenSimulatedTrades nao chama exchange.fetchOHLCV quando auditoria esta off', async () => {
  await withEnv('NEXUS_SIMULATED_AUDIT_ENABLED', 'false', async () => {
    const original = exchange.fetchOHLCV;
    let calls = 0;
    exchange.fetchOHLCV = async () => {
      calls += 1;
      throw new Error('fetchOHLCV should not be called');
    };
    try {
      const result = await monitorOpenSimulatedTrades({ limit: 1 });
      assert.equal(result.skipped, true);
      assert.equal(result.reason, 'NEXUS_SIMULATED_AUDIT_DISABLED');
      assert.equal(calls, 0);
    } finally {
      exchange.fetchOHLCV = original;
    }
  });
});

test('runDailySimulatedAuditIfNeeded retorna skipped quando auditoria esta off', async () => {
  await withEnv('NEXUS_SIMULATED_AUDIT_ENABLED', 'false', async () => {
    const result = await runDailySimulatedAuditIfNeeded();

    assert.deepEqual(result, {
      skipped: true,
      reason: 'NEXUS_SIMULATED_AUDIT_DISABLED'
    });
  });
});
