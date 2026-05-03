import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  uid: { type: String, required: true, unique: true, index: true }, // Firebase UID
  email: { type: String, required: true, unique: true, index: true },
  name: { type: String },
  photo: { type: String },
  plano: { type: String, enum: ['free', 'premium'], default: 'free' },
  refreshToken: { type: String },
  isVerified: { type: Boolean, default: true }, // Verificação controlada pelo Firebase
  createdAt: { type: Date, default: Date.now },
  lastLogin: { type: Date, default: Date.now },
  settings: {
    theme: { type: String, default: 'dark' },
    notifications: { type: Boolean, default: true }
  }
});

export const User = mongoose.model('User', userSchema);
