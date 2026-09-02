import test from 'node:test';
import assert from 'node:assert';
import {
  buildUnavailableDerivatives,
  markDerivativesAvailable
} from '../services/scanner/marketDataAvailability.js';
import { exchange } from '../services/exchange.js';

test('unavailable derivatives are explicit and never fabricated as zero market data', () => {
  const derivatives = buildUnavailableDerivatives('FETCH_FAILED');

  assert.strictEqual(derivatives.available, false);
  assert.strictEqual(derivatives.reason, 'FETCH_FAILED');
  assert.strictEqual(derivatives.fundingRate, null);
  assert.strictEqual(derivatives.openInterest, null);
  assert.strictEqual(derivatives.oiChangePct, null);
  assert.deepStrictEqual(derivatives.oiHistory, []);
});

test('successful derivatives retain source values and expose availability', () => {
  const derivatives = markDerivativesAvailable({ fundingRate: 0, openInterest: 123 });

  assert.strictEqual(derivatives.available, true);
  assert.strictEqual(derivatives.fundingRate, 0);
  assert.strictEqual(derivatives.openInterest, 123);
});

test('exchange derivative payload keeps missing sources unavailable and preserves real zero funding', () => {
  const missing = exchange.buildDerivativesPayload(null, null, []);
  const realZero = exchange.buildDerivativesPayload({ fundingRate: 0 }, null, []);

  assert.strictEqual(missing.available, false);
  assert.strictEqual(missing.fundingRate, null);
  assert.strictEqual(missing.openInterest, null);
  assert.strictEqual(realZero.available, true);
  assert.strictEqual(realZero.fundingRate, 0);
});
