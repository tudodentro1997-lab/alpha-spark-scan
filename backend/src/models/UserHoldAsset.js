import mongoose from 'mongoose';

const userHoldAssetSchema = new mongoose.Schema({
  uid: { type: String, required: true, index: true },
  coinGeckoId: { type: String, required: true },
  symbol: { type: String, required: true, index: true },
  token: { type: String, required: true },
  logoUrl: { type: String, default: '' },
  website: { type: String, default: '' },
  priceWhenAdded: { type: Number, default: null },
  quantity: { type: Number, default: 1 },
  lastObservedPrice: { type: Number, default: null },
  lastObservedAt: { type: Date, default: null },
  lastObservedChangePct: { type: Number, default: null },
  lastObservedChangeUsd: { type: Number, default: null },
  lastObservedStatus: {
    type: String,
    enum: ['PROFIT', 'LOSS', 'FLAT', 'UNKNOWN'],
    default: 'UNKNOWN'
  },
  scoreWhenAdded: { type: Number, default: null },
  riskScoreWhenAdded: { type: Number, default: null },
  recommendationWhenAdded: { type: String, default: '' },
  timingWhenAdded: {
    status: { type: String, default: '' },
    label: { type: String, default: '' }
  },
  source: {
    type: String,
    enum: ['fundamental_scan', 'fundamental_analysis', 'manual'],
    default: 'fundamental_analysis'
  },
  note: { type: String, default: '' }
}, { timestamps: true });

userHoldAssetSchema.index({ uid: 1, coinGeckoId: 1 }, { unique: true });

export const UserHoldAsset = mongoose.model('UserHoldAsset', userHoldAssetSchema);
