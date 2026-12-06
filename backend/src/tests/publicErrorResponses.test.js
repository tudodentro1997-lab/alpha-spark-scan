import test from 'node:test';
import assert from 'node:assert/strict';
import { sendError } from '../utils/response.js';

function responseDouble() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('server errors never expose exception details in any environment', () => {
  const previousEnvironment = process.env.NODE_ENV;

  try {
    for (const environment of ['development', 'test', 'production']) {
      process.env.NODE_ENV = environment;
      const res = responseDouble();
      const error = Object.assign(new Error('MongoServerError: private database host'), {
        code: 'E11000',
        details: { host: 'private.internal' }
      });

      sendError(res, error, 500);

      assert.equal(res.statusCode, 500);
      assert.equal(res.body.code, 'INTERNAL_SERVER_ERROR');
      assert.equal(res.body.message, 'Ocorreu um erro temporário. Tente novamente em instantes.');
      assert.equal(res.body.error, res.body.message);
      assert.equal(res.body.details, null);
      assert.doesNotMatch(JSON.stringify(res.body), /MongoServerError|private\.internal|E11000/);
    }
  } finally {
    if (previousEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnvironment;
  }
});

test('client errors retain their intentional user-facing message', () => {
  const res = responseDouble();
  sendError(res, 'Dados insuficientes para esta análise.', 422);

  assert.equal(res.statusCode, 422);
  assert.equal(res.body.message, 'Dados insuficientes para esta análise.');
});
