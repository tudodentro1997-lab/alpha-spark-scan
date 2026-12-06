import { UserHoldAsset } from '../models/UserHoldAsset.js';
import { fundamentalService } from './fundamentalService.js';

const TEXT_LIMITS = {
  coinGeckoId: 100,
  symbol: 24,
  token: 120,
  logoUrl: 500,
  website: 500,
  recommendation: 300,
  timingStatus: 60,
  timingLabel: 180,
  note: 500
};

function requiredText(value, field, maxLength) {
  const normalized = String(value || '').trim();
  if (!normalized || normalized.length > maxLength) {
    const error = new Error(`${field} invalido para a lista de hold.`);
    error.code = 'INVALID_HOLD_ASSET';
    error.statusCode = 400;
    throw error;
  }
  return normalized;
}

function optionalText(value, maxLength) {
  return String(value || '').trim().slice(0, maxLength);
}

function optionalNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function tenantId(uid) {
  return requiredText(uid, 'Usuario', 200);
}

const HOLD_REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;

function buildPerformance(asset, priceData = null, observedAt = new Date()) {
  const currentPrice = optionalNumber(priceData?.price);
  const basePrice = optionalNumber(asset.priceWhenAdded);
  const quantity = optionalNumber(asset.quantity) ?? 1;
  const changeUsd = currentPrice !== null && basePrice !== null ? (currentPrice - basePrice) * quantity : null;
  const changePct = currentPrice !== null && basePrice > 0 ? ((currentPrice - basePrice) / basePrice) * 100 : null;
  const status = changePct === null ? 'UNKNOWN' : Math.abs(changePct) < 0.01 ? 'FLAT' : changePct > 0 ? 'PROFIT' : 'LOSS';
  return {
    lastObservedPrice: currentPrice,
    lastObservedAt: currentPrice !== null ? observedAt : asset.lastObservedAt || null,
    lastObservedChangeUsd: changeUsd,
    lastObservedChangePct: changePct,
    lastObservedStatus: status,
    lastObserved24hChangePct: optionalNumber(priceData?.change24h)
  };
}

function shouldRefresh(asset, now = Date.now()) {
  if (optionalNumber(asset.priceWhenAdded) === null) return false;
  if (!asset.lastObservedAt || asset.lastObservedPrice === null || asset.lastObservedPrice === undefined) return true;
  return now - new Date(asset.lastObservedAt).getTime() >= HOLD_REFRESH_INTERVAL_MS;
}

async function enrichHoldAssetsWithPerformance(assets = []) {
  const now = Date.now();
  const staleAssets = assets.filter((asset) => shouldRefresh(asset, now));
  if (staleAssets.length) {
    const prices = await fundamentalService.fetchSimplePrices(staleAssets.map((asset) => asset.coinGeckoId));
    const observedAt = new Date();
    const performanceById = new Map();
    const operations = staleAssets
      .map((asset) => {
        const performance = buildPerformance(asset, prices[asset.coinGeckoId], observedAt);
        if (performance.lastObservedPrice === null) return null;
        performanceById.set(String(asset._id), performance);
        return {
          updateOne: {
            filter: { _id: asset._id },
            update: { $set: performance }
          }
        };
      })
      .filter(Boolean);
    if (operations.length) await UserHoldAsset.bulkWrite(operations);
    return assets.map((asset) => ({ ...asset, ...(performanceById.get(String(asset._id)) || {}) }));
  }
  return assets;
}

export async function listUserHoldAssets(uid) {
  const assets = await UserHoldAsset.find({ uid: tenantId(uid) }).sort({ updatedAt: -1 }).lean();
  if (!assets.length) return assets;
  return enrichHoldAssetsWithPerformance(assets);
}

export async function saveUserHoldAsset(uid, input = {}) {
  const userId = tenantId(uid);
  const coinGeckoId = requiredText(input.coinGeckoId, 'CoinGecko ID', TEXT_LIMITS.coinGeckoId).toLowerCase();
  const symbol = requiredText(input.symbol, 'Simbolo', TEXT_LIMITS.symbol).toUpperCase();
  const token = requiredText(input.token, 'Nome', TEXT_LIMITS.token);
  const price = optionalNumber(input.price);
  const quantity = optionalNumber(input.quantity);
  for (const [field, value, number] of [['price', input.price, price], ['quantity', input.quantity, quantity]]) {
    if (value !== undefined && value !== null && value !== '' && (number === null || number <= 0)) {
      const error = new Error(`${field} invalido para a lista de hold.`);
      error.code = 'INVALID_HOLD_ASSET';
      error.statusCode = 400;
      throw error;
    }
  }
  const source = ['fundamental_scan', 'fundamental_analysis', 'manual'].includes(input.source)
    ? input.source
    : 'fundamental_analysis';

  return UserHoldAsset.findOneAndUpdate(
    { uid: userId, coinGeckoId },
    {
      $set: {
        symbol,
        token,
        logoUrl: optionalText(input.logoUrl, TEXT_LIMITS.logoUrl),
        website: optionalText(input.website, TEXT_LIMITS.website),
        source,
        note: optionalText(input.note, TEXT_LIMITS.note)
      },
      $setOnInsert: {
        uid: userId, coinGeckoId,
        priceWhenAdded: price,
        quantity: quantity ?? 1,
        lastObservedPrice: price,
        lastObservedAt: price !== null ? new Date() : null,
        lastObservedChangePct: price !== null ? 0 : null,
        lastObservedChangeUsd: price !== null ? 0 : null,
        lastObservedStatus: price !== null ? 'FLAT' : 'UNKNOWN',
        scoreWhenAdded: optionalNumber(input.score),
        riskScoreWhenAdded: optionalNumber(input.riskScore),
        recommendationWhenAdded: optionalText(input.recommendation, TEXT_LIMITS.recommendation),
        timingWhenAdded: {
          status: optionalText(input.holdTiming?.status, TEXT_LIMITS.timingStatus),
          label: optionalText(input.holdTiming?.label, TEXT_LIMITS.timingLabel)
        }
      }
    },
    { new: true, upsert: true, runValidators: true }
  ).lean();
}

export async function removeUserHoldAsset(uid, coinGeckoId) {
  const removed = await UserHoldAsset.findOneAndDelete({
    uid: tenantId(uid),
    coinGeckoId: requiredText(coinGeckoId, 'CoinGecko ID', TEXT_LIMITS.coinGeckoId).toLowerCase()
  }).lean();

  if (!removed) {
    const error = new Error('Ativo nao encontrado na sua lista de hold.');
    error.code = 'HOLD_ASSET_NOT_FOUND';
    error.statusCode = 404;
    throw error;
  }
  return removed;
}
