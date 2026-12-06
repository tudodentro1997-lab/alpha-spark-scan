import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  uid: { type: String, required: true, unique: true, index: true }, // Firebase UID ou UID interno para e-mail/senha
  email: { type: String, required: true, unique: true, index: true },
  name: { type: String },
  photo: { type: String },
  password: { type: String },
  otpCode: { type: String },
  otpExpires: { type: Date },
  otpPurpose: { type: String, enum: ['verify', 'recovery', null], default: null },
  otpVersion: { type: Number, default: 0 },
  plano: { type: String, enum: ['free', 'plus', 'pro', 'ultra', 'premium'], default: 'free' },
  planStatus: { type: String, enum: ['active', 'past_due', 'canceled', 'trialing'], default: 'active' },
  subscriptionId: { type: String }, // ID do Stripe/Gateway
  subscriptionRenewsAt: { type: Date },
  refreshToken: { type: String },
  isVerified: { type: Boolean, default: true }, // Verificação controlada pelo Firebase
  createdAt: { type: Date, default: Date.now },
  lastLogin: { type: Date, default: Date.now },
  autoSignalsEnabled: { type: Boolean, default: false, index: true },
  lastAutoSignalsBilling: { type: Date },
  alphaRadarEnabled: { type: Boolean, default: false, index: true },
  lastAlphaRadarBilling: { type: Date },
  unlockedSignals: { type: [String], default: [] },
  tokenVersion: { type: Number, default: 0 },
  sessionRevokedAt: { type: Date, default: null },
  settings: {
    activeSegment: { type: String, enum: ['all', 'crypto', 'forex', 'stock', 'commodity'], default: 'crypto' },
    theme: { type: String, default: 'dark' },
    notifications: { type: Boolean, default: true },
    whatsappAlerts: { type: mongoose.Schema.Types.Mixed, default: {} },
    onboardingCompleted: { type: Boolean, default: false },
    onboardingCompletedAt: { type: Date },
    onboardingPreferences: { type: mongoose.Schema.Types.Mixed }
  }
});

export const User = mongoose.model('User', userSchema);
