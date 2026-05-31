import mongoose from 'mongoose';

const chartAlertSchema = new mongoose.Schema({
  uid: { type: String, required: true, index: true },
  symbol: { type: String, required: true, index: true },
  priceTarget: { type: Number, required: true },
  condition: { type: String, enum: ['above', 'below'], required: true },
  status: { type: String, enum: ['active', 'fired', 'cancelled'], default: 'active' },
  note: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
  firedAt: { type: Date, default: null }
});

export const ChartAlert = mongoose.model('ChartAlert', chartAlertSchema);
