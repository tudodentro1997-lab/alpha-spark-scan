import mongoose from 'mongoose';

const androsIntelligentCandleSchema = new mongoose.Schema({
  market: { type: String, required: true, index: true },
  symbol: { type: String, required: true, index: true },
  provider: { type: String, required: true },
  timeframe: { type: String, required: true, index: true },
  openTime: { type: Date, required: true },
  closeTime: { type: Date, default: null },
  open: { type: Number, required: true },
  high: { type: Number, required: true },
  low: { type: Number, required: true },
  close: { type: Number, required: true },
  volume: { type: Number, default: 0 },
  isClosed: { type: Boolean, default: true, index: true },
  fetchedAt: { type: Date, default: Date.now },
}, { timestamps: true });

androsIntelligentCandleSchema.index(
  { market: 1, symbol: 1, provider: 1, timeframe: 1, openTime: 1 },
  { unique: true }
);
androsIntelligentCandleSchema.index({ fetchedAt: 1 }, { expireAfterSeconds: 15 * 24 * 60 * 60 });

export const AndrosIntelligentCandle = mongoose.models.AndrosIntelligentCandle
  || mongoose.model('AndrosIntelligentCandle', androsIntelligentCandleSchema);
