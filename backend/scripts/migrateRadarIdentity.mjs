import 'dotenv/config';
import mongoose from 'mongoose';
import { Radar } from '../src/models/Radar.js';
import { buildRadarIdentity, normalizeRadarExchange } from '../src/services/scanner/radarIdentity.js';

const apply = process.argv.includes('--apply');

if (!process.env.MONGO_URI) throw new Error('MONGO_URI_REQUIRED');
await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
try {
  const entries = await Radar.find({}).sort({ createdAt: 1 });
  const seen = new Set();
  const updates = [];
  const duplicates = [];
  for (const entry of entries) {
    const identity = buildRadarIdentity({
      exchange: normalizeRadarExchange(entry.exchange || 'binance'),
      symbol: entry.symbol,
      marketType: entry.marketType || 'futures'
    });
    const key = `${identity.exchange}|${identity.symbol}|${identity.marketType}`;
    if (seen.has(key)) {
      duplicates.push({ id: String(entry._id), key });
      continue;
    }
    seen.add(key);
    updates.push({ updateOne: { filter: { _id: entry._id }, update: { $set: identity } } });
  }
  console.log(JSON.stringify({ dryRun: !apply, entries: entries.length, updates: updates.length, duplicateKeys: duplicates }, null, 2));
  if (duplicates.length) throw new Error('RADAR_IDENTITY_DUPLICATES_REQUIRE_MANUAL_REVIEW');
  if (apply) {
    if (updates.length) await Radar.bulkWrite(updates, { ordered: true });
    const indexes = await Radar.collection.indexes();
    if (indexes.some(index => index.name === 'symbol_1' && index.unique === true)) {
      await Radar.collection.dropIndex('symbol_1');
    }
    await Radar.syncIndexes();
  }
} finally {
  await mongoose.disconnect();
}
