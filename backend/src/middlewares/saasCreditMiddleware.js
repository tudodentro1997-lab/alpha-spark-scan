import { saasManager } from '../services/saasManager.js';
import { User } from '../models/User.js';
import crypto from 'node:crypto';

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

      // 3. Consome créditos
      const referenceId = crypto.randomUUID();
      const usage = await saasManager.consumeCredits(user._id, featureName, referenceId);

      if (options.refundOnFailure === true && usage?.cost > 0) {
        res.once('finish', () => {
          if (res.statusCode < 400) return;
          void saasManager
            .refundCredits(user._id, usage, `${featureName}_failed_http_${res.statusCode}`)
            .catch((refundError) => console.error('[CREDIT MIDDLEWARE] Falha no estorno:', refundError));
        });
      }
      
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
