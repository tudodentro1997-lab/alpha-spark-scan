import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ArchiveIndex } from '../models/ArchiveIndex.js';
import { AndrosIntelligentCandle } from '../models/AndrosIntelligentCandle.js';
import { archiveCollection, restoreArchive, ARCHIVE_TARGETS } from '../services/dbArchiveService.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ARCHIVE_ROOT = path.join(__dirname, '../../../archive');

describe('Database Archive Service Tests', () => {
  before(async () => {
    const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://localhost:27017/alpha-spark-test';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }
  });

  after(async () => {
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    // Clear test collections
    await ArchiveIndex.deleteMany({});
    await AndrosIntelligentCandle.deleteMany({});
  });

  test('Deve arquivar apenas registros mais antigos que o retention limit e gerar arquivo compactado no disco', async () => {
    const targetKey = 'androsintelligentcandles';
    const target = ARCHIVE_TARGETS[targetKey];
    
    // Create fetch times
    const now = new Date();
    const oldDate1 = new Date();
    oldDate1.setDate(oldDate1.getDate() - 3); // 3 days ago (should be archived)
    const oldDate2 = new Date();
    oldDate2.setDate(oldDate2.getDate() - 4); // 4 days ago (should be archived)
    const recentDate = new Date();
    recentDate.setDate(recentDate.getDate() - 1); // 1 day ago (should NOT be archived)

    // Insert mock candles
    await AndrosIntelligentCandle.create([
      { market: 'crypto', symbol: 'BTC/USDT', provider: 'binance', timeframe: '15m', openTime: oldDate1, open: 60000, high: 60100, low: 59900, close: 60050, volume: 10, fetchedAt: oldDate1 },
      { market: 'crypto', symbol: 'ETH/USDT', provider: 'binance', timeframe: '15m', openTime: oldDate2, open: 3000, high: 3050, low: 2990, close: 3010, volume: 20, fetchedAt: oldDate2 },
      { market: 'crypto', symbol: 'SOL/USDT', provider: 'binance', timeframe: '15m', openTime: recentDate, open: 140, high: 142, low: 139, close: 141, volume: 30, fetchedAt: recentDate }
    ]);

    // Run archival
    const result = await archiveCollection(targetKey);
    assert.strictEqual(result.success, true);
    assert.strictEqual(result.count, 2); // 2 old candles archived

    // Verify database counts
    const activeCandles = await AndrosIntelligentCandle.find({});
    assert.strictEqual(activeCandles.length, 1);
    assert.strictEqual(activeCandles[0].symbol, 'SOL/USDT'); // Only the recent one remains

    // Verify ArchiveIndex
    const indexRecords = await ArchiveIndex.find({});
    assert.strictEqual(indexRecords.length, 1);
    const index = indexRecords[0];
    assert.strictEqual(index.recordCount, 2);
    assert.strictEqual(index.collectionName, 'androsintelligentcandles');
    assert.ok(index.fileSize > 0);
    assert.ok(index.sha256);

    // Verify physical file on disk
    const filePath = path.join(ARCHIVE_ROOT, index.collectionName, index.fileName);
    assert.ok(fs.existsSync(filePath));
    
    // Clean up created file
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  });

  test('Deve restaurar dados a partir do arquivo compactado de volta para o banco', async () => {
    const targetKey = 'androsintelligentcandles';
    
    const oldDate1 = new Date();
    oldDate1.setDate(oldDate1.getDate() - 3);
    const oldDate2 = new Date();
    oldDate2.setDate(oldDate2.getDate() - 4);

    await AndrosIntelligentCandle.create([
      { market: 'crypto', symbol: 'BTC/USDT', provider: 'binance', timeframe: '15m', openTime: oldDate1, open: 60000, high: 60100, low: 59900, close: 60050, volume: 10, fetchedAt: oldDate1 },
      { market: 'crypto', symbol: 'ETH/USDT', provider: 'binance', timeframe: '15m', openTime: oldDate2, open: 3000, high: 3050, low: 2990, close: 3010, volume: 20, fetchedAt: oldDate2 }
    ]);

    // Step 1: Archive them
    const archiveResult = await archiveCollection(targetKey);
    const indexId = archiveResult.archiveIndexId;

    // Check database is now empty of these candles
    const countBeforeRestore = await AndrosIntelligentCandle.countDocuments({});
    assert.strictEqual(countBeforeRestore, 0);

    // Step 2: Restore them
    const restoreResult = await restoreArchive(indexId);
    assert.strictEqual(restoreResult.success, true);
    assert.strictEqual(restoreResult.restoredCount, 2);

    // Check database has candles back
    const candlesAfterRestore = await AndrosIntelligentCandle.find({}).sort({ openTime: 1 });
    assert.strictEqual(candlesAfterRestore.length, 2);
    assert.strictEqual(candlesAfterRestore[0].symbol, 'ETH/USDT');
    assert.strictEqual(candlesAfterRestore[1].symbol, 'BTC/USDT');

    // Check ArchiveIndex was deleted
    const indexCountAfter = await ArchiveIndex.countDocuments({ _id: indexId });
    assert.strictEqual(indexCountAfter, 0);

    // Check file was deleted
    const indexRecords = await ArchiveIndex.find({});
    assert.strictEqual(indexRecords.length, 0);
  });
});
