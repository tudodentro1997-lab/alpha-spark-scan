import mongoose from 'mongoose';

const timelineWindowSchema = new mongoose.Schema({
  label: { type: String, required: true },
  offsetMinutes: { type: Number, required: true },
  targetTime: { type: Date, required: true },
  snapshotId: { type: mongoose.Schema.Types.ObjectId, ref: 'AndrosIntelligentSnapshot', default: null },
  snapshotTime: { type: Date, default: null },
  gapMinutes: { type: Number, default: null },
  available: { type: Boolean, default: false },
  price: { type: Number, default: null },
  open: { type: Number, default: null },
  high: { type: Number, default: null },
  low: { type: Number, default: null },
  close: { type: Number, default: null },
  candleDirection: { type: String, default: 'unknown' },
  candleMove: { type: String, default: 'unknown' },
  bodyPct: { type: Number, default: null },
  rangePct: { type: Number, default: null },
  upperWickPct: { type: Number, default: null },
  lowerWickPct: { type: Number, default: null },
  rsi: { type: Number, default: null },
  macdHistogram: { type: Number, default: null },
  adx: { type: Number, default: null },
  atrPct: { type: Number, default: null },
  volumeRatio: { type: Number, default: null },
  emaState: { type: String, default: 'unknown' },
  trend: { type: String, default: 'unknown' },
  structureBias: { type: String, default: 'unknown' },
  volatility: { type: String, default: 'unknown' },
  candlePattern: { type: String, default: null },
  chartPattern: { type: String, default: null },
}, { _id: false });

const indicatorLeadLagSchema = new mongoose.Schema({
  indicator: { type: String, required: true },
  status: { type: String, required: true, enum: ['anticipated', 'confirmed', 'lagged', 'failed', 'neutral'] },
  firstOffsetMinutes: { type: Number, default: null },
  firstSeenAt: { type: Date, default: null },
  evidence: { type: mongoose.Schema.Types.Mixed, default: {} },
  note: { type: String, default: null },
}, { _id: false });

const androsIntelligentTimelineSchema = new mongoose.Schema({
  observationId: { type: mongoose.Schema.Types.ObjectId, ref: 'AndrosIntelligentObservation', required: true, unique: true, index: true },
  outcomeId: { type: mongoose.Schema.Types.ObjectId, ref: 'AndrosIntelligentOutcome', default: null, index: true },
  market: { type: String, required: true, index: true },
  symbol: { type: String, required: true, index: true },
  primaryTimeframe: { type: String, required: true },
  eventType: { type: String, required: true, index: true },
  expectedDirection: { type: String, default: 'neutral', enum: ['up', 'down', 'neutral'] },
  anchorTime: { type: Date, required: true, index: true },
  timelineReadyAt: { type: Date, default: null, index: true },
  status: {
    type: String,
    default: 'pending_future',
    enum: [
      'pending_future',
      'complete_pending_learning',
      'complete_with_gaps_pending_learning',
      'complete',
      'complete_with_gaps'
    ],
    index: true
  },
  availableWindows: { type: Number, default: 0 },
  requiredWindows: { type: Number, default: 8 },
  learningAppliedAt: { type: Date, default: null, index: true },
  schemaVersion: { type: String, default: 'ANDROS_TIMELINE_V2' },
  anchorPrice: { type: Number, default: null },
  outcomeLabel: { type: String, default: null, index: true },
  confirmed: { type: Boolean, default: false },
  failed: { type: Boolean, default: false },
  inconclusive: { type: Boolean, default: false },
  movePct: { type: Number, default: null },
  maxFavorableMovePct: { type: Number, default: null },
  maxAdverseMovePct: { type: Number, default: null },
  movementClass: { type: String, default: 'unknown' },
  windows: { type: [timelineWindowSchema], default: [] },
  leadLag: { type: [indicatorLeadLagSchema], default: [] },
  candleIndicatorRead: { type: mongoose.Schema.Types.Mixed, default: {} },
  summary: { type: String, default: null },
  confidence: { type: String, default: 'hypothesis', enum: ['hypothesis', 'low', 'medium'] },
  source: { type: String, default: 'andros_intelligent_movement_timeline' },
}, { timestamps: true });

androsIntelligentTimelineSchema.index({ market: 1, symbol: 1, anchorTime: -1 });
androsIntelligentTimelineSchema.index({ eventType: 1, outcomeLabel: 1, anchorTime: -1 });
androsIntelligentTimelineSchema.index({ createdAt: 1 }, { expireAfterSeconds: 14 * 24 * 60 * 60 });

export const AndrosIntelligentTimeline = mongoose.models.AndrosIntelligentTimeline
  || mongoose.model('AndrosIntelligentTimeline', androsIntelligentTimelineSchema);
