import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import { requireCredits } from '../middlewares/saasCreditMiddleware.js';
import { User } from '../models/User.js';
import { saasManager } from '../services/saasManager.js';

function createResponse(statusCode) {
  const response = new EventEmitter();
  response.statusCode = statusCode;
  response.writableFinished = true;
  response.destroyed = false;
  response.status = (status) => {
    response.statusCode = status;
    return response;
  };
  response.json = () => response;
  return response;
}

describe('saasCreditMiddleware refund policy', () => {
  it('estorna fundamental quando a resposta termina com erro', async () => {
    const originalFindOne = User.findOne;
    const originalConsume = saasManager.consumeCredits;
    const originalRefund = saasManager.refundCredits;
    const refunds = [];
    User.findOne = async () => ({ _id: 'user-id' });
    saasManager.consumeCredits = async () => ({
      cost: 15,
      deductMonthly: 10,
      deductPurchased: 5,
      referenceId: 'usage-id',
    });
    saasManager.refundCredits = async (...args) => {
      refunds.push(args);
      return true;
    };

    try {
      const middleware = requireCredits('analise_fundamental', { refundOnFailure: true });
      const response = createResponse(500);
      let nextCalled = false;
      await middleware(
        { user: { uid: 'uid', email: 'user@example.com' }, headers: {} },
        response,
        () => { nextCalled = true; },
      );
      response.emit('finish');
      await new Promise((resolve) => setImmediate(resolve));

      assert.equal(nextCalled, true);
      assert.equal(refunds.length, 1);
      assert.equal(refunds[0][0], 'user-id');
      assert.match(refunds[0][2], /failed_or_aborted_finish_status_500/);
    } finally {
      User.findOne = originalFindOne;
      saasManager.consumeCredits = originalConsume;
      saasManager.refundCredits = originalRefund;
    }
  });

  it('nao estorna quando a resposta termina com sucesso', async () => {
    const originalFindOne = User.findOne;
    const originalConsume = saasManager.consumeCredits;
    const originalRefund = saasManager.refundCredits;
    let refunded = false;
    User.findOne = async () => ({ _id: 'user-id' });
    saasManager.consumeCredits = async () => ({
      cost: 15,
      deductMonthly: 15,
      deductPurchased: 0,
      referenceId: 'usage-id-success',
    });
    saasManager.refundCredits = async () => {
      refunded = true;
      return true;
    };

    try {
      const middleware = requireCredits('analise_fundamental', { refundOnFailure: true });
      const response = createResponse(200);
      let nextCalled = false;
      await middleware(
        { user: { uid: 'uid', email: 'user@example.com' }, headers: {} },
        response,
        () => { nextCalled = true; },
      );
      response.emit('finish');
      await new Promise((resolve) => setImmediate(resolve));

      assert.equal(nextCalled, true);
      assert.equal(refunded, false);
    } finally {
      User.findOne = originalFindOne;
      saasManager.consumeCredits = originalConsume;
      saasManager.refundCredits = originalRefund;
    }
  });

  it('estorna uma unica vez quando finish e close sao emitidos para a mesma falha', async () => {
    const originalFindOne = User.findOne;
    const originalConsume = saasManager.consumeCredits;
    const originalRefund = saasManager.refundCredits;
    const refunds = [];
    User.findOne = async () => ({ _id: 'fixture-user' });
    saasManager.consumeCredits = async () => ({ cost: 15, referenceId: 'fixture-usage' });
    saasManager.refundCredits = async (...args) => { refunds.push(args); return true; };
    try {
      const response = createResponse(500);
      let nextCalled = false;
      await requireCredits('analise_fundamental', { refundOnFailure: true })(
        { user: { uid: 'fixture-uid', email: 'fixture@example.com' }, headers: {} }, response,
        () => { nextCalled = true; },
      );
      assert.equal(nextCalled, true);
      response.emit('finish');
      response.emit('close');
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(refunds.length, 1);
      assert.equal(refunds[0][0], 'fixture-user');
    } finally {
      User.findOne = originalFindOne;
      saasManager.consumeCredits = originalConsume;
      saasManager.refundCredits = originalRefund;
    }
  });
});
