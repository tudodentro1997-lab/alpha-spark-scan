import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import logger from '../utils/logger.js';
import { ArchiveIndex } from '../models/ArchiveIndex.js';
import { getLastDbWriteError } from '../utils/dbErrorTracker.js';

// Import target models for archiving
import { AndrosIntelligentCandle } from '../models/AndrosIntelligentCandle.js';
import { AndrosIntelligentSnapshot } from '../models/AndrosIntelligentSnapshot.js';
import { AndrosIntelligentObservation } from '../models/AndrosIntelligentObservation.js';
import { AndrosIntelligentOutcome } from '../models/AndrosIntelligentOutcome.js';
import { AndrosIntelligentTimeline } from '../models/AndrosIntelligentTimeline.js';
import { BotLog } from '../models/BotLog.js';
import { SimulatedNexusTrade } from '../models/SimulatedNexusTrade.js';
import { News } from '../models/News.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Define archive directory (stored persistently on server)
const ARCHIVE_ROOT = path.join(__dirname, '../../../archive');

// Ensure folder structure exists
const ensureDir = (dirPath) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
};

// Helper function to calculate SHA-256 hash of a file via streams
const getFileHashAndSize = (filePath) => new Promise((resolve, reject) => {
  const hash = crypto.createHash('sha256');
  let size = 0;
  const stream = fs.createReadStream(filePath);
  stream.on('data', (chunk) => {
    hash.update(chunk);
    size += chunk.length;
  });
  stream.on('end', () => resolve({ hash: hash.digest('hex'), size }));
  stream.on('error', (err) => reject(err));
});

// Configure target models, target fields and default retention periods
export const ARCHIVE_TARGETS = {
  androsintelligentcandles: {
    model: AndrosIntelligentCandle,
    dateField: 'fetchedAt',
    daysToKeep: 2,
  },
  androsintelligentsnapshots: {
    model: AndrosIntelligentSnapshot,
    dateField: 'timestamp',
    daysToKeep: 2,
  },
  androsintelligentobservations: {
    model: AndrosIntelligentObservation,
    dateField: 'timestamp',
    daysToKeep: 2,
  },
  androsintelligentoutcomes: {
    model: AndrosIntelligentOutcome,
    dateField: 'timestamp',
    daysToKeep: 2,
  },
  androsintelligenttimelines: {
    model: AndrosIntelligentTimeline,
    dateField: 'timestamp',
    daysToKeep: 2,
  },
  botlogs: {
    model: BotLog,
    dateField: 'timestamp',
    daysToKeep: 2,
  },
  simulatednexustrades: {
    model: SimulatedNexusTrade,
    dateField: 'createdAt',
    daysToKeep: 7,
  },
  news: {
    model: News,
    dateField: 'publishedAt',
    daysToKeep: 15,
  }
};

/**
 * Archives older documents of a collection, saves them to a gzipped JSONL file,
 * registers the index in MongoDB, and removes the archived documents.
 */
export async function archiveCollection(targetKey) {
  const target = ARCHIVE_TARGETS[targetKey];
  if (!target) {
    throw new Error(`Target collection '${targetKey}' is not configured for archiving.`);
  }

  const { model, dateField, daysToKeep } = target;
  const collectionName = model.collection.name;
  
  const cutOffDate = new Date();
  cutOffDate.setDate(cutOffDate.getDate() - daysToKeep);

  logger.info(`📦 [ARCHIVER] Iniciando arquivamento para '${collectionName}' (registros anteriores a ${cutOffDate.toISOString()})`);

  // 1. Build Query
  const query = { [dateField]: { $lt: cutOffDate } };
  const totalRecords = await model.countDocuments(query);

  if (totalRecords === 0) {
    logger.info(`📦 [ARCHIVER] Ninguém para arquivar na coleção '${collectionName}'.`);
    return { success: true, count: 0 };
  }

  // 2. Set up destination folder and filenames
  const targetDir = path.join(ARCHIVE_ROOT, collectionName);
  ensureDir(targetDir);

  const timestampStr = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `${collectionName}_${timestampStr}.jsonl.gz`;
  const finalPath = path.join(targetDir, fileName);

  logger.info(`📦 [ARCHIVER] Transmitindo ${totalRecords} registros para ${fileName}...`);

  // 3. Open cursor and write stream with zlib gzip compression
  const cursor = model.find(query).lean().cursor();
  const gzip = zlib.createGzip();
  const writeStream = fs.createWriteStream(finalPath);
  gzip.pipe(writeStream);

  let count = 0;
  let startDate = null;
  let endDate = null;

  try {
    for await (const doc of cursor) {
      const jsonLine = JSON.stringify(doc) + '\n';
      gzip.write(jsonLine);

      const docDate = doc[dateField];
      if (docDate) {
        const dateObj = new Date(docDate);
        if (!startDate || dateObj < startDate) startDate = dateObj;
        if (!endDate || dateObj > endDate) endDate = dateObj;
      }
      count++;
    }
    
    // Finalize gzip stream writing
    await new Promise((resolve, reject) => {
      gzip.on('finish', resolve);
      gzip.on('error', reject);
      gzip.end();
    });

    // Make sure file stream is closed
    await new Promise((resolve) => writeStream.on('finish', resolve).end());

    // 4. Calculate file size and checksum
    const { hash: sha256, size: fileSize } = await getFileHashAndSize(finalPath);

    // 5. Create ArchiveIndex record
    const archiveIndex = await ArchiveIndex.create({
      collectionName,
      startDate: startDate || new Date(0),
      endDate: endDate || new Date(),
      recordCount: count,
      fileName,
      fileSize,
      sha256,
      storageType: 'LOCAL'
    });

    logger.info(`✅ [ARCHIVER] Arquivo gravado com sucesso! Tamanho: ${(fileSize / 1024 / 1024).toFixed(3)} MB. Index ID: ${archiveIndex._id}`);

    // 6. Delete safely from MongoDB (ONLY matching the exact range we archived)
    const deleteQuery = {
      [dateField]: {
        $gte: startDate || new Date(0),
        $lte: endDate || new Date()
      }
    };
    
    const deleteResult = await model.deleteMany(deleteQuery);
    logger.info(`🧹 [ARCHIVER] Limpeza concluída: ${deleteResult.deletedCount} registros apagados de '${collectionName}' no Atlas.`);

    return {
      success: true,
      count,
      fileName,
      fileSize,
      archiveIndexId: archiveIndex._id
    };

  } catch (err) {
    logger.error(`❌ [ARCHIVER] Erro ao arquivar a coleção '${collectionName}': ${err.message}`);
    // Clean up file if failed
    if (fs.existsSync(finalPath)) {
      try { fs.unlinkSync(finalPath); } catch (_) {}
    }
    throw err;
  }
}

