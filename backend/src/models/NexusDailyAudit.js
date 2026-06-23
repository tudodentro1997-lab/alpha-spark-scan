import mongoose from 'mongoose';

const nexusDailyAuditSchema = new mongoose.Schema({
  date: { type: String, required: true, index: true },
  sourceGroup: {
    type: String,
    enum: ['all', 'radar', 'autoscan', 'manual', 'execution', 'other'],
    default: 'all',
    index: true
  },
  totalTrades: { type: Number, default: 0 },
  closedTrades: { type: Number, default: 0 },
  openTrades: { type: Number, default: 0 },
  wins: { type: Number, default: 0 },
  losses: { type: Number, default: 0 },
  winRate: { type: Number, default: 0 },
  totalPnlPercent: { type: Number, default: 0 },
  bestTrade: { type: String, default: null },
  worstTrade: { type: String, default: null },
  maxWinStreak: { type: Number, default: 0 },
  maxLossStreak: { type: Number, default: 0 },
  byAsset: { type: mongoose.Schema.Types.Mixed, default: {} },
  byStrategy: { type: mongoose.Schema.Types.Mixed, default: {} },
  byTimeframe: { type: mongoose.Schema.Types.Mixed, default: {} },
  byScore: { type: mongoose.Schema.Types.Mixed, default: {} },
  equityCurve: { type: [mongoose.Schema.Types.Mixed], default: [] },
  generatedAt: { type: Date, default: Date.now }
}, { timestamps: true });

nexusDailyAuditSchema.index({ date: 1, sourceGroup: 1 }, { unique: true });

export const NexusDailyAudit = mongoose.model('NexusDailyAudit', nexusDailyAuditSchema);
