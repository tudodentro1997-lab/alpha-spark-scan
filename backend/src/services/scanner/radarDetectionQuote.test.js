import test from 'node:test';
import assert from 'node:assert/strict';
import { assessDetectionQuote } from './radarDetectionQuote.js';

const at = 1700000010000;
const identity = { symbol: 'BTC/USDT', exchange: 'binance', market: 'spot' };
const quote = { ...identity, price: 100, eventAt: at - 500, receivedAt: at - 300, requestedAt: at - 1000 };
test('current quote with matching identity is eligible', () => assert.equal(assessDetectionQuote(quote, identity, at).status, 'VALID'));
for (const [name, candidate, expected] of [
  ['missing', null, 'MISSING'],
  ['stale', { ...quote, eventAt: at - 15001 }, 'STALE'],
  ['future event', { ...quote, eventAt: at + 1 }, 'FUTURE'],
  ['future receipt', { ...quote, receivedAt: at + 1 }, 'FUTURE'],
  ['wrong symbol', { ...quote, symbol: 'ETH/USDT' }, 'IDENTITY_MISMATCH'],
  ['wrong exchange', { ...quote, exchange: 'bybit' }, 'IDENTITY_MISMATCH'],
  ['wrong market', { ...quote, market: 'futures' }, 'IDENTITY_MISMATCH'],
  ['invalid price', { ...quote, price: Infinity }, 'INVALID'],
  ['missing event time', { ...quote, eventAt: null }, 'INVALID'],
  ['invalid receive ordering', { ...quote, requestedAt: at }, 'INVALID']
]) test(name, () => assert.equal(assessDetectionQuote(candidate, identity, at).status, expected));
test('futures identity is accepted only for its own ticker', () => {
  const futures = { ...identity, symbol: 'BTC/USDT:USDT', market: 'futures' };
  assert.equal(assessDetectionQuote({ ...quote, ...futures }, futures, at).status, 'VALID');
});
