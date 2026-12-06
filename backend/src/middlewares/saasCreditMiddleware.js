import { saasManager } from '../services/saasManager.js';
import { User } from '../models/User.js';
import crypto from 'node:crypto';
import logger from '../utils/logger.js';
import { isAdminUser } from './auth.js';

function canonical(value, depth = 0) {
  if (depth > 24) throw new Error('INVALID_REQUEST_DEPTH');
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(item => canonical(item, depth + 1));
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key], depth + 1)]));
}

export const requireCredits = (featureName, options = {}) => async (req, res, next) => {
  try {
    if (!req.user?.uid) return res.status(401).json({ error: 'Usuario nao autenticado.' });
    if (isAdminUser(req.user)) return next();
    const key = req.headers['idempotency-key'] || req.headers['x-idempotency-key'];
    if (key !== undefined && (typeof key !== 'string' || !/^[a-zA-Z0-9._:-]{1,128}$/.test(key))) {
      return res.status(400).json({ error: 'Chave de idempotencia invalida.', code: 'INVALID_IDEMPOTENCY_KEY' });
    }
    const user = await User.findOne(req.user.userId ? { _id: req.user.userId } : { uid: req.user.uid });
    if (!user) return res.status(401).json({ error: 'Usuario nao encontrado.' });
    const digest = value => crypto.createHash('sha256').update(value).digest('hex');
    const referenceId = key ? 'http-' + digest(key) : crypto.randomUUID();
    const fingerprint = digest(JSON.stringify(canonical({ featureName, method: req.method,
      path: (req.baseUrl || '') + (req.route?.path || req.path || ''), query: req.query || {}, body: req.body || null })));
    const usage = await saasManager.consumeCredits(user._id, featureName, referenceId, { fingerprint });
    if (usage.replayed) return res.status(409).json({ error: 'Esta requisicao ja foi processada; nao sera executada novamente.', code: 'REQUEST_ALREADY_PROCESSED' });
    req.creditUsage = usage;
    if (usage.operationId) res.setHeader?.('X-Credit-Operation', usage.operationId);
    let finalized = false;
    const complete = eventSource => {
      if (finalized) return;
      finalized = true;
      // Disconnect is not proof that the external work stopped or failed.
      if (eventSource !== 'finish' || !res.writableFinished || res.destroyed || res.statusCode < 400) return;
      if (options.refundOnFailure === true && usage.cost > 0) {
        void saasManager.refundCredits(user._id, usage, featureName + '_failed_or_aborted_finish_status_' + res.statusCode)
          .catch(() => logger.error('[CREDIT] Refund requires reconciliation.'));
      }
    };
    res.once('finish', () => complete('finish'));
    res.once('close', () => complete('close'));
    return next();
  } catch (error) {
    if (error.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: 'Nexus Credits insuficientes.',
      code: error.code, required: error.required, balance: error.balance });
    const status = error.statusCode || 503;
    logger.warn('[CREDIT] Paid operation denied before execution.');
    return res.status(status).json({ error: 'Nao foi possivel processar os creditos.', code: error.code || 'CREDIT_STORAGE_UNAVAILABLE' });
  }
};
