import mongoose from 'mongoose';

const botLogSchema = new mongoose.Schema({
  userId: { type: String, index: true, default: null },
  exchangeAccountId: { type: mongoose.Schema.Types.ObjectId, ref: 'UserExchangeAccount', default: null },
  executionScope: {
    type: String,
    enum: ['LEGACY_GLOBAL', 'PERSONAL_PAPER', 'PERSONAL_REAL'],
    default: 'LEGACY_GLOBAL'
  },
  type: { 
    type: String, 
    enum: ['INFO', 'SCAN', 'WARNING', 'ERROR', 'STATUS'], 
    default: 'INFO' 
  },
  message: { type: String, required: true },
  timestamp: { type: Date, default: Date.now }
});

// Índice para limpeza automática após 7 dias (opcional, mas bom para performance)
botLogSchema.index({ timestamp: 1 }, { expireAfterSeconds: 604800 });

export const BotLog = mongoose.model('BotLog', botLogSchema);
