/**
 * DerivativesService — Real Binance Futures data
 * Funding Rate, Open Interest, Long/Short Ratio
 * with 30s cache, 3x retry, null fallback
 */

const FAPI = 'https://fapi.binance.com';
const CACHE_TTL = 30_000; // 30 seconds

// ─── In-memory cache ─────────────────────────────────────────────────────────
const _cache = new Map();
function getCached(key) {
  const entry = _cache.get(key);
  if (entry && Date.now() - entry.ts < CACHE_TTL) return entry.data;
  return undefined;
}
function setCache(key, data) {
  _cache.set(key, { data, ts: Date.now() });
}

// ─── Fetch with retry ─────────────────────────────────────────────────────────
async function fetchRetry(url, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      console.warn(`[Derivatives] Attempt ${attempt}/${retries} failed for ${url}: ${err.message}`);
      if (attempt < retries) await new Promise(r => setTimeout(r, 600 * attempt));
    }
  }
  return null;
}

// ─── Funding Rate ─────────────────────────────────────────────────────────────
// Returns value in % format (0.01 = 0.01%/8h). null on failure.
export async function fetchFundingRate(symbol = 'BTCUSDT') {
  const key = `fr_${symbol}`;
  const cached = getCached(key);
  if (cached !== undefined) return cached;

  const data = await fetchRetry(`${FAPI}/fapi/v1/fundingRate?symbol=${symbol}&limit=1`);
  const result = data?.[0]?.fundingRate != null
    ? parseFloat(data[0].fundingRate) * 100   // e.g. 0.0001 → 0.01 %
    : null;

  if (result !== null) setCache(key, result);
  return result;
}

// ─── Open Interest ────────────────────────────────────────────────────────────
// Returns { value: number (BTC units), usd: number, increasing: boolean|null }
export async function fetchOpenInterest(symbol = 'BTCUSDT') {
  const key = `oi_${symbol}`;
  const cached = getCached(key);
  if (cached !== undefined) return cached;

  const [current, hist] = await Promise.all([
    fetchRetry(`${FAPI}/fapi/v1/openInterest?symbol=${symbol}`),
    fetchRetry(`${FAPI}/futures/data/openInterestHist?symbol=${symbol}&period=1h&limit=2`),
  ]);

  const value   = current?.openInterest != null ? parseFloat(current.openInterest) : null;
  const usd     = current?.openInterest != null && hist?.[1]?.sumOpenInterestValue
    ? parseFloat(hist[1].sumOpenInterestValue)
    : null;

  let increasing = null;
  if (hist && hist.length >= 2) {
    const prev    = parseFloat(hist[0].sumOpenInterest);
    const latest  = parseFloat(hist[1].sumOpenInterest);
    if (!isNaN(prev) && !isNaN(latest)) increasing = latest > prev;
  }

  const result = { value, usd, increasing };
  if (value !== null) setCache(key, result);
  return result;
}

// ─── Long/Short Ratio ─────────────────────────────────────────────────────────
// Returns raw ratio (e.g. 1.12 means 52.9% Long). null on failure.
export async function fetchLongShortRatio(symbol = 'BTCUSDT') {
  const key = `lsr_${symbol}`;
  const cached = getCached(key);
  if (cached !== undefined) return cached;

  const data = await fetchRetry(
    `${FAPI}/futures/data/globalLongShortAccountRatio?symbol=${symbol}&period=5m&limit=1`
  );
  const result = data?.[0]?.longShortRatio != null
    ? parseFloat(data[0].longShortRatio)
    : null;

  if (result !== null) setCache(key, result);
  return result;
}

// ─── Main aggregator ──────────────────────────────────────────────────────────
export async function getDerivativesData(symbol = 'BTCUSDT') {
  const [fundingRate, oiData, longShortRatio] = await Promise.all([
    fetchFundingRate(symbol),
    fetchOpenInterest(symbol),
    fetchLongShortRatio(symbol),
  ]);

  const isFallback = fundingRate === null && oiData.value === null && longShortRatio === null;

  return {
    fundingRate,                          // % e.g. 0.0087
    openInterest: oiData?.value ?? null,  // BTC units
    openInterestUsd: oiData?.usd ?? null, // USD
    oiIncreasing: oiData?.increasing ?? null,
    longShortRatio,
    isFallback,
  };
}
