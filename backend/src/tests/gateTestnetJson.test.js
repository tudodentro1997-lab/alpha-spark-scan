import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGateTestnetJson } from '../services/exchange/gateTestnetJson.js';
test('unsafe int64 identifiers retain their source digits',()=>{
  const result=parseGateTestnetJson('{"id":9007199254740993,"safe":123,"nested":[{"order_id":9223372036854775807}]}');
  assert.equal(result.id,'9007199254740993');assert.equal(result.safe,123);assert.equal(result.nested[0].order_id,'9223372036854775807');
});
test('malformed and imprecise exponential large integers fail closed',()=>{
  assert.throws(()=>parseGateTestnetJson('{invalid'));
  assert.throws(()=>parseGateTestnetJson('{"id":9.007199254740993e15}'),/TESTNET_UNSAFE_NUMBER/);
});
