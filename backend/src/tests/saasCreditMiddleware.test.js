import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import { requireCredits } from '../middlewares/saasCreditMiddleware.js';
import { User } from '../models/User.js';
import { saasManager } from '../services/saasManager.js';

function createResponse(statusCode) {
  const response = new EventEmitter();
  response.statusCode = statusCode;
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
        { user: { uid: 'uid', email: 'user@example.com' } },
        response,
        () => { nextCalled = true; },
      );
      response.emit('finish');
      await new Promise((resolve) => setImmediate(resolve));

      assert.equal(nextCalled, true);
      assert.equal(refunds.length, 1);
      assert.equal(refunds[0][0], 'user-id');
      assert.match(refunds[0][2], /failed_http_500/);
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
      await middleware(
        { user: { uid: 'uid', email: 'user@example.com' } },
        response,
        () => {},
      );
      response.emit('finish');
      await new Promise((resolve) => setImmediate(resolve));

      assert.equal(refunded, false);
    } finally {
      User.findOne = originalFindOne;
      saasManager.consumeCredits = originalConsume;
      saasManager.refundCredits = originalRefund;
    }
  });
});
