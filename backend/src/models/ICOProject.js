import mongoose from 'mongoose';

const icoProjectSchema = new mongoose.Schema({
  projectKey: { type: String, required: true, unique: true, index: true },
  symbol: { type: String, default: '', index: true },
  name: { type: String, default: '' },
  normalizedName: { type: String, default: '', index: true },
  websiteHost: { type: String, default: '', index: true },
  sourceType: { type: String, default: '' },
  projectType: { type: String, default: '' },
  contractAddress: { type: String, default: '', index: true },
  chain: { type: String, default: '' },
  chainId: { type: Number, default: null },
  pairAddress: { type: String, default: '' },
  sources: { type: [String], default: [] },
  sourceCount: { type: Number, default: 1 },
  consensusLevel: { type: String, default: 'BAIXA' },
  score: { type: Number, default: null },
  qualityScore: { type: Number, default: null },
  confidenceScore: { type: Number, default: null },
  riskScore: { type: Number, default: null },
  evidenceScore: { type: Number, default: null },
  verdict: { type: String, default: '' },
  status: { type: String, default: '' },
  rugPullRisk: { type: String, default: '' },
  hardBlockers: { type: mongoose.Schema.Types.Mixed, default: [] },
  missingCriticalData: { type: [String], default: [] },
  links: { type: mongoose.Schema.Types.Mixed, default: {} },
  contract: { type: mongoose.Schema.Types.Mixed, default: null },
  marketData: { type: mongoose.Schema.Types.Mixed, default: {} },
  security: { type: mongoose.Schema.Types.Mixed, default: {} },
  dueDiligence: { type: mongoose.Schema.Types.Mixed, default: {} },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  changeLog: { type: mongoose.Schema.Types.Mixed, default: [] },
  firstSeenAt: { type: Date, default: Date.now, index: true },
  lastSeenAt: { type: Date, default: Date.now, index: true },
  lastScanAt: { type: Date, default: Date.now, index: true },
  scanCount: { type: Number, default: 0 },
}, { timestamps: true });

icoProjectSchema.index({ lastScanAt: -1, score: -1 });
icoProjectSchema.index({ verdict: 1, riskScore: -1 });
icoProjectSchema.index({ contractAddress: 1, chainId: 1 });

export const ICOProject = mongoose.model('ICOProject', icoProjectSchema);
