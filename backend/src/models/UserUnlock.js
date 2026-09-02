import mongoose from 'mongoose';

const userUnlockSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  itemId: { type: String, required: true },
  type: { type: String, required: true }, // 'signal', 'opportunity', 'pattern_hunter'
  cost: { type: Number, required: true },
  status: { type: String, enum: ['pending', 'completed'], default: 'pending' },
  createdAt: { type: Date, default: Date.now }
});

// Índice único por usuário e item para garantir idempotência e segurança concorrente
userUnlockSchema.index({ userId: 1, itemId: 1 }, { unique: true });

export const UserUnlock = mongoose.model('UserUnlock', userUnlockSchema);
