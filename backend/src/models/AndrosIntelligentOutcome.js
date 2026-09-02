import mongoose from 'mongoose';

const androsIntelligentOutcomeSchema = new mongoose.Schema({
  observationId: { type: mongoose.Schema.Types.ObjectId, ref: 'AndrosIntelligentObservation', required: true, index: true },
  market: { type: String, required: true, index: true },
  symbol: { type: String, required: true, index: true },
  timeframe: { type: String, required: true },
  expectedDirection: { type: String, default: 'neutral', enum: ['up', 'down', 'neutral'] },
  anchorCandleOpenTime: { type: Date, default: null },
  anchorCandleCloseTime: { type: Date, default: null },
  dataUsedUntil: { type: Date, default: null },
  schemaVersion: { type: String, default: 'ANDROS_OUTCOME_V2' },
  outcomePolicyVersion: { type: String, default: 'MARKET_THRESHOLD_5_CLOSED_CANDLES_V2' },
  evaluatedAfterCandles: { type: Number, required: true },
  evaluatedAfterMinutes: { type: Number, default: null },
  priceAtObservation: { type: Number, required: true },
  priceAfter: { type: Number, required: true },
  movePct: { type: Number, required: true },
  maxFavorableMovePct: { type: Number, default: 0 },
  maxAdverseMovePct: { type: Number, default: 0 },
  confirmed: { type: Boolean, default: false },
  failed: { type: Boolean, default: false },
  inconclusive: { type: Boolean, default: false },
  outcomeLabel: { type: String, required: true, index: true },
  resolvedAt: { type: Date, default: Date.now },
}, { timestamps: true });

androsIntelligentOutcomeSchema.index({ market: 1, symbol: 1, timeframe: 1, outcomeLabel: 1 });
androsIntelligentOutcomeSchema.index({ createdAt: 1 }, { expireAfterSeconds: 14 * 24 * 60 * 60 });

export const AndrosIntelligentOutcome = mongoose.models.AndrosIntelligentOutcome
  || mongoose.model('AndrosIntelligentOutcome', androsIntelligentOutcomeSchema);
