import { allSources } from './sources.js';

// ============ CACHE ============
let cachedResults = null;
let cacheTimestamp = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// ============ DEDUPLICATION ============
function normalizeKey(name) {
  return (name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function deduplicateICOs(icos) {
  const seen = new Map(); // key -> { ico, sources: Set }

  for (const ico of icos) {
    const key = normalizeKey(ico.name);
    if (!key) continue;

    if (seen.has(key)) {
      const existing = seen.get(key);
      existing.sources.add(ico._source || 'unknown');
      // Merge: prefer more complete data
      mergeICO(existing.ico, ico);
    } else {
      seen.set(key, {
        ico: { ...ico },
        sources: new Set([ico._source || 'unknown']),
      });
    }
  }

  return Array.from(seen.values()).map(({ ico, sources }) => {
    const sourceCount = sources.size;
    ico._sourceCount = sourceCount;
    ico._sources = Array.from(sources);

    // Consensus: boost metrics if found in multiple sources
    if (sourceCount >= 3) {
      ico._consensusLevel = 'ALTA';
      ico.metrics.fundamentals = Math.min(ico.metrics.fundamentals + 1, 10);
      ico.metrics.securityAndAudit = Math.min(ico.metrics.securityAndAudit + 0.5, 10);
    } else if (sourceCount >= 2) {
      ico._consensusLevel = 'MÉDIA';
      ico.metrics.fundamentals = Math.min(ico.metrics.fundamentals + 0.5, 10);
    } else {
      ico._consensusLevel = 'BAIXA';
      ico.risks = ico.risks || [];
      ico.risks.push('Encontrado em apenas uma fonte — baixa confirmação.');
    }

    // Clean internal fields before sending
    delete ico._source;
    return ico;
  });
}

function mergeICO(target, source) {
  // Prefer non-null links
  for (const key of Object.keys(target.links)) {
    if (!target.links[key] && source.links?.[key]) {
      target.links[key] = source.links[key];
    }
  }
  // Prefer audited
  if (!target.security.audited && source.security?.audited) {
    target.security.audited = true;
    target.security.auditorList = source.security.auditorList || [];
  }
  // Prefer higher metrics
  for (const key of Object.keys(target.metrics)) {
    if (source.metrics?.[key] > target.metrics[key]) {
      target.metrics[key] = source.metrics[key];
    }
  }
  // Merge risks (unique)
  if (source.risks?.length) {
    const existingRisks = new Set(target.risks || []);
    for (const r of source.risks) {
      if (!existingRisks.has(r)) {
        target.risks.push(r);
      }
    }
  }
  // Prefer longer description
  if ((source.description || '').length > (target.description || '').length) {
    target.description = source.description;
  }
  // Prefer known blockchain
  if (target.blockchain === 'Unknown' && source.blockchain !== 'Unknown') {
    target.blockchain = source.blockchain;
  }
}

// ============ QUALITY FILTER ============
function filterQuality(icos) {
  return icos.filter(ico => {
    // Must have a name
    if (!ico.name || ico.name === 'Unknown') return false;
    // Filter names that are clearly not project names
    if (ico.name.length < 2 || ico.name.length > 80) return false;
    return true;
  });
}

// ============ MAIN AGGREGATOR ============
export async function aggregateICOs() {
  // Check cache
  if (cachedResults && (Date.now() - cacheTimestamp) < CACHE_TTL) {
    console.log('📦 Usando cache de ICOs (válido por mais ' + Math.round((CACHE_TTL - (Date.now() - cacheTimestamp)) / 1000) + 's)');
    return cachedResults;
  }

  console.log('🔄 Buscando ICOs de todas as fontes...');
  const startTime = Date.now();

  // Fetch all sources in parallel with staggered timeouts
  const results = await Promise.all(allSources.map(fn => fn()));
  const allICOs = results.flat();

  console.log(`📊 Total bruto: ${allICOs.length} ICOs de ${allSources.length} fontes`);

  // Deduplicate + consensus
  const deduped = deduplicateICOs(allICOs);
  console.log(`🔗 Após deduplicação: ${deduped.length} ICOs únicos`);

  // Quality filter
  const filtered = filterQuality(deduped);
  console.log(`✅ Após filtro de qualidade: ${filtered.length} ICOs`);

  const elapsed = Date.now() - startTime;
  console.log(`⏱️ Agregação concluída em ${elapsed}ms`);

  // Update cache
  cachedResults = filtered;
  cacheTimestamp = Date.now();

  return filtered;
}
