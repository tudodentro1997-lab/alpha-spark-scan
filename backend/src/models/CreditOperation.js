import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  kind: { type: String, required: true },
  fingerprint: { type: String, required: true },
  status: { type: String, enum: ['completed', 'refunded'], default: 'completed' },
  result: { type: mongoose.Schema.Types.Mixed },
  createdAt: { type: Date, default: Date.now }
}, { versionKey: false });

// The deterministic _id is the durable cross-process uniqueness constraint.
export const CreditOperation = mongoose.model('CreditOperation', schema);
