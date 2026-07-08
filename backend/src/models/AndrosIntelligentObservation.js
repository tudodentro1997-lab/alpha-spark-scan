import mongoose from 'mongoose';

const androsIntelligentObservationSchema = new mongoose.Schema({
  market: { type: String, required: true, index: true },
  symbol: { type: String, required: true, index: true },
  timestamp: { type: Date, required: true, index: true },
  primaryTimeframe: { type: String, required: true },
  timeframesAnalyzed: { type: [String], default: [] },
  eventType: { type: String, required: true, index: true },
  phase: { type: String, default: 'during', enum: ['before', 'during', 'after'] },
  price: { type: Number, required: true },
  snapshotId: { type: mongoose.Schema.Types.ObjectId, ref: 'AndrosIntelligentSnapshot', default: null },
  hypothesis: { type: String, required: true },
  evidence: { type: mongoose.Schema.Types.Mixed, default: {} },
  confidenceInitial: { type: Number, default: 0 },
  status: { type: String, default: 'open', enum: ['open', 'resolved', 'inconclusive'], index: true },
  outcomeId: { type: mongoose.Schema.Types.ObjectId, ref: 'AndrosIntelligentOutcome', default: null },
}, { timestamps: true });

androsIntelligentObservationSchema.index({ status: 1, timestamp: 1 });
androsIntelligentObservationSchema.index({ market: 1, symbol: 1, eventType: 1, timestamp: -1 });
androsIntelligentObservationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 14 * 24 * 60 * 60 });

export const AndrosIntelligentObservation = mongoose.models.AndrosIntelligentObservation
  || mongoose.model('AndrosIntelligentObservation', androsIntelligentObservationSchema);
