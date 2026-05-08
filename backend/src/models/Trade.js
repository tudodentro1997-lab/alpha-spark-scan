import mongoose from 'mongoose';

const tradeSchema = new mongoose.Schema({
  symbol: { type: String, required: true },
  type: { type: String, enum: ['LONG', 'SHORT'], required: true },
  side: { type: String, enum: ['buy', 'sell'], required: true },
  amount: { type: Number, required: true },
  entryPrice: { type: Number, required: true },
  stopLoss: { type: Number },
  takeProfit: { type: Number },
  highestPrice: { type: Number },
  lowestPrice: { type: Number },
  score: { type: Number },
  reason: { type: String },
  riskLevel: { type: String },
  status: { type: String, enum: ['OPEN', 'CLOSED'], default: 'OPEN' },
  mode: { type: String, enum: ['REAL', 'TEST'], default: 'TEST' },
  orderId: { type: String },
  pnl: { type: Number, default: 0 },
  partialApplied: { type: Boolean, default: false },
  breakevenApplied: { type: Boolean, default: false },
  timestamp: { type: Date, default: Date.now }
});

export const Trade = mongoose.model('Trade', tradeSchema);
