import mongoose from 'mongoose';

const marketStatePatternSchema = new mongoose.Schema({
  market: { type: String, required: true, index: true },
  symbol: { type: String, required: true, index: true },
  assetClass: { type: String, required: true, default: 'unknown', index: true },
  assetTags: { type: [String], default: [], index: true },
  timeframe: { type: String, required: true, index: true },
  eventType: { type: String, required: true, index: true },
  expectedDirection: { type: String, default: 'neutral', enum: ['up', 'down', 'neutral'], index: true },
  movementClass: { type: String, default: 'unknown', index: true },
  regime: { type: String, default: 'unknown', index: true },
  signatureVersion: { type: String, default: 'legacy', index: true },
  stateSignature: { type: String, required: true, index: true },
  detailedStateSignature: { type: String, default: 'unknown', index: true },
  sequenceSignature: { type: String, default: 'unknown', index: true },
  state: { type: mongoose.Schema.Types.Mixed, default: {} },
  indicatorStats: { type: mongoose.Schema.Types.Mixed, default: {} },
  indicatorSamples: { type: [mongoose.Schema.Types.Mixed], default: [] },
  sequenceStats: { type: mongoose.Schema.Types.Mixed, default: {} },
  sequenceSamples: { type: [mongoose.Schema.Types.Mixed], default: [] },
  sequenceVariants: { type: [mongoose.Schema.Types.Mixed], default: [] },
  timeframeContext: { type: mongoose.Schema.Types.Mixed, default: {} },
  occurrences: { type: Number, default: 0 },
  confirmedOutcomes: { type: Number, default: 0 },
  failedOutcomes: { type: Number, default: 0 },
  inconclusiveOutcomes: { type: Number, default: 0 },
  confirmationRate: { type: Number, default: 0 },
  failureRate: { type: Number, default: 0 },
  mismatchRate: { type: Number, default: 0 },
  adaptiveStatus: {
    type: String,
    default: 'collecting',
    enum: ['collecting', 'forming', 'stable', 'unstable', 'needs_reclustering']
  },
  lastReorganizationNote: { type: String, default: null },
  avgMovePct: { type: Number, default: 0 },
  avgMFEPct: { type: Number, default: 0 },
  avgMAEPct: { type: Number, default: 0 },
  sampleStage: {
    type: String,
    default: 'initial_observation',
    enum: ['initial_observation', 'forming_hypothesis', 'probable_pattern', 'strong_pattern', 'consolidated_pattern']
  },
  learnedSummary: { type: String, default: null },
  lastTimelineId: { type: mongoose.Schema.Types.ObjectId, ref: 'AndrosIntelligentTimeline', default: null },
  sourceTimelineKeys: { type: [String], default: [] },
  lastUpdatedAt: { type: Date, default: Date.now },
}, { timestamps: true });

marketStatePatternSchema.index(
  { market: 1, assetClass: 1, symbol: 1, timeframe: 1, eventType: 1, expectedDirection: 1, stateSignature: 1 },
  { unique: true }
);
marketStatePatternSchema.index({ occurrences: -1, confirmationRate: -1, lastUpdatedAt: -1 });
marketStatePatternSchema.index({ lastUpdatedAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const AndrosIntelligentMarketStatePattern = mongoose.models.AndrosIntelligentMarketStatePattern
  || mongoose.model('AndrosIntelligentMarketStatePattern', marketStatePatternSchema);
