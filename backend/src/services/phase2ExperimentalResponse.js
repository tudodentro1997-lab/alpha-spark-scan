import { describePlanPriceReferences } from './analysis/planPriceReferences.js';

// This boundary is only for isolated research responses, never for authorization.
export function phase2ResearchEnabled(env = process.env) {
  return env.ANDROS_PHASE2_RESEARCH === '1' && env.ANDROS_RESEARCH_ISOLATED === '1' && env.NODE_ENV !== 'production';
}

export async function phase2ExperimentalResponse(snapshot, consumer, options = {}) {
  if (!phase2ResearchEnabled(options.env) || options.authorized !== true) return null;
  const evaluatedAt = Number.isFinite(options.asOf) ? options.asOf : Date.now();
  const priceReferences = consumer === 'MANUAL' || consumer === 'AUTOSCAN'
    ? describePlanPriceReferences(snapshot, consumer) : null;
  const fixed = { experimental:true, operational:false, executionPermission:'NOT_EVALUATED', evaluatedAt,
    validUntil:null, geometryOriginal:'NOT_EVALUATED', geometryRounded:'NOT_EVALUATED', grossRR:null, netRR:null,
    metadata:'NOT_EVALUATED', metadataProvenance:null, costs:'NOT_EVALUATED', structure:'NOT_EVALUATED', missing:[], blockers:[],
    ...(priceReferences ? { priceReferences } : {}) };
  if (consumer === 'SCREENSHOT' && options.verifiedPrice !== true) {
    return { ...fixed, status:'INSUFFICIENT_DATA', missing:['SCREENSHOT_VERIFIED_PRICE_UNAVAILABLE'] };
  }
  const plan = snapshot?.tradePlan;
  if (snapshot?.rawSignal === 'NO_TRADE' && !plan?.entry?.price) {
    return { ...fixed, status:'NO_PLAN' };
  }
  if (!['LONG','SHORT'].includes(snapshot?.rawSignal)) {
    return { ...fixed, status:'INSUFFICIENT_DATA', missing:['OFFICIAL_DIRECTION_UNAVAILABLE'] };
  }
  try {
    const { assessConsumerSnapshot } = await import('../../scripts/lib/phase2ResearchConsumer.mjs');
    const expiry = Number.isFinite(plan?.validUntil) ? plan.validUntil : null;
    const evidence = consumer === 'SCREENSHOT' ? options.screenshotEvidence : null;
    const view = assessConsumerSnapshot({ consumer, officialSnapshot:snapshot,
      evidence:{ ...(evidence || {}), asOf:evaluatedAt, validUntil:expiry },
      screenshotValidation:consumer === 'SCREENSHOT' ? options.screenshotValidation : undefined });
    const r = view.research;
    return { ...fixed, validUntil:expiry, status:view.status, geometryOriginal:r.dimensions?.geometry?.original ?? 'NOT_EVALUATED',
      geometryRounded:r.dimensions?.geometry?.rounded ?? 'NOT_EVALUATED', grossRR:r.metrics?.grossRR ?? null,
      netRR:r.metrics?.netRR ?? null, metadata:r.dimensions?.metadata ?? 'NOT_EVALUATED',
      costs:r.dimensions?.costs ?? 'NOT_EVALUATED', structure:r.dimensions?.structure?.status ?? 'NOT_EVALUATED',
      missing:r.missing ?? [], blockers:r.invalid ?? [] };
  } catch {
    return { ...fixed, status:'NOT_EVALUATED', missing:['RESEARCH_VALIDATOR_UNAVAILABLE'] };
  }
}

export async function phase2AnnotateSnapshot(snapshot, consumer, options = {}) {
  if (!snapshot || typeof snapshot !== 'object') return snapshot;
  try {
    const diagnostic = await phase2ExperimentalResponse(snapshot, consumer, options);
    if (!diagnostic) return snapshot;
    const plain = typeof snapshot.toObject === 'function' ? snapshot.toObject() : snapshot;
    return { ...plain, experimentalPlanDiagnostic:diagnostic };
  } catch { return snapshot; }
}

export async function phase2AnnotateManual(payload, options = {}) {
  if (!phase2ResearchEnabled(options.env) || options.authorized !== true || !payload?.analyses) return payload;
  try {
    const entries = await Promise.all(Object.entries(payload.analyses).map(async ([tf, value]) =>
      [tf, await phase2AnnotateSnapshot(value, 'MANUAL', options)]));
    return { ...payload, analyses:Object.fromEntries(entries) };
  } catch { return payload; }
}

export async function phase2AnnotateAutoSignalFeed(feed, options = {}) {
  if (!phase2ResearchEnabled(options.env) || options.authorized !== true || !feed || typeof feed !== 'object') return feed;
  const cache = new WeakMap();
  const annotate = item => {
    if (!item || typeof item !== 'object') return Promise.resolve(item);
    if (cache.has(item)) return cache.get(item);
    const direction = item.directionAuthority === 'OBSERVATIONAL_ONLY' ? item.officialDirection : item.direction;
    const targets = [item.takeProfit1, item.takeProfit2, item.takeProfit3]
      .map(price => price == null ? null : { price, source:'UNKNOWN' });
    const snapshot = {
      rawSignal:direction,
      tradePlan:{ entry:{ price:item.entry ?? null, zone:item.entryRange ? {
        bottom:item.entryRange.low, top:item.entryRange.high, source:item.entryRange.source
      } : null }, stop:{ price:item.stopLoss ?? null }, targets,
        validUntil:Number.isFinite(item.technicalValidUntil) ? item.technicalValidUntil : null }
    };
    const result = phase2ExperimentalResponse(snapshot, 'AUTOSCAN', options).then(diagnostic =>
      diagnostic ? { ...item, experimentalPlanDiagnostic:diagnostic } : item);
    cache.set(item, result);
    return result;
  };
  try {
    const annotateList = async list => Array.isArray(list) ? Promise.all(list.map(annotate)) : list;
    const [signals, watchlist, tiers] = await Promise.all([
      annotateList(feed.signals), annotateList(feed.watchlist),
      feed.tiers && typeof feed.tiers === 'object'
        ? Promise.all(Object.entries(feed.tiers).map(async ([key, items]) => [key, await annotateList(items)]))
        : Promise.resolve(null)
    ]);
    return { ...feed, ...(signals ? { signals } : {}), ...(watchlist ? { watchlist } : {}),
      ...(tiers ? { tiers:Object.fromEntries(tiers) } : {}) };
  } catch { return feed; }
}
