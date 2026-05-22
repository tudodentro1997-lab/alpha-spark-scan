import mongoose from 'mongoose';

const tradeSchema = new mongoose.Schema({
  symbol: { type: String, required: true },
  type: { type: String, enum: ['LONG', 'SHORT'], required: true },
  side: { type: String, enum: ['buy', 'sell'], required: true },
  amount: { type: Number, required: true },
  entryPrice: { type: Number, required: true },
  stopLoss: { type: Number },
  takeProfit: { type: Number },
  takeProfit2: { type: Number },
  takeProfit3: { type: Number },
  highestPrice: { type: Number },
  lowestPrice: { type: Number },
  score: { type: Number },
  reason: { type: String },
  tradeContext: { type: mongoose.Schema.Types.Mixed, default: null },
  riskLevel: { type: String },
  executionMode: { type: String, enum: ['FULL', 'SCOUT'], default: 'FULL' },
  positionSizeMultiplier: { type: Number, default: 1 },
  scoutPlan: { type: mongoose.Schema.Types.Mixed, default: null },
  status: { type: String, enum: ['PENDING', 'OPEN', 'CLOSED', 'ERROR'], default: 'OPEN' },
  mode: { type: String, enum: ['REAL', 'TEST'], default: 'TEST' },
  isManual: { type: Boolean, default: false },
  exchange: { type: String, default: 'binance' },
  autoManage: { type: Boolean, default: true },
  orderId: { type: String },
  clientOrderId: { type: String },
  orderState: { type: String, default: 'OPEN' },
  requestedAmount: { type: Number },
  actualEntryAmount: { type: Number },
  actualEntryPrice: { type: Number },
  remainingAmount: { type: Number },
  tpOrderIds: { type: [String], default: [] },
  stopOrderId: { type: String },
  feesPaid: { type: Number, default: 0 },
  realizedPnlSource: { type: String },
  pnlReliable: { type: Boolean, default: true },
  lastSyncAt: { type: Date },
  lastExchangeSync: { type: mongoose.Schema.Types.Mixed, default: {} },
  executionLockKey: { type: String },
  executionEvents: { type: [mongoose.Schema.Types.Mixed], default: [] },
  pnl: { type: Number, default: 0 },
  partialApplied: { type: Boolean, default: false },
  breakevenApplied: { type: Boolean, default: false },
  monitor: { type: mongoose.Schema.Types.Mixed, default: {} },
  monitorActionCount: { type: Number, default: 0 },
  monitorLastActionAt: { type: Date },
  reentryBlockedUntil: { type: Date },
  closeReason: { type: String },
  closedAt: { type: Date },
  timestamp: { type: Date, default: Date.now }
});

tradeSchema.index({ status: 1, mode: 1, symbol: 1 });
tradeSchema.index({ clientOrderId: 1 }, { sparse: true });
tradeSchema.index({ executionLockKey: 1 }, { sparse: true });

export const Trade = mongoose.model('Trade', tradeSchema);
