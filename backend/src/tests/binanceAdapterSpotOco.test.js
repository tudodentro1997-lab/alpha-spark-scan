import assert from 'node:assert/strict';
import test from 'node:test';
import { BinanceAdapter } from '../services/exchange/BinanceAdapter.js';

test('BinanceAdapter sends a native Spot OCO instead of a virtual protection order', async () => {
  const adapter = Object.create(BinanceAdapter.prototype);
  adapter.marketType = 'spot';
  adapter.exchangeId = 'binance';
  let received;
  adapter.ccxt = {
    market: () => ({ id: 'BTCUSDT' }),
    amountToPrecision: (_symbol, value) => String(value),
    priceToPrecision: (_symbol, value) => String(value),
    privatePostOrderListOco: async params => {
      received = params;
      return {
        orderListId: 42,
        orderReports: [
          { orderId: 11, type: 'LIMIT_MAKER' },
          { orderId: 12, type: 'STOP_LOSS_LIMIT' }
        ]
      };
    }
  };

  const result = await adapter.createSpotOcoSellOrder('BTC/USDT', 0.01, {
    takeProfitPrice: 105,
    stopPrice: 98,
    stopLimitPrice: 97.8,
    clientOrderId: 'personal-oco-1'
  });

  assert.equal(result.success, true);
  assert.equal(result.orderListId, '42');
  assert.equal(result.takeProfitOrderId, '11');
  assert.equal(result.stopOrderId, '12');
  assert.equal(received.symbol, 'BTCUSDT');
  assert.equal(received.side, 'SELL');
  assert.equal(received.aboveType, 'LIMIT_MAKER');
  assert.equal(received.belowType, 'STOP_LOSS_LIMIT');
});

test('BinanceAdapter rejects OCO success when Binance does not confirm both child orders', async () => {
  const adapter = Object.create(BinanceAdapter.prototype);
  adapter.marketType = 'spot';
  adapter.exchangeId = 'binance';
  adapter.ccxt = {
    market: () => ({ id: 'BTCUSDT' }),
    amountToPrecision: (_symbol, value) => String(value),
    priceToPrecision: (_symbol, value) => String(value),
    privatePostOrderListOco: async () => ({ orderListId: 43, orderReports: [] })
  };
  const result = await adapter.createSpotOcoSellOrder('BTC/USDT', 0.01, {
    takeProfitPrice: 105,
    stopPrice: 98,
    stopLimitPrice: 97.8
  });
  assert.equal(result.success, false);
  assert.equal(result.error, 'SPOT_OCO_CHILD_ORDERS_UNCONFIRMED');
});
