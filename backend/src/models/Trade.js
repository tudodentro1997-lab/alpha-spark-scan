import mongoose from 'mongoose';

const tradeSchema = new mongoose.Schema({
  userId: { type: String, index: true, default: null },
  exchangeAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'UserExchangeAccount', default: null },
  executionScope: {
    type: String,
    enum: ['LEGACY_GLOBAL', 'PERSONAL_PAPER', 'PERSONAL_REAL'],
    default: 'LEGACY_GLOBAL'
  },
  marketType: { type: String, enum: ['spot', 'futures'], default: 'futures', index: true },
  symbol: { type: String, required: true },
  type: { type: String, enum: ['LONG', 'SHORT'], required: true },
  side: { type: String, enum: ['buy', 'sell'], required: true },
  amount: { type: Number, required: true },
  entryPrice: { type: Number, required: true },
  stopLoss: { type: Number },
  initialStopLoss: { type: Number },
  initialRiskDistance: { type: Number },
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
  journalSignalId: { type: String },
  opportunityId: { type: String },
  snapshotId: { type: String },
  thesisId: { type: String },
  planId: { type: String },
  executionTF: { type: String },
  orderState: {
    type: String,
    enum: [
      'SIGNAL_ACCEPTED',
      'PENDING_ENTRY',
      'ENTRY_FILLED',
      'PROTECTION_PLACED',
      'PROTECTED',
      'PROTECTED_WITH_TP_PENDING',
      'PROTECTED_VIRTUAL',
      'PARTIALLY_CLOSED',
      'CLOSING',
      'CLOSED',
      'CLOSED_CONFIRMED',
      'CLOSED_VIRTUAL_CONFIRMED',
      'CLOSED_BY_TRADE_MONITOR',
      'CLOSED_VIRTUAL_BY_TRADE_MONITOR',
      'CLOSED_BY_KILL_SWITCH',
      'DESYNC_REQUIRES_ATTENTION',
      'EMERGENCY_CANCELLED_NO_PROTECTION',
      'EXECUTION_ERROR',
      'OPEN',
      'ERROR'
    ],
    default: 'OPEN'
  },
  requestedAmount: { type: Number },
  actualEntryAmount: { type: Number },
  actualEntryPrice: { type: Number },
  remainingAmount: { type: Number },
  tpOrderIds: { type: [String], default: [] },
  stopOrderId: { type: String },
  feesPaid: { type: Number, default: 0 },
  fundingPaid: { type: Number, default: 0 },
  slippageReal: { type: Number, default: 0 },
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
tradeSchema.index({ marketType: 1, status: 1, mode: 1, symbol: 1 });
tradeSchema.index({ clientOrderId: 1 }, { sparse: true });
tradeSchema.index({ orderId: 1 }, { sparse: true });
tradeSchema.index({ journalSignalId: 1 }, { sparse: true });
tradeSchema.index({ opportunityId: 1, status: 1 }, { sparse: true });
tradeSchema.index({ executionLockKey: 1 }, { sparse: true });
tradeSchema.index({ userId: 1, status: 1, mode: 1, symbol: 1 });

export const Trade = mongoose.model('Trade', tradeSchema);
