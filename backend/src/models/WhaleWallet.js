import mongoose from 'mongoose';

const whaleWalletSchema = new mongoose.Schema({
  address: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  alias: { type: String, default: '', trim: true },
  enabled: { type: Boolean, default: true, index: true },
  tags: { type: [String], default: [] },
  priority: { type: Number, default: 0 },
  lastPolledAt: { type: Date, default: null },
  lastError: { type: String, default: '' }
}, { timestamps: true, minimize: true });

export const WhaleWallet = mongoose.model('WhaleWallet', whaleWalletSchema);
