const FIXED_CYCLE_ASSET_ALIASES = {
  spot: [['BTC'], ['ETH']],
  futures: [['BTC'], ['ETH']],
  forex: [['XAU/USD', 'XAUUSD', 'XAU']],
  commodity: [['XAU', 'XAU/USD', 'XAUUSD', 'GOLD', 'GC=F']]
};

function normalizeFixedAssetToken(value = '') {
  return String(value || '')
    .toUpperCase()
    .replace(/[:=_-].*$/g, '')
    .replace(/[^A-Z0-9/]/g, '');
}

function fixedAliasesForMarket(marketType = 'spot') {
  const normalized = String(marketType || 'spot').toLowerCase();
  if (normalized === 'future') return FIXED_CYCLE_ASSET_ALIASES.futures;
  if (normalized === 'commodities') return FIXED_CYCLE_ASSET_ALIASES.commodity;
  if (normalized === 'stocks') return [];
  return FIXED_CYCLE_ASSET_ALIASES[normalized] || [];
}

export function getFixedCycleAssets(masterList = [], marketType = 'spot') {
  const aliases = fixedAliasesForMarket(marketType);
  if (!aliases.length) return [];

  const normalizedAssets = (masterList || []).map(asset => ({
    asset,
    tokens: new Set([
      normalizeFixedAssetToken(asset.base),
      normalizeFixedAssetToken(asset.symbol),
      normalizeFixedAssetToken(asset.id)
    ].filter(Boolean))
  }));

  const fixed = [];
  const seen = new Set();
  for (const group of aliases) {
    const normalizedAliases = group.map(normalizeFixedAssetToken);
    const match = normalizedAssets.find(item =>
      normalizedAliases.some(alias => item.tokens.has(alias))
    );
    if (!match) continue;
    const key = `${match.asset.source || 'unknown'}:${match.asset.base || match.asset.symbol}`;
    if (seen.has(key)) continue;
    seen.add(key);
    fixed.push({
      ...match.asset,
      fixedCycleAsset: true,
      fixedCycleReason: 'FIXED_CYCLE_ASSET'
    });
  }
  return fixed;
}

