import mongoose from 'mongoose';

const structuralContextSchema = new mongoose.Schema({
  trend: { type: String, default: '' },
  setupType: { type: String, default: '' },
  route: { type: String, default: '' },
  breakoutType: { type: String, default: '' },
  entryLow: { type: Number, default: null },
  entryHigh: { type: Number, default: null },
  keyLevel: { type: Number, default: null }
}, { _id: false });

const nexusRadarDetectionSchema = new mongoose.Schema({
  radarEntryId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true, index: true },
  market: { type: String, required: true, index: true },
  symbol: { type: String, required: true },
  normalizedSymbol: { type: String, required: true, index: true },
  direction: { type: String, enum: ['LONG', 'SHORT'], required: true, index: true },
  timeframe: { type: String, required: true, index: true },
  detectedPrice: { type: Number, required: true },
  score: { type: Number, default: 0 },
  detectedAt: { type: Date, required: true, index: true },
  status: {
    type: String,
    enum: ['VALID', 'COMPLETED', 'INVALIDATED', 'CANCELLED', 'EXPIRED', 'REVERSED', 'ERROR'],
    default: 'VALID',
    index: true
  },
  analysisReference: { type: String, default: '' },
  invalidationPrice: { type: Number, default: null },
  structuralContext: { type: structuralContextSchema, default: () => ({}) },
  validUntil: { type: Date, required: true, index: true },
  expiresAt: { type: Date, required: true }
}, { timestamps: true, minimize: true });

nexusRadarDetectionSchema.index(
  { market: 1, normalizedSymbol: 1, direction: 1, timeframe: 1, status: 1, detectedAt: -1 },
  { name: 'nexus_detection_match_lookup' }
);
nexusRadarDetectionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const NexusRadarDetection = mongoose.model('NexusRadarDetection', nexusRadarDetectionSchema);
