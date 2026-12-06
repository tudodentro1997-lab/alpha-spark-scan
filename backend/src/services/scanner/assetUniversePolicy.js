export const ASSET_UNIVERSE_POLICY_VERSION = 'asset-universe-v1';

const STABLECOINS = new Set(['USDT', 'USDC', 'DAI', 'BUSD', 'TUSD', 'USDE', 'FDUSD', 'USDP', 'PYUSD', 'EURC']);
const FIXED_CORE_ASSETS = new Set(['BTC', 'ETH', 'GOLD', 'XAU']);
const LEVERAGED_TOKEN_PATTERN = /(?:UP|DOWN|BULL|BEAR|[0-9]+L|[0-9]+S)$/i;
const MINIMUM_CRYPTO_CANDLES = 20;
const MIN_LISTING_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function decision({ allowed, reasonCode, humanReason, severity, source, evidence = [] }) {
  return {
    allowed,
    reasonCode,
    humanReason,
    severity,
    source,
    evaluatedAt: new Date().toISOString(),
    policyVersion: ASSET_UNIVERSE_POLICY_VERSION,
    evidence
  };
}

function normalizedBase(asset = {}) {
  return String(asset.base || asset.symbol || '').split('/')[0].replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function normalizedMarket(value) {
  const market = String(value || 'spot').toLowerCase();
  if (market === 'stocks') return 'stock';
  if (market === 'commodities') return 'commodity';
  return market;
}

function listedAt(asset = {}) {
  const value = asset.listedAt || asset.listingDate || asset.firstListedAt || null;
  const timestamp = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function evaluateAssetUniverse(asset = {}, options = {}) {
  const market = normalizedMarket(options.marketType || asset.marketType);
  const base = normalizedBase(asset);
  const source = String(asset.source || options.source || 'scanner_universe');
  const evidence = [{ market, base: base || null, source }];

  if (!base) {
    return decision({ allowed: false, reasonCode: 'INVALID_ASSET_IDENTITY', humanReason: 'Ativo sem identificador base confiavel.', severity: 'high', source, evidence });
  }
  if (FIXED_CORE_ASSETS.has(base)) {
    return decision({ allowed: true, reasonCode: 'FIXED_CORE_ASSET', humanReason: 'Ativo fixo documentado preservado pela politica.', severity: 'info', source, evidence });
  }
  if (market === 'spot' || market === 'futures') {
    if (STABLECOINS.has(base)) {
      return decision({ allowed: false, reasonCode: 'STABLECOIN_BASE_ASSET', humanReason: 'Stablecoin nao entra no universo direcional.', severity: 'low', source, evidence });
    }
    if (asset.isLeveragedToken === true || LEVERAGED_TOKEN_PATTERN.test(base)) {
      return decision({ allowed: false, reasonCode: 'LEVERAGED_TOKEN', humanReason: 'Token alavancado nao entra no universo padrao.', severity: 'medium', source, evidence });
    }
    const listingTimestamp = listedAt(asset);
    if (listingTimestamp !== null && Date.now() - listingTimestamp < MIN_LISTING_AGE_MS) {
      return decision({ allowed: false, reasonCode: 'RECENTLY_LISTED_ASSET', humanReason: 'Ativo com listagem recente precisa de historico minimo.', severity: 'medium', source, evidence: [...evidence, { listedAt: new Date(listingTimestamp).toISOString(), minimumAgeDays: 7 }] });
    }
    const candleCount = Number(options.candleCount ?? asset.candleCount);
    if (Number.isFinite(candleCount) && candleCount < MINIMUM_CRYPTO_CANDLES) {
      return decision({ allowed: false, reasonCode: 'INSUFFICIENT_CANDLES', humanReason: 'Historico de candles insuficiente para o universo.', severity: 'medium', source, evidence: [...evidence, { candleCount, minimumCandles: MINIMUM_CRYPTO_CANDLES }] });
    }
    if (['RISK', 'SUSPICIOUS'].includes(String(asset.contractRisk || '').toUpperCase())) {
      return decision({ allowed: false, reasonCode: 'SUSPICIOUS_CONTRACT', humanReason: 'Risco de contrato informado por fonte externa.', severity: 'high', source, evidence });
    }
  }
  return decision({ allowed: true, reasonCode: 'ASSET_UNIVERSE_ALLOWED', humanReason: 'Ativo elegivel para os filtros existentes.', severity: 'info', source, evidence });
}
