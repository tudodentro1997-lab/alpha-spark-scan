import mongoose from 'mongoose';

const chartLayoutSchema = new mongoose.Schema({
  uid: { type: String, required: true, index: true },
  symbol: { type: String, required: true, index: true },
  timeframe: { type: String, default: '15m' },
  indicators: { type: mongoose.Schema.Types.Mixed, default: {} },
  drawings: { type: [mongoose.Schema.Types.Mixed], default: [] },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

// Ensure a user only has one layout per symbol
chartLayoutSchema.index({ uid: 1, symbol: 1 }, { unique: true });

export const ChartLayout = mongoose.model('ChartLayout', chartLayoutSchema);
