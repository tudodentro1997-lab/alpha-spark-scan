import mongoose from 'mongoose';

const androsIntelligentAssetSchema = new mongoose.Schema({
  market: { type: String, required: true, enum: ['crypto', 'forex', 'stock', 'commodity'], index: true },
  symbol: { type: String, required: true },
  base: { type: String, default: null },
  quote: { type: String, default: null },
  providerPriority: { type: [String], default: [] },
  enabled: { type: Boolean, default: true, index: true },
  fixed: { type: Boolean, default: false },
  tags: { type: [String], default: [] },
  notes: { type: String, default: null },
}, { timestamps: true });

androsIntelligentAssetSchema.index({ market: 1, symbol: 1 }, { unique: true });
androsIntelligentAssetSchema.index({ enabled: 1, fixed: -1, market: 1 });

export const AndrosIntelligentAsset = mongoose.models.AndrosIntelligentAsset
  || mongoose.model('AndrosIntelligentAsset', androsIntelligentAssetSchema);
