import mongoose from 'mongoose';

const stopLossAuditSchema = new mongoose.Schema({
  auditId: { type: String, required: true, unique: true, index: true },
  source: { type: String, default: 'unknown', index: true },
  sourceId: { type: String, default: null, index: true },
  tradeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Trade', default: null, index: true },
  signalId: { type: String, default: null, index: true },
  symbol: { type: String, required: true, index: true },
  marketType: { type: String, default: 'unknown', index: true },
  exchange: { type: String, default: 'binance' },
  timeframe: { type: String, default: '15m', index: true },
  direction: { type: String, enum: ['LONG', 'SHORT'], required: true, index: true },
  entry: { type: Number, required: true },
  stopLoss: { type: Number, required: true },
  takeProfits: { type: [Number], default: [] },
  score: { type: Number, default: null },
  setupType: { type: String, default: null, index: true },
  routeKey: { type: String, default: null, index: true },
  openedAt: { type: Date, default: null },
  stoppedAt: { type: Date, default: null, index: true },
  auditedAt: { type: Date, default: Date.now, index: true },
  context: { type: mongoose.Schema.Types.Mixed, default: {} },
  indicatorsAtEntry: { type: mongoose.Schema.Types.Mixed, default: {} },
  postStopWindows: { type: mongoose.Schema.Types.Mixed, default: {} },
  stopAudit: { type: mongoose.Schema.Types.Mixed, default: {} },
  entryAudit: { type: mongoose.Schema.Types.Mixed, default: {} },
  liquidityAudit: { type: mongoose.Schema.Types.Mixed, default: {} },
  fakeBreakoutAudit: { type: mongoose.Schema.Types.Mixed, default: {} },
  volatilityAudit: { type: mongoose.Schema.Types.Mixed, default: {} },
  mtfAudit: { type: mongoose.Schema.Types.Mixed, default: {} },
  simulation: { type: mongoose.Schema.Types.Mixed, default: {} },
  classifications: { type: [String], default: [], index: true },
  confidence: { type: Number, default: 0 },
  probableCause: { type: String, default: 'unknown', index: true },
  report: { type: mongoose.Schema.Types.Mixed, default: {} },
  raw: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

stopLossAuditSchema.index({ symbol: 1, stoppedAt: -1 });
stopLossAuditSchema.index({ probableCause: 1, confidence: -1 });
stopLossAuditSchema.index({ setupType: 1, probableCause: 1 });

export const StopLossAudit = mongoose.models.StopLossAudit
  || mongoose.model('StopLossAudit', stopLossAuditSchema);
