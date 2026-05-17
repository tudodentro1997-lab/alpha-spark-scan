import mongoose from 'mongoose';

const radarSchema = new mongoose.Schema({
  symbol: { type: String, required: true, unique: true },
  base: { type: String, required: true },
  signal: { type: String, enum: ['LONG', 'SHORT', 'NO_TRADE'], default: 'NO_TRADE' },
  reason: { type: String, required: true },
  score100: { type: Number, default: 0 },
  alphaScore: { type: Number, default: 0 },
  timeframe: { type: String, default: '15m' },
  phase: { type: String, enum: ['WATCHER', 'TRIGGER'], default: 'WATCHER' },
  triggerScore: { type: Number, default: 0 },
  triggerReason: { type: String, default: '' },
  lastCheckedAt: { type: Date },
  lastTriggeredAt: { type: Date },
  status: { type: String, enum: ['MONITORING', 'EXECUTED', 'CANCELLED', 'EXPIRED'], default: 'MONITORING' },
  data: { type: mongoose.Schema.Types.Mixed }, // Snapshot dos dados de análise
  expiresAt: { type: Date, required: true },
  createdAt: { type: Date, default: Date.now }
});

// Index para limpeza automática após expiração (2 horas por padrão)
radarSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Radar = mongoose.model('Radar', radarSchema);
