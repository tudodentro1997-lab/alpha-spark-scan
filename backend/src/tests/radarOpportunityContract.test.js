import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRadarOpportunityV1 } from '../services/execution/radarOpportunityContract.js';

const now = 1800000000000;
const sample = { version:'radar-opportunity-v1', signalId:'opp-1', symbol:'BTC/USDT', sourceMarket:'futures', sourceExchange:'binance',
  direction:'LONG', issuedAt:now-1000, validUntil:now+1000, referencePrice:100, entryRange:{ low:99, high:101 },
  stopLoss:95, takeProfit:110, invalidation:95, timeframe:'15m', thesis:'pullback', reevaluationState:'WATCH', strategyVersion:'v1' };

test('valid contract is a validation result and does not grant authority', () => {
  const result = validateRadarOpportunityV1(sample, now);
  assert.deepEqual(result, { valid:true, errors:[] });
  assert.equal(result.isExecutable, undefined);
});
for (const [name, patch, code] of [
  ['version', {version:'v2'}, 'INVALID_VERSION'], ['signal', {signalId:''}, 'MISSING_SIGNALID'],
  ['symbol', {symbol:null}, 'MISSING_SYMBOL'], ['market', {sourceMarket:'unknown'}, 'INVALID_SOURCE_MARKET'],
  ['exchange', {sourceExchange:null}, 'MISSING_SOURCEEXCHANGE'], ['direction', {direction:'NO_TRADE'}, 'INVALID_DIRECTION'],
  ['future issue', {issuedAt:now+1}, 'INVALID_ISSUED_AT'], ['expiry', {validUntil:now}, 'INVALID_OR_EXPIRED_VALIDITY'],
  ['missing price', {referencePrice:null}, 'INVALID_REFERENCEPRICE'], ['inverted range', {entryRange:{low:101,high:99}}, 'INVALID_ENTRY_RANGE'],
  ['stop in range', {stopLoss:100}, 'INVALID_PLAN_GEOMETRY'], ['target in range', {takeProfit:100}, 'INVALID_PLAN_GEOMETRY'],
  ['invalidation', {invalidation:0}, 'INVALID_INVALIDATION'], ['timeframe', {timeframe:null}, 'MISSING_TIMEFRAME'],
  ['thesis', {thesis:''}, 'MISSING_THESIS'], ['reevaluation', {reevaluationState:null}, 'MISSING_REEVALUATIONSTATE'],
  ['strategy', {strategyVersion:null}, 'MISSING_STRATEGYVERSION'], ['boolean price', {stopLoss:true}, 'INVALID_STOPLOSS']
]) test(`reject ${name}`, () => assert.ok(validateRadarOpportunityV1({ ...sample, ...patch }, now).errors.includes(code)));
test('SHORT geometry is checked in the opposite direction', () => {
  assert.equal(validateRadarOpportunityV1({ ...sample, direction:'SHORT', stopLoss:105, takeProfit:90 }, now).valid, true);
  assert.equal(validateRadarOpportunityV1({ ...sample, direction:'SHORT' }, now).valid, false);
});
