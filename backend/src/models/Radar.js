import mongoose from 'mongoose';

const radarSchema = new mongoose.Schema({
  // A symbol exists independently in Spot and Futures. It cannot be a global key.
  exchange: { type: String, required: true, default: 'binance', lowercase: true, trim: true },
  symbol: { type: String, required: true },
  base: { type: String, required: true },
  marketType: { type: String, enum: ['spot', 'futures'], default: 'futures' },
  signal: { type: String, enum: ['LONG', 'SHORT', 'NO_TRADE'], default: 'NO_TRADE' },
  reason: { type: String, required: true },
  score100: { type: Number, default: 0 },
  qualityScore: { type: Number, default: 0 },
  qualityStage: { type: String, default: '' },
  qualityLabel: { type: String, default: '' },
  qualityAction: { type: String, default: '' },
  opportunityQuality: { type: mongoose.Schema.Types.Mixed, default: null },
  alphaScore: { type: Number, default: 0 },
  volume24h: { type: Number, default: 0 },
  change24h: { type: Number, default: 0 },
  timeframe: { type: String, default: '15m' },
  phase: { type: String, enum: ['WATCHER', 'TRIGGER'], default: 'WATCHER' },
  watcherState: { type: String, default: 'WATCHING' },
  nextAction: { type: String, default: '' },
  keyLevel: { type: Number, default: null },
  invalidation: { type: Number, default: null },
  executionMode: { type: String, enum: ['WATCH', 'SCOUT', 'FULL'], default: 'WATCH' },
  positionSizeMultiplier: { type: Number, default: 0 },
  scoutCandidate: { type: mongoose.Schema.Types.Mixed, default: null },
  dominantRegime: { type: String, default: '' },
  regimeAction: { type: String, default: '' },
  suggestedRouter: { type: String, default: '' },
  routeLabel: { type: String, default: '' },
  genericScore: { type: Number, default: 0 },
  routeScore: { type: Number, default: 0 },
  firstDetectedAt: { type: Date, default: null },
  firstDetectedPrice: { type: Number, default: null },
  firstDetectedScore: { type: Number, default: 0 },
  firstDetectedSignal: { type: String, default: '' },
  firstDetectedRoute: { type: String, default: '' },
  firstDetectedSetupType: { type: String, default: '' },
  opportunityId: { type: String, default: null, index: true },
  lastSnapshotId: { type: String, default: null },
  snapshotCount: { type: Number, default: 0 },
  lastObservedPrice: { type: Number, default: null },
  executionPlan: { type: mongoose.Schema.Types.Mixed },
  // Decision boundary created from the closed 15m setup. Trigger cycles may
  // update state only; they must not rewrite this plan with micro data.
  frozen15mThesis: { type: mongoose.Schema.Types.Mixed, default: null },
  scoreWeakChecks: { type: Number, default: 0 },
  scoreWeakSince: { type: Date, default: null },
  lastWeakReason: { type: String, default: '' },
  triggerScore: { type: Number, default: 0 },
  triggerReason: { type: String, default: '' },
  lastTriggerCandleCloseTime: { type: Number, default: null },
  lastCheckedAt: { type: Date },
  lastTriggeredAt: { type: Date },
  status: { type: String, enum: ['MONITORING', 'EXECUTED', 'CANCELLED', 'EXPIRED'], default: 'MONITORING' },
  data: { type: mongoose.Schema.Types.Mixed }, // Snapshot dos dados de análise
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now }
});

// Limpeza automatica por TTL. O prazo ativo e renovado pelo RadarService.
radarSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
radarSchema.index({ exchange: 1, symbol: 1, marketType: 1 }, { unique: true, name: 'radar_exchange_symbol_market_unique' });
radarSchema.index({ status: 1, marketType: 1, score100: -1, createdAt: -1 });
radarSchema.index({ status: 1, marketType: 1, qualityScore: -1, score100: -1, createdAt: -1 });

export const Radar = mongoose.model('Radar', radarSchema);
