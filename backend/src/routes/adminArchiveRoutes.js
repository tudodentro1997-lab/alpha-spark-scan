import express from 'express';
import { requireAdmin } from '../middlewares/auth.js';
import { adminLimiter } from '../middlewares/rateLimiter.js';
import { adminAuditLog } from '../middlewares/adminAuditLog.js';
import {
  getArchivesList,
  downloadArchiveFile,
  restoreArchiveData,
  triggerArchivalManually
} from '../controllers/adminArchiveController.js';

const router = express.Router();

router.use(adminLimiter);
router.use(requireAdmin);
router.use(adminAuditLog);

// Require admin access for all database archive operations
router.get('/list', requireAdmin, getArchivesList);
router.get('/download/:id', requireAdmin, downloadArchiveFile);
router.post('/restore/:id', requireAdmin, restoreArchiveData);
router.post('/run', requireAdmin, triggerArchivalManually);

export default router;