/**
 * Runs a complete archival cycle across all targets sequentially.
 */
export async function runArchivalCycle() {
  logger.info('🚀 [ARCHIVER] Iniciando ciclo geral de arquivamento...');
  const results = {};
  let totalSavedSpace = 0;

  for (const targetKey of Object.keys(ARCHIVE_TARGETS)) {
    try {
      const res = await archiveCollection(targetKey);
      results[targetKey] = res;
      if (res.fileSize) {
        totalSavedSpace += res.fileSize;
      }
    } catch (err) {
      logger.error(`❌ [ARCHIVER] Falha no ciclo para '${targetKey}': ${err.message}`);
      results[targetKey] = { success: false, error: err.message };
    }
  }

  logger.info('✅ [ARCHIVER] Ciclo de arquivamento geral concluído.');
  return { success: true, results, totalSavedSpace };
}

/**
 * Restores data from a gzipped file back into the database.
 */
export async function restoreArchive(archiveIndexId) {
  const index = await ArchiveIndex.findById(archiveIndexId);
  if (!index) {
    throw new Error(`Archive index record '${archiveIndexId}' not found.`);
  }

  // Find target model
  const targetKey = Object.keys(ARCHIVE_TARGETS).find(
    (key) => ARCHIVE_TARGETS[key].model.collection.name === index.collectionName
  );
  if (!targetKey) {
    throw new Error(`Collection '${index.collectionName}' has no model mapping.`);
  }

  const { model } = ARCHIVE_TARGETS[targetKey];
  const filePath = path.join(ARCHIVE_ROOT, index.collectionName, index.fileName);

  if (!fs.existsSync(filePath)) {
    throw new Error(`Archive file not found on disk at: ${filePath}`);
  }

  logger.info(`📦 [ARCHIVER] Restaurando ${index.recordCount} registros em '${index.collectionName}' a partir de ${index.fileName}...`);

  // Decompress and parse stream line by line
  const unzip = zlib.createGunzip();
  const fileStream = fs.createReadStream(filePath);
  
  let buffer = '';
  let batch = [];
  const BATCH_SIZE = 500;
  let restoredCount = 0;

  return new Promise((resolve, reject) => {
    fileStream.pipe(unzip);

    unzip.on('data', async (chunk) => {
      // Pause streaming during async database writes
      unzip.pause();
      fileStream.pause();

      buffer += chunk.toString('utf8');
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // Keep the last incomplete line in buffer

      for (const line of lines) {
        if (line.trim()) {
          try {
            const doc = JSON.parse(line);
            batch.push(doc);
          } catch (e) {
            logger.warn(`[ARCHIVER] Falha ao parsear linha de log JSON: ${e.message}`);
          }
        }

        if (batch.length >= BATCH_SIZE) {
          try {
            await model.insertMany(batch, { ordered: false });
            restoredCount += batch.length;
            batch = [];
          } catch (dbErr) {
            // handle partial duplicate key errors gracefully if some keys are already back
            if (dbErr.code === 11000) {
              const inserted = dbErr.result?.nInserted || 0;
              restoredCount += inserted;
            } else {
              return reject(dbErr);
            }
          }
        }
      }

      unzip.resume();
      fileStream.resume();
    });

    unzip.on('end', async () => {
      // Process remaining batch
      if (batch.length > 0) {
        try {
          await model.insertMany(batch, { ordered: false });
          restoredCount += batch.length;
        } catch (dbErr) {
          if (dbErr.code === 11000) {
            restoredCount += dbErr.result?.nInserted || 0;
          } else {
            return reject(dbErr);
          }
        }
      }

      // Check remaining buffer
      if (buffer.trim()) {
        try {
          const doc = JSON.parse(buffer);
          await model.create(doc).catch(err => {
            if (err.code !== 11000) throw err;
          });
          restoredCount++;
        } catch (e) {
          logger.warn(`[ARCHIVER] Incompleto final buffer parse error: ${e.message}`);
        }
      }

      logger.info(`✅ [ARCHIVER] Restauração concluída. ${restoredCount} registros reinseridos.`);
      
      // Delete ArchiveIndex
      await ArchiveIndex.findByIdAndDelete(archiveIndexId);
      
      // Delete file from disk
      try {
        fs.unlinkSync(filePath);
        logger.info(`🧹 [ARCHIVER] Arquivo físico ${index.fileName} excluído do disco após restauração.`);
      } catch (err) {
        logger.warn(`[ARCHIVER] Não foi possível excluir o arquivo restaurado: ${err.message}`);
      }

      resolve({ success: true, restoredCount });
    });

    unzip.on('error', (err) => reject(err));
    fileStream.on('error', (err) => reject(err));
  });
}

