import mongoose from 'mongoose';

const userCreditSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  monthlyCredits: { type: Number, default: 35 },
  dailyCredits: { type: Number, default: 7 },
  purchasedCredits: { type: Number, default: 0 },
  lastDailyReset: { type: Date, default: Date.now },
});

export const UserCredit = mongoose.model('UserCredit', userCreditSchema);
