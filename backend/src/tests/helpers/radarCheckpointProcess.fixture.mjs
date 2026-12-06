import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Radar } from '../../models/Radar.js';
import { persistRadarMovement } from '../../services/scanner/radarMovementObservation.js';

const [uri, id, firstArg, lastArg, mode] = process.argv.slice(2);
const parsed = new URL(uri);
if (parsed.protocol !== 'mongodb:' || parsed.hostname !== '127.0.0.1' || !parsed.pathname.startsWith('/andros-security-audit-20261025-')) {
  throw new Error('NON_ISOLATED_DATABASE_FORBIDDEN');
}
const db = await mongoose.createConnection(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 1000 }).asPromise();
const Model = db.model('Radar', Radar.schema);
const step = 900000, start = Date.UTC(2026, 0, 1);
const identity = { exchange: 'binance', marketType: 'spot', symbol: 'BTC/USDT', timeframe: '15m' };
const candle = n => ({ time: start + n * step, closeTime: start + (n + 1) * step,
  open: 100, high: 110, low: 99, close: 100 + n / 10, volume: 10, isClosed: true });
for (let n = Number(firstArg); n <= Number(lastArg); n++) {
  const entry = await Model.findById(id).lean();
  assert.ok(entry && entry.opportunityId === 'local-restart');
  const rows = Array.from({ length: Math.min(n - 1, 56) }, (_, i) => candle(n - Math.min(n - 1, 56) + i));
  const now = start + n * step;
  Object.defineProperty(rows, 'collection', { value: { ...identity, receivedAt: now } });
  const result = await persistRadarMovement({ entry, candles: rows, symbol: identity.symbol, marketType: 'spot',
    model: Model, requestStartedAt: now, asOf: now, incremental: true });
  assert.equal(result.status, 'MOVEMENT_FAVORABLE');
}
if (mode === 'crash-after-ack') process.exit(73);
await db.close();
