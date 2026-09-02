import mongoose from 'mongoose';

const simulatedNexusTradeSchema = new mongoose.Schema({
  signalId: { type: String, required: true, unique: true, index: true },
  planId: { type: String, index: true },
  thesisId: { type: String, index: true },
  source: { type: String, default: 'unknown', index: true },
  sourceGroup: {
    type: String,
    enum: ['radar', 'autoscan', 'manual', 'execution', 'other'],
    default: 'other',
    index: true
  },
  marketType: { type: String, default: 'unknown', index: true },
  symbol: { type: String, required: true, index: true },
  direction: { type: String, enum: ['LONG', 'SHORT'], required: true, index: true },
  entryPrice: { type: Number, required: true },
  stopLoss: { type: Number, required: true },
  takeProfit: { type: Number, required: true },
  takeProfit1: { type: Number },
  takeProfit2: { type: Number },
  takeProfit3: { type: Number },
  exitPrice: { type: Number, default: null },
  signalScore: { type: Number, default: 0, index: true },
  scoreBucket: { type: String, default: '0-50', index: true },
  strategyType: { type: String, default: 'UNCLASSIFIED', index: true },
  timeframe: { type: String, default: 'unknown', index: true },
  signalReason: { type: String, default: '' },
  status: {
    type: String,
    enum: ['OPEN', 'FECHADO_TP', 'FECHADO_STOP', 'CANCELLED'],
    default: 'OPEN',
    index: true
  },
  closeReason: { type: String, default: null },
  pnlPercent: { type: Number, default: null },
  mfePercent: { type: Number, default: 0 },
  maePercent: { type: Number, default: 0 },
  highestPrice: { type: Number, default: null },
  lowestPrice: { type: Number, default: null },
  lastPrice: { type: Number, default: null },
  lastCheckedAt: { type: Date, default: null },
  openedAt: { type: Date, required: true, index: true },
  closedAt: { type: Date, default: null, index: true },
  dayKey: { type: String, required: true, index: true },
  rawSignal: { type: mongoose.Schema.Types.Mixed, default: null }
}, { timestamps: true });

simulatedNexusTradeSchema.index({ dayKey: 1, sourceGroup: 1 });
simulatedNexusTradeSchema.index({ status: 1, openedAt: 1 });
simulatedNexusTradeSchema.index({ symbol: 1, strategyType: 1, timeframe: 1 });
simulatedNexusTradeSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const SimulatedNexusTrade = mongoose.model('SimulatedNexusTrade', simulatedNexusTradeSchema);
