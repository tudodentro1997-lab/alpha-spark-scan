import test from 'node:test';
import assert from 'node:assert/strict';
import { assessRadarQuote } from '../services/scanner/radarQuoteObservation.js';

const now = Date.UTC(2026, 0, 1, 1);
const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT' };
const entry = { _id: 'r1', ...identity, opportunityId: 'o1', initialThesis: { snapshotId: 'd1' } };
const trigger = { status: 'TECHNICAL_TRIGGER_OBSERVED', operational: false, entryStatus: 'NOT_EVALUATED',
  opportunityId: 'o1', detectionSnapshotId: 'd1', movementSnapshotId: 'm1', identity, direction: 'LONG',
  triggerTimeframe: '5m', mode: 'FULL', triggerClosedAt: now - 5000, validUntil: now + 60_000 };
const timing = { ...identity, requestedAt: now - 1000, receivedAt: now - 100 };
const ticker = { bid: 99.9, ask: 100.1, timestamp: now - 500 };
const input = { entry, trigger, timing, ticker, asOf: now };

test('cotacao recente e identificada e apenas observacional', () => {
  const q = assessRadarQuote(input);
  assert.equal(q.status, 'QUOTE_OBSERVED');
  assert.equal(q.bid, 99.9);
  assert.equal(q.ask, 100.1);
  assert.equal(q.operational, false);
  assert.equal(q.entryStatus, 'NOT_EVALUATED');
  assert.equal(q.validUntil, now - 500 + 15_000);
});

test('cotacao ausente, invertida, sem horario ou com valor invalido falha fechada', () => {
  for (const value of [null, {}, { ...ticker, bid: 101 }, { ...ticker, ask: 0 },
    { ...ticker, ask: true }, { ...ticker, bid: NaN }, { ...ticker, timestamp: null }]) {
    assert.notEqual(assessRadarQuote({ ...input, ticker: value }).status, 'QUOTE_OBSERVED');
  }
});

test('cotacao atrasada, futura, anterior ao gatilho ou recebida fora de ordem nao e atual', () => {
  for (const value of [now - 15_001, now + 1, now - 10_000]) {
    assert.notEqual(assessRadarQuote({ ...input, ticker: { ...ticker, timestamp: value } }).status, 'QUOTE_OBSERVED');
  }
  assert.notEqual(assessRadarQuote({ ...input, timing: { ...timing, requestedAt: now } }).status, 'QUOTE_OBSERVED');
  assert.notEqual(assessRadarQuote({ ...input, timing: { ...timing, receivedAt: now + 1 } }).status, 'QUOTE_OBSERVED');
});

test('ativo, exchange, mercado, tese e validade precisam coincidir', () => {
  for (const override of [
    { timing: { ...timing, symbol: 'ETH/USDT' } }, { timing: { ...timing, exchange: 'bybit' } },
    { timing: { ...timing, marketType: 'futures' } }, { entry: { ...entry, marketType: 'futures' } },
    { trigger: { ...trigger, opportunityId: 'o2' } }, { trigger: { ...trigger, validUntil: now } },
    { trigger: { ...trigger, status: 'NOT_CONFIRMED' } }, { trigger: { ...trigger, operational: true } },
    { trigger: { ...trigger, direction: 'SHORT' } }
  ]) assert.notEqual(assessRadarQuote({ ...input, ...override }).status, 'QUOTE_OBSERVED');
});

test('resultado nao copia payload arbitrario ou credenciais', () => {
  const output = assessRadarQuote({ ...input, ticker: { ...ticker, apiKey: 'should-not-appear' } });
  assert.equal(JSON.stringify(output).includes('should-not-appear'), false);
});
