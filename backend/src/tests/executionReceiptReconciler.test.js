import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileExecutionReceipts } from '../services/executionReceiptReconciler.js';

function fixture({ marketType = 'spot', direction = 'LONG', exchange = 'binance' } = {}) {
  const scope = { accountId: 'test-account', exchange, marketType, symbol: 'BTC/USDT' };
  const trade = { ...scope, tradeId: 't1', baseAsset: 'BTC', quoteAsset: 'USDT', direction, mode: 'REAL', status: 'CLOSED',
    physicalExecutionConfirmed: true, openedAt: 1000, closedAt: 3000, entryOrderIds: ['e1'], exitOrderIds: ['x1'],
    linear: true, contractSize: 1, settleAsset: 'USDT', initialRiskQuote: 5 };
  const receipts = { ...scope, evidenceType: 'EXCHANGE_RECEIPTS', source: 'OFFLINE_TEST_FIXTURE',
    coverage: { fillsComplete: true, feesComplete: true, funding: { complete: true, exclusiveExposure: true, from: 1000, to: 3000 } },
    orders: [{ orderId: 'e1', terminal: true, filledQuantity: 1 }, { orderId: 'x1', terminal: true, filledQuantity: 1 }],
    fills: [
      { id: 'a', orderId: 'e1', side: direction === 'LONG' ? 'buy' : 'sell', price: 100, amount: 1, timestamp: 1000, fee: { currency: 'USDT', cost: 0.1 } },
      { id: 'b', orderId: 'x1', side: direction === 'LONG' ? 'sell' : 'buy', price: direction === 'LONG' ? 110 : 90, amount: 1, timestamp: 2000, fee: { currency: 'USDT', cost: 0.1 } }
    ], funding: [] };
  return { trade, receipts };
}

for (const exchange of ['binance', 'bybit', 'generic-test-venue']) {
  test(`quote fee reconciliation is source-independent: ${exchange}`, () => {
    const { trade, receipts } = fixture({ exchange });
    const result = reconcileExecutionReceipts(trade, receipts);
    assert.equal(result.reconciled, true);
    assert.equal(result.pnlQuote, 9.8);
    assert.equal(result.pnlR, 9.8 / 5);
    assert.equal(result.liveAccountVerified, false);
  });
}

test('SHORT linear futures include allocated signed funding', () => {
  const { trade, receipts } = fixture({ marketType: 'futures', direction: 'SHORT' });
  receipts.funding = [{ id: 'f', tradeId: 't1', timestamp: 1500, amountQuote: -0.2, currency: 'USDT' }];
  const result = reconcileExecutionReceipts(trade, receipts);
  assert.ok(Math.abs(result.pnlQuote - 9.6) < 1e-12);
});

test('partial exits and entry fills aggregate by quantity rather than last price', () => {
  const { trade, receipts } = fixture();
  trade.exitOrderIds.push('x2');
  receipts.fills[1].amount = 0.4;
  receipts.fills.push({ ...receipts.fills[1], id: 'c', orderId: 'x2', amount: 0.6, price: 105, timestamp: 2500 });
  receipts.orders[1].filledQuantity = 0.4;
  receipts.orders.push({ orderId: 'x2', terminal: true, filledQuantity: 0.6 });
  assert.ok(Math.abs(reconcileExecutionReceipts(trade, receipts).pnlQuote - 6.7) < 1e-12);
});

test('Spot base-asset entry fee reduces sellable inventory without double debit', () => {
  const { trade, receipts } = fixture();
  receipts.fills[0].fee = { cost: 0.001, currency: 'BTC' };
  receipts.fills[1].amount = 0.999;
  receipts.orders[1].filledQuantity = 0.999;
  const result = reconcileExecutionReceipts(trade, receipts);
  assert.equal(result.reconciled, true);
  assert.ok(Math.abs(result.pnlQuote - (0.999 * 110 - 100 - 0.1)) < 1e-12);
  assert.equal(result.feesQuote, 0.1);
});

