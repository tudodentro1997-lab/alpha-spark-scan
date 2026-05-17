import express from 'express';
import { getSystemReadiness } from '../services/systemReadiness.js';

const router = express.Router();

router.get('/ready', (req, res) => {
  const readiness = getSystemReadiness();
  res.status(readiness.ready ? 200 : 503).json({
    success: readiness.ready,
    ...readiness
  });
});

router.get('/health', (req, res) => {
  const readiness = getSystemReadiness();
  res.json({
    success: true,
    status: 'ok',
    ready: readiness.ready,
    uptimeSec: readiness.uptimeSec
  });
});

export default router;
