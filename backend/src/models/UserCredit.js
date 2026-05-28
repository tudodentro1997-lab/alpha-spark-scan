import mongoose from 'mongoose';

const userCreditSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  monthlyCredits: { type: Number, default: 25 },
  purchasedCredits: { type: Number, default: 0 },
});

export const UserCredit = mongoose.model('UserCredit', userCreditSchema);
