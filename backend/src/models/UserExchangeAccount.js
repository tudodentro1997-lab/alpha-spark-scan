import mongoose from 'mongoose';

const userExchangeAccountSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  exchangeId: { type: String, enum: ['binance'], default: 'binance', required: true },
  label: { type: String, default: 'Binance Spot' },
  marketType: { type: String, enum: ['spot', 'futures'], default: 'spot' },
  encryptedApiKey: { type: String, select: false },
  encryptedSecret: { type: String, select: false },
  hasCredentials: { type: Boolean, default: false },
  credentialVersion: { type: Number, default: 1 },
  isActive: { type: Boolean, default: true },
  connectionStatus: {
    type: String,
    enum: ['PENDING', 'CONNECTED', 'ERROR', 'DISCONNECTED'],
    default: 'PENDING'
  },
  permissionsVerified: { type: Boolean, default: false },
  verificationMessage: { type: String, default: '' },
  verifiedAt: { type: Date },
  lastError: { type: String, default: '' }
}, { timestamps: true });

userExchangeAccountSchema.index({ userId: 1, exchangeId: 1 }, { unique: true });

export const UserExchangeAccount = mongoose.model('UserExchangeAccount', userExchangeAccountSchema);
