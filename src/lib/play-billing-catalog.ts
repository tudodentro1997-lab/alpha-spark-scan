import { Capacitor, registerPlugin } from '@capacitor/core';

type CatalogKind = 'subscription' | 'consumable';
type CatalogProbe = { kind: CatalogKind; available: string[]; purchasesEnabled: false };
type NativeCatalog = { probe(options: { kind: CatalogKind }): Promise<unknown> };

const products: Record<CatalogKind, readonly string[]> = {
  subscription: ['nexus_plus_monthly', 'nexus_pro_monthly'],
  consumable: ['nexus_credits_100', 'nexus_credits_300', 'nexus_credits_500', 'nexus_credits_1500'],
};
const nativeCatalog = registerPlugin<NativeCatalog>('PlayBillingCatalog');

// Availability only: this is not a price quote, checkout or proof of purchase.
export async function probePlayBillingCatalog(kind: CatalogKind): Promise<CatalogProbe> {
  if (kind !== 'subscription' && kind !== 'consumable') throw new Error('Tipo de produto inválido.');
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    throw new Error('A consulta do catálogo está disponível apenas no Android.');
  }
  let result: unknown;
  try { result = await nativeCatalog.probe({ kind }); }
  catch { throw new Error('Não foi possível consultar o Google Play.'); }
  if (!result || typeof result !== 'object') throw new Error('Resposta inválida do Google Play.');
  const data = result as Partial<CatalogProbe>;
  if (data.kind !== kind || data.purchasesEnabled !== false || !Array.isArray(data.available) ||
      data.available.length > products[kind].length ||
      data.available.some(id => typeof id !== 'string' || !products[kind].includes(id)) ||
      new Set(data.available).size !== data.available.length) {
    throw new Error('Resposta inválida do Google Play.');
  }
  return { kind, available: [...data.available], purchasesEnabled: false };
}
