import mongoose from 'mongoose';

const creditTransactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['monthly_grant', 'daily_grant', 'purchase', 'usage', 'adjustment', 'daily_reset'], required: true },
  amount: { type: Number, required: true }, // Positivo (ganhou) ou Negativo (gastou)
  featureUsed: { type: String }, // Ex: 'scan_manual_completo'
  referenceId: { type: String }, // ID da transação no Stripe ou ID da análise gerada
  createdAt: { type: Date, default: Date.now }
});

creditTransactionSchema.index(
  { type: 1, referenceId: 1 },
  { unique: true, partialFilterExpression: { type: 'purchase', referenceId: { $exists: true, $type: 'string' } } }
);

creditTransactionSchema.index(
  { userId: 1, type: 1, referenceId: 1 },
  { name: 'idx_credit_tx_daily_grant', unique: true, partialFilterExpression: { type: 'daily_grant' } }
);

creditTransactionSchema.index(
  { userId: 1, type: 1, referenceId: 1 },
  { name: 'idx_credit_tx_daily_reset', unique: true, partialFilterExpression: { type: 'daily_reset' } }
);

export const CreditTransaction = mongoose.model('CreditTransaction', creditTransactionSchema);
