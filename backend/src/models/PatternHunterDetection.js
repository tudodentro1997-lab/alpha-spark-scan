import mongoose from 'mongoose';

const PATTERN_STATUSES = ['FORMING', 'NEAR_BREAKOUT', 'BROKEN_WAITING_RETEST', 'CONFIRMED', 'INVALIDATED'];
const DIRECTION_BIASES = ['LONG', 'SHORT', 'NEUTRAL'];
const RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH'];

const patternHunterDetectionSchema = new mongoose.Schema({
  patternType: { type: String, required: true, index: true },
  asset: { type: String, required: true, index: true },
  market: { type: String, required: true, default: 'crypto' },
  timeframe: { type: String, required: true, index: true },
  detectedAt: { type: Date, required: true, default: Date.now },
  detectionPrice: { type: Number, required: true },
  patternStatus: { type: String, enum: PATTERN_STATUSES, required: true, default: 'FORMING' },
  directionBias: { type: String, enum: DIRECTION_BIASES, default: 'NEUTRAL' },
  patternTop: { type: Number, default: null },
  patternBottom: { type: Number, default: null },
  mainPivotHigh: { type: Number, default: null },
  mainPivotLow: { type: Number, default: null },
  neckline: { type: Number, default: null },
  breakoutLevel: { type: Number, default: null },
  retestZone: {
    top: { type: Number, default: null },
    bottom: { type: Number, default: null }
  },
  entryTrigger: { type: Number, default: null },
  aggressiveEntry: { type: Number, default: null },
  conservativeEntry: { type: Number, default: null },
  invalidationLevel: { type: Number, default: null },
  stopSuggestion: { type: Number, default: null },
  technicalTargets: [{ type: Number }],
  currentDistanceToBreakout: { type: Number, default: null },
  candlesSinceBreakout: { type: Number, default: null },
  volumeConfirmation: { type: Boolean, default: false },
  strengthScore: { type: Number, default: 0, index: true },
  riskLevel: { type: String, enum: RISK_LEVELS, default: 'HIGH' },
  multiTimeframeContext: { type: mongoose.Schema.Types.Mixed, default: null },
  technicalSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

// Deduplicacao por ativo + timeframe + tipo de padrao
patternHunterDetectionSchema.index(
  { asset: 1, timeframe: 1, patternType: 1 },
  { unique: true }
);

// Consulta ordenada por forca
patternHunterDetectionSchema.index({ strengthScore: -1, patternStatus: 1 });

// Auto-limpeza TTL
patternHunterDetectionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PatternHunterDetection = mongoose.models.PatternHunterDetection
  || mongoose.model('PatternHunterDetection', patternHunterDetectionSchema);
