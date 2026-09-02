import mongoose from 'mongoose';

const androsIntelligentReportSchema = new mongoose.Schema({
  dateKey: { type: String, required: true, index: true },
  market: { type: String, default: 'all', index: true },
  type: { type: String, required: true, enum: ['daily', 'asset'], index: true },
  symbol: { type: String, default: null, index: true },
  marketsCovered: { type: [String], default: [] },
  observationsCount: { type: Number, default: 0 },
  resolvedOutcomesCount: { type: Number, default: 0 },
  newHypotheses: { type: [mongoose.Schema.Types.Mixed], default: [] },
  discardedHypotheses: { type: [mongoose.Schema.Types.Mixed], default: [] },
  confirmedPatterns: { type: [mongoose.Schema.Types.Mixed], default: [] },
  failedPatterns: { type: [mongoose.Schema.Types.Mixed], default: [] },
  bestTeachingAssets: { type: [mongoose.Schema.Types.Mixed], default: [] },
  indicatorLeadLagStats: { type: mongoose.Schema.Types.Mixed, default: {} },
  assetReports: { type: [mongoose.Schema.Types.Mixed], default: [] },
  assetClassReports: { type: [mongoose.Schema.Types.Mixed], default: [] },
  sequenceSimilarityStats: { type: mongoose.Schema.Types.Mixed, default: {} },
  bestIndicatorConfigurations: { type: [mongoose.Schema.Types.Mixed], default: [] },
  generatedAt: { type: Date, default: Date.now },
  summary: { type: String, default: '' },
}, { timestamps: true });

androsIntelligentReportSchema.index({ dateKey: 1, type: 1, market: 1, symbol: 1 }, { unique: true });

export const AndrosIntelligentReport = mongoose.models.AndrosIntelligentReport
  || mongoose.model('AndrosIntelligentReport', androsIntelligentReportSchema);
