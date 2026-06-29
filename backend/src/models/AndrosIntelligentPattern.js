import mongoose from 'mongoose';

const androsIntelligentPatternSchema = new mongoose.Schema({
  name: { type: String, required: true },
  market: { type: String, required: true, index: true },
  symbolScope: { type: String, required: true, index: true },
  timeframe: { type: String, required: true, index: true },
  eventType: { type: String, required: true, index: true },
  occurrences: { type: Number, default: 0 },
  confirmations: { type: Number, default: 0 },
  failures: { type: Number, default: 0 },
  inconclusive: { type: Number, default: 0 },
  confirmationRate: { type: Number, default: 0 },
  failureRate: { type: Number, default: 0 },
  avgMFE: { type: Number, default: 0 },
  avgMAE: { type: Number, default: 0 },
  commonBeforeIndicators: { type: [mongoose.Schema.Types.Mixed], default: [] },
  earlyIndicators: { type: [mongoose.Schema.Types.Mixed], default: [] },
  lateIndicators: { type: [mongoose.Schema.Types.Mixed], default: [] },
  bestMarketCondition: { type: String, default: null },
  worstMarketCondition: { type: String, default: null },
  confidence: { type: String, default: 'hypothesis', enum: ['hypothesis', 'low', 'medium', 'high'] },
  minSampleReached: { type: Boolean, default: false },
  lastUpdatedAt: { type: Date, default: Date.now },
}, { timestamps: true });

androsIntelligentPatternSchema.index(
  { name: 1, market: 1, symbolScope: 1, timeframe: 1 },
  { unique: true }
);
androsIntelligentPatternSchema.index({ confirmations: -1, occurrences: -1 });

export const AndrosIntelligentPattern = mongoose.models.AndrosIntelligentPattern
  || mongoose.model('AndrosIntelligentPattern', androsIntelligentPatternSchema);
