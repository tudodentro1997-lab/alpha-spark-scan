import mongoose from 'mongoose';

const fundamentalSnapshotSchema = new mongoose.Schema({
  coinGeckoId: { type: String, required: true, index: true },
  symbol: { type: String, required: true, index: true },
  capturedAt: { type: Date, required: true, default: Date.now, index: true },
  price: { type: Number, default: null },
  marketCap: { type: Number, default: null },
  fdv: { type: Number, default: null },
  scores: {
    overall: { type: Number, default: null },
    quality: { type: Number, default: null },
    growth: { type: Number, default: null },
    valuation: { type: Number, default: null },
    tokenomics: { type: Number, default: null },
    liquidity: { type: Number, default: null },
    security: { type: Number, default: null },
    risk: { type: Number, default: null },
    confidence: { type: Number, default: null },
  },
  metrics: { type: mongoose.Schema.Types.Mixed, default: {} },
  verdict: { type: String, default: '' },
}, { timestamps: true });

fundamentalSnapshotSchema.index({ coinGeckoId: 1, capturedAt: -1 });

export const FundamentalSnapshot = mongoose.model('FundamentalSnapshot', fundamentalSnapshotSchema);
