import mongoose from 'mongoose';

const androsIntelligentSnapshotSchema = new mongoose.Schema({
  market: { type: String, required: true, index: true },
  symbol: { type: String, required: true, index: true },
  timestamp: { type: Date, required: true },
  observedAt: { type: Date, default: null },
  anchorCandleOpenTime: { type: Date, default: null, index: true },
  anchorCandleCloseTime: { type: Date, default: null },
  dataUsedUntil: { type: Date, default: null },
  schemaVersion: { type: String, default: 'ANDROS_SNAPSHOT_V2' },
  indicatorSetVersion: { type: String, default: 'ANALYSIS_INDICATORS_V1' },
  primaryTimeframe: { type: String, default: '15m' },
  timeframes: { type: mongoose.Schema.Types.Mixed, default: {} },
  liquidity: { type: mongoose.Schema.Types.Mixed, default: {} },
  buyPressure: { type: Number, default: null },
  sellPressure: { type: Number, default: null },
  volatilityState: { type: String, default: 'unknown' },
  hypothesisSeed: { type: String, default: null },
  collectionErrors: { type: [mongoose.Schema.Types.Mixed], default: [] },
  source: { type: String, default: 'andros_intelligent_observer' },
}, { timestamps: true });

androsIntelligentSnapshotSchema.index({ market: 1, symbol: 1, timestamp: -1 });
androsIntelligentSnapshotSchema.index({ timestamp: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 });

export const AndrosIntelligentSnapshot = mongoose.models.AndrosIntelligentSnapshot
  || mongoose.model('AndrosIntelligentSnapshot', androsIntelligentSnapshotSchema);
