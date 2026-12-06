import { PLAN_LIMITS } from '../config/saasRules.js';

export function effectivePlan(user, asOf = Date.now()) {
  const raw = String(user?.plano || 'free').toUpperCase();
  const plan = raw === 'PREMIUM' ? 'ULTRA' : raw;
  if (!PLAN_LIMITS[plan] || plan === 'FREE') return 'FREE';
  const until = user?.subscriptionRenewsAt ? new Date(user.subscriptionRenewsAt).getTime() : NaN;
  return ['active', 'trialing'].includes(user?.planStatus) && Number.isFinite(until) && until > asOf ? plan : 'FREE';
}
