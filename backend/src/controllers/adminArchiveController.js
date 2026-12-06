import mongoose from 'mongoose';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';
import { ArchiveIndex } from '../models/ArchiveIndex.js';
import { runArchivalCycle, restoreArchive, getDbQuotaStatus } from '../services/dbArchiveService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ARCHIVE_ROOT = path.join(__dirname, '../../../archive');

export async function getArchivesList(req, res, next) {
  try {
    const list = await ArchiveIndex.find().sort({ createdAt: -1 });
    
    // Get database size quota statistics
    const quotaStatus = await getDbQuotaStatus();

    // Calculate sum of file sizes
    const totalSavedSpace = list.reduce((sum, item) => sum + (item.fileSize || 0), 0);

    res.json({
      success: true,
      data: {
        archives: list,
        quotaStatus,
        totalSavedSpace
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function downloadArchiveFile(req, res, next) {
  try {
    const { id } = req.params;
    const index = await ArchiveIndex.findById(id);
    
    if (!index) {
      return res.status(404).json({ success: false, message: 'Registro de arquivo não encontrado.' });
    }

    const filePath = path.join(ARCHIVE_ROOT, index.collectionName, index.fileName);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, message: 'Arquivo físico não encontrado no servidor.' });
    }

    res.setHeader('Content-Type', 'application/gzip');
    res.setHeader('Content-Disposition', `attachment; filename="${index.fileName}"`);
    
    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  } catch (err) {
    next(err);
  }
}

export async function restoreArchiveData(req, res, next) {
  try {
    const { id } = req.params;
    const result = await restoreArchive(id);
    res.json({
      success: true,
      message: `Restauração concluída. ${result.restoredCount} registros importados de volta.`,
      data: result
    });
  } catch (err) {
    next(err);
  }
}

export async function triggerArchivalManually(req, res, next) {
  try {
    logger.info('[ARCHIVE-CTRL] Disparo manual de arquivamento solicitado pelo administrador.');
    const result = await runArchivalCycle();
    res.json({
      success: true,
      message: 'Ciclo de arquivamento manual finalizado com sucesso.',
      data: result
    });
  } catch (err) {
    next(err);
  }
}