test('third-currency fees require a conversion anchored to the fill, never current price', () => {
  const { trade, receipts } = fixture();
  receipts.fills[0].fee = { cost: 0.001, currency: 'BNB' };
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, null);
  receipts.fills[0].fee.conversion = { rate: 500, quoteAsset: 'USDT', timestamp: 1000, source: 'TEST_HISTORICAL_RATE' };
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, 9.4);
  receipts.fills[0].fee.conversion.timestamp = 4000;
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, null);
});

test('duplicate receipts are idempotent and conflicts are rejected', () => {
  const { trade, receipts } = fixture();
  receipts.fills.push({ ...receipts.fills[0] });
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, 9.8);
  receipts.fills[2].price = 101;
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, null);
});

for (const key of ['accountId', 'marketType', 'exchange', 'symbol']) {
  test(`receipts cannot cross identity boundary: ${key}`, () => {
    const { trade, receipts } = fixture(); receipts[key] = 'other';
    assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, null);
  });
}

for (const reason of ['missingFee', 'missingExit', 'openOrder', 'unknownFeeCoverage', 'afterClose', 'unallocatedFunding', 'missingFunding', 'openPosition', 'virtual']) {
  test(`incomplete evidence stays indeterminate: ${reason}`, () => {
    const { trade, receipts } = fixture({ marketType: 'futures' });
    if (reason === 'missingFee') delete receipts.fills[0].fee;
    if (reason === 'missingExit') receipts.fills.pop();
    if (reason === 'openOrder') receipts.orders[0].terminal = false;
    if (reason === 'unknownFeeCoverage') delete receipts.coverage.feesComplete;
    if (reason === 'afterClose') receipts.fills[1].timestamp = 3001;
    if (reason === 'unallocatedFunding') receipts.funding = [{ id: 'f', timestamp: 1500, amountQuote: 1, currency: 'USDT' }];
    if (reason === 'missingFunding') delete receipts.coverage.funding;
    if (reason === 'openPosition') receipts.fills[1].amount = 0.5;
    if (reason === 'virtual') trade.physicalExecutionConfirmed = false;
    const result = reconcileExecutionReceipts(trade, receipts);
    assert.equal(result.reconciled, false);
    assert.equal(result.pnlQuote, null);
  });
}

test('zero commission must be explicit; a null commission is not free', () => {
  const { trade, receipts } = fixture();
  receipts.fills.forEach(fill => { fill.fee.cost = 0; });
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, 10);
  receipts.fills[0].fee.cost = null;
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, null);
});

test('missing initial risk never invents an R denominator', () => {
  const { trade, receipts } = fixture(); delete trade.initialRiskQuote;
  const result = reconcileExecutionReceipts(trade, receipts);
  assert.equal(result.pnlQuote, 9.8);
  assert.equal(result.pnlR, null);
});

test('over-close and unsupported inverse contracts cannot create net profit', () => {
  const { trade, receipts } = fixture({ marketType: 'futures' });
  receipts.fills[1].amount = 2;
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, null);
  receipts.fills[1].amount = 1; trade.linear = false;
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, null);
});

test('malformed envelopes and rows fail closed without throwing', () => {
  assert.equal(reconcileExecutionReceipts(null, null).pnlQuote, null);
  const { trade, receipts } = fixture({ marketType: 'futures' });
  receipts.funding = {};
  receipts.fills.push(null);
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, null);
});

test('one-way BOTH position requires explicit exclusive-position coverage', () => {
  const { trade, receipts } = fixture({ marketType: 'futures' });
  receipts.fills.forEach(fill => { fill.positionSide = 'BOTH'; });
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, null);
  trade.positionMode = 'ONE_WAY';
  receipts.coverage.exclusivePosition = true;
  assert.equal(reconcileExecutionReceipts(trade, receipts).pnlQuote, 9.8);
});
