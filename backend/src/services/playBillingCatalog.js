// Server-side product IDs and benefits. Prices must come from Google Play,
// not this catalog. This list does not enable or acknowledge a purchase.
const catalog = {
  nexus_credits_100: Object.freeze({ kind: 'product', credits: 100 }),
  nexus_credits_300: Object.freeze({ kind: 'product', credits: 300 }),
  nexus_credits_500: Object.freeze({ kind: 'product', credits: 500 }),
  nexus_credits_1500: Object.freeze({ kind: 'product', credits: 1500 }),
  nexus_plus_monthly: Object.freeze({ kind: 'subscription', plan: 'plus' }),
  nexus_pro_monthly: Object.freeze({ kind: 'subscription', plan: 'pro' }),
};
Object.freeze(catalog);

export function getPlayBillingProduct(productId) {
  return typeof productId === 'string' && Object.hasOwn(catalog, productId) ? catalog[productId] : null;
}
