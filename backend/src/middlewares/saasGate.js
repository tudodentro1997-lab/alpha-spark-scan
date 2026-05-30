import { PLAN_LIMITS } from '../config/saasRules.js';
import { User } from '../models/User.js';

/**
 * Protege uma rota verificando se o plano atual do usuário dá acesso a determinado recurso.
 * featureMapKey deve ser uma das chaves em PLAN_LIMITS, ex: 'nexusCompleto', 'autoExecution', etc.
 */
export const requireSaasFeature = (featureMapKey) => {
  return async (req, res, next) => {
    try {
      if (!req.user || !req.user.uid) {
        return res.status(401).json({ error: 'Usuário não autenticado.' });
      }

      // Buscamos o usuário no DB caso req.user não tenha o plano cacheado
      const user = await User.findOne({
        $or: [
          { uid: req.user.uid },
          ...(req.user.uid && /^[0-9a-fA-F]{24}$/.test(req.user.uid) ? [{ _id: req.user.uid }] : [])
        ]
      });
      if (!user) {
        return res.status(401).json({ error: 'Usuário não encontrado no banco.' });
      }

      const rawPlan = String(user.plano || user.plan || 'free').toUpperCase();
      const plan = rawPlan === 'PREMIUM' ? 'ULTRA' : rawPlan;
      const limits = PLAN_LIMITS[plan];

      if (!limits) {
        return res.status(500).json({ error: 'Configuração de plano inválida.' });
      }

      // Verifica se a feature requisitada é verdadeira (true) ou atende ao limite numérico
      // Ex: requireSaasFeature('nexusCompleto')
      if (limits[featureMapKey] === false) {
        return res.status(403).json({ 
          error: 'Recurso não disponível no seu plano.', 
          code: 'UPGRADE_REQUIRED',
          currentPlan: plan,
          feature: featureMapKey
        });
      }

      // Injeta os limites no request para ser usado pelo controller se necessário
      req.saasLimits = limits;
      req.saasPlan = plan;
      
      next();
    } catch (err) {
      console.error('[SAAS GATE] Erro ao validar permissão:', err);
      res.status(500).json({ error: 'Erro interno na validação do plano.' });
    }
  };
};
