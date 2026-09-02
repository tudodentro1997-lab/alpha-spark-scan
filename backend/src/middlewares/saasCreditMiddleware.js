import { saasManager } from '../services/saasManager.js';
import { User } from '../models/User.js';
import crypto from 'node:crypto';
import logger from '../utils/logger.js';

/**
 * Middleware that consumes Nexus Credits before allowing the route to execute.
 * @param {string} featureName - The name of the feature to consume credits for (e.g., 'scan_simples').
 */
export const requireCredits = (featureName, options = {}) => {
  return async (req, res, next) => {
    try {
      if (!req.user || !req.user.uid) {
        return res.status(401).json({ error: 'Usuário não autenticado.' });
      }

      // 1. Isenção imediata para o Dono (Admin) usando os dados do token
      const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
      const userEmail = (req.user.email || '').toLowerCase();
      
      if (userEmail === adminEmail || req.user.isAdmin) {
        return next(); // Pula o consumo de créditos e a verificação no banco
      }

      // 2. Para usuários comuns, busca no banco pelo UID ou Email
      const user = await User.findOne({ 
        $or: [ { uid: req.user.uid }, { email: req.user.email } ]
      });
      
      if (!user) {
        return res.status(401).json({ error: 'Usuário não encontrado.' });
      }

      // 3. Mecanismo de Idempotência
      const idempotencyKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'];
      let referenceId = idempotencyKey ? `idem-${user._id}-${idempotencyKey}` : crypto.randomUUID();

      if (idempotencyKey) {
        const { CreditTransaction } = await import('../models/CreditTransaction.js');
        const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
        const existingTx = await CreditTransaction.findOne({
          userId: user._id,
          referenceId,
          createdAt: { $gte: fiveMinutesAgo }
        });

        if (existingTx) {
          logger.info(`[SAAS] Requisição idempotente detectada para o usuário ${user._id} com a chave: ${idempotencyKey}. Ignorando cobrança duplicada.`);
          req.idempotentCharge = true;
          return next();
        }
      }

      // 4. Consome créditos
      const usage = await saasManager.consumeCredits(user._id, featureName, referenceId);
      req.creditUsage = usage;

      // 5. Monitoramento de resposta para estorno automático (em falha ou cancelamento)
      let finalized = false;
      const cleanup = (eventSource) => {
        if (finalized) return;
        finalized = true;

        const isFailure = res.statusCode >= 400;
        const isAborted = !res.writableFinished || res.destroyed;

        if ((isFailure || isAborted) && options.refundOnFailure === true && usage?.cost > 0 && !req.idempotentCharge) {
          logger.warn(`[SAAS] Compra cancelada ou falhou (${eventSource}, status: ${res.statusCode}). Estornando créditos do usuário ${user._id}.`);
          void saasManager
            .refundCredits(user._id, usage, `${featureName}_failed_or_aborted_${eventSource}_status_${res.statusCode}`)
            .catch((refundError) => console.error('[CREDIT MIDDLEWARE] Falha no estorno:', refundError));
        }
      };

      res.once('finish', () => cleanup('finish'));
      res.once('close', () => cleanup('close'));
      
      next();
    } catch (error) {
      if (error.code === 'INSUFFICIENT_CREDITS') {
        return res.status(402).json({
          error: 'Nexus Credits insuficientes para esta ação.',
          code: 'INSUFFICIENT_CREDITS',
          required: error.required,
          balance: error.balance
        });
      }
      
      console.error('[CREDIT MIDDLEWARE] Erro:', error);
      res.status(500).json({ error: 'Erro ao processar consumo de créditos.' });
    }
  };
};
