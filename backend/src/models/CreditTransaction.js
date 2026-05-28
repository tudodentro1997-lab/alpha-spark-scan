import mongoose from 'mongoose';

const creditTransactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['monthly_grant', 'purchase', 'usage', 'adjustment'], required: true },
  amount: { type: Number, required: true }, // Positivo (ganhou) ou Negativo (gastou)
  featureUsed: { type: String }, // Ex: 'scan_manual_completo'
  referenceId: { type: String }, // ID da transação no Stripe ou ID da análise gerada
  createdAt: { type: Date, default: Date.now }
});

export const CreditTransaction = mongoose.model('CreditTransaction', creditTransactionSchema);
