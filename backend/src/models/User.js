import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, index: true },
  password: { type: String },
  name: { type: String },
  photo: { type: String },
  isVerified: { type: Boolean, default: false },
  otpCode: { type: String },
  otpExpires: { type: Date },
  refreshToken: { type: String },
  googleId: { type: String },
  createdAt: { type: Date, default: Date.now },
  lastLogin: { type: Date }
});

export const User = mongoose.model('User', userSchema);
