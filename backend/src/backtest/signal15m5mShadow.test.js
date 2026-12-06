import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIGNAL_15M_5M_STATES,
  createSignal15mThesis,
  evaluateSignal5mTrigger,
  summarizeSignal15m5mShadow
} from './signal15m5mShadow.js';

const START = Date.UTC(2026, 6, 1, 12, 0, 0);

function analysis(direction = 'LONG') {
  return {
    symbol: 'BTC/USDT',
    rawSignal: direction,
    setupType: 'BULLISH_CONTINUATION',
    score100: 72,
    marketSnapshot: { asOfTime: START },
    tradeStrategy: {
      plannedEntry: 100,
      stopLoss: direction === 'LONG' ? 98 : 102,
      takeProfit: direction === 'LONG' ? 104 : 96
    }
  };
}

function candle(closeTime, { open = 100, high = 101, low = 99, close = 100.5 } = {}) {
  return { openTime: closeTime - 5 * 60_000, closeTime, open, high, low, close, volume: 1000 };
}

test('cria tese 15m com direcao e plano congelados', () => {
  const created = createSignal15mThesis({ analysis: analysis(), timestamp: START, marketType: 'spot' });
  assert.equal(created.accepted, true);
  assert.equal(created.thesis.direction, 'LONG');
  assert.deepEqual(created.thesis.plan.targets, [104]);
  assert.equal(Object.isFrozen(created.thesis), true);
  assert.equal(Object.isFrozen(created.thesis.plan), true);
});

test('NO_TRADE e plano invalido nao criam sinal 15m', () => {
  assert.equal(createSignal15mThesis({ analysis: analysis('NO_TRADE'), timestamp: START }).accepted, false);
  const invalid = analysis('LONG');
  invalid.tradeStrategy.stopLoss = 101;
  assert.equal(createSignal15mThesis({ analysis: invalid, timestamp: START }).reason, 'INVALID_FROZEN_15M_PLAN');
});

test('nao usa o mesmo candle que criou a tese como confirmacao 5m', () => {
  const { thesis } = createSignal15mThesis({ analysis: analysis(), timestamp: START });
  const result = evaluateSignal5mTrigger({
    thesis,
    asOfTime: START,
    candles5m: [candle(START)],
    microTrigger: { available: true, confirmed: true, signal: 'LONG' }
  });
  assert.equal(result.state, SIGNAL_15M_5M_STATES.WAITING_5M_TRIGGER);
  assert.equal(result.reason, 'WAIT_NEXT_CLOSED_5M_CANDLE');
});

test('gatilho fechado 5m confirma a tese sem alterar direcao ou plano', () => {
  const { thesis } = createSignal15mThesis({ analysis: analysis(), timestamp: START });
  const result = evaluateSignal5mTrigger({
    thesis,
    asOfTime: START + 5 * 60_000,
    candles5m: [candle(START + 5 * 60_000)],
    microTrigger: { available: true, confirmed: true, signal: 'LONG', reason: 'displacement' }
  });
  assert.equal(result.state, SIGNAL_15M_5M_STATES.ENTRY_5M_READY);
  assert.equal(result.direction, 'LONG');
  assert.deepEqual(result.frozenPlan, thesis.plan);
  assert.equal(result.shadowEntryPrice, 100.5);
  assert.ok(result.remainingTp1R > 0);
});

test('ruido 5m oposto nao transforma LONG em SHORT', () => {
  const { thesis } = createSignal15mThesis({ analysis: analysis(), timestamp: START });
  const result = evaluateSignal5mTrigger({
    thesis,
    asOfTime: START + 5 * 60_000,
    candles5m: [candle(START + 5 * 60_000)],
    microTrigger: { available: true, confirmed: true, signal: 'SHORT' }
  });
  assert.equal(result.state, SIGNAL_15M_5M_STATES.WAITING_5M_TRIGGER);
  assert.equal(result.direction, 'LONG');
  assert.equal(result.reason, 'OPPOSITE_5M_NOISE_IGNORED');
});

test('permanece aguardando quando o 5m fechado nao confirma', () => {
  const { thesis } = createSignal15mThesis({ analysis: analysis(), timestamp: START });
  const result = evaluateSignal5mTrigger({
    thesis,
    asOfTime: START + 5 * 60_000,
    candles5m: [candle(START + 5 * 60_000)],
    microTrigger: { available: true, confirmed: false, signal: 'LONG', reason: 'volume_pending' }
  });
  assert.equal(result.state, SIGNAL_15M_5M_STATES.WAITING_5M_TRIGGER);
  assert.equal(result.reason, 'CLOSED_5M_TRIGGER_NOT_CONFIRMED');
});

test('invalida pela estrutura antes de aceitar gatilho', () => {
  const { thesis } = createSignal15mThesis({ analysis: analysis(), timestamp: START });
  const result = evaluateSignal5mTrigger({
    thesis,
    asOfTime: START + 5 * 60_000,
    candles5m: [candle(START + 5 * 60_000, { low: 97.5, high: 100, close: 98.5 })],
    microTrigger: { available: true, confirmed: true, signal: 'LONG' }
  });
  assert.equal(result.state, SIGNAL_15M_5M_STATES.INVALIDATED);
});

test('bloqueia candle futuro e expira por TTL', () => {
  const { thesis } = createSignal15mThesis({ analysis: analysis(), timestamp: START, ttlMinutes: 15 });
  const blocked = evaluateSignal5mTrigger({
    thesis,
    asOfTime: START + 5 * 60_000,
    candles5m: [candle(START + 10 * 60_000)],
    microTrigger: { available: true, confirmed: true, signal: 'LONG' }
  });
  assert.equal(blocked.state, SIGNAL_15M_5M_STATES.DATA_BLOCKED);

  const expired = evaluateSignal5mTrigger({
    thesis,
    asOfTime: START + 20 * 60_000,
    candles5m: [candle(START + 20 * 60_000)],
    microTrigger: { available: true, confirmed: true, signal: 'LONG' }
  });
  assert.equal(expired.state, SIGNAL_15M_5M_STATES.EXPIRED);
});

test('resume conversao sem tratar pendente como win', () => {
  const summary = summarizeSignal15m5mShadow({
    theses: [{}, {}, {}],
    rejected: [{}],
    transitions: [
      { state: SIGNAL_15M_5M_STATES.ENTRY_5M_READY, outcome: { targetHit: true, stopHit: false, pnlR: 1.2 } },
      { state: SIGNAL_15M_5M_STATES.INVALIDATED },
      { state: SIGNAL_15M_5M_STATES.WAITING_5M_TRIGGER }
    ]
  });
  assert.equal(summary.entry5mReady, 1);
  assert.equal(summary.invalidated, 1);
  assert.equal(summary.pending, 1);
  assert.ok(Math.abs(summary.triggerConversionPct - (100 / 3)) < 1e-9);
  assert.equal(summary.diagnosticOutcome.evaluated, 1);
  assert.equal(summary.diagnosticOutcome.totalR, 1.2);
});
