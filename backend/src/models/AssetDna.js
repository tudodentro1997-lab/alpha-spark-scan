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
  reversalTrades: { type: Number, default: 0 },
  reversalWins: { type: Number, default: 0 },
  reversalWinrate: { type: Number, default: 0 },
  continuationTrades: { type: Number, default: 0 },
  continuationWins: { type: Number, default: 0 },
  continuationWinrate: { type: Number, default: 0 },
  lastCalibratedAt: { type: Date, default: Date.now }
});

export const AssetDna = mongoose.model('AssetDna', assetDnaSchema);
