import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { buildMarketIdentityKey, normalizeMarketSymbol } from '../../src/services/marketIdentity.js';

const apply = process.argv.includes('--apply');
const dryRun = process.argv.includes('--dry-run') || !apply;
const rollbackPlanOnly = process.argv.includes('--rollback-plan');

if (rollbackPlanOnly) {
  console.log(JSON.stringify({
    rollback: [
      'restore documents from the generated logical backup',
      'drop marketIdentityKey_1 and exchange_1_marketType_1_symbol_1',
      'recreate legacy symbol_1 only after manually resolving Spot/Futures collisions',
    ],
  }, null, 2));
  process.exit(0);
}

if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI_REQUIRED');
await mongoose.connect(process.env.MONGODB_URI);
const collection = mongoose.connection.collection('radars');
const documents = await collection.find({}).toArray();
const normalized = documents.map(document => {
  const exchange = String(document.exchange || 'binance').toLowerCase();
  const marketType = String(document.marketType || 'futures').toLowerCase();
  const symbol = normalizeMarketSymbol(document.symbol);
  return { ...document, exchange, marketType, symbol, marketIdentityKey: buildMarketIdentityKey({ exchange, marketType, symbol }) };
});
const groups = new Map();
for (const document of normalized) {
  const list = groups.get(document.marketIdentityKey) || [];
  list.push(String(document._id));
  groups.set(document.marketIdentityKey, list);
}
const collisions = [...groups.entries()].filter(([, ids]) => ids.length > 1).map(([marketIdentityKey, ids]) => ({ marketIdentityKey, ids }));
const report = { mode: dryRun ? 'dry-run' : 'apply', total: documents.length, collisions };

if (apply) {
  if (collisions.length > 0) throw new Error(`RADAR_IDENTITY_COLLISIONS:${collisions.length}`);
  const backupDir = path.resolve('backend/data/migrations');
  await fs.mkdir(backupDir, { recursive: true });
  const backupPath = path.join(backupDir, `radar-market-identity-backup-${Date.now()}.json`);
  await fs.writeFile(backupPath, JSON.stringify(documents, null, 2));
  for (const document of normalized) {
    await collection.updateOne({ _id: document._id }, { $set: {
      exchange: document.exchange,
      marketType: document.marketType,
      symbol: document.symbol,
      marketIdentityKey: document.marketIdentityKey,
    } });
  }
  const indexes = await collection.indexes();
  const legacy = indexes.find(index => index.unique === true && Object.keys(index.key).length === 1 && index.key.symbol === 1);
  await collection.createIndex({ exchange: 1, marketType: 1, symbol: 1 }, { unique: true, name: 'exchange_1_marketType_1_symbol_1' });
  await collection.createIndex({ marketIdentityKey: 1 }, { unique: true, name: 'marketIdentityKey_1' });
  if (legacy) await collection.dropIndex(legacy.name);
  report.backupPath = backupPath;
}

console.log(JSON.stringify(report, null, 2));
await mongoose.disconnect();
