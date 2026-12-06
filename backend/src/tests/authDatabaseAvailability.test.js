import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { requireDatabase } from '../middlewares/database.js';
import { sendError } from '../utils/response.js';

function createResponse() {
  return {
    statusCode: null,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    }
  };
}

test('auth database guard returns a controlled 503 while MongoDB is not ready', async () => {
  await mongoose.disconnect();
  const response = createResponse();
  let nextCalled = false;

  requireDatabase({}, response, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(response.statusCode, 503);
  assert.equal(response.payload.code, 'DATABASE_UNAVAILABLE');
  assert.match(response.payload.message, /temporariamente indisponível/i);
});

test('buffering timeout is normalized instead of exposing the Mongoose query', () => {
  const response = createResponse();
  sendError(
    response,
    new Error('Operation `users.findOne()` buffering timed out after 10000ms'),
    401
  );

  assert.equal(response.statusCode, 503);
  assert.equal(response.payload.code, 'DATABASE_UNAVAILABLE');
  assert.doesNotMatch(response.payload.message, /users\.findOne|buffering timed out/i);
});

test('Mongo session client mismatch is returned as a safe service-unavailable error', () => {
  const response = createResponse();
  sendError(response, new Error('ClientSession must be from the same MongoClient'), 401);

  assert.equal(response.statusCode, 503);
  assert.equal(response.payload.code, 'DATABASE_UNAVAILABLE');
  assert.match(response.payload.message, /temporariamente indisponível/i);
  assert.doesNotMatch(JSON.stringify(response.payload), /ClientSession|MongoClient/i);
});
