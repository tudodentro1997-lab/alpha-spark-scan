import { UserHoldAsset } from '../models/UserHoldAsset.js';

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

export async function listUserHoldAssets(uid) {
  return UserHoldAsset.find({ uid: tenantId(uid) }).sort({ updatedAt: -1 }).lean();
}

export async function saveUserHoldAsset(uid, input = {}) {
  const userId = tenantId(uid);
  const coinGeckoId = requiredText(input.coinGeckoId, 'CoinGecko ID', TEXT_LIMITS.coinGeckoId).toLowerCase();
  const symbol = requiredText(input.symbol, 'Simbolo', TEXT_LIMITS.symbol).toUpperCase();
  const token = requiredText(input.token, 'Nome', TEXT_LIMITS.token);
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
        priceWhenAdded: optionalNumber(input.price),
        scoreWhenAdded: optionalNumber(input.score),
        riskScoreWhenAdded: optionalNumber(input.riskScore),
        recommendationWhenAdded: optionalText(input.recommendation, TEXT_LIMITS.recommendation),
        timingWhenAdded: {
          status: optionalText(input.holdTiming?.status, TEXT_LIMITS.timingStatus),
          label: optionalText(input.holdTiming?.label, TEXT_LIMITS.timingLabel)
        },
        source,
        note: optionalText(input.note, TEXT_LIMITS.note)
      },
      $setOnInsert: { uid: userId, coinGeckoId }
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
