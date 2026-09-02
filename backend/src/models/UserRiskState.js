import mongoose from 'mongoose';

const userRiskStateSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  tradingDate: { type: String, required: true },
  mode: { type: String, enum: ['PAPER', 'REAL'], default: 'PAPER' },
  realizedPnl: { type: Number, default: 0 },
  losses: { type: Number, default: 0 },
  wins: { type: Number, default: 0 },
  tradesOpened: { type: Number, default: 0 },
  consecutiveLosses: { type: Number, default: 0 },
  dailyBlocked: { type: Boolean, default: false },
  blockReason: { type: String, default: '' }
}, { timestamps: true });

userRiskStateSchema.index({ userId: 1, tradingDate: 1, mode: 1 }, { unique: true });

export const UserRiskState = mongoose.model('UserRiskState', userRiskStateSchema);
