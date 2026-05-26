import mongoose from 'mongoose';

const tradeHistorySchema = new mongoose.Schema({
  userId: { type: String, index: true, default: null },
  exchangeAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'UserExchangeAccount', default: null },
  executionScope: {
    type: String,
    enum: ['LEGACY_GLOBAL', 'PERSONAL_PAPER', 'PERSONAL_REAL'],
    default: 'LEGACY_GLOBAL'
  },
  tradeId: { type: String }, // Remover unique: true para não travar
  botTradeId: { type: String, unique: true, sparse: true },
  binanceTradeIds: [{ type: String }],
  orderId: { type: String }, // Binance Order ID that closed the trade
  symbol: { type: String, required: true },
  side: { type: String, enum: ['LONG', 'SHORT'], required: true },
  entryPrice: { type: Number, required: true },
  exitPrice: { type: Number, required: true },
  quantity: { type: Number, required: true },
  status: { type: String, enum: ['PENDING', 'OPEN', 'CLOSED', 'ERROR'], default: 'OPEN' },
  result: { type: String, enum: ['WIN', 'LOSS', 'BREAKEVEN'], required: true },
  pnl: { type: Number, required: true },
  pnlPercentage: { type: Number, required: true },
  entryTime: { type: Date, required: true },
  exitTime: { type: Date, required: true },
  exitType: { type: String, enum: ['TP', 'SL', 'MANUAL', 'LIQUIDATION'], required: true },
  strategy: { type: String, default: 'Default' },
  isManualTrade: { type: Boolean, default: false }
});

tradeHistorySchema.index({ userId: 1, status: 1, exitTime: -1 });

export const TradeHistory = mongoose.model('TradeHistory', tradeHistorySchema);
