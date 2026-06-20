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
  autoSignalsEnabled: { type: Boolean, default: false, index: true },
  lastAutoSignalsBilling: { type: Date },
  alphaRadarEnabled: { type: Boolean, default: false, index: true },
  lastAlphaRadarBilling: { type: Date },
  settings: {
    theme: { type: String, default: 'dark' },
    notifications: { type: Boolean, default: true },
    whatsappAlerts: {
      enabled: { type: Boolean, default: false },
      phone: { type: String, default: '' },
      minStage: { type: String, enum: ['ENTRY', 'EXECUTABLE'], default: 'ENTRY' },
      minScore: { type: Number, default: 70 },
      cooldownMinutes: { type: Number, default: 60 },
      autoScan: {
        enabled: { type: Boolean, default: false },
        intervalMinutes: { type: Number, default: 30 },
        market: { type: String, enum: ['spot', 'futures'], default: 'spot' },
        mode: { type: String, enum: ['safe', 'aggressive'], default: 'safe' },
        lastRunAt: { type: Date },
        nextRunAt: { type: Date }
      }
    },
    onboardingCompleted: { type: Boolean, default: false },
    onboardingCompletedAt: { type: Date },
    onboardingPreferences: { type: mongoose.Schema.Types.Mixed }
  }
});

export const User = mongoose.model('User', userSchema);
