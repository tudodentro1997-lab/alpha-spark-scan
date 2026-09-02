import mongoose from 'mongoose';

const androsIntelligentPatternAggregateSchema = new mongoose.Schema({
  scopeType: {
    type: String,
    required: true,
    enum: ['symbol', 'asset_class', 'market', 'global_event'],
    index: true
  },
  market: { type: String, required: true, index: true },
  symbol: { type: String, default: null, index: true },
  assetClass: { type: String, default: null, index: true },
  timeframe: { type: String, default: null, index: true },
  eventType: { type: String, required: true, index: true },
  expectedDirection: { type: String, default: 'neutral', enum: ['up', 'down', 'neutral'], index: true },
  regime: { type: String, default: null, index: true },

  occurrences: { type: Number, default: 0 },
  confirmedOutcomes: { type: Number, default: 0 },
  failedOutcomes: { type: Number, default: 0 },
  inconclusiveOutcomes: { type: Number, default: 0 },
  confirmationRate: { type: Number, default: 0 },
  failureRate: { type: Number, default: 0 },

  avgMovePct: { type: Number, default: 0 },
  avgMFEPct: { type: Number, default: 0 },
  avgMAEPct: { type: Number, default: 0 },

  indicatorStats: { type: mongoose.Schema.Types.Mixed, default: {} },
  sequenceStats: { type: mongoose.Schema.Types.Mixed, default: {} },
  bestConditions: { type: mongoose.Schema.Types.Mixed, default: {} },
  worstConditions: { type: mongoose.Schema.Types.Mixed, default: {} },
  indicatorSamples: { type: [mongoose.Schema.Types.Mixed], default: [] },
  sequenceSamples: { type: [mongoose.Schema.Types.Mixed], default: [] },
  sourceTimelineKeys: { type: [String], default: [] },

  sampleStage: {
    type: String,
    default: 'initial_observation',
    enum: ['initial_observation', 'forming_hypothesis', 'probable_pattern', 'strong_pattern', 'consolidated_pattern']
  },
  confidence: { type: String, default: 'hypothesis', enum: ['hypothesis', 'low', 'medium', 'high'] },
  lastTimelineId: { type: mongoose.Schema.Types.ObjectId, ref: 'AndrosIntelligentTimeline', default: null },
  lastUpdatedAt: { type: Date, default: Date.now },
}, { timestamps: true });

androsIntelligentPatternAggregateSchema.index(
  {
    scopeType: 1,
    market: 1,
    symbol: 1,
    assetClass: 1,
    timeframe: 1,
    eventType: 1,
    expectedDirection: 1,
    regime: 1
  },
  { unique: true }
);
androsIntelligentPatternAggregateSchema.index({ occurrences: -1, confirmationRate: -1, lastUpdatedAt: -1 });
androsIntelligentPatternAggregateSchema.index({ lastUpdatedAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const AndrosIntelligentPatternAggregate = mongoose.models.AndrosIntelligentPatternAggregate
  || mongoose.model('AndrosIntelligentPatternAggregate', androsIntelligentPatternAggregateSchema);
