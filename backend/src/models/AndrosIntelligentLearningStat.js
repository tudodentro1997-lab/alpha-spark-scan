import mongoose from 'mongoose';

const androsIntelligentLearningStatSchema = new mongoose.Schema({
  market: { type: String, required: true, index: true },
  symbol: { type: String, required: true, index: true },
  timeframe: { type: String, required: true, index: true },
  eventType: { type: String, required: true, index: true },
  indicator: { type: String, required: true, index: true },
  role: { type: String, required: true, enum: ['anticipated', 'confirmed', 'lagged', 'failed', 'neutral'], index: true },
  regime: { type: String, default: 'unknown', index: true },
  occurrences: { type: Number, default: 0 },
  confirmedOutcomes: { type: Number, default: 0 },
  failedOutcomes: { type: Number, default: 0 },
  inconclusiveOutcomes: { type: Number, default: 0 },
  avgMovePct: { type: Number, default: 0 },
  avgMFEPct: { type: Number, default: 0 },
  avgMAEPct: { type: Number, default: 0 },
  confirmationRate: { type: Number, default: 0 },
  failureRate: { type: Number, default: 0 },
  sampleStage: { type: String, default: 'initial_observation', enum: ['initial_observation', 'forming_hypothesis', 'probable_pattern', 'strong_pattern', 'consolidated_pattern'] },
  lastTimelineId: { type: mongoose.Schema.Types.ObjectId, ref: 'AndrosIntelligentTimeline', default: null },
  sourceTimelineKeys: { type: [String], default: [] },
  lastUpdatedAt: { type: Date, default: Date.now },
}, { timestamps: true });

androsIntelligentLearningStatSchema.index(
  { market: 1, symbol: 1, timeframe: 1, eventType: 1, indicator: 1, role: 1, regime: 1 },
  { unique: true }
);
androsIntelligentLearningStatSchema.index({ occurrences: -1, confirmationRate: -1 });

export const AndrosIntelligentLearningStat = mongoose.models.AndrosIntelligentLearningStat
  || mongoose.model('AndrosIntelligentLearningStat', androsIntelligentLearningStatSchema);
