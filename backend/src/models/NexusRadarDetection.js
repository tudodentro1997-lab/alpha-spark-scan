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
  // Empty only on legacy rows. New detections must persist the source instead
  // of guessing that an old Spot/Futures record belongs to a given exchange.
  exchange: { type: String, default: '', lowercase: true, trim: true, index: true },
  market: { type: String, required: true, index: true },
  symbol: { type: String, required: true },
  normalizedSymbol: { type: String, required: true, index: true },
  direction: { type: String, enum: ['LONG', 'SHORT'], required: true, index: true },
  directionAuthority: { type: String, enum: ['OFFICIAL_ANALYSIS', 'RADAR_OBSERVATION'], default: 'OFFICIAL_ANALYSIS' },
  officialDirection: { type: String, enum: ['LONG', 'SHORT', 'NO_TRADE'], default: 'NO_TRADE' },
  officialScore: { type: Number, default: 0 },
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
  initialWatcherState: { type: String, default: '' },
  reasonsAtDetection: { type: [String], default: [] },
  reasonsCapturedAtDetection: { type: Boolean, default: false },
  // Captured only from blockers that already existed in the original Radar
  // analysis. It is intentionally separate from reasonsAtDetection so the
  // manual card does not present a blocker as an attractive signal.
  blockersAtDetection: { type: [String], default: [] },
  blockersCapturedAtDetection: { type: Boolean, default: false },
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
nexusRadarDetectionSchema.index(
  { exchange: 1, market: 1, normalizedSymbol: 1, detectedAt: 1 },
  { name: 'nexus_detection_manual_context_lookup' }
);
nexusRadarDetectionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const NexusRadarDetection = mongoose.model('NexusRadarDetection', nexusRadarDetectionSchema);
