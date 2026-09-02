import mongoose from 'mongoose';

const whaleEventSchema = new mongoose.Schema({
  eventId: { type: String, required: true, unique: true, index: true },
  fingerprint: { type: String, required: true, index: true },
  wallet: { type: String, required: true, index: true },
  walletAlias: { type: String, default: '' },
  exchange: { type: String, enum: ['hyperliquid'], required: true },
  symbol: { type: String, required: true, index: true },
  eventType: { type: String, required: true, index: true },
  side: { type: String, enum: ['LONG', 'SHORT'], required: true },
  sizeCoin: { type: Number, required: true },
  positionValueUsd: { type: Number, required: true },
  leverage: { type: Number, default: null },
  entryPrice: { type: Number, default: null },
  markPrice: { type: Number, default: null },
  liquidationPrice: { type: Number, default: null },
  liquidationDistancePct: { type: Number, default: null },
  unrealizedPnlUsd: { type: Number, default: null },
  marginUsedUsd: { type: Number, default: null },
  pressureScore: { type: Number, default: 0, index: true },
  pressureLevel: { type: String, default: 'LOW' },
  squeezeContext: { type: mongoose.Schema.Types.Mixed, default: null },
  marketContext: { type: mongoose.Schema.Types.Mixed, default: null },
  nexusMatch: { type: mongoose.Schema.Types.Mixed, default: null },
  source: { type: String, enum: ['hyperliquid', 'exchange', 'andros_estimate'], required: true },
  isReal: { type: Boolean, required: true, default: true },
  detectedAt: { type: Date, required: true, index: true }
}, { timestamps: true, minimize: true });

whaleEventSchema.index({ symbol: 1, detectedAt: -1 });
whaleEventSchema.index({ wallet: 1, symbol: 1, detectedAt: -1 });
whaleEventSchema.index({ eventType: 1, detectedAt: -1 });

export const WhaleEvent = mongoose.model('WhaleEvent', whaleEventSchema);
