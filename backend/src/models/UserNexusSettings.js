import mongoose from 'mongoose';

const userNexusSettingsSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true, index: true },
  enabled: { type: Boolean, default: false },
  mode: {
    type: String,
    enum: ['PAPER', 'CONFIRM', 'AUTO'],
    default: 'PAPER'
  },
  realExecutionEnabled: { type: Boolean, default: false },
  tradingProfile: {
    type: String,
    enum: ['CONSERVATIVE', 'MODERATE', 'OPPORTUNITY'],
    default: 'MODERATE'
  },
  riskConfig: {
    riskPerTradePct: { type: Number, default: 0.5 },
    maxDailyLossPct: { type: Number, default: 2 },
    maxWeeklyLossPct: { type: Number, default: 5 },
    maxConcurrentTrades: { type: Number, default: 2 },
    maxTradesPerDay: { type: Number, default: 5 },
    allowScout: { type: Boolean, default: true }
  }
}, { timestamps: true });

export const UserNexusSettings = mongoose.model('UserNexusSettings', userNexusSettingsSchema);
