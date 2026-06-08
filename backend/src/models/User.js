import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  uid: { type: String, required: true, unique: true, index: true }, // Firebase UID
  email: { type: String, required: true, unique: true, index: true },
  name: { type: String },
  photo: { type: String },
  plano: { type: String, enum: ['free', 'plus', 'pro', 'ultra', 'premium'], default: 'free' },
  planStatus: { type: String, enum: ['active', 'past_due', 'canceled', 'trialing'], default: 'active' },
  subscriptionId: { type: String }, // ID do Stripe/Gateway
  subscriptionRenewsAt: { type: Date },
  refreshToken: { type: String },
  isVerified: { type: Boolean, default: true }, // Verificação controlada pelo Firebase
  createdAt: { type: Date, default: Date.now },
  lastLogin: { type: Date, default: Date.now },
  settings: {
    theme: { type: String, default: 'dark' },
    notifications: { type: Boolean, default: true },
    onboardingCompleted: { type: Boolean, default: false },
    onboardingCompletedAt: { type: Date },
    onboardingPreferences: { type: mongoose.Schema.Types.Mixed }
  }
});

export const User = mongoose.model('User', userSchema);
