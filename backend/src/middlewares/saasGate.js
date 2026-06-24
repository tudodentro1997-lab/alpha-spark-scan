import { PLAN_LIMITS } from '../config/saasRules.js';
import { User } from '../models/User.js';
import { isAdminUser } from './auth.js';

/**
 * Protege uma rota verificando se o plano atual do usuario da acesso ao recurso.
 * featureMapKey deve ser uma das chaves em PLAN_LIMITS, ex: 'nexusCompleto'.
 */
export const requireSaasFeature = (featureMapKey) => {
  return async (req, res, next) => {
    try {
      if (!req.user || !req.user.uid) {
        return res.status(401).json({ error: 'Usuario nao autenticado.' });
      }

      if (isAdminUser(req.user)) {
        req.saasLimits = PLAN_LIMITS.ULTRA;
        req.saasPlan = 'ADMIN';
        return next();
      }

      const user = await User.findOne({
        $or: [
          { uid: req.user.uid },
          ...(req.user.uid && /^[0-9a-fA-F]{24}$/.test(req.user.uid) ? [{ _id: req.user.uid }] : [])
        ]
      });

      if (!user) {
        return res.status(401).json({ error: 'Usuario nao encontrado no banco.' });
      }

      const rawPlan = String(user.plano || user.plan || 'free').toUpperCase();
      const plan = rawPlan === 'PREMIUM' ? 'ULTRA' : rawPlan;
      const limits = PLAN_LIMITS[plan];

      if (!limits) {
        return res.status(500).json({ error: 'Configuracao de plano invalida.' });
      }

      if (limits[featureMapKey] === false) {
        return res.status(403).json({
          error: 'Recurso nao disponivel no seu plano.',
          code: 'UPGRADE_REQUIRED',
          currentPlan: plan,
          feature: featureMapKey
        });
      }

      req.saasLimits = limits;
      req.saasPlan = plan;

      return next();
    } catch (err) {
      console.error('[SAAS GATE] Erro ao validar permissao:', err);
      return res.status(500).json({ error: 'Erro interno na validacao do plano.' });
    }
  };
};
