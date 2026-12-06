import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { RadarShadowTradeStream } from './radarShadowTradeStream.js';

class Socket extends EventEmitter {
  static OPEN = 1;
  static instances = [];
  constructor(url) { super(); this.url = url; this.readyState = 0; Socket.instances.push(this); }
  open() { this.readyState = 1; this.emit('open'); }
  close() { this.readyState = 3; this.emit('close'); }
  trade(value) { this.emit('message', JSON.stringify({ data: value })); }
}
test('trade feed bounds symbols, preserves chronology and invalidates on disconnect', () => {
  Socket.instances = []; let now = 10000;
  const stream = new RadarShadowTradeStream({ Socket, clock: () => now }); stream.start();
  const [spot, futures] = Socket.instances; spot.open(); futures.open();
  spot.trade({ e: 'aggTrade', s: 'BTCUSDT', p: '100', a: 3, T: 9900 });
  assert.equal(stream.latest('BTC/USDT', 'spot', now).price, 100);
  assert.equal(stream.latest('BTC/USDT:USDT', 'futures', now), null);
  now = 10100; spot.trade({ e: 'aggTrade', s: 'BTCUSDT', p: '101', a: 5, T: 10050 });
  assert.equal(stream.status().spot.gaps, 1);
  assert.equal(stream.latest('BTC/USDT', 'spot', 10000), null);
  spot.trade({ e: 'aggTrade', s: 'BTCUSDT', p: '102', a: 4, T: 10000 });
  assert.equal(stream.latest('BTC/USDT', 'spot', now), null);
  spot.trade({ e: 'aggTrade', s: 'FOOUSDT', p: '102', a: 6, T: 10000 });
  assert.equal(stream.status().spot.invalid, 2);
  spot.trade({ e: 'aggTrade', s: 'BTCUSDT', p: '103', a: 6, T: 10050 });
  assert.ok(stream.latest('BTC/USDT', 'spot', now));
  spot.trade({ e: 'aggTrade', s: 'BTCUSDT', p: '104', a: 7, T: now + 1 });
  assert.equal(stream.latest('BTC/USDT', 'spot', now), null);
  assert.equal(stream.status().spot.invalidReasons.FUTURE_EXCHANGE_TIME, 1);
  spot.close(); assert.equal(stream.latest('BTC/USDT', 'spot', now), null);
  stream.stop();
});
