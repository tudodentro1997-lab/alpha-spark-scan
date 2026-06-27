import mongoose from 'mongoose';

const icoScanSnapshotSchema = new mongoose.Schema({
  projectKey: { type: String, required: true, index: true },
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'ICOProject', default: null, index: true },
  symbol: { type: String, default: '', index: true },
  name: { type: String, default: '' },
  sourceType: { type: String, default: '' },
  score: { type: Number, default: null },
  qualityScore: { type: Number, default: null },
  confidenceScore: { type: Number, default: null },
  riskScore: { type: Number, default: null },
  evidenceScore: { type: Number, default: null },
  verdict: { type: String, default: '' },
  status: { type: String, default: '' },
  rugPullRisk: { type: String, default: '' },
  sources: { type: [String], default: [] },
  sourceCount: { type: Number, default: 1 },
  links: { type: mongoose.Schema.Types.Mixed, default: {} },
  contract: { type: mongoose.Schema.Types.Mixed, default: null },
  marketData: { type: mongoose.Schema.Types.Mixed, default: {} },
  security: { type: mongoose.Schema.Types.Mixed, default: {} },
  dueDiligence: { type: mongoose.Schema.Types.Mixed, default: {} },
  evidence: { type: mongoose.Schema.Types.Mixed, default: [] },
  hardBlockers: { type: mongoose.Schema.Types.Mixed, default: [] },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  capturedAt: { type: Date, required: true, default: Date.now, index: true },
}, { timestamps: true });

icoScanSnapshotSchema.index({ projectKey: 1, capturedAt: -1 });
icoScanSnapshotSchema.index({ capturedAt: -1, riskScore: -1 });

export const ICOScanSnapshot = mongoose.model('ICOScanSnapshot', icoScanSnapshotSchema);