/**
 * Searches logs directly in compressed files without restoring them to MongoDB.
 * Uses streams to decompress and filter lines, keeping memory usage at minimum.
 */
export async function queryArchiveOnDisk(collectionName, startDate, endDate, queryFilter = {}) {
  const indexes = await ArchiveIndex.find({
    collectionName,
    startDate: { $lte: endDate },
    endDate: { $gte: startDate }
  });

  const matchingDocs = [];
  const maxResults = 1000; // safety ceiling

  for (const index of indexes) {
    if (matchingDocs.length >= maxResults) break;

    const filePath = path.join(ARCHIVE_ROOT, collectionName, index.fileName);
    if (!fs.existsSync(filePath)) continue;

    await new Promise((resolve) => {
      const unzip = zlib.createGunzip();
      const fileStream = fs.createReadStream(filePath);
      let buffer = '';

      fileStream.pipe(unzip);

      unzip.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const doc = JSON.parse(line);
            
            // Apply simple filter logic
            let match = true;
            for (const [key, val] of Object.entries(queryFilter)) {
              if (doc[key] !== val) {
                match = false;
                break;
              }
            }

            if (match) {
              matchingDocs.push(doc);
              if (matchingDocs.length >= maxResults) {
                unzip.destroy();
                fileStream.destroy();
                break;
              }
            }
          } catch (_) {}
        }
      });

      unzip.on('close', resolve);
      unzip.on('end', resolve);
      unzip.on('error', () => resolve());
    });
  }

  return matchingDocs;
}

export async function getDbQuotaStatus() {
  try {
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('Conexão com o banco de dados não estabelecida.');
    }

    const stats = await db.stats();
    // Limite rígido da cota M0 de 512 MB (512 * 1024 * 1024 bytes)
    const LIMIT_BYTES = 512 * 1024 * 1024;
    const storageSize = stats.storageSize || stats.dataSize || 0;
    const usagePercent = Math.min(100, Math.max(0, (storageSize / LIMIT_BYTES) * 100));

    // Determinar o nível do alerta
    let alertLevel = 'HEALTHY';
    if (usagePercent >= 100) {
      alertLevel = 'CRITICAL_100';
    } else if (usagePercent >= 95) {
      alertLevel = 'CRITICAL_95';
    } else if (usagePercent >= 85) {
      alertLevel = 'WARNING_85';
    } else if (usagePercent >= 70) {
      alertLevel = 'WARNING_70';
    }

    // Listar as coleções e seus tamanhos
    const collectionsRaw = await db.listCollections().toArray();
    const collectionsStats = [];

    for (const col of collectionsRaw) {
      try {
        const colStats = await db.command({ collStats: col.name });
        collectionsStats.push({
          name: col.name,
          count: colStats.count || 0,
          sizeBytes: colStats.size || 0,
          storageSizeBytes: colStats.storageSize || 0,
        });
      } catch (err) {
        // Ignorar se alguma coleção sistêmica/temporária falhar
      }
    }

    // Ordenar de forma decrescente de tamanho de armazenamento
    collectionsStats.sort((a, b) => b.storageSizeBytes - a.storageSizeBytes);

    const lastError = getLastDbWriteError();

    return {
      storageSizeBytes: storageSize,
      limitBytes: LIMIT_BYTES,
      usagePercent: Number(usagePercent.toFixed(2)),
      alertLevel,
      collections: collectionsStats,
      lastWriteError: lastError,
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    logger.error(`[DB-QUOTA] Erro ao obter status da quota: ${error.message}`);
    return {
      storageSizeBytes: 0,
      limitBytes: 512 * 1024 * 1024,
      usagePercent: 0,
      alertLevel: 'UNKNOWN',
      collections: [],
      lastWriteError: { message: error.message, timestamp: new Date().toISOString() },
      timestamp: new Date().toISOString()
    };
  }
}

// Ensure the root folders are initialized on startup
ensureDir(ARCHIVE_ROOT);
