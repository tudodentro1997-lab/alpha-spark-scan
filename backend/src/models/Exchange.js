import mongoose from 'mongoose';

const exchangeSchema = new mongoose.Schema({
  exchangeId: { type: String, required: true, unique: true },
  apiKey: { type: String },
  secret: { type: String },
  password: { type: String },
  isActive: { type: Boolean, default: true },
  updatedAt: { type: Date, default: Date.now }
});

export const Exchange = mongoose.model('Exchange', exchangeSchema);
