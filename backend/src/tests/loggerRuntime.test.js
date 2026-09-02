import test from 'node:test';
import assert from 'node:assert/strict';
import { isTestRuntime } from '../utils/logger.js';

test('logger separa execucoes de teste dos logs operacionais', () => {
  assert.equal(isTestRuntime({ NODE_TEST_CONTEXT: 'child-v8' }), true);
  assert.equal(isTestRuntime({ NODE_ENV: 'test' }), true);
  assert.equal(isTestRuntime({ NODE_ENV: 'production' }), false);
});
