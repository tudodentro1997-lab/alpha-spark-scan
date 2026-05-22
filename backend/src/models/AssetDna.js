import mongoose from 'mongoose';

const assetDnaSchema = new mongoose.Schema({
  symbol: { type: String, required: true, unique: true },
  winrate: { type: Number, default: 0 },
  totalTrades: { type: Number, default: 0 },
  winTrades: { type: Number, default: 0 },
  lossTrades: { type: Number, default: 0 },
  totalPnl: { type: Number, default: 0 },
  fakeoutRatio: { type: Number, default: 0 },
  averageWin: { type: Number, default: 0 },
  averageLoss: { type: Number, default: 0 },
  lastCalibratedAt: { type: Date, default: Date.now }
});

assetDnaSchema.index({ symbol: 1 });

export const AssetDna = mongoose.model('AssetDna', assetDnaSchema);
